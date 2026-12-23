#!/usr/bin/env node
// Clave de contenido de la imagen: `src-` y 12 cifras del sha256 de los archivos
// versionados que entran en ella. /healthz la devuelve, y así se sabe si el
// contenedor en marcha es el que se acaba de publicar.
//
//   node scripts/clave-contenido.mjs
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Todo lo que copia el Dockerfile. tests/publicacion.test.mjs lo comprueba.
export const ENTRADAS = [
  ".dockerignore", "Dockerfile", "LICENSE", "NOTICE", "deploy/nginx",
  "package-lock.json", "package.json", "pwa", "scripts/construir-web.mjs",
  "servir-visor.mjs", "visor"
];

export function claveContenido(raiz = RAIZ) {
  const lista = execFileSync("git", ["ls-tree", "-r", "-z", "--full-tree", "HEAD", "--", ...ENTRADAS],
    { cwd: raiz, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const rutas = lista.split("\0").filter(Boolean).map(linea => linea.slice(linea.indexOf("\t") + 1));
  for (const entrada of ENTRADAS) {
    if (!rutas.some(ruta => ruta === entrada || ruta.startsWith(entrada + "/"))) {
      throw new Error(`${entrada} no está en el último commit`);
    }
  }
  return "src-" + createHash("sha256").update(lista).digest("hex").slice(0, 12);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(claveContenido());
}
