import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { construirWeb } from "../scripts/construir-web.mjs";

const PWA = [
  "iconos/icono-180.png", "iconos/icono-192.png", "iconos/icono-512-adaptable.png",
  "iconos/icono-512.png", "iconos/icono.svg", "manifest.webmanifest", "registro.js", "sw.js"
];

async function temporal(t) {
  const base = await mkdtemp(path.join(os.tmpdir(), "web-"));
  t.after(() => rm(base, { recursive: true, force: true }));
  return base;
}
const listar = async dir => (await readdir(dir, { recursive: true, withFileTypes: true }))
  .filter(e => e.isFile()).map(e => path.relative(dir, path.join(e.parentPath, e.name)).split(path.sep).join("/")).sort();

test("la web incluye visor, Studio, ejemplos y licencias", async t => {
  const destino = path.join(await temporal(t), "sitio");
  await construirWeb({ destino });
  const archivos = await listar(destino);
  for (const esperado of ["index.html", "visor.js", "visor.css", "motor.js", "escena3d.js", "escena.js", "contrato-v2.js", "studio/index.html", "studio/edicion.js",
    "escenarios/sala/escenario.json", "escenarios/galeria/vistas/umbral-0.svg", "LICENSE", "NOTICE",
    "marca.css", "fuentes/dm-sans-latin-wght-normal.woff2", "fuentes/space-grotesk-latin-wght-normal.woff2",
    "fuentes/DM-Sans-OFL.txt", "fuentes/Space-Grotesk-OFL.txt"]) {
    assert.ok(archivos.includes(esperado), esperado);
  }
  assert.deepEqual(archivos.filter(a => /\.(ts|mjs)$/.test(a) || a.startsWith("escenarios/local")), []);
});

test("la web no publica capturas locales, archivos privados ni fotografías", async t => {
  const base = await temporal(t);
  const origen = path.join(base, "visor"), destino = path.join(base, "sitio");
  await mkdir(path.join(origen, "escenarios", "local", "casa"), { recursive: true });
  for (const archivo of ["escenarios/local/casa/escenario.json", "borrador.privado.json", ".oculto.json", "foto.jpg", "motor.ts", "visor.js"]) {
    await writeFile(path.join(origen, archivo), "{}");
  }
  await construirWeb({ origen, destino });
  assert.deepEqual(await listar(destino), ["LICENSE", "NOTICE", ...PWA, "visor.js"].sort());
});

test("la web no publica privados con mayúsculas ni carpetas privadas", async t => {
  const base = await temporal(t);
  const origen = path.join(base, "visor"), destino = path.join(base, "sitio");
  for (const carpeta of ["x.privado", "escenarios/Local"]) await mkdir(path.join(origen, carpeta), { recursive: true });
  for (const archivo of ["a.PRIVADO.json", "x.privado/e.json", "escenarios/Local/e.json", "visor.js"]) {
    await writeFile(path.join(origen, archivo), "{}");
  }
  await construirWeb({ origen, destino });
  assert.deepEqual(await listar(destino), ["LICENSE", "NOTICE", ...PWA, "visor.js"].sort());
});

test("cada página lleva su política de seguridad y autoriza solo sus scripts", async t => {
  const destino = path.join(await temporal(t), "sitio");
  await construirWeb({ destino });
  for (const pagina of ["index.html", "studio/index.html"]) {
    const html = await readFile(path.join(destino, pagina), "utf8");
    const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(html)?.[1];
    assert.ok(csp, pagina);
    assert.ok(html.indexOf(csp) < html.search(/<(script|link|style)\b/), "la política va antes que cualquier recurso");
    assert.match(csp, /default-src 'none'.*connect-src 'self'.*form-action 'none'/);
    assert.match(csp, /manifest-src 'self'; worker-src 'self'/);
    assert.match(csp, /font-src 'self'/);
    assert.doesNotMatch(csp, /frame-ancestors/);
    const scriptSrc = /script-src ([^;]+)/.exec(csp)[1];
    assert.doesNotMatch(scriptSrc, /unsafe/);
    const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
      .map(m => `'sha256-${createHash("sha256").update(m[1]).digest("base64")}'`);
    assert.equal(scriptSrc, ["'self'", ...hashes].join(" "));
  }
});

test("la web publica el modelo GLB y el service worker no precarga el código 3D", async t => {
  const base = await temporal(t);
  const origen = path.join(base, "origen"), destino = path.join(base, "sitio");
  await mkdir(path.join(origen, "escenarios", "v2"), { recursive: true });
  await writeFile(path.join(origen, "escenarios", "v2", "escena.glb"), Buffer.from("glTF"));
  await writeFile(path.join(origen, "escenarios", "v2", "escenario.json"), "{}");
  await writeFile(path.join(origen, "escena3d.js"), "export {};");
  await writeFile(path.join(origen, "visor.js"), "export {};");
  await construirWeb({ origen, destino });
  assert.deepEqual(await listar(path.join(destino, "escenarios", "v2")), ["escena.glb", "escenario.json"]);
  const sw = await readFile(path.join(destino, "sw.js"), "utf8");
  const archivos = JSON.parse(/const ARCHIVOS = (\[.*?\]);/.exec(sw)[1]);
  const diferidos = JSON.parse(/const DIFERIDOS = (\[.*?\]);/.exec(sw)[1]);
  assert.ok(!archivos.includes("escena3d.js"), JSON.stringify(archivos));
  assert.ok(archivos.includes("visor.js"));
  assert.deepEqual(diferidos, ["escena3d.js", "escenarios/v2/escena.glb"]);
  const huellasDiferidas = JSON.parse(/const HUELLAS_DIFERIDAS = (\[.*?\]);/.exec(sw)[1]);
  assert.equal(huellasDiferidas.length, 2);
  assert.match(sw, /integrity: HUELLAS_DIFERIDAS\[indice\]/);
});
