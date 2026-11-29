# Plan a show at home, and make scenes from a photo

## Plan a show away from the venue

You can build a whole show at home with no lights plugged in, then load it at the venue and it works.

**At home**

1. Run piDMX on your PC (`deploy/start-pc.bat`, or `npm start -- --plan`).
2. In Setup, open **Show file** and tick **Planning mode**. An amber bar shows while it is on. Nothing is sent to any real lights; the show plays in the 3D view only.
3. Open the **3D view** next to the Setup window. Build scenes and chases as normal. The 3D view shows every change.
4. Press **Download show file**. The file is stamped with when and where it was made, and that it was planned with no lights connected. Copy it to a USB stick, Dropbox or email.

**At the venue**

1. In Setup on the venue PC (or the Pi), open **Show file** and press **Open show file...**.
2. piDMX checks the file against the lights hanging there before loading anything:
   - lights at a different DMX address or mode here than in the file,
   - new lights in the file that are not set up here (with the address to set them to),
   - lights here that the file does not use,
   - overlapping addresses inside the file,
   - scenes and chases that point at lights, channels or scenes that are missing.
3. Two choices, both ticked when they matter:
   - **Keep this venue's outputs** (recommended): the venue's USB-DMX / Art-Net settings and phone PIN stay as they are. A show planned at home only has the simulator, and loading that would stop the real lights; piDMX warns you if you untick this.
   - **Keep this venue's addresses**: for lights set differently here, use the addresses and modes they really have. Scenes store each light by name, not by DMX address, so every scene follows the light to its address here.
4. Press **Load show**. The previous show is kept in the engine's backups (the last 20 versions).

Planning mode is remembered by the engine (in `engine.json` in the data folder). Remember to turn it off before a real event; the amber bar is there so you don't forget.

## Photo to scene

Setup > **Photo to scene**.

1. **Pick a photo**, drop one on the box, paste one (Ctrl+V), or **Use the camera** (a laptop webcam, or a tablet camera if Setup is open there).
2. piDMX finds the main colours, biggest first. Change the number with the **How many** slider. Click a colour to change it, or **Skip** one you don't want. Near-black is left out, because black on a light just means "off".
3. Choose **which lights**: all of them, or some groups.
4. Choose **how to spread the colours**:
   - **Mix across the lights**: each colour gets a share of the lights that matches its share of the photo, mixed so neighbours differ.
   - **One colour per group**: the first group you picked gets the biggest colour, the second group the next, and so on.
   - **Lay the photo across the room**: uses the 3D layout saved in the show. Think of the photo laid over the room as seen from the Top view: left of the photo is the left of the room, the top is the back wall. Each light takes the colour above it. Dots on the photo show where each light samples. Flip left/right or top/bottom if it comes out mirrored.
   - **Main colour only**.
5. **Brightness**: Vivid (full, rich colour; best for most rooms) or Like the photo (dark parts of the photo are dimmer).
6. **Preview on lights and 3D** puts the look into the programmer, so you see it in the 3D view (and on the lights, unless Planning mode is on). It updates as you change things. A small room map shows each light's colour too.
7. **Save as scene...**: name, button colour, fade and mode, and optionally a button on the first phone page. The scene stores the colours, not the photo, so it works like any other scene.
