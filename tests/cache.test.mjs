import test from "node:test";
import assert from "node:assert/strict";
import { crearCache, LIMITE_VISTAS } from "../visor/cache.js";

function conRegistro(limite) {
  const cargas = [];
  const cache = crearCache(async src => { cargas.push(src); return "img:" + src; }, limite);
  return { cargas, cache };
}

test("Comparte la carga de una misma vista", async () => {
  const { cargas, cache } = conRegistro();
  assert.deepEqual(await Promise.all([cache.obtener("a"), cache.obtener("a")]), ["img:a", "img:a"]);
  assert.deepEqual(cargas, ["a"]);
  assert.equal(cache.tamano, 1);
});

test("Descarta la vista usada hace más tiempo al superar el límite", async () => {
  const { cargas, cache } = conRegistro(2);
  await cache.obtener("a");
  await cache.obtener("b");
  await cache.obtener("a"); // «b» pasa a ser la más antigua
  await cache.obtener("c");
  assert.equal(cache.tamano, 2);
  await cache.obtener("a");
  assert.deepEqual(cargas, ["a", "b", "c"]);
  await cache.obtener("b");
  assert.deepEqual(cargas, ["a", "b", "c", "b"]);
});

test("Un fallo no queda en caché y se puede reintentar", async () => {
  let intentos = 0;
  const cache = crearCache(async () => { if (++intentos === 1) throw new Error("red"); return "ok"; });
  await assert.rejects(cache.obtener("a"), /red/);
  assert.equal(cache.tamano, 0);
  assert.equal(await cache.obtener("a"), "ok");
});

test("El fallo tardío de una vista descartada no borra su nueva carga", async () => {
  const pendientes = [];
  const cache = crearCache(src => new Promise((resolve, reject) => pendientes.push({ src, resolve, reject })), 1);
  const primera = cache.obtener("a");
  cache.obtener("b");
  const segunda = cache.obtener("a");
  pendientes[0].reject(new Error("tarde"));
  await assert.rejects(primera, /tarde/);
  assert.equal(cache.tamano, 1);
  assert.equal(cache.obtener("a"), segunda);
});

test("Espera a las cargas en curso", async () => {
  const pendientes = [];
  const cache = crearCache(() => new Promise(resolve => pendientes.push(resolve)));
  cache.obtener("a");
  cache.obtener("b");
  let listo = false;
  const espera = cache.completar().then(() => { listo = true; });
  pendientes[0]();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(listo, false);
  pendientes[1]();
  await espera;
});

test("El límite cubre un giro completo con intermedias y vecinos, y rechaza valores inválidos", () => {
  assert.equal(LIMITE_VISTAS, 32);
  assert.ok(LIMITE_VISTAS >= 4 + 4 + 4 * 4);
  for (const limite of [0, -1, 1.5, NaN]) assert.throws(() => crearCache(async () => {}, limite), RangeError);
});
