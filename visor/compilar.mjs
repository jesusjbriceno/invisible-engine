import { readFileSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

for (const nombre of ["motor", "visor", "studio/proyecto"]) {
  const fuente = readFileSync(new URL(nombre + ".ts", import.meta.url), "utf8");
  const generado = stripTypeScriptTypes(fuente);
  const salida = nombre.startsWith("studio/") ? generado.replace(/[ \t]+$/gm, "") : generado;
  writeFileSync(new URL(nombre + ".js", import.meta.url), salida);
}
