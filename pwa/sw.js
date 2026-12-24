// Service worker de la web construida. scripts/construir-web.mjs sustituye su versión y su lista de archivos.
// Incluye la ruta: en el mismo dominio puede haber otras copias de esta web.
const PREFIJO_CACHE = "invisible-engine-web-" + new URL(self.registration.scope).pathname + "@";
const VERSION = "__VERSION__";
const ARCHIVOS = __ARCHIVOS__;
const HUELLAS = __HUELLAS__;
// Se guardan la primera vez que se piden, no al instalar: solo los necesita quien abre una escena 3D.
const DIFERIDOS = __DIFERIDOS__;
const HUELLAS_DIFERIDAS = __HUELLAS_DIFERIDAS__;
const CACHE = PREFIJO_CACHE + VERSION;

self.addEventListener("install", evento => {
  evento.waitUntil((async () => {
    // Al volver a una versión anterior, su caché puede seguir en uso: no se descarga ni se borra.
    const existia = await caches.has(CACHE);
    const cache = await caches.open(CACHE);
    if (existia) {
      const guardados = await Promise.all(ARCHIVOS.map(ruta =>
        cache.match(new URL(ruta, self.registration.scope).href)));
      if (guardados.every(Boolean)) return;
    }
    try {
      // Sin caché HTTP y con huella: si falta un archivo o es de otra versión, la instalación completa falla.
      await cache.addAll(ARCHIVOS.map((ruta, i) =>
        new Request(new URL(ruta, self.registration.scope).href, { cache: "reload", integrity: HUELLAS[i] })
      ));
    } catch (error) {
      if (!existia) await caches.delete(CACHE);
      throw error;
    }
  })());
});

self.addEventListener("activate", evento => {
  evento.waitUntil((async () => {
    const nombres = await caches.keys();
    await Promise.all(nombres
      .filter(nombre => nombre.startsWith(PREFIJO_CACHE) && nombre !== CACHE)
      .map(nombre => caches.delete(nombre)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", evento => {
  const solicitud = evento.request;
  if (solicitud.method !== "GET") return;
  const alcance = new URL(self.registration.scope);
  const url = new URL(solicitud.url);
  if (url.origin !== alcance.origin) return;
  if (!url.pathname.startsWith(alcance.pathname)) return;
  let relativa = url.pathname.slice(alcance.pathname.length);
  if (relativa === "" || relativa.endsWith("/")) relativa += "index.html";
  evento.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const guardada = await cache.match(new URL(relativa, alcance).href);
    if (guardada) return guardada;
    const indice = DIFERIDOS.indexOf(relativa);
    if (indice < 0) return fetch(solicitud);
    try {
      const respuesta = await fetch(new Request(new URL(relativa, alcance).href, {
        cache: "reload", integrity: HUELLAS_DIFERIDAS[indice], credentials: "same-origin"
      }));
      if (respuesta.ok) await cache.put(new URL(relativa, alcance).href, respuesta.clone());
      return respuesta;
    } catch {
      return fetch(solicitud);
    }
  })());
});
