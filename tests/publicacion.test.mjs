import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { execFile, execFileSync } from "node:child_process";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { claveContenido, ENTRADAS } from "../scripts/clave-contenido.mjs";
import { esperarDespliegue } from "../scripts/esperar-despliegue.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const leer = archivo => readFile(path.join(RAIZ, archivo), "utf8");

test("la clave cambia con una entrada de la imagen y no con el resto", async t => {
  const copia = await mkdtemp(path.join(os.tmpdir(), "clave-"));
  t.after(() => rm(copia, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", ["-c", "user.name=prueba", "-c", "user.email=prueba@example.com",
    "-c", "commit.gpgsign=false", ...args], { cwd: copia, stdio: "pipe" });
  // Solo lo que está en git: otras pruebas crean y borran capturas en visor/escenarios/local mientras se copia.
  const archivos = execFileSync("git", ["ls-files", "-z", "--", ...ENTRADAS], { cwd: RAIZ, encoding: "utf8" }).split("\0").filter(Boolean);
  assert.ok(archivos.length > 20);
  for (const archivo of archivos) await cp(path.join(RAIZ, archivo), path.join(copia, archivo));
  const confirmar = () => { git("add", "-A"); git("commit", "-qm", "x"); return claveContenido(copia); };
  git("init", "-q");
  const primera = confirmar();
  assert.match(primera, /^src-[0-9a-f]{12}$/);
  await writeFile(path.join(copia, "ajeno.md"), "x");
  assert.equal(confirmar(), primera);
  await writeFile(path.join(copia, "visor", "visor.css"), "x");
  assert.notEqual(confirmar(), primera);
  await rm(path.join(copia, "NOTICE"));
  assert.throws(confirmar, /NOTICE no está en el último commit/);
});

test("la clave y el filtro de main cubren todo lo que copia el Dockerfile", async () => {
  const [dockerfile, flujo] = await Promise.all([leer("Dockerfile"), leer(".github/workflows/imagen.yml")]);
  const copiados = [...dockerfile.matchAll(/^COPY (?!--from)(.+)$/gm)]
    .flatMap(m => m[1].trim().split(/\s+/).slice(0, -1));
  assert.ok(copiados.length > 5);
  for (const origen of copiados) {
    assert.ok(ENTRADAS.some(e => origen === e || origen.startsWith(e + "/")), `la clave no incluye ${origen}`);
  }
  const rutas = [...flujo.matchAll(/^      - ([^\s:]+)$/gm)].map(m => m[1].replace(/\/\*\*$/, ""));
  for (const entrada of ENTRADAS) {
    assert.ok(rutas.some(r => entrada === r || entrada.startsWith(r + "/")), `imagen.yml no se ejecuta con ${entrada}`);
  }
});

test("solo main publica y despliega, y lo hace después de comprobar la imagen", async () => {
  const [ci, flujo, accion] = await Promise.all([
    ".github/workflows/ci.yml", ".github/workflows/imagen.yml", ".github/actions/comprobar-imagen/action.yml"
  ].map(leer));
  assert.doesNotMatch(ci, /packages: write|secrets\.|docker push/);
  assert.match(flujo, /publicar:\n    if: github\.ref == 'refs\/heads\/main'/);
  assert.match(flujo, /desplegar:\n    needs: publicar/);
  // El nombre del entorno tiene que ser el que la guía pide crear: si no, los secretos llegan vacíos.
  const [, entorno] = flujo.match(/environment:\n      name: (\S+)/);
  assert.ok((await leer("docs/despliegue.md")).includes("crea `" + entorno + "`"), entorno);
  assert.ok(flujo.indexOf("comprobar-imagen\n        with") < flujo.indexOf("docker push"));
  for (const paso of ["probar-imagen.mjs", "exit-code: '1'"]) assert.ok(accion.includes(paso), paso);
  // Acciones de terceros fijadas por commit.
  for (const texto of [ci, flujo, accion]) {
    for (const [, uso] of texto.matchAll(/uses: (\S+)/g)) {
      assert.ok(uso.startsWith("./") || /@[0-9a-f]{40}$/.test(uso), uso);
    }
  }
});

async function servidor(t, responder) {
  const s = http.createServer(responder);
  await new Promise(resolve => s.listen(0, "127.0.0.1", resolve));
  t.after(() => s.close());
  return `http://127.0.0.1:${s.address().port}`;
}

test("esperar-despliegue no se conforma con el contenedor anterior", async t => {
  let peticiones = 0;
  const url = await servidor(t, (peticion, respuesta) => {
    assert.equal(peticion.url, "/healthz");
    respuesta.end(++peticiones < 3 ? "ok src-anterior\n" : "ok src-nueva\n");
  });
  assert.equal(await esperarDespliegue({ url: url + "/", clave: "src-nueva", limite: 2000, pausa: 10 }), url + "/healthz");
  assert.equal(peticiones, 3);
});

test("esperar-despliegue falla con la última respuesta si no llega la nueva", async t => {
  // Desde la segunda petición no contesta: el corte por plazo no debe tapar el 502.
  let peticiones = 0;
  const url = await servidor(t, (_, respuesta) => {
    if (++peticiones > 1) return;
    respuesta.statusCode = 502;
    respuesta.end("mal");
  });
  await assert.rejects(esperarDespliegue({ url, clave: "src-nueva", limite: 500, pausa: 20 }), /ok src-nueva.*HTTP 502 "mal"/);
});

test("esperar-despliegue no acepta una respuesta correcta fuera de plazo", async t => {
  const url = await servidor(t, (_, respuesta) => { setTimeout(() => respuesta.end("ok src-nueva\n"), 300); });
  await assert.rejects(esperarDespliegue({ url, clave: "src-nueva", limite: 100, pausa: 10 }), /a tiempo/);
});

test("esperar-despliegue apura el plazo aunque la pausa no quepa entera", async t => {
  const inicio = Date.now();
  const url = await servidor(t, (_, respuesta) => respuesta.end(Date.now() - inicio < 600 ? "ok src-anterior" : "ok src-nueva"));
  assert.equal(await esperarDespliegue({ url, clave: "src-nueva", limite: 2000, pausa: 5000 }), url + "/healthz");
});

// Registro simulado: `etiquetas` son las huellas publicadas; `fallo`, una respuesta fija.
async function registro(t, { etiquetas = {}, fallo, pase = '{"token":"pase"}' } = {}) {
  return servidor(t, (peticion, respuesta) => {
    const ruta = new URL(peticion.url, "http://x");
    if (ruta.pathname === "/token") {
      assert.equal(ruta.searchParams.get("scope"), "repository:prueba/engine:pull");
      assert.equal(peticion.headers.authorization, "Basic " + Buffer.from("x:y").toString("base64"));
      return respuesta.end(pase);
    }
    assert.equal(peticion.headers.authorization, "Bearer pase");
    const etiqueta = ruta.pathname.replace("/v2/prueba/engine/manifests/", "");
    const [estado, texto] = fallo ?? (etiquetas[etiqueta] ? [200, "{}"] : [404, '{"errors":[{"code":"MANIFEST_UNKNOWN"}]}']);
    if (etiquetas[etiqueta]) respuesta.setHeader("Docker-Content-Digest", etiquetas[etiqueta]);
    respuesta.statusCode = estado;
    respuesta.end(texto);
  });
}

// Ejecuta un paso real de imagen.yml con gh, docker y curl simulados.
async function paso(t, nombre, env) {
  const flujo = await leer(".github/workflows/imagen.yml");
  const lineas = flujo.slice(flujo.indexOf("run: |\n", flujo.indexOf("name: " + nombre)) + 7).split("\n");
  const fin = lineas.findIndex(l => l && !l.startsWith(" ".repeat(10)));
  const dir = await mkdtemp(path.join(os.tmpdir(), "paso-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const simular = (orden, cuerpo) =>
    writeFile(path.join(dir, orden), `#!/bin/bash\necho "${orden} $*" >> "$ORDENES"\n${cuerpo}\n`, { mode: 0o755 });
  await simular("gh", 'echo "$ULTIMA"');
  await simular("docker", '[ "$1" != inspect ] || echo "$SUBIDA"');
  await simular("curl", 'echo -n "$CODIGO"');
  const ordenes = path.join(dir, "ordenes"), salida = path.join(dir, "salida");
  await Promise.all([writeFile(ordenes, ""), writeFile(salida, "")]);
  const r = await new Promise(resolve => execFile("bash", ["-c", lineas.slice(0, fin < 0 ? undefined : fin).join("\n")], { cwd: RAIZ, env: {
    PATH: dir + ":" + process.env.PATH, ORDENES: ordenes, GITHUB_OUTPUT: salida, GITHUB_REPOSITORY: "Prueba/Engine",
    GITHUB_ACTOR: "x", GITHUB_TOKEN: "y", GITHUB_SHA: "a".repeat(40), GITHUB_RUN_NUMBER: "7", GITHUB_RUN_ATTEMPT: "1",
    ULTIMA: "7", SUBIDA: "ghcr.io/prueba/engine@sha256:mia", CODIGO: "200", HUELLA: "sha256:mia", CLAVE: "src-nueva",
    COOLIFY_API_TOKEN: "ficticio", COOLIFY_WEBHOOK_URL: "https://coolify.example.com/x", SITE_URL: "https://engine.example.com", ...env
  } }, (error, stdout, stderr) => resolve({ codigo: error ? error.code : 0, texto: stdout + stderr })));
  return { ...r, ordenes: await readFile(ordenes, "utf8"), salida: await readFile(salida, "utf8") };
}

test("publica la versión y el commit solo si faltan, y siempre latest", async t => {
  const version = "v" + JSON.parse(await leer("package.json")).version;
  const nueva = await paso(t, "Publicar en GHCR", { REGISTRO: await registro(t, { etiquetas: { latest: "sha256:ajena" } }) });
  assert.equal(nueva.codigo, 0, nueva.texto);
  assert.deepEqual([...nueva.ordenes.matchAll(/push \S+:(\S+)/g)].map(m => m[1]), ["sha-aaaaaaa", version, "latest"]);
  assert.equal(nueva.salida, "huella=sha256:mia\n");
  const etiquetas = { latest: "sha256:mia", "sha-aaaaaaa": "sha256:otra", [version]: "sha256:otra" };
  const repetida = await paso(t, "Publicar en GHCR", { REGISTRO: await registro(t, { etiquetas }) });
  assert.equal(repetida.codigo, 0, repetida.texto);
  assert.deepEqual([...repetida.ordenes.matchAll(/push \S+:(\S+)/g)].map(m => m[1]), ["latest"]);
});

test("una respuesta dudosa del registro detiene la publicación", async t => {
  for (const caso of [{ fallo: [404, "404 page not found"] }, { fallo: [403, '{"errors":[{"code":"DENIED"}]}'] },
    { fallo: [502, "mal"] }, { fallo: [200, "{}"] }, { pase: "{}" }]) {
    const r = await paso(t, "Publicar en GHCR", { REGISTRO: await registro(t, caso) });
    assert.notEqual(r.codigo, 0, JSON.stringify(caso));
    assert.doesNotMatch(r.ordenes, /push/);
  }
  assert.notEqual((await paso(t, "Publicar en GHCR", { REGISTRO: "http://127.0.0.1:1" })).codigo, 0);
  const sinHuella = await paso(t, "Publicar en GHCR", { REGISTRO: await registro(t), SUBIDA: "" });
  assert.notEqual(sinHuella.codigo, 0);
  assert.equal(sinHuella.salida, "");
});

test("repetir una ejecución antigua no publica ni cancela a la que espera", async t => {
  const REGISTRO = await registro(t);
  const vieja = await paso(t, "Publicar en GHCR", { REGISTRO, ULTIMA: "8" });
  assert.equal(vieja.codigo, 0);
  assert.match(vieja.texto, /::warning/);
  assert.doesNotMatch(vieja.ordenes, /push/);
  assert.equal(vieja.salida, "");
  assert.notEqual((await paso(t, "Publicar en GHCR", { REGISTRO, ULTIMA: "null" })).codigo, 0);
  const flujo = await leer(".github/workflows/imagen.yml");
  assert.match(flujo, /\nconcurrency:\n  group: imagen\n  queue: max\n  cancel-in-progress: false\n/);
  assert.match(flujo, /desplegar:\n    needs: publicar\n    if: needs\.publicar\.outputs\.huella != ''/);
});

test("avisa a Coolify solo mientras latest sea la imagen publicada aquí", async t => {
  const REGISTRO = await registro(t, { etiquetas: { latest: "sha256:mia" } });
  // Aunque haya otra ejecución en cola: si falla, esta imagen no se queda sin desplegar.
  const propia = await paso(t, "Avisar a Coolify", { REGISTRO, ULTIMA: "8" });
  assert.equal(propia.salida, "enviado=true\n", propia.texto);
  const ajena = await paso(t, "Avisar a Coolify", { REGISTRO, HUELLA: "sha256:vieja" });
  assert.equal(ajena.codigo, 0);
  assert.match(ajena.texto, /::warning/);
  assert.doesNotMatch(ajena.ordenes, /curl/);
  assert.equal(ajena.salida, "");
  for (const CODIGO of ["302", "405"]) {
    const r = await paso(t, "Avisar a Coolify", { REGISTRO, CODIGO });
    assert.notEqual(r.codigo, 0);
    assert.equal(r.salida, "");
    assert.doesNotMatch(r.texto, /ficticio|coolify\.example/);
  }
});

test("repetir el despliegue no vuelve a avisar si la imagen ya está en marcha", async t => {
  const REGISTRO = await registro(t, { etiquetas: { latest: "sha256:mia" } });
  const SITE_URL = await servidor(t, (_, respuesta) => respuesta.end("ok src-nueva\n"));
  const repetida = await paso(t, "Avisar a Coolify", { REGISTRO, SITE_URL, GITHUB_RUN_ATTEMPT: "2" });
  assert.equal(repetida.codigo, 0, repetida.texto);
  assert.doesNotMatch(repetida.ordenes, /curl/);
  const pendiente = await paso(t, "Avisar a Coolify", { REGISTRO, SITE_URL, GITHUB_RUN_ATTEMPT: "2", CLAVE: "src-otra", LIMITE: "300" });
  assert.equal(pendiente.salida, "enviado=true\n", pendiente.texto);
});
