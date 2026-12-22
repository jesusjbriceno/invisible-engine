#!/usr/bin/env node
// Prepara en _site/ los archivos del visor y Studio para un alojamiento
// estático como GitHub Pages: npm run construir:web
//
// Un alojamiento estático no envía las cabeceras de servir-visor.mjs, así que
// cada página lleva su política de seguridad en etiquetas meta.

import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cspDeHtml } from "../servir-visor.mjs";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EXTENSIONES = new Set([".html", ".js", ".css", ".json", ".svg"]);
// Capturas y pruebas del equipo: nunca se publican.
const PRIVADAS = new Set([path.join("escenarios", "local")]);

export function protegerHtml(html) {
  const marca = /<meta charset="utf-8">/i;
  if (!marca.test(html)) throw new Error('La página no contiene <meta charset="utf-8">');
  // Los navegadores no admiten frame-ancestors en una etiqueta meta.
  const csp = cspDeHtml(html).replace(/ frame-ancestors [^;]*;/, "");
  return html.replace(marca, etiqueta => etiqueta +
    `<meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="referrer" content="no-referrer">`);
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
        await writeFile(salida, protegerHtml(await readFile(path.join(origen, ruta), "utf8")));
      } else {
        await cp(path.join(origen, ruta), salida);
      }
    }
  }
}

export async function construirWeb({ origen = path.join(raiz, "visor"), destino }) {
  await mkdir(destino, { recursive: true });
  await copiar(origen, destino);
  for (const archivo of ["LICENSE", "NOTICE"]) await cp(path.join(raiz, archivo), path.join(destino, archivo));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const destino = path.join(raiz, "_site");
  await rm(destino, { recursive: true, force: true });
  await construirWeb({ destino });
  console.log("Web preparada en", destino);
}
