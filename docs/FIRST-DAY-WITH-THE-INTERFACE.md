# First day with the USB-DMX interface

What to do when the ENTTEC DMX USB Pro (or a "Pro"-style copy) arrives. Allow about 30 minutes.

## What you need

- The interface and its USB cable.
- The DMX cable that now goes from the Obey 70 to the first light. (Most interfaces have a 5-pin socket. If yours is 5-pin and the cable is 3-pin, you need a 5-pin to 3-pin adapter.)
- The PC with piDMX on it (or the Pi, once it's set up).

## Steps

1. **Start piDMX.** On the PC, double-click `deploy\start-pc.bat`. The setup screen opens in the browser.
2. **Plug the interface into USB.** Windows installs the driver by itself the first time (it shows up as a "USB Serial Port"). If it doesn't, install the FTDI "VCP" driver from ftdichip.com.
3. **Pick it as the output.** Go to **Outputs & monitor**. Under Universe 1, change "Simulated" to **USB-DMX (ENTTEC Pro style)** and leave it on **Find it automatically**. Within a few seconds the Status box should say something like *"ENTTEC Pro-style interface on COM3, serial 2345678, firmware 1.44: sending"* with a green dot.
   - If it says it **"did not answer like an ENTTEC DMX USB Pro"**, the box is a basic "Open DMX" cable. Tell me, because piDMX doesn't drive those yet.
   - If it says **"No USB-DMX interface found"**, try another USB port, check Device Manager for a "USB Serial Port (COMx)", and pick that COM port from the list.
4. **Swap the cable.** Unplug the DMX cable from the **DMX OUT** of the Obey 70 and plug it into the interface. Nothing else changes: the lights keep the addresses they already have, and piDMX's patch matches them. (Keep the Obey 70 nearby as a backup. To go back, just move the cable back.)
5. **Check every light.** On the same screen, press **Check every light, step by step**. Each light comes on full white in turn, and the screen shows which light it should be, its address and its Obey 70 button. Press **Next** for each one.
   - If the **wrong light** comes on, that light's address is set differently from the patch sheet. Fix the address on the light (or in the Patch screen).
   - If **nothing** comes on, check that light's cable and that it is in DMX mode.
   - If a light comes on in the **wrong colour or flickers**, its channel order is different from what piDMX expects. Note which one; the "What is this light?" wizard will sort it out.
6. **Fire a scene.** Open the phone screen (or the Program & scenes tab) and press **House (warm)**, then **Blue night**. The real lights and the 3D view should match.

## Things still to confirm with the real lights

These are guesses in the starting show. Run the **What is this light?** wizard on one of each, then tell me what you found:

- The **wall lights** (d353) and **wall desk** lights (d340): what each of their 8 channels does. Only "flash is on channel 7" is known.
- The **UV / White** lights (d017, d049 …): whether they really are dimmer, red, green, blue like the others.
- The **party light** (d305): how many channels it uses and what they do.

## If anything goes wrong

Press **Blackout** (top right) to make everything dark at once, or move the DMX cable back to the Obey 70. piDMX keeps its last look if the browser or phone disconnects, and it brings the last look back after a restart.
