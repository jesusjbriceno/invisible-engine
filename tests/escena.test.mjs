import test from "node:test";
import assert from "node:assert/strict";
import {
  FACTOR_AMBIENTE,
  fovVertical,
  giroMasCorto,
  lucesAreaCercanas,
  mapearAmbiente,
  mapearLuz,
  poseDe,
  poseInterpolada
} from "../visor/escena.js";

const escenario = () => ({
  version: 2,
  titulo: "Prueba",
  inicio: { nodo: "a", rumbo: 0 },
  modelo: "escena.glb",
  camara: { altura: 1.6, fov: 100 },
  ambiente: { color: [0.42, 0.66, 1], intensidad: 1, exposicion: 0 },
  luces: [],
  nodos: {
    a: { nombre: "A", xy: [0, 0], salidas: { "0": "b", "90": "c" } },
    b: { nombre: "B", xy: [0, 2], salidas: { "180": "a" } },
    c: { nombre: "C", xy: [3, 0], salidas: { "270": "a" } }
  }
});

const cerca = (a, b, epsilon = 1e-6) => assert.ok(Math.abs(a - b) < epsilon, a + " ≈ " + b);

test("poseDe sitúa la cámara en metros con xy = (x, -z) y el rumbo como giro en Y", () => {
  const e = escenario();
  for (const [nodo, rumbo, posicion, yaw] of [
    ["a", 0, [0, 1.6, 0], 0],
    ["b", 90, [0, 1.6, -2], -Math.PI / 2],
    ["c", 180, [3, 1.6, 0], -Math.PI],
    ["a", 270, [0, 1.6, 0], -3 * Math.PI / 2]
  ]) {
    const pose = poseDe(e, { nodo, rumbo });
    assert.deepEqual(pose.posicion, posicion);
    cerca(pose.yaw, yaw);
  }
});

test("giroMasCorto elige el sentido de 90° más cercano entre rumbos cardinales", () => {
  assert.equal(giroMasCorto(0, 90), 90);
  assert.equal(giroMasCorto(90, 0), -90);
  assert.equal(giroMasCorto(0, 270), -90);
  assert.equal(giroMasCorto(270, 0), 90);
  assert.equal(giroMasCorto(90, 180), 90);
  assert.equal(giroMasCorto(180, 90), -90);
  assert.equal(giroMasCorto(0, 360), 0);
  assert.equal(giroMasCorto(350, 10), 20);
  assert.equal(giroMasCorto(10, 350), -20);
});

test("poseInterpolada interpola la posición a altura constante y el giro por el camino corto", () => {
  const e = escenario();
  const mitad = poseInterpolada(e, { nodo: "a", rumbo: 0 }, { nodo: "b", rumbo: 0 }, 0.5);
  assert.deepEqual(mitad.posicion, [0, 1.6, -1]);
  cerca(mitad.yaw, 0);
  const cuarto = poseInterpolada(e, { nodo: "a", rumbo: 270 }, { nodo: "a", rumbo: 0 }, 0.25);
  cerca(cuarto.yaw, -((270 + 90 * 0.25) * Math.PI / 180));
  const fin = poseInterpolada(e, { nodo: "a", rumbo: 0 }, { nodo: "c", rumbo: 90 }, 1);
  assert.deepEqual(fin.posicion, [3, 1.6, 0]);
  cerca(fin.yaw, -Math.PI / 2);
});

test("fovVertical convierte el campo horizontal del contrato al vertical de three.js", () => {
  const esperado = 2 * Math.atan(Math.tan(100 * Math.PI / 360) / (16 / 9)) * 180 / Math.PI;
  cerca(fovVertical(100, 16 / 9), esperado);
  cerca(fovVertical(60, 1), 60);
  assert.throws(() => fovVertical(100, 0), /aspecto/i);
});

test("mapearAmbiente deriva la luz ambiental del fondo y la exposición de 2^exposicion", () => {
  const m = mapearAmbiente({ color: [0.42, 0.66, 1], intensidad: 1, exposicion: 0.5 });
  assert.deepEqual(m.color, [0.42, 0.66, 1]);
  cerca(m.luzAmbiente, Math.PI * 1 * FACTOR_AMBIENTE);
  cerca(m.exposicion, Math.SQRT2);
  assert.equal(FACTOR_AMBIENTE, 0.3);
});

test("mapearLuz traduce las cuatro luces sin relaxar la CSP", () => {
  const sol = mapearLuz({ tipo: "sol", direccion: [0, -2, 0], color: [1, 0.8, 0.5], intensidad: 3 });
  assert.equal(sol.tipo, "sol");
  assert.deepEqual(sol.direccion, [0, -1, 0]);
  assert.deepEqual(sol.color, [1, 0.8, 0.5]);
  assert.equal(sol.intensidad, 3);

  const area = mapearLuz({
    tipo: "area", posicion: [1, 2, 3], orientacion: [0, 0, 0, 2],
    ancho: 2, alto: 1, color: [1, 1, 1], intensidad: 12
  });
  assert.deepEqual(area, {
    tipo: "area", posicion: [1, 2, 3], orientacion: [0, 0, 0, 1],
    ancho: 2, alto: 1, color: [1, 1, 1], intensidad: 12
  });

  const punto = mapearLuz({ tipo: "punto", posicion: [0, 3, 0], color: [1, 1, 1], intensidad: 10 });
  assert.deepEqual(punto, { tipo: "punto", posicion: [0, 3, 0], color: [1, 1, 1], intensidad: 10 });

  const foco = mapearLuz({
    tipo: "foco", posicion: [0, 3, 0], direccion: [0, -1, 0],
    angulo: 0.8, penumbra: 0.2, color: [1, 1, 1], intensidad: 10
  });
  assert.deepEqual(foco, {
    tipo: "foco", posicion: [0, 3, 0], direccion: [0, -1, 0], objetivo: [0, 2, 0],
    angulo: 0.8, penumbra: 0.2, color: [1, 1, 1], intensidad: 10
  });
});

test("lucesAreaCercanas elige las más próximas sin pasar del máximo y de forma estable", () => {
  const posiciones = [
    [10, 0, 0], [1, 0, 0], [-2, 0, 0], [1, 0, 1], [0, 0, 0]
  ];
  assert.deepEqual(lucesAreaCercanas(posiciones, [0, 0, 0], 3), [4, 1, 3]);
  assert.deepEqual(lucesAreaCercanas(posiciones, [0, 0, 0], 10), [4, 1, 3, 2, 0]);
  assert.deepEqual(lucesAreaCercanas(posiciones, [0, 0, 0], 0), []);
  assert.deepEqual(lucesAreaCercanas([], [0, 0, 0], 3), []);
});

test("resolverV2 permite girar siempre y avanzar solo por las salidas del nodo", async () => {
  const { resolverV2, seleccionarV2, vistaDe } = await import("../visor/escena.js");
  const e = escenario();
  assert.deepEqual(resolverV2(e, { nodo: "a", rumbo: 0 }, "girarDer"), { tipo: "permitido", destino: { nodo: "a", rumbo: 90 } });
  assert.deepEqual(resolverV2(e, { nodo: "a", rumbo: 90 }, "girarIzq"), { tipo: "permitido", destino: { nodo: "a", rumbo: 0 } });
  assert.deepEqual(resolverV2(e, { nodo: "a", rumbo: 0 }, "avanzar"), { tipo: "permitido", destino: { nodo: "b", rumbo: 0 } });
  assert.deepEqual(resolverV2(e, { nodo: "a", rumbo: 0 }, "retroceder"), { tipo: "bloqueado" });
  assert.deepEqual(resolverV2(e, { nodo: "a", rumbo: 0 }, "pasoDer"), { tipo: "permitido", destino: { nodo: "c", rumbo: 0 } });
  assert.deepEqual(resolverV2(e, { nodo: "b", rumbo: 0 }, "avanzar"), { tipo: "bloqueado" });
  assert.equal(vistaDe(e, { nodo: "b", rumbo: 0 }), "b/0");
  assert.deepEqual(seleccionarV2(e, { nodo: "a", rumbo: 0 }, { nodo: "b", rumbo: 0 }), {
    origen: "a/0", destino: "b/0", intermedia: undefined
  });
});
