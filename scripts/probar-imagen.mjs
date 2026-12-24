#!/usr/bin/env node
// Prueba de humo de la imagen de Invisible Engine.
//
// Uso:
//   node scripts/probar-imagen.mjs [etiqueta]
//
// Sin etiqueta construye la imagen local (invisible-engine:local) desde la raíz
// del repositorio. Con etiqueta prueba esa imagen ya construida. Arranca sus
// propios contenedores en puertos libres, comprueba las reglas de la imagen y
// siempre retira los contenedores que ha creado. Si Docker no está disponible,
// termina con un error explicado.

import http from "node:http";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ETIQUETA_POR_DEFECTO = "invisible-engine:local";

const SEGURIDAD = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
  "cross-origin-opener-policy": "same-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "content-security-policy": "frame-ancestors 'none'"
};

let total = 0;
let arrancados = 0;
const contenedores = [];

const dormir = ms => new Promise(resolve => setTimeout(resolve, ms));

function afirmar(condicion, mensaje) {
  total += 1;
  if (!condicion) throw new Error(mensaje);
}

function docker(args, { heredar = false, permitirFallo = false, cwd = RAIZ } = {}) {
  const resultado = spawnSync("docker", args, {
    cwd,
    encoding: "utf8",
    stdio: heredar ? "inherit" : "pipe"
  });
  if (resultado.error) {
    if (resultado.error.code === "ENOENT") {
      throw new Error("No se encontró Docker. Instala Docker o ejecuta esta prueba en un entorno que lo tenga disponible.");
    }
    throw new Error(`No se pudo ejecutar Docker: ${resultado.error.message}`);
  }
  if (resultado.status !== 0 && !permitirFallo) {
    const detalle = (resultado.stderr || resultado.stdout || "").trim();
    throw new Error(`El comando 'docker ${args[0]}' falló (código ${resultado.status})${detalle ? `: ${detalle}` : ""}`);
  }
  return resultado;
}

function limpiar() {
  for (const nombre of contenedores.splice(0)) {
    spawnSync("docker", ["rm", "-f", nombre], { stdio: "ignore" });
  }
}

function pedir(puerto, ruta, { cabeceras = {} } = {}) {
  return new Promise((resolve, reject) => {
    const solicitud = http.request({
      host: "127.0.0.1", port: puerto, path: ruta, method: "GET", headers: cabeceras
    }, respuesta => {
      const partes = [];
      respuesta.on("data", parte => partes.push(parte));
      respuesta.on("end", () => {
        const cuerpo = Buffer.concat(partes);
        resolve({
          estado: respuesta.statusCode,
          cabeceras: respuesta.headers,
          cuerpo,
          texto: cuerpo.toString("utf8")
        });
      });
    });
    solicitud.setTimeout(5000, () => solicitud.destroy(new Error(`tiempo de espera agotado en ${ruta}`)));
    solicitud.on("error", reject);
    solicitud.end();
  });
}

function comprobarSeguridad(respuesta, etiqueta) {
  for (const [nombre, valor] of Object.entries(SEGURIDAD)) {
    afirmar(respuesta.cabeceras[nombre] === valor,
      `${etiqueta}: se esperaba '${nombre}: ${valor}' y se recibió ${JSON.stringify(respuesta.cabeceras[nombre])}`);
  }
}

function comprobarNoindex(respuesta, etiqueta) {
  afirmar(respuesta.cabeceras["x-robots-tag"] === "noindex, nofollow",
    `${etiqueta}: se esperaba X-Robots-Tag: noindex, nofollow y se recibió ${JSON.stringify(respuesta.cabeceras["x-robots-tag"])}`);
}

function sinRobots(respuesta, etiqueta) {
  afirmar(!("x-robots-tag" in respuesta.cabeceras),
    `${etiqueta}: no debía enviar X-Robots-Tag y se recibió ${JSON.stringify(respuesta.cabeceras["x-robots-tag"])}`);
}

async function arrancar(etiqueta, nombre, entorno = {}) {
  const args = ["run", "-d", "--rm", "--name", nombre, "-p", "127.0.0.1::8080"];
  for (const [clave, valor] of Object.entries(entorno)) args.push("-e", `${clave}=${valor}`);
  args.push(etiqueta);
  // Se registra antes de arrancar: un fallo a medias también debe limpiarse.
  contenedores.push(nombre);
  const resultado = docker(args);
  arrancados += 1;
  const id = resultado.stdout.trim();
  afirmar(id.length > 0, `no se pudo identificar el contenedor ${nombre}`);

  const puerto = docker(["port", nombre, "8080/tcp"]).stdout
    .split("\n").map(linea => linea.trim()).filter(Boolean)
    .map(linea => Number(linea.slice(linea.lastIndexOf(":") + 1)))
    .find(numero => Number.isInteger(numero) && numero > 0);
  afirmar(Boolean(puerto), `no se pudo resolver el puerto 8080 de ${nombre}`);

  const limite = Date.now() + 30_000;
  let ultimoError = "sin respuesta";
  while (Date.now() < limite) {
    try {
      const salud = await pedir(puerto, "/healthz");
      if (salud.estado === 200) return { nombre, puerto, salud };
      ultimoError = `HTTP ${salud.estado}`;
    } catch (error) {
      ultimoError = error.message;
    }
    await dormir(150);
  }
  const registro = docker(["logs", nombre], { permitirFallo: true });
  throw new Error(`el contenedor ${nombre} no respondió en /healthz: ${ultimoError}\n${registro.stderr || registro.stdout || ""}`);
}

async function principal() {
  const argumentos = process.argv.slice(2);
  if (argumentos.includes("--help") || argumentos.includes("-h")) {
    console.log("Uso: node scripts/probar-imagen.mjs [etiqueta]");
    console.log("Sin etiqueta construye invisible-engine:local; con etiqueta prueba esa imagen ya construida.");
    return 0;
  }
  if (argumentos.length > 1 || argumentos.some(arg => arg.startsWith("-"))) {
    throw new Error("Uso: node scripts/probar-imagen.mjs [etiqueta]");
  }

  const etiqueta = argumentos[0] ?? ETIQUETA_POR_DEFECTO;
  const version = spawnSync("docker", ["--version"], { encoding: "utf8" });
  if (version.error?.code === "ENOENT" || version.error) {
    throw new Error("No se encontró Docker. Instala Docker o ejecuta esta prueba en un entorno que lo tenga disponible.");
  }
  if (version.status !== 0) {
    throw new Error(`Docker no funciona en este entorno: ${(version.stderr || version.stdout || "").trim()}`);
  }

  if (argumentos.length === 0) {
    console.log(`Construyendo ${etiqueta}...`);
    const construccion = spawnSync("docker", ["build", "-t", etiqueta, "."], { cwd: RAIZ, stdio: "inherit" });
    if (construccion.error) throw new Error(`No se pudo ejecutar Docker: ${construccion.error.message}`);
    if (construccion.status !== 0) throw new Error(`La construcción de ${etiqueta} falló (código ${construccion.status})`);
  } else {
    const inspeccion = docker(["image", "inspect", etiqueta], { permitirFallo: true });
    if (inspeccion.status !== 0) {
      throw new Error(`La imagen ${etiqueta} no existe en local. Construye la imagen antes de pasarla a la prueba.`);
    }
  }

  const etiquetaClave = docker(["image", "inspect", "--format", '{{ index .Config.Labels "dev.invisible-universe.source-key" }}', etiqueta]).stdout.trim();
  if (!etiquetaClave || etiquetaClave === "<no value>") {
    throw new Error(`La imagen ${etiqueta} no lleva la etiqueta dev.invisible-universe.source-key que debe responder /healthz.`);
  }
  const clave = etiquetaClave;
  console.log(`Probando ${etiqueta} (clave ${clave})...`);

  const sufijo = `${process.pid}-${Date.now()}`;
  try {
    // 1. Contenedor por defecto: SITE_INDEXABLE no se pasa y debe valer false.
    const principal = await arrancar(etiqueta, `probar-imagen-principal-${sufijo}`);
    const { puerto } = principal;
    console.log(`Contenedor principal en 127.0.0.1:${puerto}`);

    // /healthz
    const salud = principal.salud;
    afirmar(salud.estado === 200, `/healthz: se esperaba 200 y se recibió ${salud.estado}`);
    afirmar((salud.cabeceras["content-type"] || "").startsWith("text/plain"), `/healthz: Content-Type inesperado: ${salud.cabeceras["content-type"]}`);
    afirmar(salud.cabeceras["cache-control"] === "no-store", `/healthz: se esperaba Cache-Control: no-store y se recibió ${salud.cabeceras["cache-control"]}`);
    afirmar(salud.texto === `ok ${clave}\n`, `/healthz: cuerpo inesperado: ${JSON.stringify(salud.texto)}`);
    comprobarSeguridad(salud, "/healthz");
    comprobarNoindex(salud, "/healthz");

    // Portada HTML
    const portada = await pedir(puerto, "/");
    afirmar(portada.estado === 200, `/ : se esperaba 200 y se recibió ${portada.estado}`);
    afirmar((portada.cabeceras["content-type"] || "").startsWith("text/html"), `/ : Content-Type inesperado: ${portada.cabeceras["content-type"]}`);
    afirmar(portada.cabeceras["cache-control"] === "no-cache", `/ : se esperaba Cache-Control: no-cache y se recibió ${portada.cabeceras["cache-control"]}`);
    afirmar(portada.texto.includes("Invisible Engine"), "/ : el HTML no parece la portada del visor");
    afirmar(portada.texto.includes('http-equiv="Content-Security-Policy"'), "/ : falta la CSP meta del HTML construido");
    comprobarSeguridad(portada, "/");
    comprobarNoindex(portada, "/");
    afirmar(!/nginx\/\d/i.test(portada.cabeceras.server || ""), "/ : server_tokens sigue mostrando la versión");

    // Studio
    const studio = await pedir(puerto, "/studio/");
    afirmar(studio.estado === 200, `/studio/ : se esperaba 200 y se recibió ${studio.estado}`);
    afirmar((studio.cabeceras["content-type"] || "").startsWith("text/html"), `/studio/ : Content-Type inesperado: ${studio.cabeceras["content-type"]}`);
    afirmar(studio.cabeceras["cache-control"] === "no-cache", `/studio/ : se esperaba Cache-Control: no-cache y se recibió ${studio.cabeceras["cache-control"]}`);
    afirmar(studio.texto.includes('http-equiv="Content-Security-Policy"'), "/studio/ : falta la CSP meta del HTML construido");
    comprobarSeguridad(studio, "/studio/");
    comprobarNoindex(studio, "/studio/");

    // Redirección relativa de /studio a /studio/
    const redireccion = await pedir(puerto, "/studio");
    afirmar(redireccion.estado === 301, `/studio : se esperaba 301 y se recibió ${redireccion.estado}`);
    afirmar(redireccion.cabeceras.location === "/studio/", `/studio : Location debe ser relativa '/studio/' y se recibió ${JSON.stringify(redireccion.cabeceras.location)}`);
    const location = redireccion.cabeceras.location || "";
    afirmar(!location.includes(String(puerto)) && !/^https?:\/\//i.test(location), `/studio : la redirección expone host o puerto: ${location}`);
    comprobarSeguridad(redireccion, "/studio");
    comprobarNoindex(redireccion, "/studio");

    // Service worker y manifiesto
    const sw = await pedir(puerto, "/sw.js");
    afirmar(sw.estado === 200, "/sw.js: se esperaba 200 y se recibió " + sw.estado);
    afirmar((sw.cabeceras["content-type"] || "").startsWith("text/javascript"), "/sw.js: Content-Type inesperado: " + sw.cabeceras["content-type"]);
    afirmar(sw.cabeceras["cache-control"] === "no-cache", "/sw.js: se esperaba Cache-Control: no-cache y se recibió " + sw.cabeceras["cache-control"]);
    afirmar(sw.texto.includes("const VERSION"), "/sw.js: el cuerpo no parece el service worker construido");
    comprobarSeguridad(sw, "/sw.js");
    comprobarNoindex(sw, "/sw.js");

    const manifiesto = await pedir(puerto, "/manifest.webmanifest");
    afirmar(manifiesto.estado === 200, "/manifest.webmanifest: se esperaba 200 y se recibió " + manifiesto.estado);
    afirmar((manifiesto.cabeceras["content-type"] || "").startsWith("application/manifest+json"),
      "/manifest.webmanifest: Content-Type inesperado: " + manifiesto.cabeceras["content-type"]);
    afirmar(manifiesto.cabeceras["cache-control"] === "no-cache",
      "/manifest.webmanifest: se esperaba Cache-Control: no-cache y se recibió " + manifiesto.cabeceras["cache-control"]);
    JSON.parse(manifiesto.texto);
    comprobarSeguridad(manifiesto, "/manifest.webmanifest");
    comprobarNoindex(manifiesto, "/manifest.webmanifest");

    // Estilos sin huella: se revalidan para no mezclar versiones tras un despliegue.
    const css = await pedir(puerto, "/visor.css");
    afirmar(css.estado === 200, "/visor.css: se esperaba 200 y se recibió " + css.estado);
    afirmar((css.cabeceras["content-type"] || "").startsWith("text/css"), "/visor.css: Content-Type inesperado: " + css.cabeceras["content-type"]);
    afirmar(css.cabeceras["cache-control"] === "no-cache",
      "/visor.css: se esperaba Cache-Control: no-cache y se recibió " + css.cabeceras["cache-control"]);
    afirmar(Boolean(css.cabeceras.etag), "/visor.css: falta ETag para revalidar");
    const icono = await pedir(puerto, "/iconos/icono.svg");
    afirmar(icono.estado === 200, "/iconos/icono.svg: se esperaba 200 y se recibió " + icono.estado);
    afirmar(icono.cabeceras["cache-control"] === "public, max-age=3600",
      "/iconos/icono.svg: se esperaba caché corta y se recibió " + icono.cabeceras["cache-control"]);
    comprobarSeguridad(css, "/visor.css");
    comprobarNoindex(css, "/visor.css");

    // Tipos MIME configurados que quizá no tengan archivo todavía (.woff2).
    const configuracion = docker(["exec", principal.nombre, "cat", "/etc/nginx/conf.d/default.conf"]).stdout;
    afirmar(/font\/woff2\s+woff2;/i.test(configuracion), "nginx no declara font/woff2 para .woff2");
    afirmar(/model\/gltf-binary\s+glb;/i.test(configuracion), "nginx no declara model/gltf-binary para .glb");
    afirmar(/gzip_types[^;]*model\/gltf-binary/i.test(configuracion), "nginx no comprime los modelos .glb");
    afirmar(/application\/manifest\+json\s+webmanifest;/i.test(configuracion), "nginx no declara application/manifest+json para .webmanifest");
    afirmar(/text\/javascript\s+js;/i.test(configuracion), "nginx no declara text/javascript para .js");

    // gzip
    const comprimido = await pedir(puerto, "/", { cabeceras: { "Accept-Encoding": "gzip" } });
    afirmar(comprimido.estado === 200, "/ con gzip: se esperaba 200 y se recibió " + comprimido.estado);
    afirmar(comprimido.cabeceras["content-encoding"] === "gzip", "/ con gzip: falta Content-Encoding: gzip (recibido " + comprimido.cabeceras["content-encoding"] + ")");

    // 404: desconocidos, ocultos, código fuente, pruebas y escenarios locales.
    const rutas404 = [
      "/no-existe.html", "/no-existe/", "/.env", "/.git/config", "/studio/.oculto",
      "/visor.ts", "/motor.ts", "/servir-visor.mjs", "/tests/web.test.mjs", "/package.json",
      "/escenarios/local/escenario.json", "/escenarios/local/casa/escenario.json", "/escenarios/"
    ];
    for (const ruta of rutas404) {
      const respuesta = await pedir(puerto, ruta);
      afirmar(respuesta.estado === 404, `${ruta}: se esperaba 404 y se recibió ${respuesta.estado}`);
    }
    const oculto = await pedir(puerto, "/.env");
    comprobarSeguridad(oculto, "/.env");
    comprobarNoindex(oculto, "/.env");
    const inexistente = await pedir(puerto, "/no-existe.html");
    comprobarSeguridad(inexistente, "/no-existe.html");
    comprobarNoindex(inexistente, "/no-existe.html");

    for (const ruta of ["/%2egit/config", "/..%2f", "/50x.html"]) {
      const respuesta = await pedir(puerto, ruta);
      afirmar([400, 404].includes(respuesta.estado), `${ruta}: se esperaba 400 o 404 y se recibió ${respuesta.estado}`);
      comprobarSeguridad(respuesta, ruta);
    }
    for (const ruta of ["/iconos/no-existe.png", "/no-existe.woff2"]) {
      const respuesta = await pedir(puerto, ruta);
      afirmar(respuesta.estado === 404 && respuesta.cabeceras["cache-control"] === "no-cache",
        `${ruta}: se esperaba 404 con Cache-Control: no-cache y se recibió ${respuesta.estado} ${respuesta.cabeceras["cache-control"]}`);
    }

    // Revalidación con ETag.
    const revalidado = await pedir(puerto, "/visor.css", { cabeceras: { "If-None-Match": css.cabeceras.etag } });
    afirmar(revalidado.estado === 304, `/visor.css revalidado: se esperaba 304 y se recibió ${revalidado.estado}`);
    comprobarSeguridad(revalidado, "/visor.css revalidado");

    // La redirección conserva la consulta y no repite el Host recibido.
    const conConsulta = await pedir(puerto, "/studio?x=1", { cabeceras: { Host: "otro.invalid:9999" } });
    afirmar(conConsulta.cabeceras.location === "/studio/?x=1", `/studio?x=1 : Location inesperada ${conConsulta.cabeceras.location}`);

    // Proceso sin root.
    const uid = docker(["exec", principal.nombre, "id", "-u"]).stdout.trim();
    afirmar(uid !== "0", `el proceso dentro del contenedor corre como root (uid ${uid})`);

    // /healthz no ensucia el registro de acceso.
    const registro = docker(["logs", principal.nombre]).stdout + docker(["logs", principal.nombre]).stderr;
    afirmar(!registro.includes("GET /healthz"), "/healthz aparece en el registro de acceso");

    // 2. Contenedor con SITE_INDEXABLE=true: sin X-Robots-Tag.
    const indexable = await arrancar(etiqueta, `probar-imagen-indexable-${sufijo}`, { SITE_INDEXABLE: "true" });
    const portadaIndexable = await pedir(indexable.puerto, "/");
    afirmar(portadaIndexable.estado === 200, "indexable / : se esperaba 200 y se recibió " + portadaIndexable.estado);
    sinRobots(portadaIndexable, "indexable /");
    comprobarSeguridad(portadaIndexable, "indexable /");
    sinRobots(indexable.salud, "indexable /healthz");

    // 3. SITE_INDEXABLE=TRUE (mayúsculas) no debe activar la indexación.
    const mayusculas = await arrancar(etiqueta, `probar-imagen-mayusculas-${sufijo}`, { SITE_INDEXABLE: "TRUE" });
    const portadaMayusculas = await pedir(mayusculas.puerto, "/");
    afirmar(portadaMayusculas.estado === 200, "TRUE / : se esperaba 200 y se recibió " + portadaMayusculas.estado);
    comprobarNoindex(portadaMayusculas, "SITE_INDEXABLE=TRUE /");

    // 4. Variables ajenas con nombre de variable de nginx no alteran la plantilla.
    const ajenas = await arrancar(etiqueta, `probar-imagen-ajenas-${sufijo}`, { uri: "zz", cache_control: "zz" });
    const iconoAjenas = await pedir(ajenas.puerto, "/iconos/icono.svg");
    afirmar(iconoAjenas.cabeceras["cache-control"] === "public, max-age=3600",
      `variables ajenas: Cache-Control inesperado ${iconoAjenas.cabeceras["cache-control"]}`);
  } finally {
    limpiar();
  }

  console.log(`Prueba de humo superada: ${total} comprobaciones en ${arrancados} contenedores.`);
  return 0;
}

process.once("SIGINT", () => { limpiar(); process.exit(130); });
process.once("SIGHUP", () => { limpiar(); process.exit(129); });
process.once("SIGTERM", () => { limpiar(); process.exit(143); });

try {
  process.exitCode = await principal();
} catch (error) {
  limpiar();
  console.error(`FALLO: ${error.message}`);
  process.exitCode = 1;
}
