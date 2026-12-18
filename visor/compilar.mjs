import { readFileSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

for (const nombre of ["motor", "visor"]) {
  const fuente = readFileSync(new URL(nombre + ".ts", import.meta.url), "utf8");
  writeFileSync(new URL(nombre + ".js", import.meta.url), stripTypeScriptTypes(fuente));
}
