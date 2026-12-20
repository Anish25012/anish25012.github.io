<!-- Fact sheet for the aurora mini demo. Written by Codex (read-only) from the public repo at github.com/Anish25012, then checked by Claude on 2026-12-20: every UI string, status, number and file name the demo will show was compared with the cited source lines. Line numbers refer to the repo as of that date. -->

## 1. What the demo should show

**Recommended sequence — a track playing, the clock advancing, then the full-screen player opening.**

1. **Start with the desktop player.** Use a wide window. The desktop launcher requests a 1280 × 820 window and uses the same player interface as the web application. (desktop/launch-aurora.ps1:259-262, player/src/App.tsx:123-138)

2. **Show the bottom player bar.** A fixed, three-column bar contains:
   - **Left:** square artwork, track title, artist name and a heart button.
   - **Centre:** playback controls above the progress slider, with elapsed time on the left and total duration on the right.
   - **Right:** "via Spotify", lyrics, queue, device selection, full-screen, mute and volume controls.  
   (player/src/components/NowPlayingBar.tsx:72-212, player/src/styles/player-bar.css:3-36, player/src/components/Transport.tsx:44-107)

3. **Animate playback.** Show the pause icon while playing. Advance the elapsed clock through "1:08", "1:09", "1:10" while the duration stays "3:35". Move the filled portion of the slider proportionally. (player/src/components/Transport.tsx:30-36,62-75,91-107, player/src/player/clock.ts:19-34)

4. **Open "Full screen".** The player rises and fades into view over a dark, blurred version of the cover. The header has a downward chevron, "Now playing" rendered uppercase, and a microphone icon. (player/src/components/NowPlayingView.tsx:74-97, player/src/styles/now-playing.css:11-71)

5. **Reveal the record animation.** Square artwork shifts left, exposing a vinyl record on the right with a spinning centre label. Below sit the title, artist and heart, followed by the progress slider and large playback controls. (player/src/components/NowPlayingView.tsx:99-132, player/src/styles/now-playing.css:99-160,176-222)

6. **Optionally demonstrate seeking or pausing.** Dragging previews the selected time. Releasing commits the seek. Pausing freezes the clock and changes the centre icon to play. (player/src/components/Transport.tsx:30-42,62-75,91-106, player/src/player/clock.ts:19-34)

7. **Optional second scene — lyrics.** Clicking the microphone opens a second column. Synced lyrics scroll to centre the current line, which becomes bright white. Clicking a line seeks to it. (player/src/components/NowPlayingView.tsx:134-143,163-205, player/src/styles/now-playing.css:95-97,245-270)

8. **Optional alternative — queue.** Clicking the bottom-bar artwork or queue button opens a side panel showing the current track and upcoming tracks. (player/src/components/NowPlayingBar.tsx:73-92,158-168, player/src/components/QueuePanel.tsx:45-89)

## 2. Exact strings worth showing

Most controls are icons with accessible labels or hover titles.

| Element | Exact strings | Source |
|---|---|---|
| Playback controls, left to right | "Shuffle", "Previous", "Play" / "Pause", "Next", "Repeat: off" | player/src/components/Transport.tsx:46-89 |
| Shuffle tooltips | "Shuffle: on", "Shuffle: off" | player/src/components/Transport.tsx:52-54 |
| Repeat tooltips | "Repeat: off", "Repeat all", "Repeat this song" | player/src/components/Transport.tsx:79-87 |
| Progress slider | "Seek" | player/src/components/Transport.tsx:91-106 |
| Player utilities | "via Spotify", "Lyrics", "Queue", "Choose a device", "Full screen", "Mute", "Volume" | player/src/components/NowPlayingBar.tsx:137-211 |
| Full-screen header | "Now playing", "Close now playing" | player/src/components/NowPlayingView.tsx:83-96 |
| Heart tooltips | "Save to Liked Songs", "Remove from Liked Songs" | player/src/components/LikeButton.tsx:15-23 |
| Idle states | "Connecting to Spotify...", "Not playing" | player/src/components/NowPlayingBar.tsx:113-116 |
| Buffering tooltip | "Loading…" | player/src/components/Transport.tsx:62-69 |
| Lyrics states | "Loading lyrics…", "Try again", "♪ Instrumental", "No lyrics found for this song.", "Lyrics from LRCLIB" | player/src/components/NowPlayingView.tsx:180-221 |
| Queue headings | "Queue", "Now playing", "Next up" | player/src/components/QueuePanel.tsx:46-74 |

## 3. Numbers or limits the demo could mention

- **Clock format:** `m:ss`, changing to `h:mm:ss` at one hour. Milliseconds are rounded down. Examples include "0:00", "0:09", "3:35" and "1:02:05". (player/src/lib/format.ts:1-8, player/src/lib/format.test.ts:4-13)
- **Progress refresh:** every 250 ms, four times per second while playing. Position is calculated from the last known playback time and capped at the duration. (player/src/player/clock.ts:19-34)
- **Slider:** 3 px thick normally, increasing to 5 px on hover with a 12 px knob. (player/src/styles/player-bar.css:144-179,203-219)
- **Full-screen artwork:** maximum 380 px square. The vinyl label completes a rotation every 3.6 seconds. (player/src/styles/now-playing.css:107-112,151-161)
- **Lyrics:** highlighting anticipates timestamps by 250 ms. Manual scrolling suppresses automatic centring for three seconds. (player/src/lib/lyrics.ts:51-56, player/src/components/NowPlayingView.tsx:168-178)

## 4. Not supported / do not claim

- **The existing design demo does not have a ticking clock.** It fixes playback at 38% and supplies an empty seek handler. The real player supports both ticking and seeking. (player/src/demo.tsx:299-321, player/src/player/clock.ts:24-34, player/src/player/usePlayer.ts:483-493)
- Do not show remaining time, milliseconds or a literal slash between the clocks. The slider separates elapsed time and total duration. (player/src/components/Transport.tsx:91-107)
- Do not rotate the square cover. Only the vinyl centre label spins. (player/src/styles/now-playing.css:151-161)
- Do not imply every song has synchronised lyrics. Plain text, instrumental and unavailable states exist. (player/src/components/NowPlayingView.tsx:192-211)
- Avoid a narrow mobile screenshot for this demo. At 760 px or below, the bottom-bar progress display and right-hand controls disappear. (player/src/styles/small-screens.css:3-41)

## 5. Suggested made-up sample data

Use a separate portfolio caption, **“Interactive demo · Sample data”**.

| Field | Fictional value |
|---|---|
| "name" | "Violet Afterglow" |
| "artists" | "Velvet Satellites" |
| "album" | "Signals at Dusk" |
| "durationMs" | `215000` |
| "positionMs" | `68000` |
| "paused" | `false` |
| "imageUrl" | Original square artwork with abstract violet and amber gradients |

Field formats follow the playback interfaces. (player/src/player/usePlayer.ts:13-27, player/src/player/clock.ts:10-14)

**Animation starting point:** "1:08" on the left, "3:35" on the right, approximately 31.6% filled. Advance naturally for five seconds to "1:13". (player/src/components/Transport.tsx:33-36, player/src/lib/format.ts:1-8)