import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, writeFile, symlink, rm, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crearServidor, resolverConfiguracion } from "../servir-visor.mjs";

const SCRIPT_STUDIO = '\nconsole.log("studio")\n';
const CSP_BASE = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
const CABECERAS_SEGURIDAD = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
  "cross-origin-opener-policy": "same-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()"
};

async function crearFixture() {
  const base = await mkdtemp(path.join(os.tmpdir(), "invisible-servidor-"));
  const root = path.join(base, "visor");
  await mkdir(path.join(root, "carpeta"), { recursive: true });
  await mkdir(path.join(root, "studio"), { recursive: true });
  await writeFile(path.join(root, "index.html"), "<!doctype html><title>Inicio</title>");
  await writeFile(path.join(root, "destino.html"), "<h1>Destino</h1>");
  await writeFile(path.join(root, "archivo.txt"), "texto");
  await writeFile(path.join(root, "carpeta", "dentro.html"), "carpeta");
  await writeFile(path.join(root, "studio", "index.html"), '<style>body{}</style><script src="exportar.js"></script><script>' + SCRIPT_STUDIO + "</script>");
  await writeFile(path.join(root, "studio", "exportar.js"), "export {};");
  await writeFile(path.join(base, "secreto.html"), "secreto");
  await mkdir(path.join(base, "visor-evil"), { recursive: true });
  await writeFile(path.join(base, "visor-evil", "secreto.html"), "mal");
  await symlink(path.join(base, "secreto.html"), path.join(root, "enlace-fuera.html"));
  await symlink(path.join(base, "visor-evil", "secreto.html"), path.join(root, "enlace-hermano.html"));
  await symlink(path.join(root, "destino.html"), path.join(root, "enlace-dentro.html"));
  await symlink(path.join(root, "archivo.txt"), path.join(root, "enlace-texto.html"));
  return { base, root };
}

async function conServidor(t, root, extra = {}) {
  const server = crearServidor({ root, ...extra });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(async () => {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  });
  return server;
}

function pedir(server, rawPath) {
  const { port } = server.address();
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path: rawPath, method: "GET" }, res => {
      const chunks = [];
      res.on("data", chunk => chunks.push(chunk));
      res.on("end", () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks).toString("utf8")
      }));
    });
    req.on("error", reject);
    req.end();
  });
}

function assertCabeceras(headers, csp = CSP_BASE) {
  for (const [nombre, valor] of Object.entries(CABECERAS_SEGURIDAD)) {
    assert.equal(headers[nombre], valor, nombre);
  }
  assert.equal(headers["content-security-policy"], csp);
}

test("Sirve index.html en / y /index.html con cabeceras de seguridad", async t => {
  const { base, root } = await crearFixture();
  t.after(() => rm(base, { recursive: true, force: true }));
  const server = await conServidor(t, root);
  for (const ruta of ["/", "/index.html", "/?abrir"]) {
    const res = await pedir(server, ruta);
    assert.equal(res.status, 200, ruta);
    assert.equal(res.headers["content-type"], "text/html; charset=utf-8");
    assert.equal(res.headers["cache-control"], "no-store");
    assert.match(res.body, /Inicio/);
    assertCabeceras(res.headers);
  }
});

test("Studio usa una CSP con hash del script inline y sin unsafe-inline para scripts", async t => {
  const { base, root } = await crearFixture();
  t.after(() => rm(base, { recursive: true, force: true }));
  const server = await conServidor(t, root);
  const hash = createHash("sha256").update(SCRIPT_STUDIO, "utf8").digest("base64");
  const cspEsperada = CSP_BASE.replace("script-src 'self'", "script-src 'self' 'sha256-" + hash + "'");
  const res = await pedir(server, "/studio/index.html");
  assert.equal(res.status, 200);
  assertCabeceras(res.headers, cspEsperada);
  assert.doesNotMatch(res.headers["content-security-policy"], /script-src[^;]*'unsafe-inline'/);
});

test("La CSP de Studio sigue al script inline si se edita con el servidor en marcha", async t => {
  const { base, root } = await crearFixture();
  t.after(() => rm(base, { recursive: true, force: true }));
  const server = await conServidor(t, root);
  const nuevo = '\nconsole.log("studio editado")\n';
  await writeFile(path.join(root, "studio", "index.html"), "<script>" + nuevo + "</script>");
  const hash = createHash("sha256").update(nuevo, "utf8").digest("base64");
  const res = await pedir(server, "/studio/index.html");
  assert.equal(res.status, 200);
  assertCabeceras(res.headers, CSP_BASE.replace("script-src 'self'", "script-src 'self' 'sha256-" + hash + "'"));
});

test("Sirve imágenes externas con su tipo y sin charset", async t => {
  const { base, root } = await crearFixture();
  t.after(() => rm(base, { recursive: true, force: true }));
  const server = await conServidor(t, root);
  for (const [archivo, tipo] of [["a.jpg", "image/jpeg"], ["a.jpeg", "image/jpeg"], ["a.png", "image/png"], ["a.webp", "image/webp"]]) {
    await writeFile(path.join(root, archivo), "imagen");
    const res = await pedir(server, "/" + archivo);
    assert.equal(res.status, 200, archivo);
    assert.equal(res.headers["content-type"], tipo);
    assert.equal(res.body, "imagen");
    assertCabeceras(res.headers);
  }
});

test("Sirve modelos 3D con su tipo y sin charset", async t => {
  const { base, root } = await crearFixture();
  t.after(() => rm(base, { recursive: true, force: true }));
  const server = await conServidor(t, root);
  await writeFile(path.join(root, "escena.glb"), "glTF");
  const res = await pedir(server, "/escena.glb");
  assert.equal(res.status, 200);
  assert.equal(res.headers["content-type"], "model/gltf-binary");
  assert.equal(res.body, "glTF");
  assertCabeceras(res.headers);
  assert.match(res.headers["content-security-policy"], /font-src 'self'/);
});

test("Sirve fuentes woff2 con su tipo y sin charset", async t => {
  const { base, root } = await crearFixture();
  t.after(() => rm(base, { recursive: true, force: true }));
  const server = await conServidor(t, root);
  await writeFile(path.join(root, "fuente.woff2"), "woff2");
  const res = await pedir(server, "/fuente.woff2");
  assert.equal(res.status, 200);
  assert.equal(res.headers["content-type"], "font/woff2");
  assert.equal(res.body, "woff2");
  assertCabeceras(res.headers);
  assert.match(res.headers["content-security-policy"], /font-src 'self'/);
});

test("Extensión desconocida, directorio y ruta inexistente devuelven 404 vacío con cabeceras", async t => {
  const { base, root } = await crearFixture();
  t.after(() => rm(base, { recursive: true, force: true }));
  const server = await conServidor(t, root);
  for (const ruta of ["/archivo.txt", "/carpeta", "/carpeta/", "/no-existe.html", "/%E0%A4%A"]) {
    const res = await pedir(server, ruta);
    assert.equal(res.status, 404, ruta);
    assert.equal(res.body, "", ruta);
    assertCabeceras(res.headers);
  }
});

test("Bloquea traversal directo y codificado con 404", async t => {
  const { base, root } = await crearFixture();
  t.after(() => rm(base, { recursive: true, force: true }));
  const server = await conServidor(t, root);
  for (const ruta of ["/../secreto.html", "/..%2fsecreto.html", "/%2e%2e%2fsecreto.html", "/%2e%2e/secreto.html", "/%2e%2e%5csecreto.html"]) {
    const res = await pedir(server, ruta);
    assert.equal(res.status, 404, ruta);
    assert.equal(res.body, "", ruta);
    assertCabeceras(res.headers);
  }
});

test("Bloquea symlinks fuera del root y el directorio hermano con prefijo visor-evil", async t => {
  const { base, root } = await crearFixture();
  t.after(() => rm(base, { recursive: true, force: true }));
  const server = await conServidor(t, root);
  for (const ruta of ["/enlace-fuera.html", "/enlace-hermano.html", "/%2e%2e%2fvisor-evil%2fsecreto.html"]) {
    const res = await pedir(server, ruta);
    assert.equal(res.status, 404, ruta);
    assert.equal(res.body, "", ruta);
    assertCabeceras(res.headers);
  }
});

test("Permite symlinks internos y aplica la allowlist al destino real", async t => {
  const { base, root } = await crearFixture();
  t.after(() => rm(base, { recursive: true, force: true }));
  const server = await conServidor(t, root);
  const interno = await pedir(server, "/enlace-dentro.html");
  assert.equal(interno.status, 200);
  assert.match(interno.body, /Destino/);
  assertCabeceras(interno.headers);
  const texto = await pedir(server, "/enlace-texto.html");
  assert.equal(texto.status, 404);
  assert.equal(texto.body, "");
});

test("El host por defecto es 127.0.0.1 y VISOR_HOST lo sobrescribe sin escuchar en la red", async t => {
  const { base, root } = await crearFixture();
  t.after(() => rm(base, { recursive: true, force: true }));
  const anterior = process.env.VISOR_HOST;
  delete process.env.VISOR_HOST;
  try {
    assert.equal(resolverConfiguracion({ root }).host, "127.0.0.1");
    assert.equal(resolverConfiguracion({ root, env: {} }).host, "127.0.0.1");
    const server = crearServidor({ root });
    assert.equal(server.host, "127.0.0.1");
    assert.equal(server.port, 8174);
    assert.equal(typeof server.listen, "function");
    assert.equal(resolverConfiguracion({ root, env: { VISOR_HOST: "0.0.0.0" } }).host, "0.0.0.0");
    assert.equal(crearServidor({ root, env: { VISOR_HOST: "0.0.0.0" } }).host, "0.0.0.0");
  } finally {
    if (anterior === undefined) delete process.env.VISOR_HOST;
    else process.env.VISOR_HOST = anterior;
  }
});

test("El hash de la CSP usa los saltos de línea que normaliza el navegador (CRLF → LF)", async t => {
  const { base, root } = await crearFixture();
  t.after(() => rm(base, { recursive: true, force: true }));
  const server = await conServidor(t, root);
  await writeFile(path.join(root, "studio", "index.html"), '<script>\r\nconsole.log("crlf")\r\n</script>');
  const hash = createHash("sha256").update('\nconsole.log("crlf")\n', "utf8").digest("base64");
  const res = await pedir(server, "/studio/index.html");
  assertCabeceras(res.headers, CSP_BASE.replace("script-src 'self'", "script-src 'self' 'sha256-" + hash + "'"));
});

test("Al arrancar conserva el aviso «Visor HTTP activo en el puerto» con el puerto real", async t => {
  const proceso = spawn(process.execPath, [new URL("../servir-visor.mjs", import.meta.url).pathname], {
    env: { ...process.env, VISOR_PORT: "0", VISOR_HOST: "127.0.0.1" }, stdio: ["ignore", "pipe", "inherit"]
  });
  t.after(() => proceso.kill());
  const linea = await new Promise((resolve, reject) => {
    let salida = "";
    proceso.stdout.on("data", chunk => {
      salida += chunk;
      if (salida.includes("\n")) resolve(salida.split("\n")[0]);
    });
    proceso.once("exit", codigo => reject(new Error("El servidor terminó con " + codigo)));
  });
  const [, puerto] = linea.match(/^Visor HTTP activo en el puerto (\d+)$/) ?? [];
  assert.ok(Number(puerto) > 0, linea);
});

test("Las páginas fuente se sirven sin manifiesto, registro ni service worker", async t => {
  const root = fileURLToPath(new URL("../visor/", import.meta.url));
  const server = await conServidor(t, root);
  for (const ruta of ["/", "/studio/index.html"]) {
    const res = await pedir(server, ruta);
    assert.equal(res.status, 200, ruta);
    assert.doesNotMatch(res.body, /rel="manifest"|serviceWorker|registro\.js|sw\.js/, ruta);
  }
  for (const archivo of ["index.html", "studio/index.html"]) {
    const html = await readFile(new URL("../visor/" + archivo, import.meta.url), "utf8");
    assert.doesNotMatch(html, /manifest\.webmanifest|registro\.js|serviceWorker|sw\.js/, archivo);
  }
});
