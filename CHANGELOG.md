# piDMX changes

## Unreleased
- Boards: five ready-made control boards drawn for the job, on the PC, a touch screen or a phone (Boards button in Setup, or `/boards`). Lanes, Party, Game night, Programming and Pocket. See docs/BOARDS.md.
- Lane strips: a fader, a live picture of the target and a session clock for each lane. Start a session for 30 to 120 minutes; the lane warns with "Last call" and then "Time's up". Link lanes to move them together.
- Party lighting button with eight moves, colour sets, energy, tempo and hold-for-a-hit buttons. Target guard keeps targets lit on lanes where people are throwing.
- Customize: move, resize, add or remove any control, and make your own boards. Record any look onto a memory key. Undo for board changes.
- The sample venue's party light is now a Chauvet Kinta in 2-channel mode (was a 16-channel placeholder). Shows you already saved are not changed.

## 0.3.2
First public release. It includes everything from 0.3.0 and 0.3.1, which were never published, plus:
- Game lighting: lights react to the games. A scoring or booking system sends events (bullseye, kill shot, winner, lane booked...) by web address, HTTP or WebSocket, and that lane flashes, pulses, strobes, runs a rainbow, holds a colour, or plays a scene or chase. New Game lighting tab with suggested rules for 8 lanes, a test panel and a live event log. Works with any system; no Arena Master needed.
- Music sync: lights follow the beat from a USB mic or line-in on the Pi, a PC browser's microphone, or tap tempo. Chases can step every beat or every bar, and chosen lights can pulse on the beat.
- Modes and schedules: Open, Party, Closed (or your own modes) switch on by themselves at set times and days, with days off. The phone shows the mode and the next change, and can Hold.
- Plan shows away from the venue: Planning mode sends nothing to the lights, and opening a show file checks it against this venue's lights and keeps the venue's addresses.
- Photo to scene: pick a photo and piDMX makes a matching scene from its colours.
- Share a 3D walkthrough as a phone-friendly viewer, and the floor no longer flickers or loses pixels when you turn the 3D view.

## 0.3.0 (not published, included in 0.3.2)
- Runs as an installed program: a Windows installer that opens piDMX like a normal app, and a ready-to-flash Raspberry Pi image.
- Updates itself: checks for new versions in the background, installs only when you say so (or when the lights are idle), and goes back to the previous version by itself if a new one fails to start.
- Console: a digital control board with a fader, colour, Flash and Solo for every light and group.
- Cue lists: run a planned evening with GO and BACK, with fades and auto-GO.
- Beam softness (Hard to Frost) per light and group.
- 3D models for every light, USB-DMX interface check, and "Check every light".
