# piDMX

A universal DMX lighting controller. A Raspberry Pi (or any PC) runs the **engine**, which holds the show and sends DMX to the lights. You set everything up from a **PC browser**, run the show from your **phone**, and see it live in **3D**.

Spec: `piDMX_SPEC_v0.5.md` (Dropbox, `/_GENEAU_APP/_APP-HUB/piDMX`). This is version 0.1.0, the first working build.

## Install

piDMX runs on your own Raspberry Pi or Windows PC. It never needs the internet to run the lights. It only uses the internet to check for updates.

- **Windows PC:** download `piDMX-Setup-<version>.exe` from the [piDMX downloads](https://github.com/thecapitolbrockville-droid/piDMX-releases/releases/latest), run it, then open **piDMX** from the Start menu. It opens in its own window. No admin rights are needed. Tick "Start piDMX when Windows starts" to keep the lights running after a reboot.
- **New Raspberry Pi:** download `piDMX-<version>-raspberry-pi.img.xz`, flash it to an SD card with [Raspberry Pi Imager](https://www.raspberrypi.com/software/) ("Use custom"), start the Pi, then open **http://pidmx.local**. The image has piDMX ready on port 80. You can sign in to the Pi itself as `pidmx-admin` with the password `pidmx`; change it with `passwd`.
- **A Pi you already set up:** `curl -fsSL https://github.com/thecapitolbrockville-droid/piDMX-releases/releases/latest/download/install-pi.sh | sudo bash`

**Updates:** piDMX checks for a new version every 6 hours and shows an **Update** button when one is out. It never interrupts a show:
- It downloads the new version in the background, checks it isn't damaged, and only switches when you press **Install**. You can choose for it to wait until the lights are idle.
- It keeps the previous version. If a new version doesn't start properly, piDMX goes back by itself.
- You can also go back by hand in **Setup > Updates**.

How releases are made: [docs/RELEASING.md](docs/RELEASING.md).

## Try it from the source code (no lights needed)

Needs [Node.js 22](https://nodejs.org).

```bash
npm ci
npm run build
npm start -- --output sim
```

Open http://localhost:8080 on the PC. On a phone on the same Wi-Fi, open `http://<pc-name>.local:8080` (phones go straight to the Play screen). The 3D view is at http://localhost:8080/stage.html.

The first run loads Curt's axe venue: 28 patched lights from the patch sheet, groups, a few starting scenes, a chase and a phone layout. With `--output sim` nothing is sent to hardware: the 3D view and the DMX monitor show exactly what the lights would get.

On Windows you can double-click `deploy\start-pc.bat` instead.

## Sending to real lights

Pick the output in **Setup > Outputs & monitor**, or start the engine with `--output`:

| Output | What it is | Start option |
|---|---|---|
| Simulated | No hardware. For trying things out and pre-programming in 3D. | `--output sim` |
| USB-DMX (ENTTEC DMX USB Pro style) | A USB box with an XLR socket. Recommended: it has its own chip for DMX timing, so the lights never flicker even if the computer is busy. piDMX finds it by itself and reconnects if it's unplugged. | `--output enttec` or `--output enttec:/dev/ttyUSB0` / `enttec:COM3` |
| Art-Net | DMX over the network, to an Art-Net node (a box that turns network into XLR) or lights that accept Art-Net. | `--output artnet:192.168.1.50:0` (IP, then universe) |
| sACN (E1.31) | The other DMX-over-network standard. | `--output sacn:1` |

You can send one universe to several outputs at once (`--output sim,artnet:192.168.1.50`). Settings chosen in the Outputs screen are saved in the show; `--output` overrides them for that run.

To run the venue from piDMX, the DMX cable that now comes out of the Obey 70 goes into the USB-DMX interface (or Art-Net node) instead. Your lights keep their current addresses: the patch matches Curt's sheet, and the Patch screen shows the Obey 70 button for every address (for example `d129` = `5A ch 1`).

When the interface arrives, follow [docs/FIRST-DAY-WITH-THE-INTERFACE.md](docs/FIRST-DAY-WITH-THE-INTERFACE.md). piDMX asks the interface for its serial number and firmware to confirm it's a real Pro-style box, and **Outputs & monitor > Check every light** lights each patched fixture in turn so you can confirm every address.

## On the Raspberry Pi

Use the ready-made image or the one-line installer above. To build a Pi from this source code instead:

```bash
git clone <this repo> && cd piDMX
sudo ./deploy/install-pi.sh --from-source --hostname pidmx
```

This installs Node.js, builds piDMX, and sets it up as a system service that starts on boot and restarts itself within a second if it ever stops. Then open **http://pidmx.local** from the PC or a phone. Add `--hotspot "a-password"` to make the Pi start its own "piDMX" Wi-Fi when there's no known network.

Logs: `journalctl -u pidmx -f`. Show data lives in `/var/lib/pidmx` (with the last 20 versions in `backups/`).

## How it stays reliable

- **The DMX loop runs in its own thread.** The engine works out the frame and puts it in shared memory; a separate output thread sends whatever is there at a steady 40 frames a second. A slow phone, a busy 3D view or a big save can't delay or stop it.
- **The lights hold their last look.** If every phone and PC disconnects, nothing changes. What's on is saved as it changes, so after a reboot or power cut the same scenes come straight back.
- **Nothing is half-saved.** Shows are written to a temporary file, flushed to disk, then swapped in. If a file is ever damaged, the previous copy is used.
- **The 3D view only listens.** It gets the final values the lights get (after scenes, faders and blackout) and draws them. It never sends anything to the lights.
- **Bad files can't crash it.** Every show file and every command is checked before use.

## What's in this version

- **Engine:** HTP/LTP mixing (brightest wins for intensity, latest wins for colour), fades, scenes (toggle, flash, exclusive banks), chases (forward/reverse/bounce/random, BPM, tap tempo), grand master, group faders, blackout, flash-all, identify, a "virtual dimmer" for 3-channel lights with no dimmer channel, and an engine-made strobe for cheap lights.
- **Setup (PC):** Program & scenes (pick lights or groups, colour and level, channel sliders with range names, record and update scenes), Patch (add lights, auto-address, 512-cell address map, overlap warnings with "Move to next free address", Find, printable patch sheet with Obey 70 buttons), Groups, Chases, Phone screen layout (pages, buttons, faders, live-colour groups, PIN), Fixtures, the "What is this light?" wizard, Outputs & DMX monitor (with raw channel test), and Show file (download, open, start over).
- **Phone (Play):** big scene buttons, faders, live colour/level/strobe per group, Blackout, Flash All (hold), Clear Live, optional PIN, Add to Home Screen. No setup on the phone, except that while the "What is this light?" wizard runs, the phone shows its answer buttons and STOP so you can stand next to the light.
- **Music sync:** piDMX listens for the beat (a USB mic or a line-in from the music player plugged into the Pi, or a PC browser's microphone, or just tap tempo) and steps chases on the beat or every bar, with an optional "pulse on the beat" for chosen groups. Listening runs in its own thread and costs almost no CPU, so it can't slow the lights. See [docs/MUSIC-AND-SCHEDULES.md](docs/MUSIC-AND-SCHEDULES.md).
- **Modes and schedules:** Open, Party, Closed (or any modes you make) switch on by themselves at set times and days, with days off for holidays. The phone shows the current mode and the next change, switches modes, and can Hold a mode so the schedule leaves it alone.
- **3D:** the Stage Builder, ported in and driven live by the engine. Every light gets a 3D model picked from its type, size, channels and name (LED flat par, par can, 12-LED wall light, LED bar, moving head spot and wash, strobe, fogger, scanner, party effect). The models are tiny, built in code, and shared between copies; see them all at `/models.html`. Curt's measured venue loads into the show the first time and travels with the show file.
- **Share 3D walkthrough:** a button in the 3D view writes one stand-alone web page of the venue for a phone or any browser (drag, pinch, camera stops, automatic tour, Lights only). Save camera stops from the same dialog. Send the file or share it from Dropbox; nobody can edit anything from it. The page is built from `public/walkthrough-template.html`, which the port tool keeps in sync with the prototype.
- **Console (control board):** like an Obey 70 with every light on screen. A fader, colour, Flash and Solo for every light and every group, a grand master, Blackout, Flash all, Release board, all scenes, chases and cue-list GO buttons, and "Save board as scene". Faders work by drag, mouse wheel or arrow keys, and on touchscreens. The phone gets a simpler Board page (master and group faders with Flash).
- **Boards:** control boards built for the job (Lanes, Party, Game night, Programming, Pocket), with lane faders and session clocks, one Party lighting button, a target guard, memory keys, and an editor to make your own. Open `/boards`. See [docs/BOARDS.md](docs/BOARDS.md).
- **Cue lists (GO / BACK):** plan an evening as a list of cues (Doors open, Game time, Party, Closing, Lights out), each with a look, a fade time and an optional auto-GO, then run it with one GO button from the PC (or Space) or the phone. BACK, jump to any cue, Release, loop, notes for the operator, and "+ Cue from programmer". The venue show comes with an "Evening" list to try.
- **Beam softness:** set how harsh each light's beam is, from Hard (crisp spot) through Medium and Soft to Frost (soft, even wash), per light, for a whole group, or in the 3D view. The 3D beams, haze and light pools follow it. On lights with a real frost or zoom channel it's sent to the light too (and can be recorded into scenes); on others it's a 3D setting, to match a frost gel or diffuser.
- **Plan away from the venue:** turn on Planning mode (Show file tab, or start with `--plan`) and nothing is sent to real lights: program the whole show at home in the 3D view. Download the show file, then at the venue use Open show file. piDMX checks it against the lights hanging there first (lights at a different address or mode, new lights, overlaps, scenes pointing at missing lights), keeps the venue's own USB-DMX/Art-Net outputs and phone PIN, and can keep the venue's addresses so every scene follows each light. See `docs/PLAN-AWAY-AND-PHOTO-SCENES.md`.
- **Photo to scene:** pick, drop, paste or snap a photo; piDMX finds its main colours (black is left out), lets you change or skip them, and spreads them across all lights or chosen groups: mixed, one colour per group, the main colour only, or laid across the room using the 3D layout. Preview it on the lights and in the 3D view, then save it as a scene (and a phone button).
- **Fixtures:** built-in generic RGB/RGBW/dimmer/36-LED mini flat par profiles; an offline copy of the whole Open Fixture Library (666 lights from 138 makers, searchable with no internet; MIT licence in `packages/engine/library/OFL-LICENSE.txt`), plus import by key online or from a JSON file; profile editor (channel order, types, ranges, modes) with OFL-style export; the wizard, which learns an unknown light channel by channel (with a STOP button and Space key, reset-channel locking, range mapping, and re-testing of "dead" channels once the light is open).

## Game lighting (lights that react to the axe games)

The **Game lighting** tab on the PC makes the lights answer what happens on the lanes. Your scoring or booking system sends piDMX a short message like "bullseye on lane 3", and piDMX flashes that lane. Out of the box, for the 8 lanes in the venue patch:

| Event | What the lights do |
|---|---|
| `session_start` (lane booked / group starts) | Lane and seating lights fade up to warm white and stay on |
| `session_end` | That lane goes back to whatever scene is running |
| `game_start` | Target light pulses white twice |
| `bullseye` | Target + seating flash green 3 times |
| `killshot` | The whole lane flashes red and white |
| `perfect_round` | The whole lane strobes |
| `winner` | The whole lane runs a rainbow for 5 seconds |
| `drop`, `miss` | Small red / blue pulse (switched off to start with) |

Every rule can be changed: which event, which lanes, which lights (target, seating, UV, or any group), the effect (flash, pulse, strobe, rainbow, hold a colour, back to normal, play a scene, run a chase), colour, length and brightness, and "only when the score is at least". Flashes sit on top of the running scene and then hand the lights back; a held colour (a booked lane) survives a reboot. The grand master and Blackout always win.

The **test panel** on the same tab fires any event on any lane by hand, and the **event log** shows every event piDMX received and what it did.

**Sending events** (from anything on the venue network):

```bash
# easiest: open this address in a browser
http://pidmx.local/api/event?type=bullseye&lane=3

# from a program
curl -X POST http://pidmx.local/api/events -H "Content-Type: application/json" \
     -d '{"type":"bullseye","lane":3,"score":6}'
# several at once: send a JSON list. "lane" left out = the whole venue.

# live connection: WebSocket ws://pidmx.local/ws
{"t":"hello","role":"game"}
{"t":"event","event":{"type":"game_start","lane":2}}
```

Also accepted: `event` or `event_type` instead of `type`, and `lane_number` instead of `lane`. An optional **event key** (set on the tab) makes piDMX ignore events that don't include it (`X-Pidmx-Key` header, `"key"` in the JSON, or `?key=`), so a guest on the Wi-Fi can't trigger the lights. Events are limited to about 20 a second so a runaway script can't flood the lights. Browsers on other sites may send events too (CORS is open on `/api/events` only).

## Not done yet

- A ready-made link to a specific scoring system (Arena Master or other). The event API above is what it will use.

- 3D speed work: baked room lighting and instancing (the Stage Builder's quality tiers are in already).
- The effects engine, glTF venue import, moving-head pan/tilt in 3D.
- Updating the offline fixture library from inside the app (for now, drop a newer snapshot into packages/engine/library/).

## Developer notes

```
packages/core     shared logic: types, profiles, patch checks, mixer, OFL import, wizard, protocol
packages/engine   Node.js engine: output thread + drivers, HTTP/WebSocket server, storage
packages/web      web app: index.html (setup), play.html (phone), stage.html (3D)
deploy/           Pi installer, systemd service, udev rule, PC start scripts
tools/            port-stage-builder.mjs: re-port a new Stage Builder prototype
```

- `node tools/make-release.mjs` builds the release bundle and update feed into `build/release/`. `node tools/make-windows-installer.mjs` then builds the Windows installer (needs NSIS).
- `deploy/launcher.mjs` starts the installed version, switches versions after an update, and rolls back if the new one fails. `packages/engine/src/updater.ts` checks the feed, downloads and installs.
- `npm test` runs the tests (mixer, fades, patch, wizard, OFL import, Art-Net/sACN/ENTTEC packets, beat detection, schedules and modes).
- `npm run typecheck` checks all three packages.
- New Stage Builder prototype? `npm run port-stage -- path/to/stage-builder_vN.html` regenerates the 3D view from it. Don't edit `packages/web/src/stage/builder.js` by hand.
- Web UI development with hot reload: run the engine (`npm start`), then `npm run dev -w @pidmx/web` (it proxies to the engine on port 8080).
