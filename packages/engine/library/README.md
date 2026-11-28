# piDMX fixture library snapshot

Offline copy of the **Open Fixture Library** (https://open-fixture-library.org), downloaded 2026-11-28.

- Source: github.com/OpenLightingProject/open-fixture-library, commit d4cc0dd6 (2026-11-26)
- 666 fixtures from 138 manufacturers (Chauvet DJ, American DJ, Martin, Robe, generic and more)
- Licence: **MIT** (see OFL-LICENSE.txt). piDMX can bundle and redistribute it as long as that licence notice is kept with it.

## Files

| File | What it is |
|---|---|
| `ofl-snapshot-2026-11-26.json.gz` | Every fixture definition in one gzipped JSON file: `{ meta, manufacturers, fixtures: { "manufacturer/fixture": <OFL fixture JSON> } }`. About 4.5 MB unzipped. |
| `ofl-index-2026-11-26.json` | Small searchable list: id, manufacturer, name, categories, and each mode's channel count. Good for the "add fixture" search box. |
| `OFL-LICENSE.txt` | The MIT licence that must ship with the data. |

## How piDMX uses it

The fixture picker searches the index, then loads the full definition from the snapshot and runs it through the OFL import. Updating is just downloading a newer snapshot.
