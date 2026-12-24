import test from "node:test";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { construirWeb } from "../scripts/construir-web.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function temporal(t) {
  const base = await mkdtemp(path.join(os.tmpdir(), "pwa-"));
  t.after(() => rm(base, { recursive: true, force: true }));
  return base;
}

const listar = async dir => (await readdir(dir, { recursive: true, withFileTypes: true }))
  .filter(e => e.isFile())
  .map(e => path.relative(dir, path.join(e.parentPath, e.name)).split(path.sep).join("/"))
  .sort();

const leerVersion = sw => /const VERSION = "([^"]+)";/.exec(sw)?.[1];
const leerArchivos = sw => JSON.parse(/const ARCHIVOS = (\[[^\n]*\]);/.exec(sw)?.[1] ?? "null");
const leerDiferidos = sw => JSON.parse(/const DIFERIDOS = (\[[^\n]*\]);/.exec(sw)?.[1] ?? "null");

function dimensionesPng(datos) {
  assert.equal(datos.subarray(1, 4).toString("ascii"), "PNG");
  return { ancho: datos.readUInt32BE(16), alto: datos.readUInt32BE(20) };
}

test("La web construida incluye un manifiesto en español, iconos propios y el registro", async t => {
  const destino = path.join(await temporal(t), "sitio");
  await construirWeb({ destino });

  const manifiesto = JSON.parse(await readFile(path.join(destino, "manifest.webmanifest"), "utf8"));
  assert.equal(manifiesto.name, "Invisible Engine Studio");
  assert.equal(manifiesto.lang, "es");
  assert.equal(manifiesto.start_url, "studio/");
  assert.equal(manifiesto.scope, "./");
  assert.equal(manifiesto.background_color, "#fffdf8");
  assert.equal(manifiesto.theme_color, "#242b46");
  for (const url of [manifiesto.start_url, manifiesto.scope, ...manifiesto.icons.map(i => i.src)]) {
    assert.doesNotMatch(url, /^(?:[a-z]+:|\/)/i, "las rutas del manifiesto son relativas: " + url);
  }

  const iconos = manifiesto.icons;
  for (const [src, ancho, alto] of [
    ["iconos/icono-180.png", 180, 180],
    ["iconos/icono-192.png", 192, 192],
    ["iconos/icono-512.png", 512, 512],
    ["iconos/icono-512-adaptable.png", 512, 512]
  ]) {
    assert.ok(iconos.some(i => i.src === src && i.type === "image/png"), src);
    const png = await readFile(path.join(destino, src));
    assert.deepEqual(dimensionesPng(png), { ancho, alto }, src);
  }
  assert.ok(iconos.some(i => i.src === "iconos/icono-512-adaptable.png" && i.purpose === "maskable"));
  assert.ok(iconos.some(i => i.src === "iconos/icono.svg" && i.type === "image/svg+xml"));

  const svg = await readFile(path.join(destino, "iconos", "icono.svg"), "utf8");
  assert.doesNotMatch(svg, /<text\b/i, "el rombo se dibuja con formas");
  assert.match(svg, /<(?:path|polygon)\b/);
  assert.match(svg, /<rect[^>]*fill="#242b46"/);
  assert.match(svg, /<path[^>]*fill="#f5d34e"/);
  assert.match(svg, /<path[^>]*fill="#fffdf8"/);
  assert.match(svg, /<path[^>]*fill="#c7e5ec"/);
  assert.match(svg, /fill-rule="evenodd"/);
  assert.doesNotMatch(svg, /#111719|#a2eccb/i);
});

test("Cada página construida enlaza manifiesto, iconos y registro externo según su profundidad", async t => {
  const destino = path.join(await temporal(t), "sitio");
  await construirWeb({ destino });

  for (const [pagina, prefijo] of [["index.html", ""], ["studio/index.html", "../"]]) {
    const html = await readFile(path.join(destino, pagina), "utf8");
    const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(html)?.[1];
    assert.match(csp, /manifest-src 'self'/);
    assert.match(csp, /worker-src 'self'/);
    assert.ok(html.indexOf(csp) < html.search(/<(script|link|style)\b/), "la CSP va antes que cualquier recurso");
    assert.ok(html.includes(`<link rel="manifest" href="${prefijo}manifest.webmanifest">`), pagina);
    assert.ok(html.includes(`<link rel="icon" type="image/svg+xml" href="${prefijo}iconos/icono.svg">`), pagina);
    assert.ok(html.includes(`<link rel="apple-touch-icon" href="${prefijo}iconos/icono-180.png">`), pagina);
    assert.ok(html.includes(`<script src="${prefijo}registro.js" defer></script>`), pagina);
    assert.doesNotMatch(html, /navigator\.serviceWorker|serviceWorker\.register/);
  }

  for (const archivo of ["index.html", "studio/index.html"]) {
    const fuente = await readFile(path.join(RAIZ, "visor", archivo), "utf8");
    assert.doesNotMatch(fuente, /manifest\.webmanifest|registro\.js|serviceWorker|sw\.js/, archivo);
  }

  const registro = await readFile(path.join(destino, "registro.js"), "utf8");
  assert.match(registro, /serviceWorker\.register/);
  assert.match(registro, /\.catch\(/);
});

test("sw.js precachea todos los archivos publicados menos él mismo y es determinista", async t => {
  const base = await temporal(t);
  const destinoA = path.join(base, "sitio-a");
  const destinoB = path.join(base, "sitio-b");
  await construirWeb({ destino: destinoA });
  await construirWeb({ destino: destinoB });

  const swA = await readFile(path.join(destinoA, "sw.js"), "utf8");
  const swB = await readFile(path.join(destinoB, "sw.js"), "utf8");
  assert.equal(swA, swB, "la misma entrada produce el mismo sw.js");
  assert.ok(leerVersion(swA), "el worker declara su versión");

  const publicados = (await listar(destinoA)).filter(a => a !== "sw.js");
  const precargados = leerArchivos(swA);
  const diferidos = leerDiferidos(swA);
  assert.deepEqual([...precargados, ...diferidos].sort(), publicados);
  assert.ok(!precargados.includes("sw.js"));
  assert.deepEqual(diferidos, ["escena3d.js"], "el código 3D no se precarga al instalar");
  assert.ok(!precargados.includes("escena3d.js"));
  for (const esperado of [
    "index.html", "studio/index.html", "visor.js", "studio/autoguardado.js",
    "escenarios/sala/escenario.json", "escenarios/galeria/vistas/umbral-0.svg",
    "manifest.webmanifest", "iconos/icono-512.png", "registro.js", "LICENSE", "NOTICE",
    "marca.css", "fuentes/dm-sans-latin-wght-normal.woff2",
    "fuentes/space-grotesk-latin-wght-normal.woff2",
    "fuentes/DM-Sans-OFL.txt", "fuentes/Space-Grotesk-OFL.txt"
  ]) {
    assert.ok(leerArchivos(swA).includes(esperado), esperado);
  }
  assert.match(swA, /invisible-engine-web-/);
  assert.doesNotMatch(swA, /skipWaiting\s*\(/);
  assert.match(swA, /cache:\s*"reload"|cache:\s*"no-store"/);
  assert.match(swA, /integrity: HUELLAS_DIFERIDAS\[indice\]/);
});

test("La versión cambia al cambiar un archivo precacheado o la lógica del worker", async t => {
  const base = await temporal(t);
  const origen = path.join(base, "origen");
  await mkdir(origen, { recursive: true });
  await writeFile(path.join(origen, "index.html"), '<!doctype html><html><meta charset="utf-8"><title>Prueba</title></html>');
  await writeFile(path.join(origen, "app.js"), "console.log('uno');\n");

  const destino1 = path.join(base, "sitio-1");
  await construirWeb({ origen, destino: destino1 });
  const version1 = leerVersion(await readFile(path.join(destino1, "sw.js"), "utf8"));

  await writeFile(path.join(origen, "app.js"), "console.log('dos');\n");
  const destino2 = path.join(base, "sitio-2");
  await construirWeb({ origen, destino: destino2 });
  const version2 = leerVersion(await readFile(path.join(destino2, "sw.js"), "utf8"));
  assert.ok(version1 && version2);
  assert.notEqual(version2, version1, "cambia un archivo precacheado");

  const pwa = path.join(base, "pwa");
  await cp(path.join(RAIZ, "pwa"), pwa, { recursive: true });
  const plantilla = await readFile(path.join(pwa, "sw.js"), "utf8");
  await writeFile(path.join(pwa, "sw.js"), plantilla + "\n// lógica nueva\n");
  const destino3 = path.join(base, "sitio-3");
  await construirWeb({ origen, destino: destino3, pwa });
  const version3 = leerVersion(await readFile(path.join(destino3, "sw.js"), "utf8"));
  assert.ok(version3);
  assert.notEqual(version3, version2, "cambia la lógica del worker");

  const destino4 = path.join(base, "sitio-4");
  await construirWeb({ origen, destino: destino4, pwa });
  assert.equal(
    await readFile(path.join(destino4, "sw.js"), "utf8"),
    await readFile(path.join(destino3, "sw.js"), "utf8"),
    "sigue siendo determinista"
  );
});
