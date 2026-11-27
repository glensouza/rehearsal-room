# Corona Collective Rehearsal Room

A mobile-friendly React/TypeScript rehearsal app served by one Docker container, with chart following, live director cues and instrument practice mixes.

Player site: **https://rehearsal-room.coronasda.church/**. The direct LAN deployment currently uses port 8200; player-facing links should use the HTTPS address.

## Instructions and video lessons

**Instructions** is the third top-level view beside Player and Director. Open it directly with `https://rehearsal-room.coronasda.church/?help=1`. It includes a searchable button reference, player/director filters, 11 real interface screenshots with 58 numbered targets, enlarged screenshot dialogs, storage/recovery guidance and eight video slots. Opening help pauses practice playback and suppresses rehearsal keyboard shortcuts while retaining unsaved timing edits. Return to rehearsal restores the current editor or live view.

The video slots are explicitly marked as placeholders and play the two-second Corona Collective bumper. To publish an actual lesson, place its MP4 under `client/public/instructions/` and add `src: '/instructions/your-video.mp4'` to the matching object in `client/src/instructions-content.ts` (`guideVideos`). An optional `poster` sets its thumbnail. A slot with `src` shows as a video walkthrough; slots without it remain labeled coming soon. Rebuild and deploy after changing these files.

Public screenshot assets use an original demonstration exercise, not the church’s private sheet music. The capture tool runs an isolated local server with synthetic audio and its own data directory. It does not connect to or modify the rehearsal installation. To refresh screenshots after an interface change, run from normal Windows PowerShell with Node 24, Edge, Python, Pillow and NumPy:

```powershell
python scripts/prepare_instructions_demo.py --output ..\tmp\instructions-capture\demo
npm.cmd run build
node scripts/capture-instructions.mjs ..\tmp\instructions-capture\demo
npm.cmd run build
node scripts/capture-instructions.mjs ..\tmp\instructions-capture\demo --qa
```

The final check scrolls through lazy-loaded images, checks enlarged screenshots, and verifies the guide at a 390px phone width. It writes desktop/mobile review images in the isolated demo directory. The capture helper uses a separate headless Edge profile; `EDGE_PATH` can select another installed Edge executable.

React and TypeScript run in the browser; Node.js serves the API and static files, and FFmpeg creates instrument mixes. Live director cues use Server-Sent Events (SSE). Each iPad selects one or two instruments independently.

## Repository and private files

Source repository: [glensouza/rehearsal-room](https://github.com/glensouza/rehearsal-room).

The repository includes source code, Docker configuration, tests and preparation tools. `.gitignore` excludes `.env`, runtime `data/`, generated builds, dependencies, private arrangement folders under `seed/library/`, and local release archives. Music goes directly to the deployment host over SSH.

**A fresh clone needs the private arrangement files before it can start or run the complete test suite.** Restore `seed/library/<arrangement-id>/song.json` and `assets/` from the existing installation, matching `seed/catalog.json`. See [seed/library/README.md](seed/library/README.md). The existing Downloads installation already contains these files. The repository alone does not include sheet music or recordings.

## Publish and deploy to the Linux server

The helper passes an exact-path `safe.directory` setting to each Git command because the sandbox-created repository may be owned by a different Windows account. It does not modify global Git configuration or trust other directories. Git failures retain their original error output.

The target is `root@10.10.10.177`, using `/opt/rehearsal-room`. The helper checks TCP listeners and Docker-published ports, reuses the existing rehearsal app port on updates, or selects a free port in 8200-8299 for a new installation. The Linux host needs Docker Engine with the Compose plugin, Bash, tar and `ss` (iproute2). Your Windows terminal needs Git, SSH, SCP and tar, GitHub push access, and SSH access to that host. The helper uses your normal GitHub/SSH authentication and may prompt for SSH credentials or host-key verification.

From the existing project folder in a normal PowerShell terminal:

```powershell
cd "C:\Users\EE310.SMCWAN\Downloads\rehearsal-room"
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\publish-and-deploy.ps1
```

The helper pushes committed `main` to GitHub without force, transfers committed source plus ignored music directly to a new release directory, and installs `.env` only when the server does not already have one. It builds the container, waits for health, checks chart/PDF/favicon downloads, and checks the actual generated band MP3. After success, the helper prints the actual **http://10.10.10.177:PORT** URL and records the port in `/opt/rehearsal-room/port`. Do not assume a port is available: 8080 hosts VS Code Server and 8090 hosts Mylar on this machine. Pass `-Port NUMBER` to request a particular port; an occupied port belonging to another service is rejected before changing the server configuration. The `current` symlink records the last release that passed these checks. A failed verification stops the helper; inspect the service logs before retrying. The helper does not automatically roll back a container that has already been replaced.

Save and commit code changes before rerunning. The fixed Compose project name preserves the `rehearsal-room_rehearsal-data` volume between releases. This creates a server installation from the current seed; it does **not** migrate the existing Windows Docker volume or unsaved browser edits. Export saved timing maps and notes before migration, and keep the Windows volume as a backup. Server `.env` is at `/opt/rehearsal-room/.env`; existing credentials are preserved on updates. The helper backs up the server `.env` into the private release directory and sets PORT to the selected available port, so an old local 8080 or 8090 setting cannot collide with another server application. Omitting `-Port` (or setting it to 0) selects automatically.

Startup uses ordinary `docker compose up -d --no-build` and polls Docker's health status for up to 180 seconds, so older Compose versions do not need `--wait` or `--wait-timeout`. Failures show container status and recent logs. A successful build is cached on the server. If startup failed after the image built, upload the updated deployment helpers and resume the latest uploaded release without rebuilding or retransferring music:

```powershell
scp .\scripts\deploy-linux.sh .\scripts\wait-for-container.sh root@10.10.10.177:/opt/rehearsal-room/
ssh root@10.10.10.177 'release=$(find /opt/rehearsal-room/releases -mindepth 1 -maxdepth 1 -type d | sort | tail -n 1); test -n "$release" && bash /opt/rehearsal-room/deploy-linux.sh /opt/rehearsal-room "$release" 0 skip-build'
```

View logs after a successful deployment:

```sh
ssh root@10.10.10.177 'cd /opt/rehearsal-room/current && docker compose --env-file /opt/rehearsal-room/.env logs --tail=100 -f'
```

Restart after editing the server `.env`:

```sh
cd /opt/rehearsal-room/current
docker compose --env-file /opt/rehearsal-room/.env up -d
```

The app uses HTTP on the local network. For access outside that network, put it behind HTTPS and preserve unbuffered SSE connections. Docker publishes the selected host port; its firewall and network must allow your iPads to reach it. Direct `docker compose` commands use `.env` PORT (or 8090 if absent); only the SSH deployment helper automatically selects an available server port.

## Start or update Docker Desktop

Save any open timing edits first. In PowerShell:

```powershell
cd "C:\Users\EE310.SMCWAN\Downloads\rehearsal-room"
$env:PATH="$env:LOCALAPPDATA\Programs\DockerDesktop\resources\bin;$env:PATH"
& "$env:LOCALAPPDATA\Programs\DockerDesktop\resources\cli-plugins\docker-compose.exe" up -d --build
```

New installations use http://localhost:8090; an existing local `.env` with `PORT=8080` continues using http://localhost:8080. Use the port configured in that file and refresh all browser tabs and iPads after the rebuild. Devices on the same network use http://YOUR-SERVER-IP:8090. Docker Desktop must be running with the Linux engine. The assistant cannot access the Docker engine from this session, so run the startup command in your normal Windows terminal.

The existing .env contains the director password and is excluded from Git and release archives. On another computer, restore the private arrangement folders, copy .env.example to .env and set DIRECTOR_PASSWORD before starting. The app appears under rehearsal-room in Docker Desktop. Logs are under Containers > rehearsal-room > Logs.

## Current arrangement and lineup

The application now uses only the November 27 MuseScore export of **Go Tell It on the Mountain**. It has 91 measures and these 10 active instruments:

- Clarinet
- Flute
- Alto Saxophone 1
- Tenor Saxophone 1
- Trumpets 1 and 2
- Trombones 1 and 2
- Piano
- Bass

Alto Saxophone 2 is explicitly omitted even though its files remain in the user's export folder. Bari Sax, Tenor Sax 2, Trumpets 3-4, Trombones 3-4, Guitar and Drums have no active chart or track in this edition. Only the selected instruments are used in band and section mixes. The downloadable conductor PDF, app conductor images, full MusicXML and MIDI were prepared for this lineup. Individual printable PDFs and instrument MP3s come from the latest exports.

The original source folder New is unchanged. The full exported source score still contains additional hidden parts; the app does not expose those as instrument choices or use the full exported MP3, which could include omitted instruments. The band audio is built from the ten selected individual MP3s.

## Replacing the old editions

seed/catalog.json names the current default and retires the original-video edition and the earlier corrected-practice edition. Only the latest Go Tell arrangement is shown. Unrelated songs added to the library remain available.

On startup, saved files belonging to retired editions are moved inside the Docker volume to data/archive/retired-TIMESTAMP-ID/. This includes the legacy data/song.json, original converted media, the old library entry and its mixes, and a saved live session referring to an old edition. They are not loaded or exposed as active library entries. The latest edition starts in Hold at measure 1; its timings are derived from its MIDI and are not marked verified until checked against audio. Restarts preserve edits subsequently saved for this edition.

Earlier bundled seed editions were archived outside the app at Downloads/rehearsal-room-backups/retired-editions-2026-11-27. They are not in the current Docker image or download package. Minimal legacy test fixtures are for regression tests only, not available repertoire.

Do not delete the named Docker volume or use docker compose down -v. It contains your current saved work and the recoverable archive. Rebuilding the image does not delete this volume.

## Practice your part

Choose an instrument under **Your chart**, then open **Chart**. The controls are directly above the notation:

- **Performance band** plays the ten active instruments.
- **Solo my instrument** plays the selected instrument's exported MP3 immediately.
- **Band without my instrument** prepares accompaniment without the selected part.
- **Section buttons** prepare woodwinds, saxophones, trumpets, trombones, or rhythm section mixes. Woodwinds contain Clarinet and Flute; the rhythm section is Piano and Bass.
- **Download this mix** saves the selected ready audio.

A band or section mix is prepared on first use with FFmpeg and cached in that song's media directory in the persistent volume. The interface reports Preparing until it is ready. Press Play to start. Mix jobs run one at a time per song, retain instrument balances, limit peaks with delay compensation, and do not trim leading silence. Playback uses one resulting file so seek, loop and speed stay coordinated. The media server supports byte-range requests.

Set a measure range, enable Loop, adjust speed, and save named passages. Speed changes preserve pitch. Count-in is optional and uses the local timing interval; it does not model irregular meters or fermatas. Selecting a chart alone does not change the audio; choose Solo or another mix explicitly.

The latest MP3s share their MuseScore timeline. Candidate starts are calculated from MIDI tempo events, including fermata-related tempo changes. They need an audible alignment check. Archived original-video timestamps must not be substituted into this map.

## Chart and live performance

Playback Follow keeps the active chart measure visible. Full chart and Measure view are available. Continued measures inherit preceding clefs and keys. Condensed multi-measure rests retain their printed notation and show the logical position, for example Rest 2 of 7. Use the timing table or measure input to choose any individual bar within a rest group.

For a live band, open **Live performance** on every device. A new iPad starts with one **Your instrument** chart. Choose that part, then use **Stand view** for the largest chart area. If two musicians share the iPad, press **Add second instrument** and select the other part. **Remove second instrument** returns to a single chart without changing the band cue. Each iPad remembers its own one- or two-instrument layout across refreshes. Share stand link includes the current local choices; changing or removing a part also updates the live URL so a refresh does not restore a removed second chart. Existing shared-iPad choices remain shared until explicitly removed. The director unlocks and uses fixed **Next measure**, **Previous**, and **Cue measure / Go** controls. Arrow Right, Page Down or N advance when not in a form or focused button; Arrow Left or Page Up go back. Start/Hold indicate the session state and do not count beats automatically.

Live tiles use an explicit SVG clip at their assigned measure or printed rest-block boundaries. Aspect fitting keeps the notation undistorted, and unused space stays blank instead of revealing neighboring measures. This also applies to taller Piano notation in shared and single-instrument stand views. Previous, current and next printed notation blocks remain visible; wider screens add another ahead. A condensed four-bar rest is one stationary block while the global cue counts through all four bars, for example Rest 3 of 4 - m. 7. The next block shows the actual entry after the rest. Each selected instrument maps the shared score measure to its own printed blocks, so one part can stay on a rest while the other scrolls through individual bars. The resting part advances only after the last measure of its rest. Reversed, jumped and reconnected cues use the same global-bar lookup; tile indexes are never shared between instruments. Adjacent cues slide smoothly left or right. Larger jumps and initial joins align directly. Reduced-motion preferences disable the slide. Controls remain fixed. Player browsing is local; Rejoin resumes the shared cue. Live cues use SSE and recover the latest position after reconnects. A reverse proxy must allow unbuffered long-lived connections for /api/performance/events. There is no microphone score recognition or guaranteed offline mode.

For multiple songs, a director selects a song in Song library and presses **Cue this song for band**. Player stands then open it. Old links naming a retired edition fall back to the latest default without carrying over stale loops or removed instrument IDs.

## Timing edits and persistence

Select Director > Timing editor and unlock with DIRECTOR_PASSWORD from .env. Play the audio, choose a measure, and press **Mark** or M at its downbeat. The fixed marking dock stays in place while the chart changes. Advance after marking can move the target automatically. Individual timestamps accept m:ss.sss or seconds. Save timing map commits changes for everyone; verification flags apply only after saving.

A recording-follow option is available while editing; the default preview is pinned to the marking target. Selecting a preview measure does not seek. Saved timings must strictly increase inside the recording. Saves include a revision check, preventing silent overwrites by two directors. Interpolation fills between verified anchors but leaves intermediate bars unverified.

A server restart or an eight-hour session expiry requires unlocking again. The current client retains pending saves and retries after login. Unsaved timing changes also have a per-tab sessionStorage recovery copy. Refresh offers Restore/Download/Discard; a revision mismatch disables automatic restore. Switching songs offers to retain the tab draft. Permanently closing the tab is not guaranteed to preserve sessionStorage. Save to the server or download a backup for durable storage. Export timing map and notes is per-song and does not include its media or PDFs.

Library maps, notes, live position and generated mixes use the rehearsal-data named volume. For a complete recovery backup, keep the volume together with your private prepared `seed/library/` folders and server `.env`. The source repository does not include those private files. Application credentials are not included in share links.

## Future MuseScore updates

Keep the editable master. Export MusicXML/, PDF/, Midi/ and MP3/ folders with matching file stems. Include the full score plus individual linked parts for the performance instruments. Part identities come from MusicXML; filename suffixes are not used to guess names.

The local preparation helper needs Python, pypdfium2 and Pillow. Those are preparation dependencies, not Docker runtime dependencies. For this lineup:

```powershell
python scripts/prepare_musescore_edition.py --exports "C:\Users\EE310.SMCWAN\Downloads\Go Tell It on the Mountain - High Resolution\New" --exclude --omit alto-saxophone-2
```

Only individually exported parts are selected; --omit excludes additional named IDs. --exclude labels retained-but-unreviewed parts for exclusion from default mixes; passing it empty enables all retained parts. New content gets a fingerprinted arrangement ID. A completed ID is never overwritten. To replace the active edition again, update catalog.json with the new default and put the superseded IDs in retiredIds, archive their bundled seed folders, then rebuild. Other library songs remain intact.

The helper supports multiple systems per conductor page, hidden staves identified by MusicXML, linked-part PDF layouts, short final systems, and condensed rests. It matches actual vector staff/barline positions and fails rather than guessing unsupported geometry. It requires a linear score with sequential measures, five-line staves and no repeat barlines. It checks notated length against the full MIDI tempo map. The source exports are never changed. The active conductor PDF is raster-composed from the source at print resolution to omit excluded staves; the selected master MusicXML/MIDI contain only retained parts.

The prepared folder can also be imported through Director > Add an arrangement on an updated server. It needs song.json and assets/. Imports are authenticated and remain hidden until all referenced assets exist. Limits are 1200 files per browser import and 512 MiB per asset. Published/retired IDs cannot be overwritten. The generic song library remains available for future songs; the application is not restricted to one song.

## Development and verification

Node 24.12 or newer is required:

```sh
npm ci
npm test
npm run build
npm start
```

Set DIRECTOR_PASSWORD in the process environment for local editing; DATA_DIR selects the persistent directory, PORT defaults to 3000, FFMPEG_PATH can specify a local encoder, AUTO_CONVERT enables video conversion, and COOKIE_SECURE=true is appropriate behind HTTPS. The Docker image includes FFmpeg and tini and runs as a non-root user. The Vite dev server proxies the API, library assets and media to port 3000.

The favicon is the teal musical-C mark with bass-clef dots. Its SVG is in client/public; scripts/render_app_icons.py regenerates PNG/ICO and Apple touch icons.

Automated verification covers timing validation, persistence/revision conflicts, authentication and recovery, seeking/loops, fixed marking controls, nested follow scrolling, live cue synchronization, smooth movement requests, chart rest spans, mix job/cache behavior, instrument exclusions, library imports, and retirement migration. Some UI/encoder tests use simulated layout/media or a controlled encoder runner. Actual iPad visual/readability/network tests and audible alignment are still required. Direct Docker engine access and a browser host are unavailable to the assistant in this session. A successful source build does not imply the running Docker image has already been replaced.

The live-rest regression checks Trombone 1 and Trumpet 1 through measures 5-13: Trombone stays on its 5-8 rest while Trumpet advances through 5, 6, 7 and 8; at 9 Trombone moves on and Trumpet holds its own 9-12 rest. Tests check stable notation tile identity, no additional scroll requests during a rest, count updates, lookahead to the actual next block, backward/jump/reconnect behavior, and every measure in every active instrument.

## License

The application code is available under the [MIT License](LICENSE), copyright 2026 Glen Souza. This grant does not cover third-party sheet music, arrangements, recordings, church branding or other separately owned assets. Those retain their respective rights and require appropriate permission. See [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt) for bundled runtime dependency notices. The Docker image also includes FFmpeg and its distribution-provided license notices.
