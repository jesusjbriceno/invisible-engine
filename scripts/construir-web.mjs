#!/usr/bin/env node
// Prepara en _site/ los archivos del visor y Studio para un alojamiento
// estático como GitHub Pages: npm run construir:web
//
// Un alojamiento estático no envía las cabeceras de servir-visor.mjs, así que
// cada página lleva su política de seguridad en etiquetas meta. Además, solo la
// web construida es PWA: añade el manifiesto, los iconos y el registro del
// service worker, y genera sw.js con la lista completa de archivos y su versión.

import { createHash } from "node:crypto";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cspDeHtml } from "../servir-visor.mjs";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EXTENSIONES = new Set([".html", ".js", ".css", ".json", ".svg", ".woff2", ".txt", ".glb"]);
// Código y modelos 3D: solo los necesita quien abre una escena v2, así que se
// guardan en la caché la primera vez que se piden, no al instalar.
const esDiferido = archivo => archivo === "escena3d.js" || archivo.endsWith(".glb");
// Capturas y pruebas del equipo: nunca se publican.
const PRIVADAS = new Set([path.join("escenarios", "local")]);
// Orígenes de la PWA y su ruta dentro de la web publicada.
const ARCHIVOS_PWA = [
  ["icono.svg", "iconos/icono.svg"],
  ["icono-180.png", "iconos/icono-180.png"],
  ["icono-192.png", "iconos/icono-192.png"],
  ["icono-512.png", "iconos/icono-512.png"],
  ["icono-512-adaptable.png", "iconos/icono-512-adaptable.png"],
  ["manifiesto.webmanifest", "manifest.webmanifest"],
  ["registro.js", "registro.js"]
];

function prefijoRelativo(ruta) {
  return "../".repeat(ruta.split(path.sep).length - 1);
}

export function protegerHtml(html, prefijo = "") {
  const marca = /<meta charset="utf-8">/i;
  if (!marca.test(html)) throw new Error('La página no contiene <meta charset="utf-8">');
  // Los navegadores no admiten frame-ancestors en una etiqueta meta. La política
  // incluye font-src 'self' para las fuentes alojadas que se copian con la web.
  const csp = cspDeHtml(html).replace(/ frame-ancestors [^;]*;/, "");
  const pwa =
    `<link rel="manifest" href="${prefijo}manifest.webmanifest">` +
    `<link rel="icon" type="image/svg+xml" href="${prefijo}iconos/icono.svg">` +
    `<link rel="apple-touch-icon" href="${prefijo}iconos/icono-180.png">` +
    `<script src="${prefijo}registro.js" defer></script>`;
  return html.replace(marca, etiqueta => etiqueta +
    `<meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="referrer" content="no-referrer">${pwa}`);
}

async function copiar(origen, destino, relativa = "") {
  for (const entrada of await readdir(path.join(origen, relativa), { withFileTypes: true })) {
    const ruta = path.join(relativa, entrada.name);
    if (PRIVADAS.has(ruta.toLowerCase()) || entrada.name.startsWith(".") || /\.privado(\.|$)/i.test(entrada.name)) continue;
    if (entrada.isDirectory()) {
      await copiar(origen, destino, ruta);
    } else if (entrada.isFile() && EXTENSIONES.has(path.extname(entrada.name))) {
      const salida = path.join(destino, ruta);
      await mkdir(path.dirname(salida), { recursive: true });
      if (path.extname(ruta) === ".html") {
        await writeFile(salida, protegerHtml(await readFile(path.join(origen, ruta), "utf8"), prefijoRelativo(ruta)));
      } else {
        await cp(path.join(origen, ruta), salida);
      }
    }
  }
}

async function listar(directorio, relativa = "") {
  const archivos = [];
  for (const entrada of await readdir(path.join(directorio, relativa), { withFileTypes: true })) {
    const ruta = relativa ? path.join(relativa, entrada.name) : entrada.name;
    if (entrada.isDirectory()) archivos.push(...await listar(directorio, ruta));
    else if (entrada.isFile()) archivos.push(ruta.split(path.sep).join("/"));
  }
  return archivos.sort();
}

async function generarServiceWorker({ pwa, destino }) {
  const plantilla = await readFile(path.join(pwa, "sw.js"), "utf8");
  const archivos = (await listar(destino)).filter(archivo => archivo !== "sw.js");
  const huella = createHash("sha256");
  huella.update(plantilla);
  const huellasPorArchivo = new Map();
  for (const archivo of archivos) {
    const contenido = await readFile(path.join(destino, archivo));
    huella.update("\0" + archivo + "\0");
    huella.update(contenido);
    huellasPorArchivo.set(archivo, "sha256-" + createHash("sha256").update(contenido).digest("base64"));
  }
  const precargados = archivos.filter(archivo => !esDiferido(archivo));
  const diferidos = archivos.filter(esDiferido);
  const huellas = precargados.map(archivo => huellasPorArchivo.get(archivo));
  const huellasDiferidas = diferidos.map(archivo => huellasPorArchivo.get(archivo));
  const version = huella.digest("hex");
  const sw = plantilla
    .replace("__VERSION__", version)
    .replace("__ARCHIVOS__", () => JSON.stringify(precargados))
    .replace("__HUELLAS__", () => JSON.stringify(huellas))
    .replace("__DIFERIDOS__", () => JSON.stringify(diferidos))
    .replace("__HUELLAS_DIFERIDAS__", () => JSON.stringify(huellasDiferidas));
  await writeFile(path.join(destino, "sw.js"), sw);
}

export async function construirWeb({ origen = path.join(raiz, "visor"), destino, pwa = path.join(raiz, "pwa") }) {
  await mkdir(destino, { recursive: true });
  await copiar(origen, destino);
  for (const archivo of ["LICENSE", "NOTICE"]) await cp(path.join(raiz, archivo), path.join(destino, archivo));
  for (const [fuente, salida] of ARCHIVOS_PWA) {
    const rutaSalida = path.join(destino, salida);
    await mkdir(path.dirname(rutaSalida), { recursive: true });
    await cp(path.join(pwa, fuente), rutaSalida);
  }
  await generarServiceWorker({ pwa, destino });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const destino = path.join(raiz, "_site");
  await rm(destino, { recursive: true, force: true });
  await construirWeb({ destino });
  console.log("Web preparada en", destino);
}
