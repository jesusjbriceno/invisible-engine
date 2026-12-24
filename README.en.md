# Invisible Engine

[Español](README.md)

Experimental browser engine for walking through linked still images. A directed graph controls movement. The viewer updates position and heading after each successful transition.

Use it online, with nothing to install: [Studio](https://engine.invisible-universe.com/studio/), [the room](https://engine.invisible-universe.com/) or [the gallery](https://engine.invisible-universe.com/?escenario=escenarios/galeria/escenario.json). Studio processes photos in your browser and never uploads them. It also saves the draft automatically on your device when the browser allows it; otherwise, save your draft before closing the tab.

Studio and the viewer are available in English and Spanish. The “EN”/“ES” button switches language instantly and remembers your choice; the first time, it depends on the domain (`.es` in Spanish, `.com` in English) or, on any other domain, on your browser. To link to a specific language, add `?idioma=en` or `?idioma=es` to the address. Names and labels in your scenarios are shown as you wrote them; only the two examples are translated.

You can also install Studio as a web app (PWA) from the browser (“Install app” in Chrome or Edge, “Add to Home Screen” in Safari) and use it offline after the first visit. The installed app opens Studio and its scope also covers the viewer. Installation and offline mode are only available in the built site from `npm run construir:web`, not in the source pages or when opening the HTML as a file. Updates download in the background and are not applied until you close every open tab of the app; the next time you open it, it uses the new version.

To run it locally, download the source of a [published version](https://github.com/jesusjbriceno/invisible-engine/releases) or clone the repository. Run `node servir-visor.mjs` with Node.js 24 from the repository root; no dependencies need installing. The server listens on `127.0.0.1:8174` by default. To test from the local network, run `VISOR_HOST=0.0.0.0 node servir-visor.mjs` only on a trusted network. Open [the room](http://localhost:8174/), [the gallery](http://localhost:8174/index.html?escenario=escenarios/galeria/escenario.json) or [Studio](http://localhost:8174/studio/index.html). Use arrows to walk and turn, Q/E to sidestep.

Studio groups editing into the Position, Images and Pending tabs. The image bank and capture guide live in Images; the guide opens automatically when a photo is vertical or square. Allow partial views and the pending list live in Pending, and on phones project actions are grouped in the Project menu.

Studio saves editable drafts with embedded images and automatically keeps the full draft, photos included, on your device after each change, grouping consecutive edits; reopening Studio restores it and says so in the status, still pending download. Opening a file validates the draft first: malformed files show guidance and keep the active project, and replacing unsaved changes still asks for confirmation. Saving and reopening preserves all supported data and extra fields. If you open a v1 scenario in Studio, the message points you to the viewer; opening a Studio draft in the viewer points you back to Studio to export it. The viewer requires a separate [v1 manifest](visor/escenarios/galeria/escenario.json) with four cardinal views per node by default. Enable **Permitir vistas parciales** in the Pendientes tab for sparse coverage (`vistasParciales: true`). Provide the initial view, one or more views per node and a common heading for each linked pair. Turns skip missing views. Steps require the current heading at the destination. Choose **Exportar escenario** to save a self-contained v1 JSON file, then open it in the [viewer](http://localhost:8174/?abrir). Final exports are validated with the viewer's motor on an independent copy and keep supported scenario fields such as cartelas and intermediate views without modifying the draft or rewriting original relative references (for example, an intermediate view under `file:///`). Deleting a position removes only its associated cartelas, so reusing its identifier never reassigns them; undo restores the position, its links and its cartelas. Each grid cell represents one metre.

Each grid cell represents one metre.

## Capture from Blender

With Blender 4.2 or newer installed, `npm run capturar -- ruta/al/escenario.blend` walks the scene by itself (no AI) and leaves the result ready for the viewer: images and a v1 `escenario.json` under `visor/escenarios/local/<title>/`, printing the URL to open it at the end. Adjust the start point (`--inicio`), distance between positions (`--distancia`), camera height (`--altura`), field of view (`--fov`), resolution (`--resolucion`), zone (`--zona`) and render engine (`--motor`). Try `--simular` first and read the requirements and limits in [docs/captura-blender.md](docs/captura-blender.md). Scripts embedded in the `.blend` never run and the file is not modified.

## Convert to a 3D scene

With Blender 4.2 or newer installed, `npm run convertir -- ruta/al/escenario.blend` turns the `.blend` into a data-driven 3D scene: a quantized `escena.glb` model and a v2 `escenario.json` manifest under `visor/escenarios/local/<title>/`. The model origin sits on the start floor, in metres, and lights, positions and model share the same frame. Adjust `--inicio`, `--distancia`, `--altura`, `--fov`, `--zona`, `--max-posiciones` and other options; try `--simular` first. Procedural materials need baking and lights do not look the same as in Cycles. Read the guide in [docs/convertir-blender.md](docs/convertir-blender.md) and the format in [docs/contrato-v2.md](docs/contrato-v2.md). The viewer and Studio do not open v2 scenes yet; photo-based v1 tours keep working as before. Scripts embedded in the `.blend` never run and the file is not modified.

## Development

Studio logic is split into TypeScript modules: [proyecto.ts](visor/studio/proyecto.ts) owns the initial project, draft validation, reading and serialization; [edicion.ts](visor/studio/edicion.ts) owns editing operations, history and navigation using the motor rules; and [exportar.ts](visor/studio/exportar.ts) owns conversion, final scenario validation and the lightweight permissive navigation projection (it omits cartelas and intermediate views and does not serialize them per key press); [autoguardado.ts](visor/studio/autoguardado.ts) holds the automatic IndexedDB saving with injectable timers and locks. They ship as classic scripts (`proyecto.js`, `exportar.js`, `edicion.js`, `autoguardado.js`) plus `visor/studio/motor.js`, a classic adapter generated from the same `motor.ts` so Studio still works when its HTML is opened directly with `file://`. The v1 manifest contract, units, URL policy, limits and compatibility are documented in [docs/contrato-v1.md](docs/contrato-v1.md). Rebuild the distributed JavaScript with `node visor/compilar.mjs` and run `node --test` to verify the examples.

## License

© 2026 Jesús Briceño. Initial development (0.x), under [Apache 2.0](LICENSE). You may use, modify and distribute it, including commercially. When redistributing, include the license, mark the files you changed and keep the notices in [NOTICE](NOTICE).

The DM Sans and Space Grotesk fonts under `visor/fuentes/` are distributed under the SIL Open Font License 1.1, with their licenses and notice in [NOTICE](NOTICE).

The exception is [blender/capturar.py](blender/capturar.py) and [blender/convertir.py](blender/convertir.py), which use the Blender API and are distributed under [GPL 3.0 or later](blender/LICENSE-GPL-3.0.txt), as [Blender requires](https://www.blender.org/support/faq/). Notices for the local conversion dependencies are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
