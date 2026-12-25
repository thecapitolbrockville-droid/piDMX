# Boards

Open **Boards** from Setup, from the phone's Play page, or at `http://<engine>/boards`. The same boards show on every screen, and every screen stays in step.

| Board | For |
| --- | --- |
| Lanes | Running the floor: a strip per lane, the rest of the room, looks, memory keys |
| Party | One big Party lighting button, with moves, colours, energy, tempo and hits |
| Game night | Bullseye, kill shot, winner, countdown and two-lane face-offs |
| Programming | Pick lights on the room map, set their channels, store looks, set lane states |
| Pocket | The essentials, sized for a phone |

## Running lanes

- **Start** begins a session of the length shown at the top of the group. The lane changes to *Last call* near the end and *Time's up* at the end. **End** gives the lane back to the house look.
- Press a **lane number** to link it. Linked lanes share faders, colours and Start. The bar at the bottom shows what is linked.
- **More** in that bar adds time, marks the lane ready or cleaning, and balances target, seating and UV.

## Target guard and Blackout

**Target guard** keeps targets at 70% or brighter on lanes in play, whatever the party, strobe, drop or master fader is doing, and after time runs out until staff change the lane. **Blackout** still turns everything off, but has to be held for one second while anyone is throwing. The guard controls lights only. It is not a safety system.

## Making a board (PC only)

- **Customize** lets you drag controls, resize them from the corner, and add more from the tray. **+** makes a new board.
- **Record**, then a memory key, stores what the board is doing now. Recalling a key never ends a lane's session.
- **Copy to / from a file** moves a layout between venues.

Lanes come from the show's lane list, or from the patch, so the boards fit any number of lanes.

## For developers

Board layouts are data in `Show.boards`; live state is `LiveState.board`. Rules and light output are in `packages/core/src/boards.ts`, controls in `packages/web/src/boards/controls.ts`. `tools/build-boards-demo.mjs` builds a stand-alone page with the engine and 3D room inside.
