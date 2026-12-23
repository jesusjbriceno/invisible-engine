import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { execFileSync, spawnSync } from "node:child_process";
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
  for (const entrada of ENTRADAS) await cp(path.join(RAIZ, entrada), path.join(copia, entrada), { recursive: true });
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

// Lo que responde GHCR por una etiqueta que no existe.
const SIN_PUBLICAR = '{"errors":[{"code":"MANIFEST_UNKNOWN","message":"manifest unknown"}]}\n404';

// Ejecuta un paso real de imagen.yml con gh, docker y curl simulados.
async function paso(t, nombre, env) {
  const flujo = await leer(".github/workflows/imagen.yml");
  const lineas = flujo.slice(flujo.indexOf("run: |\n", flujo.indexOf("name: " + nombre)) + 7).split("\n");
  const fin = lineas.findIndex(l => l && !l.startsWith(" ".repeat(10)));
  const dir = await mkdtemp(path.join(os.tmpdir(), "paso-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const simular = (orden, cuerpo) =>
    writeFile(path.join(dir, orden), `#!/bin/bash\necho "${orden} $*" >> "$REGISTRO"\n${cuerpo}\n`, { mode: 0o755 });
  await simular("gh", 'echo "$ULTIMA"');
  await simular("docker", "");
  await simular("curl", 'case "$*" in *ghcr.io/token*) echo "$PASE" ;; *ghcr.io/v2*) echo -n "$MANIFIESTO" ;; *) echo -n "$CODIGO" ;; esac');
  const registro = path.join(dir, "registro"), salida = path.join(dir, "salida");
  await Promise.all([writeFile(registro, ""), writeFile(salida, "")]);
  const r = spawnSync("bash", ["-c", lineas.slice(0, fin < 0 ? undefined : fin).join("\n")], { cwd: RAIZ, encoding: "utf8", env: {
    PATH: dir + ":" + process.env.PATH, REGISTRO: registro, GITHUB_OUTPUT: salida, GITHUB_REPOSITORY: "Prueba/Engine",
    GITHUB_ACTOR: "x", GITHUB_TOKEN: "x", GITHUB_SHA: "a".repeat(40), GITHUB_RUN_NUMBER: "7", ULTIMA: "7", PASE: '{"token":"pase"}', MANIFIESTO: SIN_PUBLICAR, CODIGO: "200",
    COOLIFY_API_TOKEN: "ficticio", COOLIFY_WEBHOOK_URL: "https://coolify.example.com/x", SITE_URL: "https://engine.example.com", ...env
  } });
  return { codigo: r.status, texto: r.stdout + r.stderr, ordenes: await readFile(registro, "utf8"), salida: await readFile(salida, "utf8") };
}

test("repetir una ejecución antigua no publica ni despliega", async t => {
  for (const nombre of ["Publicar en GHCR", "Avisar a Coolify"]) {
    const vieja = await paso(t, nombre, { ULTIMA: "8" });
    assert.equal(vieja.codigo, 0, nombre);
    assert.match(vieja.texto, /::warning/);
    assert.doesNotMatch(vieja.ordenes, /push|curl/);
    assert.equal(vieja.salida, "");
    const sinDato = await paso(t, nombre, { ULTIMA: "null" });
    assert.notEqual(sinDato.codigo, 0, nombre);
    assert.doesNotMatch(sinDato.ordenes, /push|curl/);
  }
  assert.match((await paso(t, "Publicar en GHCR")).ordenes, /push \S+:sha-aaaaaaa\n[^]*push \S+:v\d[^]*push \S+:latest/);
});

test("una versión publicada se conserva y una respuesta dudosa detiene la publicación", async t => {
  const publicada = await paso(t, "Publicar en GHCR", { MANIFIESTO: '{"schemaVersion":2}\n200' });
  assert.equal(publicada.codigo, 0);
  assert.doesNotMatch(publicada.ordenes, /push \S+:v/);
  assert.match(publicada.ordenes, /push \S+:latest/);
  for (const env of [{ MANIFIESTO: "404 page not found\n404" }, { MANIFIESTO: '{"errors":[{"code":"DENIED"}]}\n403' },
    { MANIFIESTO: "\n000" }, { MANIFIESTO: "mal\n502" }, { PASE: "{}" }]) {
    const r = await paso(t, "Publicar en GHCR", env);
    assert.notEqual(r.codigo, 0, JSON.stringify(env));
    assert.doesNotMatch(r.ordenes, /push \S+:(v|latest)/);
  }
});

test("solo un 2xx de Coolify cuenta como aviso enviado", async t => {
  assert.equal((await paso(t, "Avisar a Coolify")).salida, "enviado=true\n");
  for (const CODIGO of ["302", "405"]) {
    const r = await paso(t, "Avisar a Coolify", { CODIGO });
    assert.notEqual(r.codigo, 0);
    assert.equal(r.salida, "");
    assert.doesNotMatch(r.texto, /ficticio|coolify\.example/);
  }
});
