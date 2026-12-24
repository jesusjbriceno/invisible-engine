import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const COMANDO = path.join(raiz, "scripts", "capturar-blender.mjs");

// Falso Blender: registra sus argumentos y simula la captura de una sala
// cuadrada de cuatro posiciones, con imágenes JPEG mínimas y manifiesto v1.
const FALSO_BLENDER = `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
if (process.env.FALSO_REGISTRO) {
  fs.appendFileSync(process.env.FALSO_REGISTRO, JSON.stringify({ argv: process.argv.slice(1) }) + "\\n");
}
if (process.env.FALSO_FALLA) {
  process.stderr.write("Error de render ficticio\\n");
  process.exit(Number(process.env.FALSO_FALLA) || 3);
}
const guiones = process.argv.indexOf("--");
if (guiones < 0) { process.stderr.write("faltan parámetros\\n"); process.exit(2); }
const parametros = JSON.parse(process.argv[guiones + 1]);
let salida = parametros.salida || "";
const barra = String.fromCharCode(92);
// Deshace la conversión de wslpath (\\wsl.localhost\\Ubuntu\\tmp\\...) sin
// depender de expresiones regulares: parte la cadena por barras y salta el
// servidor y el recurso compartido. Con una expresión regular mal escapada
// el falso Blender crearía una carpeta con el nombre literal de la ruta UNC
// en el directorio de trabajo.
if (salida.includes(barra)) {
  salida = "/" + salida.split(barra).filter(p => p && p !== "wsl.localhost" && p !== "Ubuntu").join("/");
}
if (parametros.simular) {
  process.stdout.write("Posiciones detectadas: 4\\nImágenes a capturar: " + (parametros.intermedias ? 32 : 16) + "\\n");
  process.exit(0);
}
fs.mkdirSync(path.join(salida, "vistas"), { recursive: true });
const celdas = [[0, 0], [1, 0], [1, 1], [0, 1]];
const enlaces = { n0: { "0": "n3", "90": "n1" }, n1: { "0": "n2", "270": "n0" }, n2: { "180": "n1", "270": "n3" }, n3: { "90": "n2", "180": "n0" } };
const rumbos = [0, 90, 180, 270].concat(parametros.intermedias ? [45, 135, 225, 315] : []);
const nodos = {};
const rutas = [];
celdas.forEach(function (celda, indice) {
  const id = "n" + indice;
  const nodo = { nombre: "Posición " + (indice + 1), xy: [celda[0] * parametros.distancia, celda[1] * parametros.distancia], salidas: enlaces[id], vistas: {} };
  rumbos.forEach(function (rumbo) {
    const relativa = "vistas/" + id + "-" + rumbo + ".jpg";
    rutas.push(relativa);
    if (rumbo % 90 === 0) nodo.vistas[String(rumbo)] = relativa;
    else { nodo.intermedias = nodo.intermedias || {}; nodo.intermedias[String(rumbo)] = relativa; }
  });
  nodos[id] = nodo;
});
for (const relativa of rutas) {
  if (process.env.FALSO_SIN_IMAGEN && relativa === "vistas/n3-270.jpg") continue;
  process.stdout.write("Captura " + (rutas.indexOf(relativa) + 1) + "/" + rutas.length + ": " + relativa + "\\n");
  fs.writeFileSync(path.join(salida, relativa), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
}
fs.writeFileSync(path.join(salida, "escenario.json"), JSON.stringify({ version: 1, titulo: parametros.titulo, inicio: { nodo: "n0", rumbo: parametros.rumbo }, nodos: nodos }, null, 2));
`;

// Falso wslpath: convierte /ruta a \\wsl.localhost\Ubuntu\ruta.
const FALSO_WSLPATH = `#!/usr/bin/env node
const ruta = process.argv[process.argv.length - 1];
process.stdout.write("\\\\\\\\wsl.localhost\\\\Ubuntu" + ruta.split("/").join("\\\\"));
`;

async function prepararCaso(t, nombreEjecutable = "blender", extra = {}) {
  const base = await mkdtemp(path.join(os.tmpdir(), "captura-blender-"));
  t.after(() => rm(base, { recursive: true, force: true }));
  const falso = path.join(base, "falso");
  await mkdir(falso);
  await writeFile(path.join(falso, nombreEjecutable), FALSO_BLENDER, { mode: 0o755 });
  for (const [nombre, contenido] of Object.entries(extra)) {
    await writeFile(path.join(falso, nombre), contenido, { mode: 0o755 });
  }
  const registro = path.join(base, "registro.jsonl");
  const blend = path.join(base, "escenario de prueba.blend");
  await writeFile(blend, "BLENDER-v533");
  return { base, falso, registro, blend };
}

function ejecutar(entorno, argumentos) {
  const env = { ...process.env };
  delete env.BLENDER;
  delete env.VISOR_PORT;
  Object.assign(env, entorno);
  return spawnSync(process.execPath, [COMANDO, ...argumentos], { encoding: "utf8", env });
}

function lineas(registro) {
  return readFileSync(registro, "utf8").trim().split("\n").map(l => JSON.parse(l));
}

test("Lanza Blender sin shell, con autoexec desactivado antes de abrir el .blend y parámetros JSON", async t => {
  const { base, falso, registro, blend } = await prepararCaso(t);
  const salida = path.join(base, "salida");
  const r = ejecutar({ FALSO_REGISTRO: registro, PATH: falso + path.delimiter + process.env.PATH },
    [blend, "--salida", salida, "--titulo", "Prueba"]);
  assert.equal(r.status, 0, r.stdout + "\n" + r.stderr);
  const argv = lineas(registro)[0].argv.slice(1);
  assert.deepEqual(argv.slice(0, 5),
    ["--background", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1"]);
  const posicionBlend = argv.indexOf(blend);
  const posicionAutoexec = argv.indexOf("--disable-autoexec");
  const posicionPython = argv.indexOf("--python");
  assert.ok(posicionBlend > 0 && posicionPython > posicionBlend, argv.join(" "));
  assert.equal(argv[posicionPython + 1], path.join(raiz, "blender", "capturar.py"));
  const parametros = JSON.parse(argv[argv.length - 1]);
  assert.equal(parametros.titulo, "Prueba");
  assert.equal(parametros.distancia, 1);
  assert.equal(parametros.altura, 1.6);
  assert.equal(parametros.radio, 0.35);
  assert.equal(parametros.fov, 100);
  assert.deepEqual(parametros.resolucion, { ancho: 1280, alto: 720 });
  assert.equal(parametros.max_posiciones, 200);
  assert.equal(parametros.rumbo, 0);
  assert.equal(parametros.salida, salida);
  assert.match(r.stdout, /Captura 1\/16/);
  assert.match(r.stdout, /Captura completada/);
});

test("Conserva rutas y títulos con espacios y acentos", async t => {
  const { base, falso, registro } = await prepararCaso(t);
  const blendAcentos = path.join(base, "café ñoño", "escenario ñ.blend");
  await mkdir(path.join(base, "café ñoño"), { recursive: true });
  await writeFile(blendAcentos, "BLENDER-v533");
  const salida = path.join(base, "salida ñ (1)");
  const r = ejecutar({ FALSO_REGISTRO: registro, PATH: falso + path.delimiter + process.env.PATH },
    [blendAcentos, "--salida", salida, "--titulo", "Visita Ñoño"]);
  assert.equal(r.status, 0, r.stdout + "\n" + r.stderr);
  const argv = lineas(registro)[0].argv.slice(1);
  assert.ok(argv.includes(blendAcentos), argv.join(" "));
  const parametros = JSON.parse(argv[argv.length - 1]);
  assert.equal(parametros.salida, salida);
  const manifiesto = JSON.parse(await readFile(path.join(salida, "escenario.json"), "utf8"));
  assert.equal(manifiesto.titulo, "Visita Ñoño");
});

test("Informa el fallo de Blender con su código", async t => {
  const { base, falso, registro, blend } = await prepararCaso(t);
  const r = ejecutar({ FALSO_REGISTRO: registro, FALSO_FALLA: "3", PATH: falso + path.delimiter + process.env.PATH },
    [blend, "--salida", path.join(base, "salida")]);
  assert.equal(r.status, 3);
  assert.match(r.stderr, /Blender terminó con el código 3/);
  assert.match(r.stderr, /Error de render ficticio/);
});

test("Detecta la imagen que falta tras la captura", async t => {
  const { base, falso, registro, blend } = await prepararCaso(t);
  const r = ejecutar({ FALSO_REGISTRO: registro, FALSO_SIN_IMAGEN: "1", PATH: falso + path.delimiter + process.env.PATH },
    [blend, "--salida", path.join(base, "salida")]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Falta la imagen vistas\/n3-270\.jpg/);
});

test("Rechaza una carpeta de salida no vacía y no borra nada", async t => {
  const { base, falso, registro, blend } = await prepararCaso(t);
  const salida = path.join(base, "salida");
  await mkdir(salida);
  const ajeno = path.join(salida, "ajeno.txt");
  await writeFile(ajeno, "usuario");
  const r = ejecutar({ FALSO_REGISTRO: registro, PATH: falso + path.delimiter + process.env.PATH },
    [blend, "--salida", salida]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no está vacía/);
  assert.equal(readFileSync(ajeno, "utf8"), "usuario");
  assert.ok(!existsSync(registro), "no debió lanzar Blender");
});

test("--simular detecta posiciones y no escribe nada", async t => {
  const { base, falso, registro, blend } = await prepararCaso(t);
  const salida = path.join(base, "nunca");
  const r = ejecutar({ FALSO_REGISTRO: registro, PATH: falso + path.delimiter + process.env.PATH },
    [blend, "--salida", salida, "--simular", "--intermedias"]);
  assert.equal(r.status, 0, r.stdout + "\n" + r.stderr);
  assert.match(r.stdout, /Posiciones detectadas: 4/);
  assert.match(r.stdout, /Imágenes a capturar: 32/);
  assert.ok(!existsSync(salida), "--simular no debe crear la carpeta de salida");
  const parametros = JSON.parse(lineas(registro)[0].argv.slice(1).at(-1));
  assert.equal(parametros.simular, true);
  assert.equal(parametros.salida, undefined);
  assert.equal(parametros.intermedias, true);
});

test("Escribe la salida por defecto bajo visor/escenarios/local y da la URL del visor", async t => {
  const { base, falso, registro, blend } = await prepararCaso(t);
  const r = ejecutar({ FALSO_REGISTRO: registro, PATH: falso + path.delimiter + process.env.PATH },
    [blend, "--titulo", "Local de prueba"]);
  const esperada = path.join(raiz, "visor", "escenarios", "local", "local-de-prueba");
  t.after(() => rm(esperada, { recursive: true, force: true }));
  assert.equal(r.status, 0, r.stdout + "\n" + r.stderr);
  assert.ok(existsSync(path.join(esperada, "escenario.json")));
  assert.match(r.stdout, /http:\/\/localhost:8174\/index\.html\?escenario=escenarios\/local\/local-de-prueba\/escenario\.json/);
});

test("Valida las opciones antes de lanzar Blender", async t => {
  const { base, falso, registro, blend } = await prepararCaso(t);
  const entorno = { FALSO_REGISTRO: registro, PATH: falso + path.delimiter + process.env.PATH };
  const casos = [
    [["--rumbo", "45"], /--rumbo/],
    [["--distancia", "0"], /--distancia/],
    [["--altura", "abc"], /--altura/],
    [["--radio", "-1"], /--radio/],
    [["--fov", "200"], /--fov/],
    [["--resolucion", "12x"], /--resolucion/],
    [["--max-posiciones", "0"], /--max-posiciones/],
    [["--inicio", "1,2,3,4"], /--inicio/],
    [["--inicio", "1.2.3,4"], /--inicio/],
    [["--zona", "1,2,3"], /--zona/],
    [["--zona", "1,,2,3"], /--zona/],
    [["--titulo", "--simular"], /--titulo/],
    [["--foto", "x"], /Opción desconocida: --foto/]
  ];
  for (const [argumentos, patron] of casos) {
    const r = ejecutar(entorno, [blend, "--salida", path.join(base, "salida"), ...argumentos]);
    assert.notEqual(r.status, 0, argumentos.join(" "));
    assert.match(r.stderr, patron, argumentos.join(" "));
  }
  const sinBlend = ejecutar(entorno, []);
  assert.notEqual(sinBlend.status, 0);
  assert.match(sinBlend.stderr, /Falta la ruta del archivo/);
  assert.ok(!existsSync(registro), "no debió lanzar Blender en ningún caso");
});

test("Con varias opciones inválidas informa el mismo error que la versión anterior", async t => {
  const { base, falso, registro, blend } = await prepararCaso(t);
  const entorno = { FALSO_REGISTRO: registro, PATH: falso + path.delimiter + process.env.PATH };
  const casos = [
    [["--resolucion", "q", "--zona", "1"], /--resolucion/],
    [["--zona", "1", "--resolucion", "q"], /--resolucion/],
    [["--max-posiciones", "0", "--zona", "1"], /--max-posiciones/],
    [["--inicio", "1", "--max-posiciones", "0"], /--max-posiciones/],
    [["--motor", " ", "--zona", "1"], /--zona/],
    [["--resolucion", "q", "--max-posiciones", "0"], /--resolucion/],
    [["--zona", "1", "--inicio", "1"], /--inicio/],
    [["--fov", "0", "--resolucion", "q"], /--fov/]
  ];
  for (const [argumentos, patron] of casos) {
    const r = ejecutar(entorno, [blend, "--salida", path.join(base, "salida"), ...argumentos]);
    assert.notEqual(r.status, 0, argumentos.join(" "));
    assert.match(r.stderr, patron, argumentos.join(" "));
  }
  assert.ok(!existsSync(registro), "no debió lanzar Blender en ningún caso");
});

test("--ayuda imprime el uso con las opciones y sus valores por defecto", async t => {
  const { base, falso, registro } = await prepararCaso(t);
  const r = ejecutar({ FALSO_REGISTRO: registro, PATH: falso + path.delimiter + process.env.PATH }, ["--ayuda"]);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /--distancia/);
  assert.match(r.stdout, /--altura/);
  assert.match(r.stdout, /--simular/);
  assert.ok(!existsSync(registro), "--ayuda no debe lanzar Blender");
});

test("Convierte las rutas para un Blender de Windows en WSL", { skip: process.platform !== "linux" && "WSL solo existe en Linux" }, async t => {
  const { base, falso, registro, blend } = await prepararCaso(t, "blender.exe", { wslpath: FALSO_WSLPATH });
  const salida = path.join(base, "salida");
  const r = ejecutar({ WSL_DISTRO_NAME: "Ubuntu", FALSO_REGISTRO: registro, PATH: falso + path.delimiter + process.env.PATH },
    [blend, "--salida", salida]);
  assert.equal(r.status, 0, r.stdout + "\n" + r.stderr);
  const argv = lineas(registro)[0].argv.slice(1);
  assert.ok(argv.some(a => a.startsWith("\\\\wsl.localhost\\Ubuntu") && a.endsWith("escenario de prueba.blend")), argv.join(" "));
  const parametros = JSON.parse(argv[argv.length - 1]);
  assert.ok(parametros.salida.startsWith("\\\\wsl.localhost\\Ubuntu"), parametros.salida);
  assert.ok(existsSync(path.join(salida, "escenario.json")));
});

test("ordenarCandidatos pone primero la versión más reciente de Blender", async () => {
  const { ordenarCandidatos } = await import(COMANDO);
  const windows = v => `/mnt/c/Program Files/Blender Foundation/Blender ${v}/blender.exe`;
  // 5.10 es posterior a 5.9, aunque por orden alfabético vaya antes.
  assert.deepEqual(ordenarCandidatos(["4.5", "5.1", "5.10", "5.9"].map(windows)), ["5.10", "5.9", "5.1", "4.5"].map(windows));
  const linux = v => `/opt/blender-${v}-linux-x64/blender`;
  assert.deepEqual(ordenarCandidatos(["4.2.1", "4.2.10", "4.2"].map(linux)), ["4.2.10", "4.2.1", "4.2"].map(linux));
  // Sin versión en la ruta va al final, por orden alfabético.
  assert.deepEqual(ordenarCandidatos(["/usr/local/bin/blender", linux("3.6.0"), "/usr/bin/blender"]),
    [linux("3.6.0"), "/usr/bin/blender", "/usr/local/bin/blender"]);
});

test("localizarBlender y rutasParaBlender son inyectables", async t => {
  const { base, falso } = await prepararCaso(t);
  const { localizarBlender, rutasParaBlender, slug } = await import(COMANDO);
  const porPath = localizarBlender({}, { env: { PATH: falso + path.delimiter + process.env.PATH } });
  assert.equal(porPath, path.join(falso, "blender"));
  const porCandidatos = localizarBlender({}, { env: { PATH: base }, candidatos: () => [path.join(base, "no", "existe"), path.join(falso, "blender")] });
  assert.equal(porCandidatos, path.join(falso, "blender"));
  assert.throws(() => localizarBlender({ blender: path.join(base, "falta") }), /--blender/);
  // Una carpeta llamada blender, como la de este repositorio, no es un ejecutable.
  await mkdir(path.join(base, "blender"));
  assert.throws(() => localizarBlender({}, { env: { PATH: base }, candidatos: () => [] }), /No se encontró Blender/);
  assert.throws(() => localizarBlender({}, { env: { PATH: "" }, candidatos: () => [] }), /No se encontró Blender/);
  assert.throws(() => localizarBlender({}, { env: { PATH: base }, candidatos: () => [] }), /No se encontró Blender/);
  const convertidas = rutasParaBlender("C:\\x\\blender.exe", ["/a b/c", "/d"], { esWsl: () => true, ejecutar: r => "W:" + r });
  assert.deepEqual(convertidas, ["W:/a b/c", "W:/d"]);
  assert.deepEqual(rutasParaBlender("/x/blender", ["/a"], { esWsl: () => true, ejecutar: r => "W:" + r }), ["/a"]);
  assert.equal(slug("Visita Ñoño (2026)"), "visita-nono-2026");
});
