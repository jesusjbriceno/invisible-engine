import test from "node:test";
import assert from "node:assert/strict";
import { crearControlador } from "../visor/controlador.js";
import { preparar } from "../visor/motor.js";

const vistas = id => Object.fromEntries([0, 90, 180, 270].map(r => [r, `${id}-${r}.svg`]));
const escenario = () => preparar({
  version: 1, titulo: "Prueba", inicio: { nodo: "a", rumbo: 0 },
  nodos: {
    a: { nombre: "A", xy: [0, 0], salidas: { 0: "b" }, vistas: vistas("a"), intermedias: { 45: "a-45.svg" } },
    b: { nombre: "B", xy: [0, 1], salidas: { 180: "a" }, vistas: vistas("b") }
  }
}, "http://localhost/e.json");
const nombre = src => src.split("/").at(-1);
const vuelta = () => new Promise(resolve => setImmediate(resolve));

function montar({ rotas = new Set(), intermedias = false, animar } = {}) {
  const registro = { cargas: [], pasos: [], mostradas: [], estados: [] };
  const controlador = crearControlador(escenario(), {
    cargar: async src => {
      registro.cargas.push(nombre(src));
      if (rotas.has(nombre(src))) throw new Error("red");
    },
    intermedias: () => intermedias,
    mostrar: async src => { registro.mostradas.push(nombre(src)); if (rotas.has(nombre(src))) throw new Error("red"); },
    animar: async (paso, contexto) => { registro.pasos.push({ paso, contexto }); await animar?.(); },
    alCambiar: estado => registro.estados.push(estado)
  });
  return { controlador, registro, rotas };
}

test("Muestra la vista inicial antes de aceptar acciones y precarga los destinos", async () => {
  const { controlador, registro } = montar();
  assert.equal(controlador.estado.ocupado, true);
  assert.equal(await controlador.actuar("avanzar"), "ignorada");
  await controlador.iniciar();
  assert.deepEqual(registro.mostradas, ["a-0.svg"]);
  assert.deepEqual(registro.estados.map(e => e.ocupado), [true, false]);
  assert.deepEqual(registro.cargas.sort(), ["a-270.svg", "a-90.svg", "b-0.svg"]);
});

test("Un fallo de la vista inicial se propaga y no habilita el visor", async () => {
  const { controlador, registro } = montar({ rotas: new Set(["a-0.svg"]) });
  await assert.rejects(controlador.iniciar(), /red/);
  assert.equal(controlador.estado.ocupado, true);
  assert.deepEqual(registro.cargas, []);
});

test("Un paso carga antes de animar, cambia la pose al terminar y pasa el contexto", async () => {
  let terminar;
  const { controlador, registro } = montar({ animar: () => new Promise(resolve => { terminar = resolve; }) });
  await controlador.iniciar();
  registro.estados.length = 0;
  const paso = controlador.actuar("avanzar", "gesto");
  await vuelta();
  assert.deepEqual(controlador.estado, { pose: { nodo: "a", rumbo: 0 }, ocupado: true, error: false });
  assert.equal(registro.pasos[0].contexto, "gesto");
  assert.equal(registro.pasos[0].paso.accion, "avanzar");
  assert.equal(registro.pasos[0].paso.giro, false);
  assert.equal(nombre(registro.pasos[0].paso.vista), "b-0.svg");
  terminar();
  assert.equal(await paso, "completada");
  assert.deepEqual(registro.estados.map(e => [e.pose.nodo, e.ocupado]), [["a", true], ["b", false]]);
});

test("Un paso bloqueado no cambia nada y una acción durante otra se ignora", async () => {
  let terminar;
  const { controlador, registro } = montar({ animar: () => new Promise(resolve => { terminar = resolve; }) });
  await controlador.iniciar();
  registro.estados.length = 0;
  assert.equal(controlador.destino("retroceder"), undefined);
  assert.equal(await controlador.actuar("retroceder"), "ignorada");
  assert.deepEqual(registro.estados, []);
  const paso = controlador.actuar("avanzar");
  assert.equal(await controlador.actuar("girarDer"), "ignorada");
  terminar();
  await paso;
  assert.deepEqual(controlador.estado.pose, { nodo: "b", rumbo: 0 });
  assert.equal(registro.pasos.length, 1);
});

test("Un fallo de carga conserva la pose, repone la vista y permite reintentar", async () => {
  const { controlador, registro, rotas } = montar({ rotas: new Set(["b-0.svg"]) });
  await controlador.iniciar();
  assert.equal(await controlador.actuar("avanzar"), "fallida");
  assert.deepEqual(controlador.estado, { pose: { nodo: "a", rumbo: 0 }, ocupado: false, error: true });
  assert.deepEqual(registro.pasos, []);
  assert.deepEqual(registro.mostradas, ["a-0.svg", "a-0.svg"]);
  rotas.clear();
  assert.equal(await controlador.actuar("avanzar"), "completada");
  assert.deepEqual(controlador.estado, { pose: { nodo: "b", rumbo: 0 }, ocupado: false, error: false });
});

test("Un fallo de la animación también conserva la pose, aunque no se pueda reponer la vista", async () => {
  const { controlador, rotas } = montar({ animar: () => { throw new Error("animación"); } });
  await controlador.iniciar();
  rotas.add("a-0.svg");
  assert.equal(await controlador.actuar("girarDer"), "fallida");
  await vuelta();
  assert.deepEqual(controlador.estado, { pose: { nodo: "a", rumbo: 0 }, ocupado: false, error: true });
});

test("La vista intermedia se carga y se entrega solo si está activada y existe", async () => {
  const con = montar({ intermedias: true });
  await con.controlador.iniciar();
  assert.ok(con.registro.cargas.includes("a-45.svg"));
  await con.controlador.actuar("girarDer");
  assert.equal(nombre(con.registro.pasos[0].paso.intermedia), "a-45.svg");
  assert.equal(con.registro.pasos[0].paso.giro, true);
  await con.controlador.actuar("girarDer");
  assert.equal(con.registro.pasos[1].paso.intermedia, undefined);
  const sin = montar();
  await sin.controlador.iniciar();
  await sin.controlador.actuar("girarDer");
  assert.equal(sin.registro.pasos[0].paso.intermedia, undefined);
  assert.ok(!sin.registro.cargas.includes("a-45.svg"));
});

test("El estado publicado es una copia: modificarlo no mueve el visor", async () => {
  const { controlador } = montar();
  await controlador.iniciar();
  controlador.estado.pose.nodo = "b";
  assert.equal(controlador.estado.pose.nodo, "a");
});
