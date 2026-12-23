import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { execFileSync } from "node:child_process";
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
  const url = await servidor(t, (_, respuesta) => { respuesta.statusCode = 502; respuesta.end("mal"); });
  await assert.rejects(esperarDespliegue({ url, clave: "src-nueva", limite: 60, pausa: 20 }), /ok src-nueva.*HTTP 502 "mal"/);
});
