import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";

const raiz = fileURLToPath(new URL("../", import.meta.url));
const leer = ruta => readFileSync(raiz + ruta, "utf8");

test("marca.css declara los tokens y las fuentes alojadas con su procedencia", () => {
  assert.ok(existsSync(raiz + "visor/marca.css"), "existe visor/marca.css");
  const css = leer("visor/marca.css");
  assert.match(css, /packages\/brand\/tokens\.css/);
  assert.match(css, /invisible-universe/);
  for (const color of ["#242b46", "#f5d34e", "#fffdf8", "#c7e5ec"]) {
    assert.ok(css.toLowerCase().includes(color), color);
  }
  assert.doesNotMatch(css.toLowerCase(), /#ed6b61/, "sin coral en la paleta del producto");
  assert.match(css, /@font-face\s*\{[^}]*font-family:\s*["']DM Sans Variable["'][^}]*fuentes\/dm-sans-latin-wght-normal\.woff2/s);
  assert.match(css, /@font-face\s*\{[^}]*font-family:\s*["']Space Grotesk Variable["'][^}]*fuentes\/space-grotesk-latin-wght-normal\.woff2/s);
});

test("las fuentes locales y sus licencias existen y se acreditan en NOTICE", () => {
  const fuentes = [
    "visor/fuentes/dm-sans-latin-wght-normal.woff2",
    "visor/fuentes/space-grotesk-latin-wght-normal.woff2"
  ];
  for (const ruta of fuentes) {
    assert.ok(existsSync(raiz + ruta), ruta);
    assert.ok(statSync(raiz + ruta).size > 10_000, ruta);
    assert.equal(readFileSync(raiz + ruta).subarray(0, 4).toString("ascii"), "wOF2", ruta);
  }
  for (const ruta of ["visor/fuentes/DM-Sans-OFL.txt", "visor/fuentes/Space-Grotesk-OFL.txt"]) {
    assert.ok(existsSync(raiz + ruta), ruta);
    assert.match(leer(ruta), /SIL Open Font License, Version 1\.1/);
  }
  const notice = leer("NOTICE");
  assert.match(notice, /DM Sans/);
  assert.match(notice, /Space Grotesk/);
  assert.match(notice, /SIL Open Font License/);
  assert.match(notice, /visor\/fuentes\/DM-Sans-OFL\.txt/);
  assert.match(notice, /visor\/fuentes\/Space-Grotesk-OFL\.txt/);
});

test("Studio y visor enlazan la marca y no conservan los colores anteriores", () => {
  const studio = leer("visor/studio/index.html");
  const visor = leer("visor/index.html");
  assert.match(studio, /<link[^>]+href="\.\.\/marca\.css"/);
  assert.match(visor, /<link[^>]+href="marca\.css"/);
  assert.doesNotMatch(studio, /#a2eccb|#95e5c4|#111719|#ed6b61/i);
  assert.doesNotMatch(visor, /#f5f2ea|#ae3429|#ed6b61/i);
});
