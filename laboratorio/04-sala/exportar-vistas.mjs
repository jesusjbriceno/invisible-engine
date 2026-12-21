import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {render} from "./render.mjs";

const carpeta = new URL("../../visor/escenarios/sala/", import.meta.url);
const sala = JSON.parse(readFileSync(new URL("escenario.json", carpeta), "utf8"));
mkdirSync(new URL("vistas/", carpeta), {recursive:true});
for (const nodo of Object.values(sala.nodos)) {
  for (const [rumbo, ruta] of Object.entries({...nodo.vistas, ...nodo.intermedias})) {
    writeFileSync(new URL(ruta, carpeta), render(...nodo.xy, Number(rumbo)));
  }
}
