import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function comprobarManifiesto(distancia, maximo) {
  const resultado = spawnSync(
    "python3",
    [path.join(raiz, "tests", "blender", "manifesto_ejemplo.py"), String(distancia), String(maximo)],
    { encoding: "utf8" }
  );
  assert.equal(resultado.status, 0, resultado.stderr);
  const original = JSON.parse(resultado.stdout);
  const copia = JSON.parse(JSON.stringify(original));
  const motor = await import(pathToFileURL(path.join(raiz, "visor", "motor.ts")).href);
  const preparado = motor.preparar(copia, pathToFileURL(path.join(raiz, "visor")).href);
  assert.equal(Object.keys(preparado.nodos).length, Object.keys(original.nodos).length);
  assert.equal(preparado.titulo, original.titulo);
}

test("El núcleo Python pasa sus pruebas de unittest", t => {
  const sondeo = spawnSync("python3", ["--version"], { encoding: "utf8" });
  if (sondeo.error || sondeo.status !== 0) {
    if (process.env.CI) assert.fail("python3 no está disponible en la CI: se requieren las pruebas del núcleo");
    t.skip("python3 no está disponible en local: se omite la prueba del núcleo");
    return;
  }
  const resultado = spawnSync(
    "python3",
    ["-m", "unittest", "discover", "-s", path.join(raiz, "tests", "blender"), "-p", "test_*.py"],
    { encoding: "utf8" }
  );
  assert.equal(resultado.status, 0, resultado.stdout + "\n" + resultado.stderr);
});

test("El manifiesto del núcleo lo acepta preparar con distancia de un metro", async t => {
  const sondeo = spawnSync("python3", ["--version"], { encoding: "utf8" });
  if (sondeo.error || sondeo.status !== 0) {
    if (process.env.CI) assert.fail("python3 no está disponible en la CI");
    return t.skip("python3 no está disponible en local");
  }
  await comprobarManifiesto(1.0, 24);
});

test("El manifiesto del núcleo lo acepta preparar con distancia decimal", async t => {
  const sondeo = spawnSync("python3", ["--version"], { encoding: "utf8" });
  if (sondeo.error || sondeo.status !== 0) {
    if (process.env.CI) assert.fail("python3 no está disponible en la CI");
    return t.skip("python3 no está disponible en local");
  }
  await comprobarManifiesto(0.1, 2000);
});
