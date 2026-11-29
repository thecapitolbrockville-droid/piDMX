# piDMX changes

## 0.3.1
- Game lighting: lights react to the games. A scoring or booking system sends events (bullseye, kill shot, winner, lane booked...) by web address, HTTP or WebSocket, and that lane flashes, pulses, strobes, runs a rainbow, holds a colour, or plays a scene or chase. New Game lighting tab with suggested rules for 8 lanes, a test panel and a live event log. Works with any system; no Arena Master needed.

## 0.3.0
- Runs as an installed program: a Windows installer that opens piDMX like a normal app, and a ready-to-flash Raspberry Pi image.
- Updates itself: checks for new versions in the background, installs only when you say so (or when the lights are idle), and goes back to the previous version by itself if a new one fails to start.
- Console: a digital control board with a fader, colour, Flash and Solo for every light and group.
- Cue lists: run a planned evening with GO and BACK, with fades and auto-GO.
- Beam softness (Hard to Frost) per light and group.
- 3D models for every light, USB-DMX interface check, and "Check every light".
