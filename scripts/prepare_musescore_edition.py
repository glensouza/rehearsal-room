"""Prepare a versioned rehearsal library entry from MuseScore PDF/XML/MIDI/MP3 exports.

Preparation dependencies: pypdfium2 and Pillow. Runtime Docker does not need them.
The conductor PDF must show all staves and individual measures (no condensed rests).
"""
from pathlib import Path
from collections import defaultdict
from fractions import Fraction
from PIL import Image, ImageDraw
import argparse
import ctypes
import hashlib
import json
import re
import shutil
import struct
import uuid
import xml.etree.ElementTree as ET
import pypdfium2 as pdfium


def variable(data, position):
    value = 0
    for _ in range(4):
        byte = data[position]; position += 1; value = value * 128 + (byte & 127)
        if not byte & 128:
            return value, position
    raise ValueError('Invalid MIDI variable-length integer')


def read_midi_timing(file):
    data = file.read_bytes()
    if data[:4] != b'MThd':
        raise ValueError('Invalid MIDI header')
    size, _, count, resolution = struct.unpack('>IHHH', data[4:14])
    if resolution & 0x8000:
        raise ValueError('SMPTE MIDI is not supported')
    position = 8 + size; tempos = []; end = 0
    for _ in range(count):
        if data[position:position + 4] != b'MTrk':
            raise ValueError('Missing MIDI track')
        length = int.from_bytes(data[position + 4:position + 8], 'big')
        track = data[position + 8:position + 8 + length]; position += 8 + length
        i = 0; tick = 0; running = None
        while i < len(track):
            delta, i = variable(track, i); tick += delta; status = track[i]
            if status >= 128:
                i += 1
            else:
                status = running
            if status == 255:
                kind = track[i]; i += 1; size, i = variable(track, i)
                if kind == 81:
                    tempos.append((tick, int.from_bytes(track[i:i + size], 'big')))
                i += size
            elif status in (240, 247):
                size, i = variable(track, i); i += size; running = None
            elif status is not None and 128 <= status < 240:
                running = status; i += 1 if status >> 4 in (12, 13) else 2
            else:
                raise ValueError('Unsupported MIDI event')
        end = max(end, tick)
    tempos = sorted(set(tempos))
    def at(quarter):
        wanted = float(quarter) * resolution; previous = 0; rate = 500000; seconds = 0
        for tick, next_rate in tempos:
            if tick > wanted:
                break
            seconds += (tick - previous) / resolution * rate / 1e6
            previous = tick; rate = next_rate
        return seconds + (wanted - previous) / resolution * rate / 1e6
    return at, end / resolution, [{'quarter': t / resolution, 'microsecondsPerQuarter': v} for t, v in tempos]


def mp3_duration(file):
    data = file.read_bytes(); position = 0
    if data[:3] == b'ID3':
        position = 10 + sum((data[6 + k] & 127) << (21 - k * 7) for k in range(4)) + (10 if data[5] & 16 else 0)
    seconds = 0; frames = 0
    while position + 4 <= len(data):
        h = int.from_bytes(data[position:position + 4], 'big')
        version, layer, bitrate, frequency = (h >> 19) & 3, (h >> 17) & 3, (h >> 12) & 15, (h >> 10) & 3
        if h >> 21 != 2047 or version == 1 or layer != 1 or bitrate in (0, 15) or frequency == 3:
            if frames:
                break
            position += 1; continue
        rate = [44100, 48000, 32000][frequency] // (1 if version == 3 else 2 if version == 2 else 4)
        rates = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320] if version == 3 else [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
        length = (144000 if version == 3 else 72000) * rates[bitrate] // rate + ((h >> 9) & 1)
        if position + length > len(data):
            break
        seconds += (1152 if version == 3 else 576) / rate; frames += 1; position += length
    if not frames:
        raise ValueError(f'No MP3 frames: {file}')
    return seconds


def selected_midi(master, parts, output):
    """Keep the master tempo map, but only the explicitly selected part events."""
    def decode(file):
        data=file.read_bytes();size,_,count,resolution=struct.unpack('>IHHH',data[4:14]);position=8+size;events=[]
        for _ in range(count):
            length=int.from_bytes(data[position+4:position+8],'big');track=data[position+8:position+8+length];position+=8+length;i=0;tick=0;running=None
            while i<len(track):
                delta,i=variable(track,i);tick+=delta;status=track[i]
                if status>=128:i+=1
                else:status=running
                if status==255:
                    kind=track[i];i+=1;size,start=variable(track,i);payload=track[start:start+size];i=start+size
                    events.append((tick,'meta',kind,payload))
                elif status in (240,247):
                    size,i=variable(track,i);i+=size;running=None
                else:
                    if status is None:raise ValueError('Invalid running MIDI status')
                    running=status;size=1 if status>>4 in (12,13) else 2;payload=track[i:i+size];i+=size;events.append((tick,'channel',status,payload))
        return resolution,events
    def vl(value):
        result=[value&127];value>>=7
        while value:result.insert(0,(value&127)|128);value>>=7
        return bytes(result)
    def meta(kind,payload):return b'\xff'+bytes([kind])+vl(len(payload))+payload
    resolution,master_events=decode(master);end=max(tick for tick,_,_,_ in master_events)
    conductor={(tick,kind,payload) for tick,typ,kind,payload in master_events if typ=='meta' and kind in (0x51,0x58,0x59)}
    tracks=[[(tick,meta(kind,payload)) for tick,kind,payload in sorted(conductor)]]
    channels=[c for c in range(16) if c!=9]
    if len(parts)>len(channels):raise ValueError('MIDI export currently supports up to 15 pitched parts')
    for channel,(name,file) in zip(channels,parts):
        division,events=decode(file)
        if division!=resolution:raise ValueError('MIDI resolutions differ between exports')
        track=[(0,meta(3,name.encode('utf-8')))]+[(tick,bytes([(status&240)|channel])+payload) for tick,typ,status,payload in events if typ=='channel']
        tracks.append(track)
    chunks=[]
    for events in tracks:
        data=bytearray();previous=0
        for tick,event in sorted(events,key=lambda item:item[0]):data.extend(vl(tick-previous));data.extend(event);previous=tick
        data.extend(vl(max(0,end-previous)));data.extend(meta(0x2f,b''));chunks.append(b'MTrk'+struct.pack('>I',len(data))+data)
    output.write_bytes(struct.pack('>4sIHHH',b'MThd',6,1,len(chunks),resolution)+b''.join(chunks))


def staff_lines(page, expected):
    """Locate actual vector staff lines, independently of XML vertical layout."""
    rows = defaultdict(list); raw = pdfium.raw
    for obj in page.get_objects():
        if obj.type != raw.FPDF_PAGEOBJ_PATH:
            continue
        matrix = obj.get_matrix(); previous = None
        for i in range(raw.FPDFPath_CountSegments(obj.raw)):
            segment = raw.FPDFPath_GetPathSegment(obj.raw, i); kind = raw.FPDFPathSegment_GetType(segment)
            x = ctypes.c_float(); y = ctypes.c_float()
            raw.FPDFPathSegment_GetPoint(segment, ctypes.byref(x), ctypes.byref(y))
            point = matrix.on_point(x.value, y.value)
            if kind == 0 and previous and abs(point[1] - previous[1]) < .03 and abs(point[0] - previous[0]) > 25:
                rows[round(point[1], 2)].append(tuple(sorted((point[0], previous[0]))))
            previous = point if kind in (0, 2) else None
    signatures = defaultdict(list)
    for y, spans in rows.items():
        if not 3 < y < page.get_height() - 3:
            continue
        left, right = min(a for a, b in spans), max(b for a, b in spans)
        if sum(b-a for a,b in spans) > page.get_width() * .05:
            signatures[(round(left, 1), round(right, 1))].append((y, left, right))
    groups = []
    for lines in signatures.values():
        lines.sort(reverse=True); i = 0
        while i + 5 <= len(lines):
            group = lines[i:i + 5]; gaps = [group[j][0] - group[j + 1][0] for j in range(4)]
            if min(gaps) > 1 and max(gaps) < 12 and max(gaps) - min(gaps) < .12:
                groups.append({'top': page.get_height() - group[0][0], 'bottom': page.get_height() - group[-1][0], 'left': min(g[1] for g in group), 'right': max(g[2] for g in group)})
                i += 5
            else:
                i += 1
    groups.sort(key=lambda g: g['top'])
    if len(groups) != expected:
        raise ValueError(f'Expected {expected} five-line staves, found {len(groups)}. Check the PDF/XML layout.')
    return groups


def slug(name):
    return re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')


def printed_bar_boundaries(page, staff, expected):
    raw = pdfium.raw; top = page.get_height() - staff['top']; bottom = page.get_height() - staff['bottom']
    xs = [staff['left'], staff['right']]
    for obj in page.get_objects():
        if obj.type != raw.FPDF_PAGEOBJ_PATH:
            continue
        matrix = obj.get_matrix(); stroke = ctypes.c_float(); raw.FPDFPageObj_GetStrokeWidth(obj.raw, ctypes.byref(stroke))
        if stroke.value * abs(matrix.a) < (staff['bottom'] - staff['top']) / 40 * 1.4:
            continue
        previous = None
        for i in range(raw.FPDFPath_CountSegments(obj.raw)):
            segment = raw.FPDFPath_GetPathSegment(obj.raw, i); kind = raw.FPDFPathSegment_GetType(segment)
            x = ctypes.c_float(); y = ctypes.c_float(); raw.FPDFPathSegment_GetPoint(segment, ctypes.byref(x), ctypes.byref(y))
            point = matrix.on_point(x.value, y.value)
            if kind == 0 and previous and abs(point[0] - previous[0]) < .05 and min(point[1], previous[1]) <= bottom + .6 and max(point[1], previous[1]) >= top - .6 and staff['left'] - .5 <= point[0] <= staff['right'] + .5:
                xs.append(point[0])
            previous = point if kind in (0, 2) else None
    for tolerance in [.8, 1.5, 2.5, 3.5, 5]:
        clusters = []
        for x in sorted(xs):
            if clusters and x - clusters[-1][-1] <= tolerance:
                clusters[-1].append(x)
            else:
                clusters.append([x])
        # Courtesy key/clef changes can extend staff lines beyond the final barline.
        # This short suffix belongs to the last measure, not an extra measure.
        while len(clusters) > expected + 1 and clusters[-1][-1] - clusters[-2][0] < 45:
            clusters[-2].extend(clusters.pop())
        if len(clusters) == expected + 1:
            result = [sum(c) / len(c) for c in clusters]; result[0] = staff['left']; result[-1] = staff['right']; return result
    raise ValueError(f'Printed barline count does not match XML: expected {expected + 1}, found {len(clusters)}. Do not guess chart positions.')


def part_charts(xml, pdf, assets, pid):
    root = ET.parse(xml).getroot(); part = root.find('part'); staves = int(part.findtext('measure/attributes/staves', '1'))
    systems = []; current = []; page_number = 0; skip = 0
    for measure in part.findall('measure'):
        if skip:
            if measure.find('print') is not None:
                raise ValueError('A multi-measure rest crosses a layout boundary')
            skip -= 1; continue
        printed = measure.find('print')
        if printed is not None and current:
            systems.append((page_number, current)); current = []
            if printed.get('new-page') == 'yes':
                page_number += 1
        start = int(measure.get('number')); count = int(measure.findtext('.//multiple-rest', '1'))
        current.append((start, start + count - 1)); skip = count - 1
    if current:
        systems.append((page_number, current))
    measure_nodes = {int(m.get('number')):m for m in part.findall('measure')}
    result = []; document = pdfium.PdfDocument(str(pdf))
    if len(document) != page_number + 1:
        raise ValueError(f'{pid}: MusicXML and PDF page counts differ')
    for page_number in range(len(document)):
        page_systems = [blocks for page, blocks in systems if page == page_number]
        page = document[page_number]; groups = staff_lines(page, len(page_systems) * staves)
        scale = 4; bitmap = page.render(scale=scale); image = bitmap.to_pil().convert('RGB')
        textpage = page.get_textpage(); row_tops = []; row_defaults = []; row_headers = []
        for row, blocks in enumerate(page_systems):
            first = row * staves
            top = (groups[first - 1]['bottom'] + groups[first]['top']) / 2 if first else max(20, groups[first]['top'] - 38)
            default_top = top; keep = []
            for bar in range(blocks[0][0], blocks[-1][1]+1):
                for node in list(measure_nodes[bar].findall('.//rehearsal')) + list(measure_nodes[bar].findall('.//words')) + list(measure_nodes[bar].findall('.//metronome/per-minute')):
                    phrase = ' '.join((node.text or '').split())
                    if not phrase:
                        continue
                    search = textpage.search(phrase); found = []; item = search.get_next()
                    while item:
                        index, size = item; boxes = [textpage.get_charbox(i) for i in range(index,index+size)]
                        if boxes:
                            y = page.get_height()-max(box[3] for box in boxes)
                            if 0 < groups[first]['top'] - y < 70:
                                found.append((y,(min(box[0] for box in boxes)-(25 if node.tag=='per-minute' else 4),page.get_height()-max(box[3] for box in boxes)-5,max(box[2] for box in boxes)+4,page.get_height()-min(box[1] for box in boxes)+4)))
                        item = search.get_next()
                    search.close()
                    if found:
                        y, rectangle = max(found,key=lambda item:item[0]); top = min(top,y-5); keep.append(rectangle)
            row_tops.append(top); row_defaults.append(default_top); row_headers.append(keep)
        for row, blocks in enumerate(page_systems):
            first, last = row * staves, (row + 1) * staves - 1
            try:
                bounds = printed_bar_boundaries(page, groups[first], len(blocks))
            except ValueError as e:
                raise ValueError(f'{pid} page {page_number+1}, measures {blocks[0][0]}-{blocks[-1][1]}: {e}') from e
            top = row_tops[row]
            bottom = min((groups[last]['bottom'] + groups[last + 1]['top']) / 2, row_tops[row+1]-2) if row+1 < len(page_systems) else groups[last]['bottom'] + 25
            a, b = round(max(0, bounds[0] - 18) * scale), round(top * scale)
            c, d = round(min(page.get_width(), bounds[-1] + 3) * scale), round(bottom * scale)
            crop = image.crop((a, b, c, d))
            # Extra header room can otherwise include low notes from the preceding system.
            # Preserve this system's title/tempo rectangles and leave other added space white.
            if row_tops[row] < row_defaults[row]:
                ImageDraw.Draw(crop).rectangle((0,0,c-a,round(row_defaults[row]*scale)-b),fill='white')
                for left, top, right, bottom in row_headers[row]:
                    x0,y0=max(a,round(left*scale)),max(b,round(top*scale));x1,y1=min(c,round(right*scale)),min(d,round(bottom*scale))
                    if x1>x0 and y1>y0:
                        label=image.crop((x0,y0,x1,y1));crop.paste(label,(x0-a,y0-b));label.close()
            crop.thumbnail((2100, 1700))
            file = f'charts/{pid}/{page_number + 1:02}-{row}.jpg'; (assets / file).parent.mkdir(exist_ok=True); crop.save(assets / file, quality=95)
            boxes = []
            for j, (start, end) in enumerate(blocks):
                left = max(0, (bounds[j] * scale - a) / (c - a)); width = (bounds[j + 1] - bounds[j]) * scale / (c - a)
                for bar in range(start, end + 1):
                    box = {'bar': bar, 'left': left, 'width': width}
                    if end > start:
                        box['restSpan'] = {'start': start, 'end': end}
                    boxes.append(box)
            result.append({'id': f'{pid}-{page_number + 1}-{row}', 'start': blocks[0][0], 'end': blocks[-1][1], 'image': 'assets/' + file, 'width': crop.width, 'height': crop.height, 'measures': boxes})
            crop.close()
        textpage.close(); image.close(); bitmap.close(); page.close()
    document.close(); return result


def prepare(exports, destination, ident=None, excluded=('guitar', 'drums'), omitted=()):
    xml_files = sorted((exports / 'MusicXML').glob('*.musicxml'))
    roots = {p: ET.parse(p).getroot() for p in xml_files}
    full = max(roots, key=lambda p: len(roots[p].findall('part'))); root = roots[full]
    if root.findall('.//barline/repeat'):
        raise ValueError('This preparation workflow requires a linear score without repeat barlines')
    fingerprint = hashlib.sha256()
    for file in sorted(p for p in exports.rglob('*') if p.is_file()):
        fingerprint.update(str(file.relative_to(exports)).encode()); fingerprint.update(file.read_bytes())
    digest = fingerprint.hexdigest()
    source_title = root.findtext('work/work-title') or root.findtext('movement-title') or full.stem
    prefix = 'go-tell' if source_title == 'Go Tell It on the Mountain' else slug(source_title)[:45]
    ident = ident or prefix + '-corrected-' + digest[:10]
    if not re.fullmatch(r'[a-z0-9][a-z0-9-]{0,79}',ident):
        raise ValueError('Choose a lowercase arrangement ID containing only letters, numbers and hyphens')
    final_target = destination / ident
    if final_target.exists():
        raise FileExistsError(f'{final_target} already exists. Keep versions immutable; use a new ID for new exports.')
    target = destination / ('.preparing-' + ident + '-' + uuid.uuid4().hex[:8])
    title = source_title
    arranger = next((c.text for c in root.findall('identification/creator') if c.get('type') == 'arranger' and c.text), 'Not specified')
    measures = root.find('part').findall('measure'); count = len(measures)
    if [m.get('number') for m in measures] != [str(i) for i in range(1, count + 1)]:
        raise ValueError('Sequential measure numbers starting at 1 are required')
    at, end_quarters, tempo_events = read_midi_timing(exports / 'Midi' / (full.stem + '.mid'))
    quarter = Fraction(); starts = []; beats = 4; denominator = 4; sections = []
    pages = []; current = []; page_index = 0
    for i, measure in enumerate(measures):
        time = measure.find('attributes/time')
        if time is not None:
            beats = sum(int(n) for n in time.findtext('beats').split('+')); denominator = int(time.findtext('beat-type'))
        starts.append(at(quarter)); quarter += Fraction(beats * 4, denominator)
        printed = measure.find('print')
        if printed is not None and (printed.get('new-system') == 'yes' or printed.get('new-page') == 'yes') and current:
            pages.append((page_index,current)); current = []
            if printed.get('new-page') == 'yes': page_index += 1
        width = float(measure.get('width', '0'))
        if width <= 0:
            raise ValueError('Expand multi-measure rests in the conductor score before exporting')
        current.append((i + 1, width))
        for text in measure.findall('.//rehearsal'):
            if text.text:
                sections.append({'id': f'section-{i + 1}', 'title': text.text[:120], 'start': i + 1, 'end': count, 'speed': 1, 'part': 'score'})
    pages.append((page_index,current))
    if abs(float(quarter) - end_quarters) > .01:
        raise ValueError('MIDI length and notated meter do not match; do not guess an audio timing map')
    by_bar = {}
    for section in sections:
        if section['start'] in by_bar:
            old = by_bar[section['start']]
            if section['title'] not in old['title']:
                old['title'] = (old['title'] + ' / ' + section['title'])[:120]
        else:
            by_bar[section['start']] = section
    sections = sorted(by_bar.values(), key=lambda section: section['start'])
    for a, b in zip(sections, sections[1:]):
        a['end'] = b['start'] - 1
    definitions = root.findall('part-list/score-part'); part_info = []; staff = 0; visible_staff_parts = []
    for definition, part in zip(definitions, root.findall('part')):
        name = definition.findtext('part-name'); part_id = slug(name)
        staves = int(part.findtext('measure/attributes/staves', '1'))
        visible = part.find('measure/attributes/staff-details')
        if visible is None or visible.get('print-object') != 'no': visible_staff_parts.extend([part_id]*staves)
        family = 'Saxophones' if 'Saxophone' in name else 'Trumpets' if 'Trumpet' in name else 'Trombones' if 'Trombone' in name else 'Rhythm section' if name in ('Guitar','Piano','Bass','Drums') else 'Woodwinds' if name in ('Flute','Clarinet','Oboe','Bassoon') else 'Other instruments'
        matches = [p for p, r in roots.items() if len(r.findall('part')) == 1 and r.findtext('part-list/score-part/part-name') == name]
        if not matches and name.endswith(' 1'):
            # MuseScore exports a sole player of a numbered section (e.g. Tenor Saxophone 1) as the unnumbered name.
            matches = [p for p, r in roots.items() if len(r.findall('part')) == 1 and r.findtext('part-list/score-part/part-name') == name[:-2]]
        if not matches or part_id in omitted:
            # Only individually exported parts belong to this performance lineup.
            continue
        if len(matches) != 1:
            raise ValueError(f'Expected exactly one exported part for {name}')
        part_info.append({'id': part_id, 'name': name, 'family': family, 'firstStaff': staff, 'staves': staves, 'file': matches[0], 'reviewStatus': 'unreviewed' if part_id in excluded else 'corrected', 'performanceEnabled': part_id not in excluded, 'systems': []}); staff += staves
    excluded = [part_id for part_id in excluded if any(p['id']==part_id for p in part_info)]
    # Build only after every source/identity/timing check above succeeds.
    active_ids = {p['id'] for p in part_info}
    staff = len(visible_staff_parts)
    assets = target / 'assets'; assets.mkdir(parents=True)
    for name in ['parts', 'charts', 'audio', 'source']:
        (assets / name).mkdir()
    # The full export can contain hidden/retired instruments. Use only explicit solo tracks for mixes.
    shutil.copy2(exports / 'PDF' / (full.stem + '.pdf'), assets / 'conductor.pdf')
    import copy
    active_xml = copy.deepcopy(root)
    part_ids = {d.get('id') for d in active_xml.findall('part-list/score-part') if slug(d.findtext('part-name')) in active_ids}
    for d in list(active_xml.find('part-list')):
        if d.tag == 'score-part' and d.get('id') not in part_ids: active_xml.find('part-list').remove(d)
    for part in list(active_xml.findall('part')):
        if part.get('id') not in part_ids: active_xml.remove(part)
    ET.indent(active_xml); ET.ElementTree(active_xml).write(assets / 'source' / 'score.musicxml',encoding='utf-8',xml_declaration=True)
    selected_midi(exports / 'Midi' / (full.stem + '.mid'), [(p['name'],exports/'Midi'/(p['file'].stem+'.mid')) for p in part_info], assets/'source'/'score.mid')
    tracks = []
    for part in part_info:
        stem = part['file'].stem; pid = part['id']
        shutil.copy2(exports / 'PDF' / (stem + '.pdf'), assets / 'parts' / (pid + '.pdf'))
        shutil.copy2(exports / 'MP3' / (stem + '.mp3'), assets / 'audio' / (pid + '.mp3'))
        shutil.copy2(part['file'], assets / 'source' / (pid + '.musicxml'))
        shutil.copy2(exports / 'Midi' / (stem + '.mid'), assets / 'source' / (pid + '.mid'))
        tracks.append({'partId': pid, 'url': f'assets/audio/{pid}.mp3'})
    doc = pdfium.PdfDocument(str(exports / 'PDF' / (full.stem + '.pdf')))
    if len(doc) != page_index + 1:
        raise ValueError('PDF and MusicXML page breaks differ')
    conductor = []; geometry = []; printable_pages = []
    for page_index in range(len(doc)):
        page = doc[page_index]; page_systems = [content for index,content in pages if index == page_index]
        groups = staff_lines(page,staff*len(page_systems)); scale = 3
        bitmap=page.render(scale=scale);image=bitmap.to_pil().convert('RGB')
        removals = []
        for row in range(len(page_systems)):
            for offset,pid in enumerate(visible_staff_parts):
                if pid in active_ids: continue
                index=row*staff+offset
                before=groups[index-1]['bottom'] if index else max(0,groups[index]['top']-30)
                after=groups[index+1]['top'] if index+1<len(groups) else groups[index]['bottom']+25
                removals.append((round((before+groups[index]['top'])/2*scale),round((groups[index]['bottom']+after)/2*scale)))
        def omit_rows(original, origin_y):
            result=Image.new('RGB',original.size,'white');cursor=0;placed=0
            for y0,y1 in sorted(removals):
                a=max(0,y0-origin_y);b=min(original.height,y1-origin_y)
                if b<=a:continue
                if a>cursor:
                    strip=original.crop((0,cursor,original.width,a));result.paste(strip,(0,placed));placed+=a-cursor;strip.close()
                cursor=max(cursor,b)
            if cursor<original.height:
                strip=original.crop((0,cursor,original.width,original.height));result.paste(strip,(0,placed));placed+=original.height-cursor;strip.close()
            return result,placed
        print_image,_=omit_rows(image,0);printable_pages.append(print_image)
        for row,content in enumerate(page_systems):
            first=row*staff;last=(row+1)*staff-1
            boundaries=printed_bar_boundaries(page,groups[first],len(content))
            top=(groups[first-1]['bottom']+groups[first]['top'])/2 if first else 0
            bottom=(groups[last]['bottom']+groups[last+1]['top'])/2 if last+1<len(groups) else min(page.get_height(),groups[last]['bottom']+25)
            a,b=0,round(top*scale)
            c,d=round(min(page.get_width(),boundaries[-1]+5)*scale),round(bottom*scale)
            original_crop=image.crop((a,b,c,d));filtered_crop,used=omit_rows(original_crop,b);crop=filtered_crop.crop((0,0,filtered_crop.width,used));original_crop.close();filtered_crop.close();crop.thumbnail((2160,3400));file=f'charts/score-{page_index+1:02}-{row}.jpg';crop.save(assets/file,quality=94)
            conductor.append({'id':f'score-{page_index+1}-{row}','start':content[0][0],'end':content[-1][0],'image':'assets/'+file,'width':crop.width,'height':crop.height,'measures':[{'bar':bar,'left':max(0,(boundaries[j]*scale-a)/(c-a)),'width':(boundaries[j+1]-boundaries[j])*scale/(c-a)} for j,(bar,_) in enumerate(content)]})
            crop.close()
        image.close();bitmap.close();page.close()
    doc.close()
    printable_pages[0].save(assets/'conductor.pdf',save_all=True,append_images=printable_pages[1:],resolution=216)
    for page_image in printable_pages:page_image.close()
    for part in part_info:
        part['systems'] = part_charts(part['file'], exports / 'PDF' / (part['file'].stem + '.pdf'), assets, part['id'])
        geometry.append({'part':part['id'],'systems':len(part['systems']),'measures':sum(len(s['measures']) for s in part['systems']),'restSpans':[m['restSpan'] for s in part['systems'] for m in s['measures'] if m.get('restSpan') and m['bar']==m['restSpan']['start']]})
    parts = [{'id': 'score', 'name': 'Conductor score', 'family': 'Director', 'pdf': 'assets/conductor.pdf', 'systems': conductor}]
    for part in part_info:
        parts.append({k: v for k, v in part.items() if k not in ('firstStaff', 'staves', 'file')} | {'pdf': f'assets/parts/{part["id"]}.pdf'})
    duration = mp3_duration(exports / 'MP3' / (full.stem + '.mp3'))
    song = {'id': ident, 'title': title, 'arranger': arranger, 'measures': count, 'duration': round(duration, 6), 'musicEnd': round(at(quarter), 6), 'revision': 0, 'timingNotice': 'Measure starts are calculated from the corrected MuseScore MIDI, including fermatas. Check alignment against the exported MP3 before marking starts verified. Original-video timings are separate.', 'timings': [{'bar': i + 1, 'seconds': round(t, 6), 'verified': False} for i, t in enumerate(starts)], 'parts': parts, 'sections': sections, 'notes': [], 'edition': {'kind': 'musescore', 'sourceHash': digest, 'label': 'Latest MuseScore arrangement', 'musicxml': 'assets/source/score.musicxml', 'midi': 'assets/source/score.mid'}, 'practiceAudio': {'tracks': tracks, 'excludedParts': list(excluded)}}
    (target / 'song.json').write_text(json.dumps(song, indent=2), encoding='utf-8')
    (target / 'preparation-report.json').write_text(json.dumps({'source': str(exports), 'sourceHash': digest, 'conductorSystems': len(pages), 'geometry': geometry, 'tempoEvents': tempo_events, 'excludedUnreviewedParts': list(excluded), 'omittedParts':list(omitted), 'activeInstruments':[p['name'] for p in part_info], 'timingAudioVerified': False, 'chartMethod': 'Linked-part PDF systems and actual vector barlines matched to MusicXML, including explicit logical-measure spans for printed multi-measure rests.'}, indent=2), encoding='utf-8')
    target.rename(final_target)
    return final_target


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--exports', type=Path, required=True)
    parser.add_argument('--output', type=Path, default=Path(__file__).resolve().parents[1] / 'seed' / 'library')
    parser.add_argument('--id')
    parser.add_argument('--omit', nargs='*', default=[])
    parser.add_argument('--exclude', nargs='*', default=['guitar', 'drums'])
    args = parser.parse_args()
    print(prepare(args.exports.resolve(), args.output.resolve(), args.id, args.exclude, args.omit))
