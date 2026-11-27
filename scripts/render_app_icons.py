"""Render the application's small SVG brand mark into legacy/iOS icon formats."""
from pathlib import Path
from io import BytesIO
import re
import xml.etree.ElementTree as ET
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor
from PIL import Image
import pypdfium2 as pdfium

folder = Path(__file__).resolve().parents[1] / 'client' / 'public'
root = ET.parse(folder / 'favicon.svg').getroot()
ns = {'s': 'http://www.w3.org/2000/svg'}
rect = root.find('s:rect', ns); curve = root.find('s:path', ns); dots = root.find('s:g', ns)
stream = BytesIO(); drawing = canvas.Canvas(stream, pagesize=(64, 64))
drawing.translate(0, 64); drawing.scale(1, -1)
drawing.setFillColor(HexColor(rect.get('fill'))); drawing.roundRect(0, 0, 64, 64, float(rect.get('rx')), fill=1, stroke=0)
path = drawing.beginPath(); tokens = re.findall(r'[MC]|-?\d+(?:\.\d+)?', curve.get('d')); position = 0
while position < len(tokens):
    command = tokens[position]; position += 1
    count = 2 if command == 'M' else 6
    numbers = [float(v) for v in tokens[position:position + count]]; position += count
    if command == 'M': path.moveTo(*numbers)
    else: path.curveTo(*numbers)
drawing.setStrokeColor(HexColor(curve.get('stroke'))); drawing.setLineWidth(float(curve.get('stroke-width'))); drawing.setLineCap(1)
drawing.drawPath(path, stroke=1, fill=0)
drawing.setFillColor(HexColor(dots.get('fill')))
for dot in dots:
    drawing.circle(float(dot.get('cx')), float(dot.get('cy')), float(dot.get('r')), fill=1, stroke=0)
drawing.showPage(); drawing.save()
document = pdfium.PdfDocument(stream.getvalue()); page = document[0]
bitmap = page.render(scale=8, fill_color=(0, 0, 0, 0)); image = bitmap.to_pil().convert('RGBA')
image.save(folder / 'favicon-512.png')
image.resize((32, 32), Image.Resampling.LANCZOS).save(folder / 'favicon-32.png')
image.save(folder / 'favicon.ico', sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
touch = Image.new('RGB', (180, 180), rect.get('fill')); small = image.resize((180, 180), Image.Resampling.LANCZOS); touch.paste(small, mask=small.getchannel('A')); touch.save(folder / 'apple-touch-icon.png')
image.close(); bitmap.close(); page.close(); document.close()
print('Rendered SVG, PNG, ICO and iPad/iPhone home-screen icons in', folder)
