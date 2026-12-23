#!/usr/bin/env node
// Prepara en _site/ una web que solo lleva a la dirección nueva, para dejar de
// servir la antigua en GitHub Pages:
//
//   node scripts/construir-redireccion.mjs https://engine.example.com

import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// GitHub Pages no permite redirigir desde el servidor. El script conserva los
// parámetros, como ?escenario=; sin JavaScript, se llega a la portada.
const pagina = nueva => `<!doctype html>
<html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Invisible Engine</title>
<meta name="robots" content="noindex"><link rel="canonical" href="${nueva}">
<script>location.replace(${JSON.stringify(nueva)} + location.search + location.hash)</script>
<noscript><meta http-equiv="refresh" content="0;url=${nueva}"></noscript>
<p>Invisible Engine está ahora en <a href="${nueva}">${nueva}</a>.</p>
<p lang="en">Invisible Engine has moved to <a href="${nueva}">${nueva}</a>.</p>
</html>
`;

// Quien ya visitó la web antigua la sigue viendo desde la copia de su navegador.
// Este service worker la sustituye al cerrar sus pestañas, sin interrumpir el
// trabajo abierto: borra la copia, se da de baja y deja pasar la redirección.
const SERVICE_WORKER = `const PREFIJO = "invisible-engine-web-" + new URL(self.registration.scope).pathname + "@";
self.addEventListener("activate", evento => {
  evento.waitUntil((async () => {
    const nombres = await caches.keys();
    await Promise.all(nombres.filter(nombre => nombre.startsWith(PREFIJO)).map(nombre => caches.delete(nombre)));
    await self.registration.unregister();
  })());
});
`;

export async function construirRedireccion({ destino, direccion }) {
  const url = URL.canParse(direccion) ? new URL(direccion) : null;
  if (url?.protocol !== "https:" || url.href !== url.origin + "/") {
    throw new Error("La dirección nueva debe ser como https://engine.example.com, sin ruta ni parámetros");
  }
  await rm(destino, { recursive: true, force: true });
  await mkdir(path.join(destino, "studio"), { recursive: true });
  await writeFile(path.join(destino, "index.html"), pagina(url.href));
  await writeFile(path.join(destino, "studio", "index.html"), pagina(url.href + "studio/"));
  await writeFile(path.join(destino, "404.html"), pagina(url.href));
  await writeFile(path.join(destino, "sw.js"), SERVICE_WORKER);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const destino = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "_site");
  await construirRedireccion({ destino, direccion: process.argv[2] });
  console.log("Redirección preparada en", destino);
}
