# Invisible Engine

[Español](README.md)

Experimental browser engine for walking through linked still images. A directed graph controls movement. The viewer updates position and heading after each successful transition.

Run `node servir-visor.mjs` with Node.js 24 from the repository root. The server binds to all network interfaces. Open [the room](http://localhost:8174/), [the gallery](http://localhost:8174/index.html?escenario=escenarios/galeria/escenario.json) or [Studio](http://localhost:8174/studio/index.html). Use arrows to walk and turn, Q/E to sidestep.

Studio saves editable drafts with embedded images. The viewer requires a separate [v1 manifest](visor/escenarios/galeria/escenario.json) with four cardinal views per node by default. Enable **Permitir vistas parciales** for sparse coverage (`vistasParciales: true`). Provide the initial view, one or more views per node and a common heading for each linked pair. Turns skip missing views. Steps require the current heading at the destination. Choose **Exportar escenario** to save a self-contained v1 JSON file, then open it in the [viewer](http://localhost:8174/?abrir). Each grid cell represents one metre.

## Development

The v1 manifest contract, units, URL policy, limits and compatibility are documented in [docs/contrato-v1.md](docs/contrato-v1.md). Rebuild the distributed JavaScript with `node visor/compilar.mjs` and run `node --test` to verify the examples.

Pre-release. License pending approval. Author: Jesús Briceño.
