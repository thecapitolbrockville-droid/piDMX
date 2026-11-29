# Music sync and schedules

## Music sync: lights on the beat

**What it does.** piDMX finds the beat in the music and uses it two ways:

1. **Chases on the beat.** In the Chases tab (or the Music sync tab), set a chase's *Steps* to "every beat", "every 4 beats" (one bar of music) and so on. While music sync is on, that chase moves to its next scene on the beat. When music sync is off, it uses its own timing like any chase.
2. **Pulse on the beat.** The lights you pick jump to full on each beat and dip in between. Set how deep the dip is and how fast it falls back.

**Where the beat comes from** (Music sync tab, pick one):

| Source | What you need | Good for |
|---|---|---|
| Tap tempo | Nothing. Tap the TAP button on the phone or PC 4 times. | Very loud or very quiet rooms, or a DJ who changes songs a lot. |
| Sound input on the piDMX computer | A cheap USB microphone, or a USB sound card with a line-in cable from your music player, plugged into the Pi. | Every day use. Most reliable. A line-in is best because it ignores crowd noise. |
| This browser's microphone | The PC's microphone. Only works when piDMX runs on that same PC (opened as `http://localhost`). Browsers block microphones on other addresses. | Trying it out on the PC. |

**Words you'll see.** *BPM* means beats per minute: most dance and pop music is 115 to 130. *How sure* goes up when the beat is steady. If piDMX picks a tempo that is twice or half the real one, press *Half* or *Double*. *This is beat 1* (or *Beat 1 now* on the phone) lines up the start of each bar with the music, so "every 4 beats" changes land on the big hits.

**If it feels late.** Sound reaches the microphone, piDMX, and then the lights, which takes a moment. Move *Lights early / late* toward early a little (try 50 ms).

**When the music stops,** piDMX either holds the current step or keeps going at the last tempo (your choice in Settings).

**Why it can't hurt the lights.** The sound is read by a small helper program (`arecord` on the Pi) at low priority, and the beat finding runs in its own thread. The DMX loop just checks "is it time for a beat?" each frame. Tested at a steady 40 frames a second while listening.

**On the Pi:** the installer adds `alsa-utils` (which has `arecord`) and lets piDMX use the sound card. Plug in the USB mic or sound card, open Music sync on the PC, press *Find inputs*, and pick it.

## Modes and schedules

**Modes** are looks for the whole venue. The starting show has three:

- **Open:** Lanes bright, master at 100%, music sync off.
- **Party:** the "Party to the beat" chase (changes every bar), music sync on.
- **Closed:** everything off.

Edit them in *Modes & schedule* on the PC: pick which scenes and chases each mode turns on, whether it turns everything else off first, the master level, blackout, and whether it turns music sync on or off. *From what is on now* makes a new mode from whatever is running.

**The schedule** switches modes at set times on set days. The starting schedule (Open 11:00 AM every day, Party 8:00 PM Friday and Saturday, Closed 11:30 PM every day) is **off** until you check the times and press *Schedule is OFF* to turn it on. Turning it on puts the venue straight into the mode it should be in right now.

- Times use the show's **time zone** (America/Toronto to start), not the Pi's own clock zone, because a new Pi is often set to UTC.
- **Days off:** add dates (holidays, private events) when the schedule should do nothing.
- **After a power cut** piDMX comes back in the mode the schedule says, unless someone picked a mode by hand after the last scheduled change.

**On the phone** there is a *Modes* page (and the current mode shows at the top of every page). It shows what is on now and the next change. Tap a mode to switch. A mode you pick stays until the next scheduled time. *Hold this mode* stops the schedule until you press *Back to schedule*. Changing the times is only on the PC.
