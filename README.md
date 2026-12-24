# UltraStarWebManager

_Version française : [README-fr.md](README-fr.md)_

A web manager for an **UltraStar** karaoke song library — browse, filter, preview and fix
your songs from any browser on your PC or local network.

Node.js + Express 5 on the server, Bootstrap 5 and plain ES modules in the browser (no framework,
no build step).

![UltraStarWebManager: menu, search, filters and the cover grid (artist, title and year on each cover)](img/Accueil.png)

## Features

- **Song grid** with covers: artist, title and year at the top of each cover, round icons for
  videos, warnings (tools icon), duets and instrumental tracks (`#INSTRUMENTAL`, music note), and
  buttons for the details and the playlists.
- **Table view**: the same songs as a list with alternating rows (small cover, artist, title,
  year, icons, actions), sorted by clicking the column headers; the choice is remembered.
- **Fast filters** (in the browser): search by artist/title (accents and
  apostrophe style, `'` or `’`, are ignored), then
  multiple-choice **Artist, Language, Decade, Genre, Edition, Tags** windows with song counts and
  UltraStar category images, plus **Duets**, **Instrumental** (songs with an `#INSTRUMENTAL` track),
  **Difficulty** (Easy / Medium / Hard: thirds of your library by singing difficulty) and
  **Warnings** (by type) filters. Filters are kept in the URL.
- **Audio preview**: 30-second excerpt from `#PREVIEWSTART` (or the medley, or 30% of the song),
  with fade-out, seekable progress bar and remembered volume.
- **Muted video** in sync with the preview, shifted by `#VIDEOGAP` like UltraStar Deluxe.
- **Juke box**: plays a playlist or the songs shown one after the other, as previews or full
  songs, with even volume (ReplayGain); full-screen **party** display (video, song card, lyrics)
  or the player bar to check a playlist by ear.
- **Video check and conversion**: format, codec and resolution in the details window; a warning
  for every video that is not MP4 H.264 or is larger than 1080p, with a one-click conversion
  (write access, needs ffmpeg).
- **Song details** window (write access: a button next to the folder copies its full path to the
  clipboard): information, timing, files present or missing (including the `#VOCALS` and
  `#INSTRUMENTAL` tracks), **ReplayGain** of the
  audio file, statistics, warnings and every other header of the `.txt`, in collapsible sections.
- **File checks**: each song lists its problems (missing headers or files, missing year,
  language or edition (`#EDITION`, used to sort songs in UltraStar Deluxe), missing end line, encoding other than UTF-8 without BOM as required by format 1.1.0,
  garbled characters such as `Ã©` instead of `é`, folder or file names not following `Artist - Title [suffix]`…).
- **Playlists**: the `.upl` files of `PLAYLIST_DIR` become a **Playlists** filter, each one shown
  with a mosaic of its first covers. While a song plays, the **Playlists** button of the bottom bar
  lists them, ticked when they contain the song: tick to add it, untick to remove it (write access);
  the playlist button of each cover does the same. **New playlist** (write access) in the Playlists
  filter asks for its name and file name.
- **MusicBrainz** (write access): look up the exact **artist and title**, the **year, language
  and genre** of a song on
  [MusicBrainz](https://musicbrainz.org/) or [Discogs](https://www.discogs.com/) (year of first
  release, styles and genres; needs a free `DISCOGS_TOKEN`) and keep the values you choose.
- **Create the instrumental** (write access, needs a `MVSEP_TOKEN`): separate the vocals from the
  music with the [MVSEP](https://mvsep.com/) online service, and add the result to the song
  (`[INSTR]` file and `#INSTRUMENTAL`).
- **Editing** (write access): double-click a song's **Artist, Title, Language, Genre, Year,
  Edition, Tags, Creator**, its **timing** (BPM, GAP, VIDEOGAP, preview start, medley start and
  end, START, END) or, for duets, **singer names (P1 / P2)** in the details window to edit it in place,
  picking existing values or creating new ones; dated backup, original encoding kept.
- **Bulk corrections** (write access, ☰ menu › _Bulk corrections_): simulate first, pick the
  files, then apply with a progress bar. Tools: convert every file to UTF-8 without BOM; convert
  videos to MP4 H.264 in batches (10 by default) in the background; **convert the music to MP3**
  (M4A, OGG, FLAC, WAV or WAV renamed `.mp3`; one line per file, a duet's shared music is converted
  once and every `.txt` using it follows; background batch, can be stopped); **upgrade to format 1.1.0**
  (adds `#VERSION:1.1.0` and `#AUDIO` next to `#MP3`, which is kept; renames `#AUTHOR`,
  `#DUETSINGERP1/2`, `#PREVIEW`; removes `#ENCODING`; UTF-8 without BOM; files in relative mode
  are skipped), with the header diff of each file. This tab appears only when the **Format older
  than 1.1** warning is enabled in Preferences › Warnings (off by default). UltraStar World Party
  refuses 1.1.0 files. **Merge instrumental `.txt` files**: an “instru” copy with the same notes
  as the normal `.txt` becomes its `#INSTRUMENTAL` header. Each tool has its help in a **?** bubble.
- **Repair playlists** (write access, bulk corrections › _Playlists_, or the round tools button on
  a playlist tile in the Playlists filter, shown when it has lines matching no song): for each broken line,
  the closest songs are suggested with a similarity score (accents, punctuation, brackets, duet
  marks and join words such as `feat.`, `&`, `et` ignored; the best one is pre-selected from
  85 %). Choose a suggestion or **Another song…** (search in the library) — the line takes the
  song's current name —, **Remove from the playlist**, or **Change nothing**. When the song itself
  is misspelt (`Michael Jones-`), **Fix the song instead** gives it the playlist spelling (backup;
  other playlists follow). One write per playlist, backed up first, refused if it changed since
  the simulation. With `ULTRASTAR_DIR`, the UltraStar Deluxe log (`Error.log`, last session) is
  used too: a broken line it also reported is marked, and a line it refused although the song is
  in the library is listed apart, with a link to that song (the problem is the song: audio file,
  header…); the badge counts them as well.
  UltraStar Deluxe ignores letter case but **not accents or spaces**: a line found only by the
  tool's lenient comparison (`La Boheme` for `La Bohème`, `Ã ` for `à`) is reported **spelt
  differently** and its fix takes the song's spelling (or removes the line when the playlist
  already has the right one). Repairs compare lines exactly, so a correct neighbour line is never
  touched.
- **Playlist editor** (write access, _Edit the playlist_ in the Playlists tab): every line with its
  state as UltraStar Deluxe will see it (found / spelt differently / not found), editable
  (`Artist : Title`, with the library as suggestions), movable and removable; add lines, rename
  the playlist, **Fix the spellings** in one click. _Check the changes_ shows what will change
  (+added, −removed, order, name), then _Save_ rewrites the file (header kept, encoding and line
  endings kept, dated backup, refused if the file changed meanwhile).
  At the bottom of the Playlists tab, a discreet link **creates or updates `all.upl`**, the
  playlist of every song (one line per artist/title, exact spelling, sorted by artist then
  title; header and name kept, backup first), after showing the change count.
- **Preferences** (admin, ☰ menu › _Settings_): the expected **file naming** of each item
  (folder, `.txt`, duet `.txt`, audio, video, cover, background, vocals, instrumental), each one
  with an on/off switch, an editable pattern such as `{artist} - {title} [CO]` and a live example.
- **Rename to the naming rules** (write access): from the naming warning of a song, a window
  lists the folder and every file (current name → suggested name, editable, with conflicts) and
  the changes to each `.txt`, then renames everything at once, with undo.
- **Delete a song** (admin): from the details window, deletes the whole folder or only the
  `.txt`, after showing the files concerned. Everything is moved to `BACKUP_DIR` (folders in
  `BACKUP_DIR/deleted/`): move it back to restore it, or use **Clean up backups** to free the disk
  space.
- **UltraStar Deluxe** (with `ULTRASTAR_DIR`, read-only): times sung and best scores from
  `Ultrastar.db` in the details window and a **Most sung** sort; a **log** button (journal icon)
  lists the warnings and errors of the last UltraStar Deluxe session (`Error.log`), with a link to
  each song concerned, and the scores whose song is no longer found (renamed or removed).
- **Refresh** button to re-read the library and the category images (decades, editions, languages,
  tags) without restarting the server.
- **Invite friends**: a QR code of the server's network address, to scan with a phone camera at a
  karaoke party.
- **Access levels** for sharing on a local network: read (can be public) < write < admin.
- **English and French** interface, mobile-friendly: compact top bar (logo and ☰ menu: About, Bulk corrections, UltraStar Deluxe log, Settings with the language, sign in / out) and a “Filters” button that unfolds the filter chips on
  phones, 44 px touch targets, play button always visible on touch screens.

- **Synchronised lyrics**: every line of the song, the syllable being sung highlighted in time
  with the music, to spot an offset; test an offset of ± 10 / 50 ms, then apply it to `#GAP`
  (write access).

**Roadmap** — next: more editable fields, renaming playlists, then
more bulk correction tools (tags, covers, preview start, video conversion…) with dry-run.

## Requirements

- Windows, macOS or Linux with **Node.js 22.9 or later** (LTS recommended)
- An UltraStar song library (`.txt` + audio/video/cover files)
- Optional: an **UltraStar Deluxe** installation, for its category images (`covers` folder),
  its scores (`Ultrastar.db`, needs Node.js **22.13** or later for the built-in `node:sqlite`)
  and its log (`Error.log`)
- Optional: **ffmpeg** (with `ffprobe`), to convert videos to MP4 H.264

## Quick start

```bash
npm install
copy .env.example .env      # Windows (cp on macOS/Linux), then edit SONG_DIR
npm run dev                 # restarts automatically on every change
```

Open <http://127.0.0.1:3000>. On this PC you have full (admin) access, no key needed.

## Configuration (`.env`)

| Variable              | Description                                                                                                                 |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                | HTTP port (default `3000`)                                                                                                  |
| `HOST`                | `127.0.0.1` = this PC only (default); `0.0.0.0` = local network                                                             |
| `SONG_DIR`            | Root folder of the UltraStar songs (read-only)                                                                              |
| `PLAYLIST_DIR`        | Folder of the `.upl` playlists                                                                                              |
| `ULTRASTAR_DIR`       | Optional: UltraStar Deluxe install folder (read-only): `covers/`, `Ultrastar.db` (scores), `Error.log`, `config.ini`        |
| `CATEGORY_COVERS_DIR` | Deprecated override of `ULTRASTAR_DIR\covers`                                                                               |
| `READ_KEY`            | Key for **read** (browse, listen) — **empty = read is public**                                                              |
| `WRITE_KEY`           | Key for **write** (edit tags, covers, playlists, refresh the library)                                                       |
| `ADMIN_KEY`           | Key for **admin** (write + delete)                                                                                          |
| `ALLOWED_HOSTS`       | Extra host names allowed in the `Host` header, comma-separated                                                              |
| `TRUST_LOCALHOST`     | `true` (default): requests from this PC are admin without a key                                                             |
| `SESSION_DAYS`        | How long a sign-in lasts (default `30`)                                                                                     |
| `BACKUP_DIR`          | Dated backups of edited files (default: `backups/` in the project)                                                          |
| `SETTINGS_FILE`       | Preferences saved from the interface (default: `settings.json` in the project, ignored by git)                              |
| `DISCOGS_TOKEN`       | Optional: personal Discogs token (discogs.com › Settings › Developers), enables the Discogs lookup                          |
| `MVSEP_TOKEN`         | Optional: MVSEP API key (mvsep.com › API), enables _Create the instrumental_                                                |
| `FFMPEG_PATH`         | Full path of `ffmpeg.exe` (`ffprobe.exe` next to it); empty = `ffmpeg` from the `PATH`. Optional: only for video conversion |

Paths may contain spaces and parentheses, no quotes needed, e.g.
`ULTRASTAR_DIR=C:\Program Files (x86)\UltraStar Deluxe`.

When `SONG_DIR` is empty, the tool uses `SongDir1` from UltraStar Deluxe's `config.ini`; when
`PLAYLIST_DIR` is empty, `ULTRASTAR_DIR\playlists`.

## Using the interface

**Top bar** — The ☰ menu on the left gathers **About** (status, access level and version, also
opened by the logo on the right), **Invite friends** (QR code), **Bulk corrections**, the
**UltraStar Deluxe log**, **Clean up backups** (admin) and **Settings** (naming rules, backups,
warnings, language), plus
sign in / out. A red dot on the menu means the server is unreachable or playlists need repairing.
The search field sits in the middle.

![The ☰ menu: About, Bulk corrections, UltraStar Deluxe log, Settings and the language](img/menu.png)

**Filters** — The chips open a window of tiles (tap to select several values). Several values of
the same chip are combined with OR, different chips with AND: _French OR English, AND 1990s_.
The **Artist** window lists the artists alphabetically, with a search box for long lists; spellings
that differ only by case, accents or spaces count as one artist (a duet such as _A & B_ stays a
separate one).
**Duets**, **Instrumental** and **Warnings** are on/off toggles; **Reset** clears everything but
the sort. Next to the sort menu: the **Thumbnails | Table** switch, the **Videos** switch, the
**Juke box** button and the **Refresh** button (write access).
**Sort**: artist, title, year, **Recently added** (creation date of the song folder: a copied
folder is dated from the copy, even if its files keep their old dates) or **Recently modified**
(last change of the `.txt`, including changes made by this tool), or **Most sung** (times sung in
UltraStar Deluxe, then best score; shown when `Ultrastar.db` is readable). UltraStar Deluxe
identifies a song by its artist and title: renaming them detaches its history.

![The Decade filter: tiles with the UltraStar Deluxe category images and their song counts](img/Filtres.png)

**Category images** — With `ULTRASTAR_DIR` set, tiles and details show the UltraStar Deluxe
images; otherwise initials:

| Facet    | Image looked up in `covers/`                                  |
| -------- | ------------------------------------------------------------- |
| Language | `Language/French.jpg` (also handles `Finish.jpg` for Finnish) |
| Decade   | `Decade/1990.jpg`, then `1990.jpg`                            |
| Edition  | `ABBA.jpg`, `Duo.jpg`… (root of `covers`)                     |
| Tags     | `tag/love_song.jpg` (`_` stands for a space)                  |

Matching ignores case and accents. The folder is only read, never copied or modified.

**Audio preview** — Hover a cover and click ▶ (click again to pause). The excerpt starts at
`#PREVIEWSTART`, otherwise at the start of the medley (`#MEDLEYSTARTBEAT`), otherwise at 30% of
the song, and lasts 30 seconds with a fade-out. The player bar shows the whole song with the
excerpt highlighted: click, drag or use the arrow keys to jump — a new excerpt starts there.
`Esc` stops playback.

**Video** — When `#VIDEO` is a format browsers can play (`.mp4` H.264/VP9, `.webm`), it plays
**muted** above the player bar, in sync with the preview (play, pause, seek), at
_song time + `#VIDEOGAP`_ like UltraStar Deluxe. Browsers cannot play `.avi`, `.mkv`, `.mpg`
or old MPEG-4 Part 2 videos: no video window for those songs.

![A song playing: muted video above the player bar, the played cover outlined](img/Video.png)

**Table view** — The **Thumbnails | Table** switch next to the sort menu shows the same songs as a
table with alternating rows: play button, small cover, artist, title, year, the video / warning /
duet / instrumental icons and the details and playlist buttons. Click the **Artist**, **Title** or
**Year** header to sort (the sort menu and the address follow); the other sorts stay in the
menu. Filters, page-by-page loading and the song being played are kept when switching. The choice
is remembered in the browser. On a phone, the Year column is hidden.

**Juke box** (read access) — The **Juke box** button plays songs one after the other without
anyone touching anything. Choose what to play (the **songs shown**, after filters and in the
current sort order, or a **playlist** in its own order), **previews** (30 s) or **full songs**,
**shuffle**, **start again at the end**, and the display:

- **Full screen (party)**, for a TV plugged into the PC: the video in full screen, muted and in
  sync with the music (`#VIDEOGAP`), with a card (cover, artist, title, year, genre, language)
  for the first seconds, then a small reminder; without a playable video, the `[BG]` background or
  the cover with the card shown all along. The lyrics run at the bottom (current line, sung
  syllable highlighted, next line; one colour per singer in a duet). The controls and the cursor
  hide after a few seconds; the screen is kept awake.
- **Player bar**, to check a playlist by ear while working in another window: previous / next
  buttons and the position (`7 / 42`) are added to the usual bar.

Volume is evened out with the songs' ReplayGain (a song without tags is played as if at 0 dB). An
unplayable song is skipped without a message. Keys: `Space` play / pause, `←` / `→` previous /
next, `Esc` leaves full screen (the juke box goes on in the player bar). Playing a cover's preview
or opening the Lyrics window stops the juke box. Nothing is ever written.

**Song details** — The **(i)** button at the bottom left of a cover opens a window, re-read from
the `.txt` each time: information (languages, editions, tags with their images, year, creator,
duet singers), timing (BPM, GAP, VIDEOGAP, preview start, medley, START/END), files (✔ present,
✘ missing; the `#VOCALS` and `#INSTRUMENTAL` tracks too when the `.txt` declares them),
statistics (notes, phrases), warnings and all other headers. The triangle before each title folds or
unfolds the section: only **Information** is open at first, and the sections you open stay open from
one song to the next until the page is reloaded.

![Details window: cover, year, duet, video and warning badges, then the editable information](img/Infos.png)

**Warnings** — A round **tools** icon on a cover (under the video icon) means its `.txt` has
problems: hover it for the list, or open the details. The **Warnings** chip opens the list of warning types (with **All warnings** first), each with its number of songs: pick one or several types.

![Warnings of a song in the details window, with the conversion buttons](img/Infos_correction.png)

**Lyrics** — The **Lyrics** button of the details window plays the whole song and shows every
line, the syllable being sung highlighted when the file says it should be (BPM, `#GAP`): an offset
with the music is visible at once. The **Tested offset** buttons (−50, −10, +10, +50 ms) move the
highlight without writing anything; **Apply to GAP** (write access) saves the new `#GAP`, backed up
first. Click a line to listen from just before it. Golden notes are in yellow, freestyle and rap in
italics; duet lines show P1 or P2.
The **Video** switch shows the song's video above the lyrics, muted and placed like UltraStar
Deluxe does (video time = music time + `#VIDEOGAP`): its own **tested offset** (−0.5, −0.1, +0.1,
+0.5 s) shifts it live, and **Apply to VIDEOGAP** (write access) saves the new value, backed up first.
The **Instrumental** switch (songs with an `#INSTRUMENTAL` track) plays the version without the
vocals, from the same point in the song, to sing over it; the choice is kept for the next song.

![Lyrics window: the line being sung in bold, its current syllable highlighted](img/Lyrics.png)

**Playlists** — Set `PLAYLIST_DIR` to your UltraStar playlists folder. Each `.upl` file
(lines `Artist : Title`) is linked to the library by artist and title (case, accents and extra
spaces ignored) and appears in the **Playlists** filter. In the bottom bar, the **Playlists** button
(♫) opens a menu listing every playlist, ticked when it contains the song being played. With write
access, **tick** to add the song at the end of the playlist (`Artist : Title`, never twice) and
**untick** to remove it. Each change keeps the file's encoding and line endings, makes a dated
backup in `BACKUP_DIR/_playlists/`, writes atomically, and is refused if the playlist was changed
elsewhere since the menu was opened.

**MusicBrainz** (write access, needs internet) — In the details window, **Search on MusicBrainz**
looks up the song by artist and title: exact words first, then, if nothing is found, the title
without its duet mark and the artist word by word without join words (`Stone et Charden` finds
`Stone & Charden`), then any word of the artist. Choose the matching recording (album, year and match score
shown; a link opens it on musicbrainz.org): the **year** (first release), **languages** (lyrics
language of its releases, written the UltraStar way: `French`, `English`…) and **genres**
(community votes on the recording, its album and its artist) are shown next to the current
values. Tick what you want to keep (only missing values are ticked at first) and **Apply**: the
ticked values replace `#YEAR`, `#LANGUAGE` and `#GENRE`, with the same safe saving as below. The
server calls MusicBrainz itself (identified User-Agent, at most one request per second, answers
cached), so the browser page stays under the strict CSP.

**Discogs** (write access, needs internet and `DISCOGS_TOKEN`) — The same window has a
**MusicBrainz | Discogs** switch (the last choice is remembered in the browser). Discogs describes
records: the song is looked up in the track lists of **masters** (a master groups every edition
of a record and carries the year of the **first release**, the right one for `#YEAR`), then of
editions. Discogs stores track titles without apostrophes, so they are removed from the search
(`I'm Looking Through You` is looked up as `Im Looking Through You`). Bootlegs (“Unofficial
Release”) come last, and a search that finds only bootlegs goes on with the broader searches.
Records named after the song (singles) come first. Proposed values: artist as credited (homonym numbers such as `Sloane (2)` removed),
the exact track title, the year, and the record's **styles then genres** for `#GENRE`. Discogs has
no lyrics language: use MusicBrainz for `#LANGUAGE`. The buttons show each site's logo when
`public/img/sources/musicbrainz.png` and `discogs.png` exist (official logos are not shipped:
they are their owners' trademarks), otherwise a generic icon; on a phone, only the logos are
shown.

**Cover** — Both sources also propose a cover: the record image on Discogs, the album front
from the [Cover Art Archive](https://coverartarchive.org/) for MusicBrainz (1200 px when
available). The proposed image is shown next to the current one (relayed by the server, so the
page keeps its strict CSP); it is ticked only when the song has no cover. Applying downloads it
(HTTPS from Discogs or the Cover Art Archive only, real JPEG/PNG only, 15 MB max), saves it in the
song folder under the naming rule (`Artist - Title [CO].jpg`) — an existing file of that name is
backed up first — and sets `#COVER`. A previous cover with another name stays in the folder. Create a personal token on
discogs.com › Settings › Developers › _Generate new token_ and add `DISCOGS_TOKEN=…` to `.env`.

**Instrumental** (write access, needs internet and `MVSEP_TOKEN`) — For a song with music but no
instrumental track, _Files_ in the details window offers **Create the instrumental…**. The first
step only shows what will happen: file sent, files created, `.txt` files updated. After you confirm,
the music is sent to [MVSEP](https://mvsep.com/), a third-party online service (BS Roformer model),
and the server waits in the background for up to an hour: you can close the window. The result is
saved as a 320 kbps MP3 under the naming rule (`Artist - Title [INSTR].mp3`, and optionally
`[VOC]` for the vocals only), then `#INSTRUMENTAL` (and `#VOCALS`) is added to every `.txt` of
the folder that uses the same music, with a dated backup. An existing file is never replaced.

- The file is sent as `audio.mp3`, without the artist or the title, and never published on MVSEP's
  demo page. MVSEP says it deletes the files after a few days.
- One separation at a time. Free MVSEP accounts have limits (file length and size, separations per
  day); paid accounts use credits.
- If the server restarts during a separation, the task is lost. The result may still be in your
  history on mvsep.com.
- The API key stays on the server. MVSEP had a [security incident](https://mvsep.com/security-incident)
  in October 2026: create a new key if yours is older.

**Editing** (write access) — In the details window, **double-click** the value of **Artist**,
**Title**, **Language**, **Genre**, **Year**, **Edition**, **Tags**, **Creator** or, for duets, **Singer 1 / Singer 2**
(or click the ✏ that appears on hover, always visible on touch screens) to edit it in place.
Artist, title, year and singers are a simple text field (Enter saves, Esc cancels; a singer name may contain
commas; old files using `#DUETSINGERP1` / `#DUETSINGERP2` keep those headers). The other fields
list the values already used in your library (pick one, keeping its exact spelling) or accept a
new one: press Enter to add, × to remove. **Save** with ✓ or
Enter in an empty input; **cancel** with ✕ or Esc. Saving:

1. refuses if the file was changed elsewhere since it was displayed (e.g. in Yass);
2. copies the original to `backups/<song folder>/<file>.<date>.txt` (history kept);
3. rewrites the file atomically, changing **only the edited header lines** and keeping its
   encoding (UTF-8, UTF-8 with BOM or Windows-1252) and line endings. A character that does not
   exist in a Windows-1252 file (emoji, Asian scripts…) is refused rather than corrupted;
4. updates the grid and filters immediately.

**Timing** — BPM, GAP (ms), VIDEOGAP (s, may be negative), preview start (s), medley start and
end (beats, end after start), START (s) and END (ms) are edited as raw numbers, with a point or a
comma; the file keeps its own decimal separator. An empty value removes the header (BPM is
required). Changing BPM or GAP shifts every note: only use it for a known correction.

**Files** — In the **Files** section, the music, video, cover and background are edited the
same way: double-click opens a list of the files of the song folder that fit (images for the
cover and background, audio files for the music…). Pick one to fix a "file not found" warning,
or choose **none** to remove the header (not for the music). The music updates `#AUDIO` and/or
`#MP3`, whichever the file has. A file name that is not in the folder, or of the wrong type, is
refused.

**Artist and title** cannot be empty. A change also goes to the other `.txt` files of the folder
that are the same song (solo, duet…; the duet mark such as `[DUET]` stays on the duet title) and
to every playlist line `Artist : Title` of the song, each file with its dated backup. Scores
already saved by UltraStar Deluxe are kept under the old artist and title. Then use **Rename to
the naming rules** if the folder and file names should follow.

**Music not in MP3** (write access, needs ffmpeg) — A song whose music is M4A, OGG, FLAC, WAV…,
or a "fake MP3" (a WAV file named `.mp3`), gets a **Music not in MP3** warning: MP3 is the most
compatible format and the only one that gets ReplayGain. **Convert to MP3** shows what will
happen, then encodes the music (VBR quality 2, about 190 kbps). For another extension, `<name>.mp3`
is created and `#MP3` / `#AUDIO` is updated in every `.txt` of the folder that uses the file; the
original is removed once no `.txt` uses it. A fake MP3 is replaced under the same name. The
original is backed up first, unless that backup is turned off in **Preferences → Backups**.

**Encoding fix** (write access) — Format 1.1.0 requires UTF-8 without BOM. When a song is in
Windows-1252 or has a BOM, its warning in the details window comes with a **Convert to UTF-8**
button: same safety steps (change check, dated backup, atomic write), same text and line endings;
the server checks that the new file decodes to exactly the same text before writing it.

**Garbled characters** (write access) — Some files contain text that was saved in UTF-8, read
back as Windows-1252 and saved again: `Ã ` instead of `à`, `Ã©` instead of `é`, `â€™` instead of
`’`. The song gets a **Garbled characters** warning (the analysis stops at the end line `E`).
**Preview the repair** lists every line before and after; **Repair** then writes the file with
the usual safety steps, keeping its encoding and line endings.

**Video conversion** (write access, needs [ffmpeg](https://ffmpeg.org/), e.g. `winget install ffmpeg`,
then `FFMPEG_PATH` in `.env`) — The recommended video format is **MP4 H.264**: light to decode
for UltraStar Deluxe (which decodes on the CPU) and playable in browsers. Every other video
(`.avi`, `.mkv`, MP4 in HEVC, VP9, MPEG-4 Part 2…) gets a warning, and so does every video larger
than 1080p (4K…): heavy to decode, with no visible gain behind the lyrics. The details window shows the
video format and resolution (read from the MP4 header without ffmpeg; through `ffprobe` for other
formats) and, under the warning, a **Convert video to MP4 H.264** button:

1. a simulation first says what will happen, and asks for confirmation;
2. ffmpeg converts in the background (progress bar; one conversion at a time):
   H.264 High, CRF 22, keyframe every 2 s (fast start and seeking), no audio track (UltraStar
   plays the song's MP3), `faststart`, **original resolution kept**, except above 1920 × 1080
   where the video is reduced to fit 1080p, keeping its proportions (never enlarged);
3. the result is checked (must be MP4 H.264), the original video is copied to `BACKUP_DIR`, then:
   `clip.avi` becomes `clip.mp4`, `#VIDEO` is updated in the `.txt` (with its own backup) and the
   original is removed from the song folder; an MP4 in another codec is replaced under the same
   name. If anything fails, the song folder is left as it was.

**File names** — Format 1.1.0 asks the audio file to have the same name as the folder, the cover
to end with `[CO]`, the background with `[BG]`, and vocals / instrumental files to carry `[VOC]` /
`[INSTR]`; it sets no rule for the folder and the `.txt`. Following the community convention (as in
Karedi), every name is checked against `Artist - Title` (from `#ARTIST` and `#TITLE`):

| Item                 | Expected name                                                |
| -------------------- | ------------------------------------------------------------ |
| folder               | `Artist - Title`                                             |
| song file            | `Artist - Title.txt`; duet: `Artist - Title [DUET].txt`      |
| audio, video         | `Artist - Title.<ext>`                                       |
| cover, background    | `Artist - Title [CO].<ext>`, `Artist - Title [BG].<ext>`     |
| vocals, instrumental | `Artist - Title [VOC].<ext>`, `Artist - Title [INSTR].<ext>` |

Case, accents and extra spaces are ignored; a character Windows forbids in file names (`/ : ? *…`)
may be removed or replaced by `-`, `_` or a space (`AC/DC` → `AC-DC`); a duet mark at the end of the
title (`[DUET]`, `(Duet)`, `- DUO`) is ignored for the folder and media files. Each misnamed item
gets its own warning, showing the expected name.

**ReplayGain** — The details window shows the ReplayGain tags of the audio file (track and album
gain in dB, peak), read from its ID3v2 tag (`TXXX:REPLAYGAIN_*`, written by foobar2000, mp3tag,
beets…) or its APEv2 tag (written by MP3Gain). Only a few KB of the file are read, when the window
opens; nothing is written.
MP3 files without ReplayGain get a warning. Under it, **Calculate the ReplayGain** measures the song
with ffmpeg (`replaygain` filter, 89 dB reference like MP3Gain) and shows the track gain and peak;
**Write to the MP3** then stores them as `REPLAYGAIN_TRACK_GAIN` / `REPLAYGAIN_TRACK_PEAK` in the
ID3 tag. Only the tag is rewritten (same ID3 version, other frames such as the cover kept byte for
byte); the audio data is not touched. The MP3 is backed up first and written atomically.

**Music and video in the same file** — Some songs use the same MP4 for `#MP3` (or `#AUDIO`) and
`#VIDEO`: they get a warning, and are never converted (the conversion drops the soundtrack). Under
that warning, **Create the MP3 file** extracts the soundtrack into `<video name>.mp3` (ffmpeg,
LAME VBR quality 2) and points `#AUDIO` and/or `#MP3` to it, whichever the file uses; the video is
not touched and can then be converted normally. When another version of the song in the same folder
(e.g. `[DUET]`) already created that MP3, it is simply reused.

**Bulk corrections** (write access) — The ☰ menu › _Bulk corrections_ opens the bulk
corrections window (its badge counts the playlist lines to repair). Each tool works in three steps:

![Bulk corrections window: one tab per tool, here ReplayGain after a simulation](img/Bulks_corrections.png)

1. **Simulate**: lists the files concerned; nothing is written.
2. **Choose**: every file is checked; untick the ones to leave alone.
3. **Apply**: files are processed in batches of 50 with a progress bar, then a summary shows
   what was converted and what failed. Each file gets its dated backup; a file changed elsewhere
   since the simulation is skipped, never overwritten. The grid is reloaded afterwards.

Tools (one tab each):

- **UTF-8 encoding** — converts every file in Windows-1252 or with a BOM.
- **MP4 H.264 videos** — lists every video to convert (format, resolution, size, and the disk
  space needed for the backups of the originals). Choose the **batch size** (5, 10, 20, 50 or
  all, at most 200): the server converts the next videos of the selection one after the other,
  in the background, with low priority so the PC stays usable. You can close the window or the
  page; reopening it shows the progress again. **Stop after the current video** never leaves a
  half-converted file. At the end, a summary is shown and the list is simulated again, so the
  next batch is ready. Each video goes through the same safe steps as the conversion from the
  details window. Rough timing with a recent PC: 15–30 s for an SD clip, 1–2 min in 1080p.
- **ReplayGain** — lists the MP3 files without ReplayGain (one row per file: a solo and a duet
  sharing the MP3 are computed once), with their size, since each MP3 is copied to the backups
  before its ID3 tag is written. Choose the batch size (up to 200); files are measured and
  tagged one after the other in the background, with **Stop after the current file**. An MP3
  changed since the simulation is skipped.
- **Music in the video** — lists the songs whose `#MP3` is the video file and creates their MP3
  (same steps as **Create the MP3** in the details window), one after the other in the
  background, with **Stop after the current song**. When a solo and a duet `.txt` share the same
  video, the MP3 is created once and reused. Only one ffmpeg batch runs at a time.
- **Renaming** — renames the folders and files of the songs flagged “naming”, like **Rename** in
  the details window: current → new name for each folder, batches of 20, and **Undo this renaming**
  right after. Songs that would get the same folder name (often duplicates) are left to rename by
  hand.
- **Duplicates** — report only: songs found several times (same artist and title, accents and
  case ignored; a duet and its solo version do not count). **Compare** shows the copies side by
  side and recommends the one to keep (audio present, normal folder, fewer warnings, fuller chart…).
- **Instrumentals** (admin) — when a folder has a normal `.txt` and an “instru” copy with the same
  notes, the normal `.txt` gets `#INSTRUMENTAL` (the instrumental audio) and the instru `.txt` is
  saved to the backups, then deleted; the audio files are not touched. `#INSTRUMENTAL` is a format
  1.1.0 header: UltraStar World Party refuses these files.

## Sharing on the local network

The tool is meant for **this PC or a local network (intranet)**, never the Internet.

1. In `.env`: `HOST=0.0.0.0`, at least `WRITE_KEY` or `ADMIN_KEY` (12+ characters, all
   different). Leave `READ_KEY` empty to let everyone browse and listen without a key.
2. Start the server: the console prints the addresses to use, e.g.
   `Network: http://192.168.1.20:3000`. Allow Node.js on **private networks** in the Windows
   firewall prompt.
3. Other devices open that address. To edit, they click the sign-in button and enter a key.
   A sign-in link `http://<address>:3000/login?key=…` can also be opened once on a phone: the key
   is exchanged for a session cookie and removed from the address bar.
4. **Invite friends** (☰ menu, or the button in **About**): a large QR code of the network address,
   to scan with the phone camera (same Wi-Fi). Guests arrive in read access; the QR code never
   contains a key. With several network adapters, a list lets you choose; virtual adapters (WSL,
   Hyper-V, VirtualBox…) come last and self-assigned `169.254.x.x` addresses are left out. When
   the server only accepts this PC (`HOST=127.0.0.1`), the window explains how to open it.

On the server PC itself, open `http://127.0.0.1:3000` rather than the network address: only then
is it recognised as **this PC** (admin without a key).

| Access level | Allows                                                                  |
| ------------ | ----------------------------------------------------------------------- |
| **read**     | Browse, filter, preview, song details (public when `READ_KEY` is empty) |
| **write**    | Read + edit songs (edition, tags, creator…), refresh the library        |
| **admin**    | Write + delete (this PC is admin by default)                            |

### Security measures

- Sessions are signed (HMAC-SHA256) in an `HttpOnly`, `SameSite=Strict` cookie; changing a key in
  `.env` signs everyone out. Five wrong keys block an address for 15 minutes.
- The API only answers the application itself: requests sent by other websites are refused
  (`Sec-Fetch-Site` / `Origin` checks; writes need JSON and the `X-USM-Request` header).
- Unknown `Host` headers are refused (DNS rebinding protection). The PC's own addresses are
  re-read when an unknown one shows up, so a new IP (another Wi-Fi) works without a restart.
- Strict Content Security Policy, no inline scripts, no external resources: Bootstrap is served
  locally, so the tool also works offline.
- Every path coming from the browser is checked to stay inside the configured folders.

**Rename to the naming rules** (write access) — In the details window, the naming problems of a
song are grouped in one warning, with a **Rename to the naming rules** button. The rename works on
the whole **folder**: every `.txt` in it (classic, duet…) shares the music, video and cover, so
each `.txt` citing a renamed file is updated. The window shows:

- the folder and each file: current name, suggested name (editable, with a button to go back to
  the suggestion) and a status — compliant, renamed, conflict (forbidden character, name already
  taken, extension changed…) or not used (files cited by no `.txt` are never renamed);
- the changes to each `.txt` (`#MP3`, `#VIDEO`, `#COVER`…), and its new name.

When `#BACKGROUND` is the same image as `#COVER`, the image follows the **cover** rule (`[CO]`, no
"`[BG]` expected" warning). If the folder has no other image, the `#BACKGROUND` entry is useless:
the naming warning says so and the rename removes it (**Update N .txt files** when nothing else
needs renaming).

**Rename** is available once there is no conflict. The preview stops first (Windows locks files
being read), each changed `.txt` gets its dated backup, files are renamed in two steps (so a
case-only change works on Windows), the `.txt` files are rewritten in their original encoding and
the folder is renamed last. If any step fails, everything already done is put back. A journal
is written to `BACKUP_DIR/renames/`, and **Undo this rename** restores the names and `.txt`
contents, provided nothing changed in the meantime. Playlists (`.upl`, "Artist : Title") and
UltraStar Deluxe scores (artist and title) are not affected.

**Delete a song** (admin) — The **Delete…** button on the right of the details window first shows what
would be deleted, with two choices: **the whole folder** (its files and total size are listed) or
**only the `.txt`** (music, video and cover are kept; suggested when other songs, such as a duet,
share the folder). The preview stops first, and the deletion is refused if the folder changed since
it was displayed. The library root and a folder containing other song folders cannot be deleted
whole. Nothing is lost: the folder is moved to `BACKUP_DIR/deleted/` (a `.txt` gets its usual dated
backup). Move it back and press **Refresh** to restore the song; use **Clean up backups** to free the
disk space. Playlists are not changed: the song shows there as not found.

**Preferences** (admin) — The ☰ menu › _Settings_ lists the entries, each
opening its own window: **Naming rules** and **Backups**. **Naming rules** lists each item checked by the naming warnings: folder, song `.txt`, duet `.txt`,
audio, video, cover, background, vocals and instrumental. For each one: a box to turn the check on
or off, the pattern of the expected name (`{artist}` and `{title}` come from `#ARTIST` and
`#TITLE`; the extension is not checked) and an example of the result. **Default values** restores
`{artist} - {title}` with the `[DUET]`, `[CO]`, `[BG]`, `[VOC]` and `[INSTR]` suffixes. **Save**
writes `settings.json` (see `SETTINGS_FILE`), then re-reads the library so the warnings follow the
new patterns at once. Characters forbidden in Windows file names are refused.

**Warnings** lists every type of warning (missing year, missing language, missing edition, naming, no
ReplayGain…) with a **Detect** switch: a type turned off is no longer looked for, so it disappears
from the details window, the Warnings filter and the tools icons (the library is re-read on save).

**Backups** lists what is copied to `BACKUP_DIR` before a write. Song `.txt` files and
playlists are **always** backed up (not adjustable). Two large-file backups can be turned off:
the **original video** of an MP4 H.264 conversion (it is then deleted once the new video is in
place) and the **MP3 before its ReplayGain tag is written** (only the ID3 tag changes; the audio
data is copied unchanged). Both are on by default; the details window and the bulk tools say
when a backup is off.

**Clean up backups** (admin) — Every write keeps a dated copy in `BACKUP_DIR`, which grows without
limit. This window of the ☰ menu shows how many backups there are, the space they use by type (song
`.txt`, playlists, music, videos, images, deleted songs), then deletes the ones you no longer want:

1. choose the types, the minimum age (30 days) and how many of the latest versions of each file are
   kept (3). A backup is deleted only if it is **older** than the limit **and** not among the latest
   versions. A video or a music file often has only one version: enter 0 to include it. The number of
   versions does not apply to deleted songs (unticked at first): each one is a whole folder;
2. **Simulate** lists what would be deleted, song by song, and says what is kept and why. Untick
   anything you want to keep;
3. **Delete…** asks for a confirmation. The deletion is **permanent** (no recycle bin).

An **only copy** is the latest backup of a file that is no longer in the library under that name
(deleted, renamed or converted). It is marked, and left out unless **Include the only remaining
copies** is ticked. If the song folder cannot be found, every latest version counts as an only copy.

Only files named like the tool's backups are ever deleted; anything else in the folder is counted
but never touched, links are not followed, and rename journals (`renames/`) are kept. A backup that
changed since the simulation, or became the only copy, is skipped; a locked file does not stop the
others. The clean-up is disabled if `BACKUP_DIR` contains the song, playlist or UltraStar folders,
or is inside a song, playlist or category cover folder.

## API

All responses are JSON: `{ data: … }` on success, `{ error: { code, message } }` on error
(`401 AUTH_REQUIRED`, `403 FORBIDDEN_ROLE`, `404 SONG_NOT_FOUND`, `503 SONG_DIR_NOT_CONFIGURED`…).

| Method | URL                                       | Access | Response                                                                                                                                                                            |
| ------ | ----------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/health`                             | public | `{ status, version }`                                                                                                                                                               |
| GET    | `/api/auth/me`                            | public | `{ data: { role, isLocal, signedIn, hasKeys } }`                                                                                                                                    |
| POST   | `/api/auth/login`                         | public | `{ key }` → session cookie, `{ data: { role } }`                                                                                                                                    |
| POST   | `/api/auth/logout`                        | public | Removes the session cookie                                                                                                                                                          |
| GET    | `/login?key=…`                            | public | Sign-in link, redirects to `/`                                                                                                                                                      |
| GET    | `/api/songs`                              | read   | `{ data: Song[], meta: { count, scannedAt, durationMs, … } }`                                                                                                                       |
| GET    | `/api/songs/:id`                          | read   | Details re-read from the `.txt`: `{ data: { song, details } }`                                                                                                                      |
| GET    | `/api/songs/:id/cover`                    | read   | Cover image (browser cache 7 days)                                                                                                                                                  |
| GET    | `/api/songs/:id/background`               | read   | Background image `#BACKGROUND` (party screen of the juke box), browser cache 7 days                                                                                                 |
| GET    | `/api/songs/:id/audio`                    | read   | Audio file, `Range` supported                                                                                                                                                       |
| GET    | `/api/songs/:id/instrumental`             | read   | Instrumental track (`#INSTRUMENTAL`), `Range` supported                                                                                                                             |
| GET    | `/api/songs/:id/lyrics`                   | read   | Timed lyrics: `{ data: { bpm, gap, relative, tempoChanges, lines: [{ player, start, end, syllables }] } }` (seconds)                                                                |
| GET    | `/api/songs/:id/video`                    | read   | Video file, `Range` supported                                                                                                                                                       |
| GET    | `/api/playlists`                          | read   | `{ data: [{ name, file, modifiedAt, songIds, missing }], meta: { configured } }`                                                                                                    |
| POST   | `/api/playlists/:file/songs`              | write  | Add a song: `{ songId, expectedModifiedAt }` → `{ data: { playlist, changed, backup } }`                                                                                            |
| DELETE | `/api/playlists/:file/songs`              | write  | Remove a song: same body and answer                                                                                                                                                 |
| POST   | `/api/songs/:id/rename`                   | write  | `{ dryRun: true, overrides? }` → `{ data: plan }`; `{ overrides?, expected }` → `{ data: { songId, journal, renamed, backups } }`                                                   |
| POST   | `/api/renames/:journal/undo`              | write  | Undo a rename: `{ data: { songIds } }`                                                                                                                                              |
| POST   | `/api/songs/:id/delete`                   | admin  | `{ dryRun: true }` → `{ data: plan }`; `{ scope: 'song' \| 'folder', expected }` → `{ data: { backup } }`                                                                           |
| GET    | `/api/songs/:id/musicbrainz`              | write  | MusicBrainz recordings matching the song: `{ data: { candidates } }`                                                                                                                |
| GET    | `/api/songs/:id/discogs`                  | write  | Discogs records containing the song: `{ data: { candidates } }`; `503 DISCOGS_NOT_CONFIGURED` without token                                                                         |
| GET    | `/api/songs/:id/discogs/:resultId`        | write  | Proposed values for `master:123` / `release:456`: `{ data: { suggestion: { artist, title, year, genres } } }`                                                                       |
| GET    | `/api/cover-preview?url=…`                | write  | Proposed cover relayed by the server (Discogs / Cover Art Archive only)                                                                                                             |
| POST   | `/api/songs/:id/cover`                    | write  | `{ url, expectedModifiedAt }` → saves the cover, sets `#COVER`: `{ data: { song, file, coverBackup, backup } }`                                                                     |
| GET    | `/api/songs/:id/musicbrainz/:recordingId` | write  | Proposed values: `{ data: { suggestion: { year, languages, genres } } }` (`?artistId=&releaseGroupId=` optional)                                                                    |
| GET    | `/api/network/addresses`                  | read   | Addresses for the invite QR code: `{ data: { isOpen, urls, publicRead } }` (`isOpen: false` when `HOST` is loopback)                                                                |
| GET    | `/api/settings`                           | read   | `{ data: { naming }, meta: { defaults } }` — `naming.<kind> = { enabled, pattern }`                                                                                                 |
| PUT    | `/api/settings`                           | admin  | Same `{ naming }` → saved, library re-read, `{ data }` (`400 INVALID_SETTINGS` with `params: { kind, reason }`)                                                                     |
| GET    | `/api/facet-images`                       | read   | `{ data: { language, decade, edition, tag } }` values with an image                                                                                                                 |
| GET    | `/api/facet-images/:facet/:value`         | read   | Category image, e.g. `/language/French`                                                                                                                                             |
| GET    | `/api/usdx/stats`                         | read   | `{ data: { available, reason, songs: { [id]: { timesPlayed, scores } }, unmatched } }` from `Ultrastar.db`                                                                          |
| GET    | `/api/usdx/log`                           | read   | `{ data: { available, reason, version, startedAt, entries: [{ time, level, message, context, songId }] } }` from `Error.log`                                                        |
| POST   | `/api/catalog/rescan`                     | write  | Re-reads every `.txt` and the category images: `{ data: { count, durationMs, … } }`                                                                                                 |
| PATCH  | `/api/songs/:id/headers`                  | write  | `{ values: { EDITION, TAGS, CREATOR, YEAR, GENRE, LANGUAGE, P1, P2 }, expectedModifiedAt, dryRun? }` → `{ data: { changes, song, backup } }`                                        |
| POST   | `/api/songs/:id/convert-utf8`             | write  | `{ expectedModifiedAt, dryRun? }` → `{ data: { changed, from, song, backup } }`                                                                                                     |
| POST   | `/api/songs/:id/repair-text`              | write  | `{ expectedModifiedAt, dryRun? }` → `{ data: { changes: [{ line, before, after }], song, backup } }`                                                                                |
| POST   | `/api/songs/:id/convert-video`            | write  | `{ expectedModifiedAt, dryRun? }` → `200 { data: { plan } }` (simulation) or `202 { data: { plan, job } }`                                                                          |
| GET    | `/api/songs/:id/convert-video`            | write  | Progress of the last conversion: `{ data: { job } }` (`state`: running, done, error)                                                                                                |
| POST   | `/api/songs/:id/create-instrumental`      | write  | `{ expectedModifiedAt, withVocals?, dryRun? }` → `200 { data: { plan } }` (simulation, nothing is sent) or `202 { data: { plan, job } }`; `503 MVSEP_NOT_CONFIGURED` without key    |
| GET    | `/api/songs/:id/create-instrumental`      | write  | Progress of the last creation: `{ data: { job } }` (`state`: running, done, error; `step`, `position` in the MVSEP queue)                                                           |
| POST   | `/api/songs/:id/convert-audio`            | write  | `{ expectedModifiedAt, dryRun? }` → `{ data: { plan, song, backup, headers } }` (music to MP3)                                                                                      |
| POST   | `/api/songs/:id/extract-audio`            | write  | Create the MP3 of a video used as music: `{ expectedModifiedAt, dryRun? }` → `{ data: { plan, song, headers, backup } }`                                                            |
| POST   | `/api/songs/:id/replaygain`               | write  | `{ dryRun: true }` → `{ data: { trackGain, trackPeak, audioModifiedAt } }`; `{ trackGain, trackPeak, expectedAudioModifiedAt }` → `{ data: { song, backup } }`                      |
| POST   | `/api/bulk/convert-video`                 | write  | `{ dryRun: true }` → `{ data: { available, items } }`; `{ items: [{ id, expectedModifiedAt }] }` (≤ 200) → `202 { data: { batch } }`                                                |
| GET    | `/api/bulk/convert-video`                 | write  | Current or last batch: `{ data: { batch } }` (`state`: running, done, stopped)                                                                                                      |
| POST   | `/api/bulk/convert-video/stop`            | write  | Stop the batch after the current video                                                                                                                                              |
| POST   | `/api/bulk/extract-audio`                 | write  | `{ dryRun: true }` → `{ data: { available, items } }`; `{ items: [{ id, expectedModifiedAt }] }` (≤ 200) → `202 { data: { batch } }`                                                |
| GET    | `/api/bulk/extract-audio`                 | write  | Current or last MP3 batch: `{ data: { batch } }`                                                                                                                                    |
| POST   | `/api/bulk/extract-audio/stop`            | write  | Stop the MP3 batch after the current song                                                                                                                                           |
| POST   | `/api/bulk/replaygain`                    | write  | `{ dryRun: true }` → `{ data: { available, items } }`; `{ items: [{ id, expectedAudioModifiedAt }] }` (≤ 200) → `202 { data: { batch } }`                                           |
| GET    | `/api/bulk/replaygain`                    | write  | Current or last ReplayGain batch: `{ data: { batch } }`                                                                                                                             |
| POST   | `/api/bulk/replaygain/stop`               | write  | Stop the ReplayGain batch after the current file                                                                                                                                    |
| POST   | `/api/bulk/convert-utf8`                  | write  | `{ dryRun: true }` → `{ data: { items } }`; `{ items: [{ id, expectedModifiedAt }] }` (≤ 200) → `{ data: { results } }`                                                             |
| POST   | `/api/bulk/migrate-format`                | write  | `{ dryRun: true }` → `{ data: { items: [{ id, file, version, from, changes: [{ before, after }], blocked? }] } }`; `{ items }` → `{ data: { results } }`                            |
| POST   | `/api/bulk/convert-mp3`                   | write  | `{ dryRun: true }` → `{ data: { available, backup, items } }`; `{ items }` → `202 { data: { batch } }` (GET to follow, `/stop` to stop)                                             |
| POST   | `/api/playlists/all`                      | write  | `{ dryRun? }` → creates or updates `all.upl` with every song: `{ data: { file, created, added, removed, moved, renamed, backup } }`                                                 |
| GET    | `/api/playlists/:file/entries`            | write  | Editor: every line with its state (`ok`, `spelling`, `missing`)                                                                                                                     |
| PUT    | `/api/playlists/:file/entries`            | write  | `{ expectedModifiedAt, name, entries, dryRun? }` → `{ data: { added, removed, moved, renamed, backup } }`                                                                           |
| POST   | `/api/bulk/playlists`                     | write  | `{ dryRun: true }` → broken lines and suggestions per playlist; `{ items: [{ file, expectedModifiedAt, changes: [{ artist, title, songId \| null }] }] }` → `{ data: { results } }` |
| POST   | `/api/bulk/merge-instrumental`            | admin  | `{ dryRun: true }` → `{ data: { items } }`; `{ items: [{ id, expectedModifiedAt, targetId, targetExpectedModifiedAt }] }` → `{ data: { results } }`                                 |
| GET    | `/api/backups`                            | admin  | Backup report: `{ data: { blocked, isLibraryMissing, count, size, oldest, newest, kinds, lastCopies, unknown } }`                                                                   |
| POST   | `/api/backups/clean`                      | admin  | Clean-up: `{ dryRun: true, rules }` → `{ data: { items, kept } }`; `{ items: [{ path, expected, isLastCopy }] }` → `{ data: { results } }`, permanent                               |

The `Song` and `SongDetails` formats are described by their `@typedef` in
`src/services/catalogService.js`. Each song has a `warnings` list of
`{ code, message, params }` (English message; the UI translates `warnings.<CODE>`).

## Development

| Command            | Purpose                                     |
| ------------------ | ------------------------------------------- |
| `npm start`        | Starts the server                           |
| `npm run dev`      | Starts with automatic reload                |
| `npm test`         | Runs the tests (`node:test`, no dependency) |
| `npm run lint`     | Checks lint + formatting with Biome         |
| `npm run lint:fix` | Fixes what can be fixed automatically       |

Recommended: VS Code with the **Biome** extension (`biomejs.biome`) — format on save is
configured in `.vscode/settings.json`.

### Project layout

```
src/
  server.js        Server startup only
  app.js           Express setup (testable without starting a server)
  config/          Reads and validates .env
  middlewares/     Security headers, Host/Origin checks, access levels
  routes/          URL → access level → controller, nothing else
  controllers/     Reads the request, calls a service, responds
  services/        Catalog, category images, authentication, song editing, safe file writes
  parsers/         UltraStar .txt reading and header editing — pure functions, no disk access
  utils/           Small shared helpers (safe paths, text, concurrency, Windows-1252)
public/
  index.html       Single page (Bootstrap)
  js/              ES modules: api, filters, grid, player, video, details, i18n…
  locales/         Translations (en.json = reference, fr.json)
  img/vendor/      Third-party icons (Bootstrap Icons, UltraStar-Manager)
test/              Tests mirroring src/ and public/js; helpers/ builds temporary libraries
```

### Coding rules

1. **ESM** everywhere, `const` by default, `async/await`.
2. `// @ts-check` + **JSDoc** on exported functions: VS Code checks types without TypeScript.
3. **Parsers** never touch the disk; services never trust a browser path without checking it.
4. Every song/playlist write goes through `src/services/fileWriter.js`: **dated backup** in
   `BACKUP_DIR`, then **atomic write** (temporary file, then rename); original encoding and line
   endings kept; changes are previewed with a **dry-run** first.
5. Every API route declares its access level (`requireRole`) and has a refusal test.
6. No UI text hard-coded: keys in `public/locales/*.json` (a test checks every language has the
   same keys).
7. Every new parser, service or utility comes **with its tests**; `npm run lint && npm test` must
   pass before every commit.
8. Commit messages follow _Conventional Commits_: `feat:`, `fix:`, `refactor:`, `test:`, `docs:`.

The UltraStar `.txt` format reference used by the parser (spec 1.1.0, <https://usdx.eu/format/>)
is summarised in `.claude/ultrastar-format.md`.

## Credits

- [Bootstrap](https://getbootstrap.com/) 5, MIT — served locally from `node_modules`.
- [Bootstrap Icons](https://icons.getbootstrap.com/) 1.13.2, MIT — only the icons used are copied
  into `public/img/vendor/bootstrap-icons/icons.svg` (license alongside).
- Video icon (`public/img/vendor/ultrastar-manager/video.png`) from
  [UltraStar-Manager](https://github.com/UltraStar-Deluxe/UltraStar-Manager), GPL-2.0.
- Category images are read from your own UltraStar Deluxe installation and are not included.
