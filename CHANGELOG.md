# piDMX changes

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
