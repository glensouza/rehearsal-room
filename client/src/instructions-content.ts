export type GuideItem = { label: string; text: string; target?: string };
export type GuideSection = { id: string; title: string; audience: 'all' | 'player' | 'director'; intro: string; shot?: string; items: GuideItem[] };
const item = (label: string, text: string, target?: string): GuideItem => ({ label, text, target });
export const playerUrl = 'https://rehearsal-room.coronasda.church/';
export const guideSections: GuideSection[] = [
  { id:'getting-started', title:'Choose your song and part', audience:'all', shot:'overview', intro:'Open the player site on your phone, tablet or computer. Player features are available without a director password.', items:[
    item('Player / Director / Instructions','Player opens your practice chart. Director opens the score and editing tools; saving and band cues require unlocking. Instructions opens this guide and pauses practice playback. Return to your previous screen without losing timing edits.','views'),
    item('Song library','Choose the arrangement you want to rehearse. Each song has its own charts, timing map, notes and practice sections.','song'),
    item('Refresh library','Reload the song list after the director adds an arrangement. This does not save unsaved timing edits.','refresh'),
    item('Your chart','Select your exact instrument and number. Trumpet 1 and Trumpet 2 have different parts. Selecting a chart alone does not switch the audio mix.','part'),
    item('Chart / Live performance / Rehearsal notes','Chart follows a recording for practice. Live performance follows manual director cues. Rehearsal notes shows the director’s instructions for everyone or your selected part.','workspace'),
    item('PDF','Open the selected chart’s PDF in another tab. Use your browser’s download or print command to keep a backup.','pdf'),
    item('Share practice','Create a link containing the song, chart, measure range, speed and loop setting. Open it on another device with access to the site. The audio mix is chosen separately. Copy the displayed Practice link, then tap Done to close the dialog.','share'),
  ]},
  { id:'reading-chart', title:'Read and follow your chart', audience:'player', shot:'chart', intro:'Use a comfortable reading size and keep your eyes on the printed music. The playback highlight uses this song’s saved timing map.', items:[
    item('Full chart / Measure view','Toggle between complete chart systems and a focused measure or printed multi-measure rest. The button names the current view.','focus'),
    item('Following / Follow playback','When Following is on, the playing measure stays in view. Turn it off to browse freely; turn it back on to return to playback.','follow'),
    item('Zoom','Choose 75%, 100%, 125%, 150% or 200% to change notation size. You can scroll the chart area when the music is wider or taller than the available space.','zoom'),
    item('Tap a measure','In Chart, tapping notation seeks the recording to that measure’s saved start time. During timing editing, tapping the preview selects a measure to mark instead.','measure'),
    item('Multi-measure rests','One printed rest block can represent several score bars. Its “Rest 2 of 4” counter identifies your place; the notation stays together. Continued systems inherit the preceding clef and key.'),
    item('Estimated / Verified','These labels describe the saved audio timing starts. An estimated map may need checking around holds or tempo changes. Tell the director which bar is early or late; checking a box does not correct its timestamp.'),
  ]},
  { id:'listening', title:'Choose what you hear', audience:'player', shot:'mixes', intro:'Choose your instrument under Your chart first. These tracks are MuseScore practice renders of the enabled instruments.', items:[
    item('Performance band','Hear all enabled performance instruments together. The active ready selection is green.','band'),
    item('Solo my instrument','Hear only the selected instrument. Use this to learn notes, rhythms and entrances. Choosing a different chart leaves the current audio unchanged until you select its mix.','solo'),
    item('Band without my instrument','Hear accompaniment with your selected instrument left out. Supply your own part as you play.','minus'),
    item('Section buttons','Hear the named instrument family together. A section mix includes its enabled tracks. The active section highlights when its audio is selected. Unreviewed parts stay out of default ensemble mixes; their available solos can still be selected under Recording format.','sections'),
    item('Preparing / Ready','A new ensemble mix can take a moment. A pending choice has a preparation indicator; green identifies the currently selected ready audio. When the new mix is ready, press Play.','status'),
    item('Download this mix','Save the selected ready mix to your device. The downloaded file contains that audio; loop ranges and playback speed are app settings.','download'),
  ]},
  { id:'playback', title:'Playback and recording controls', audience:'player', shot:'transport', intro:'The playback bar stays at the bottom while you read the chart. It is hidden in Live performance and while reading Instructions.', items:[
    item('Current measure','Shows the recording’s mapped measure and its saved verification status.','current'),
    item('Previous measure / Next measure','Move playback to the preceding or following bar using the saved starts.','previous-next'),
    item('Play / Pause / Cancel count-in','Start or pause the chosen recording. If a count-in is running, this button cancels it. On a keyboard, Space plays or pauses when you are outside a form.','play'),
    item('Loop icon','Toggle the range selected under Work on a passage. The button shows whether the loop is enabled. Keyboard L also toggles it outside forms.','loop'),
    item('Recording position','Drag the time slider to seek anywhere in the recording. The time display shows elapsed and total recording time.','position'),
    item('Volume / speed display','Adjust the app volume; device volume still applies. The speed display shows the current practice rate. Left and right arrow keys move one measure outside forms.','volume-speed'),
    item('Recording format','In the recording card, choose an available full recording, practice mix or separate instrument track. A source change keeps your position where possible and waits for you to press Play. Download MP3/MP4 links appear when those formats exist.'),
  ]},
  { id:'passages', title:'Loop, slow down and save a passage', audience:'player', shot:'passage', intro:'Practice a few measures at a time. Start with Solo, then switch to Band without my instrument when the passage is comfortable.', items:[
    item('From measure / Through measure','Enter the first and last bars of the passage. Both are included in the loop.','range'),
    item('Go to measure','Seek to the first bar of your range. Press Play to begin.','go'),
    item('Loop on / Loop off','Repeat the passage between its mapped boundaries. Turn Loop off to continue through the song.','loop'),
    item('Practice speed','Use the slider from 50% to 125%. Pitch is preserved. The 50%, 75% and Original buttons are quick choices; Original means 100%.','speed'),
    item('Count-in','Choose Off, One bar or Two bars before pressing Play. The count uses the mapped local tempo; irregular meters and fermatas may need your own count.','count'),
    item('Keep this passage / Save on this device','Name your exercise, then save its chart, range and speed in this browser’s Practice sections. This personal bookmark does not automatically sync to another device.','save'),
    item('Practice sections / remove ×','Tap a section to apply its chart, range and speed with looping enabled. The remove button deletes a personal bookmark from this browser. Director-published sections are shared; personal ones are marked “personal”.'),
  ]},
  { id:'notes', title:'Read and publish rehearsal notes', audience:'all', shot:'notes', intro:'Select Your chart before opening Rehearsal notes to see instructions intended for your instrument as well as notes for everyone.', items:[
    item('Measure button on a note','Tap the measure number to return to Chart and seek to that point. Read the audience label to see who the instruction is for.','jump'),
    item('Note text / audience (director)','With Director unlocked, choose a measure, write the instruction, then select Everyone or a specific part.','compose'),
    item('Publish note (director)','Save the instruction on the server. Players see it when they load the song again; refresh a player’s page if a new note is not visible.','publish'),
    item('Remove (director)','Remove the selected saved instruction for the band. This affects the shared note, not just your own screen.','remove'),
  ]},
  { id:'live-players', title:'Live performance: personal or shared iPad', audience:'player', shot:'live-player', intro:'The director advances the band’s measure manually. Start/Hold describes the session; it does not count beats or listen to your playing.', items:[
    item('Connected / band measure / Hold','Check the connection and large shared measure number before starting. If disconnected, the last chart remains visible while the app reconnects. Verify your place when it returns.','connection'),
    item('Your instrument','Choose the part on this stand. Each device makes its own selection without changing anyone else’s chart.','part'),
    item('Add second instrument / Remove second instrument','Add a different part when two musicians share one iPad, or return to a single chart. The device remembers its choices.','second'),
    item('Stand view / Exit stand view','Expand the notation for playing. Exit stand view to return to the regular navigation and Instructions tab.','stand'),
    item('Previous / Current / Next notation','The current printed block is highlighted. Previous and next blocks remain visible; wider displays add another ahead. Each instrument counts through its own condensed rests independently.','notation'),
    item('Browse previous / Browse next','Look around locally without moving the band. Browsing pauses following on your device.','browse'),
    item('Following band / Rejoin measure','Following band means your stand follows director cues. After browsing, tap Rejoin measure to return to the shared position.','rejoin'),
    item('Browse measure / Go','Enter a score measure and Go to inspect it locally. Rejoin when you are ready to follow again.','jump'),
    item('Share stand link','Copy a link containing the current song and this stand’s instrument choices. Open it on a device that can reach the player site.','share'),
  ]},
  { id:'director-live', title:'Director: cue the whole band', audience:'director', shot:'live-director', intro:'Choose Director, unlock editing and open Live performance. Following player stands receive the shared measure; players who are browsing must Rejoin.', items:[
    item('Previous / Next measure','Send one shared cue backward or forward. Next measure advances every connected following stand.','next'),
    item('Cue measure / Go','Enter the exact score bar and Go to cue a restart or larger jump. Check the displayed band measure before counting the group in.','jump'),
    item('Start session / Hold session','Set the session’s live/hold indicator. Measures still advance only when the director sends a cue.','session'),
    item('Cue this song for band','Appears when the selected song differs from the live session. Switch following player stands to the selected arrangement, then check their charts before starting.'),
    item('Keyboard cues','Right Arrow, Page Down or N advances; Left Arrow or Page Up goes back. Shortcuts are inactive in form controls and while reading Instructions.'),
  ]},
  { id:'director-timing', title:'Director: mark audio timing with the chart', audience:'director', shot:'timing', intro:'Timing starts belong to one arrangement and recording timeline. Keep original-video starts separate from newer MuseScore audio, even if both have the same measure count.', items:[
    item('Unlock director editing','Enter the director password in the unlock panel. Selecting Director alone does not unlock saves. Password changes and server restarts require unlocking again.'),
    item('Timing editor / Review timing','Open the chart-assisted timing editor. Playback and loops continue to use the saved map until you save your changes.'),
    item('Pinned chart / Follow recording','The preview normally stays on the bar you are marking. Tap a measure to select it without seeking audio. Follow recording switches the preview to the saved playback map.','follow'),
    item('Full system / Measure view; Previous / Next','Choose preview detail and move the marking target without moving the recording.','preview'),
    item('Mark measure','Set the next bar to mark. Check it before the downbeat.','target'),
    item('Mark / M','Play the audio and press the fixed Mark button, or M, on the audible downbeat. The app records the playhead time and marks that draft bar verified.','mark'),
    item('Advance after marking','Move the target to the next score bar after each mark. Disable this to correct the same bar repeatedly.','advance'),
    item('Save timing map','Commit the draft timestamps and verification flags to the server for everyone. Wait for “Saved for the band.” Unsaved changes do not update player playback.','save'),
  ]},
  { id:'timing-details', title:'Director: review, recover and export timings', audience:'director', shot:'timing-table', intro:'Timestamps must increase through the recording. Listen around tempo changes and holds; interpolation alone does not verify intermediate bars.', items:[
    item('Measure number / start time','Select a table row to preview its bar. Edit its start using m:ss.sss or seconds; editing a time clears that draft verification flag.','time'),
    item('Verified checkbox','Check only after confirming the downbeat against this recording. Save the map to publish the flag.','verified'),
    item('Listen button','Seek to the row’s entered time so you can check it against the audio and chart.','listen'),
    item('Interpolate between verified bars','Fill draft times between verified anchors. Intermediate bars remain estimated and still need checking.','interpolate'),
    item('Download draft backup','Save unsaved timing edits to a local JSON file before refreshing, resolving conflicts or changing editions.','backup'),
    item('Restore draft / Download draft / Discard recovered draft','After a refresh, a recovery dialog may offer the per-tab draft. Restore is disabled if the saved revision changed. Download it before reconciling; discard only when you no longer need it.'),
    item('Unlock to finish saving / Keep draft, unlock later','If your session expires, the pending save is retained. Unlock to retry, download a backup, or keep editing locally and unlock later. A revision conflict keeps your draft but requires reviewing newer saved changes.'),
    item('Download bar timestamps / Export timing map and notes','The utility links export this song’s saved CSV or JSON. They do not include audio, PDFs or unsaved editor changes. A full deployment backup also needs the persistent Docker data volume, prepared arrangement files and server configuration.'),
  ]},
  { id:'director-library', title:'Director: library, sections and source files', audience:'director', shot:'library', intro:'Each prepared arrangement has its own identity and saved work. Keep the editable MuseScore master and export the intended performance parts together.', items:[
    item('Add an arrangement','Open the director’s import panel after unlocking. Choose a prepared arrangement folder containing song.json and its assets folder. Raw PDFs, MusicXML or a MuseScore project alone are not a prepared import.','import'),
    item('Arrangement folder / import progress','Select the prepared folder and wait for completion before choosing the new song. A published arrangement ID cannot be overwritten; a new edition uses a new ID.','folder'),
    item('Publish to band','In Work on a passage, name the exercise and publish it as a shared Practice section. Save on this device creates a personal bookmark instead.'),
    item('MusicXML / MIDI','The edition banner downloads the prepared editable notation or MIDI when available. Make notation changes in your master, re-export and prepare a new edition. Its audio timing may need a new check.'),
    item('Prepare MP4 and MP3','For an imported video recording, an unlocked director can request conversion when offered in the recording card. MuseScore instrument exports already provide practice audio.'),
    item('Lock director editing','The utility button ends this browser’s editing session. Other players keep their own charts and selected instruments.'),
  ]},
  { id:'saving-and-help', title:'What is saved, and quick fixes', audience:'all', intro:'The app stores shared band data on the server and personal preferences in your browser. Keep a printable part available for rehearsal.', items:[
    item('Shared server data','Saved timing maps, director notes, published sections, imported songs, live cues and generated mixes use persistent server storage. An image rebuild retains the Docker data volume.'),
    item('This browser and device','Personal passages and instrument choices stay in browser storage. Private browsing or clearing site data may remove them. Share a practice or stand link when moving to another device.'),
    item('Unsaved timing work','A per-tab recovery copy helps with refreshes, but permanently closing the tab is not guaranteed to retain it. Save to the server or download a draft backup for durable storage.'),
    item('No audio or a disabled Play button','Choose an instrument mix and wait until ready, then tap Play. Check app volume, device volume and its audio output. Your browser may require that tap before sound can start.'),
    item('Highlight or loop starts too early or late','Report the song, recording and measure to the director. A different recording needs a matching timing map. Reading Instructions or checking “Verified” does not change alignment.'),
    item('Live chart is not advancing','Check Connected, the correct song and Following band. Tap Rejoin after browsing. The director must send Next measure; Hold/Start does not advance automatically.'),
    item('Rehearsal on an iPad','Charge the device, choose landscape when helpful, keep the display awake for the piece, check your stand selection and keep a PDF or printed backup. Internet access is needed for the hosted app; an offline app mode is not guaranteed.'),
  ]},
];
export type GuideVideo = { title: string; description: string; section: string; src?: string; poster?: string };
export const guideVideos: GuideVideo[] = [
  {
    "title": "Getting started",
    "description": "Choose a song and the right instrument.",
    "section": "getting-started"
  },
  {
    "title": "Listen to your part",
    "description": "Solo, full band, accompaniment and sections.",
    "section": "listening"
  },
  {
    "title": "Practice a passage",
    "description": "Loop a few bars, slow down and add a count-in.",
    "section": "passages"
  },
  {
    "title": "Save, share and prepare",
    "description": "Bookmarks, notes, printable parts and links.",
    "section": "notes"
  },
  {
    "title": "Live performance",
    "description": "One or two instruments per iPad; browse and rejoin.",
    "section": "live-players"
  },
  {
    "title": "Your practice routine",
    "description": "Listen, isolate, loop and play with accompaniment.",
    "section": "saving-and-help"
  },
  {
    "title": "Director: live cues",
    "description": "Move every following stand to the same measure.",
    "section": "director-live"
  },
  {
    "title": "Director: timing and updates",
    "description": "Mark, save and maintain a prepared arrangement.",
    "section": "director-timing"
  }
];
