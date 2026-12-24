import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Logger, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { getBounds } from "@gltf-transform/functions";
import { MeshoptDecoder } from "meshoptimizer";
import { reservarCarpeta } from "../scripts/lib/blender-comun.mjs";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const COMANDO = path.join(raiz, "scripts", "convertir-blender.mjs");

// GLB mínimo válido: un triángulo con normales, un material y una malla.
const GLB_VALIDO = "Z2xURgIAAACgAwAANAMAAEpTT057ImFzc2V0Ijp7InZlcnNpb24iOiIyLjAiLCJnZW5lcmF0b3IiOiJwcnVlYmEifSwic2NlbmUiOjAsInNjZW5lcyI6W3sibm9kZXMiOlswXX1dLCJub2RlcyI6W3sibWVzaCI6MCwibmFtZSI6InRyaWFuZ3VsbyJ9XSwibWVzaGVzIjpbeyJwcmltaXRpdmVzIjpbeyJhdHRyaWJ1dGVzIjp7IlBPU0lUSU9OIjowLCJOT1JNQUwiOjF9LCJpbmRpY2VzIjoyLCJtYXRlcmlhbCI6MH1dfV0sIm1hdGVyaWFscyI6W3sicGJyTWV0YWxsaWNSb3VnaG5lc3MiOnsiYmFzZUNvbG9yRmFjdG9yIjpbMC44LDAuMiwwLjEsMV0sIm1ldGFsbGljRmFjdG9yIjowLCJyb3VnaG5lc3NGYWN0b3IiOjAuNX19XSwiYnVmZmVycyI6W3siYnl0ZUxlbmd0aCI6ODB9XSwiYnVmZmVyVmlld3MiOlt7ImJ1ZmZlciI6MCwiYnl0ZU9mZnNldCI6MCwiYnl0ZUxlbmd0aCI6MzYsImJ5dGVTdHJpZGUiOjEyLCJ0YXJnZXQiOjM0OTYyfSx7ImJ1ZmZlciI6MCwiYnl0ZU9mZnNldCI6MzYsImJ5dGVMZW5ndGgiOjM2LCJieXRlU3RyaWRlIjoxMiwidGFyZ2V0IjozNDk2Mn0seyJidWZmZXIiOjAsImJ5dGVPZmZzZXQiOjcyLCJieXRlTGVuZ3RoIjo2LCJ0YXJnZXQiOjM0OTYzfV0sImFjY2Vzc29ycyI6W3siYnVmZmVyVmlldyI6MCwiY29tcG9uZW50VHlwZSI6NTEyNiwiY291bnQiOjMsInR5cGUiOiJWRUMzIiwibWluIjpbMCwwLDBdLCJtYXgiOlsxLDAsMV19LHsiYnVmZmVyVmlldyI6MSwiY29tcG9uZW50VHlwZSI6NTEyNiwiY291bnQiOjMsInR5cGUiOiJWRUMzIn0seyJidWZmZXJWaWV3IjoyLCJjb21wb25lbnRUeXBlIjo1MTIzLCJjb3VudCI6MywidHlwZSI6IlNDQUxBUiJ9XX0gUAAAAEJJTgAAAAAAAAAAAAAAAAAAAIA/AAAAAAAAAAAAAAAAAAAAAAAAgD8AAAAAAACAPwAAAAAAAAAAAACAPwAAAAAAAAAAAACAPwAAAAAAAAEAAgAAAA==";

const FALSO_BLENDER = `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
if (process.env.FALSO_REGISTRO) {
  fs.appendFileSync(process.env.FALSO_REGISTRO, JSON.stringify({ argv: process.argv.slice(1) }) + "\\n");
}
if (process.env.FALSO_FALLA) {
  process.stderr.write("Error de exportación ficticio\\n");
  process.exit(Number(process.env.FALSO_FALLA) || 3);
}
const guiones = process.argv.indexOf("--");
if (guiones < 0) { process.stderr.write("faltan parámetros\\n"); process.exit(2); }
const parametros = JSON.parse(process.argv[guiones + 1]);
if (process.env.FALSO_ESPERA) {
  while (!fs.existsSync(process.env.FALSO_ESPERA)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
}
if (parametros.simular) {
  process.stdout.write("Posiciones detectadas: 2\\nExtensión: x de 0.00 a 1.00, y de 0.00 a 0.00 (metros de la escena)\\n");
  process.exit(0);
}
let salida = parametros.salida || "";
const barra = String.fromCharCode(92);
if (salida.includes(barra)) {
  salida = "/" + salida.split(barra).filter(p => p && p !== "wsl.localhost" && p !== "Ubuntu").join("/");
}
if (process.env.FALSO_SIN_BRUTO !== "1") {
  const contenido = process.env.FALSO_BRUTO_ROTO === "1" ? Buffer.from("no es un glb") : Buffer.from("${GLB_VALIDO}", "base64");
  fs.writeFileSync(path.join(salida, "escena.bruto.glb"), contenido);
}
if (process.env.FALSO_SIN_DATOS !== "1") {
  const distancia = parametros.distancia;
  const datos = {
    version: 2,
    titulo: parametros.titulo,
    inicio: { nodo: "p0", rumbo: parametros.rumbo },
    modelo: "escena.glb",
    camara: { altura: parametros.altura, fov: parametros.fov },
    ambiente: { color: [0.42, 0.66, 1], intensidad: 1, exposicion: 0 },
    luces: [
      { tipo: "sol", direccion: [0, -1, 0], color: [1, 1, 1], intensidad: 3 },
      { tipo: "area", posicion: [0, 3, 0], orientacion: [0, 0, 0, 1], ancho: 1, alto: 0.5, color: [1, 1, 1], intensidad: 10 }
    ],
    nodos: {
      p0: { nombre: "Posición 1", xy: [0, 0], salidas: { "90": "p1" } },
      p1: { nombre: "Posición 2", xy: [distancia, 0], salidas: { "270": "p0" } }
    }
  };
  if (process.env.FALSO_DATOS_MALOS === "version") datos.version = 1;
  if (process.env.FALSO_DATOS_MALOS === "salida") datos.nodos.p0.salidas = { "90": "zz" };
  if (process.env.FALSO_DATOS_MALOS === "luz") datos.luces = [{ tipo: "disco" }];
  if (process.env.FALSO_DATOS_MALOS === "modelo") datos.modelo = "https://externo.example/escena.glb";
  const encuadre = JSON.parse(process.env.FALSO_ENCUADRE || JSON.stringify({ escala: 1, posicion: [0, 0, 0] }));
  fs.writeFileSync(path.join(salida, "escenario.datos.json"), JSON.stringify({ escenario: datos, encuadre }, null, 2));
}
`;

const FALSO_WSLPATH = `#!/usr/bin/env node
const ruta = process.argv[process.argv.length - 1];
process.stdout.write("\\\\\\\\wsl.localhost\\\\Ubuntu" + ruta.split("/").join("\\\\"));
`;

async function prepararCaso(t, nombreEjecutable = "blender", extra = {}) {
  const base = await mkdtemp(path.join(os.tmpdir(), "convertir-blender-"));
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
  Object.assign(env, entorno);
  return spawnSync(process.execPath, [COMANDO, ...argumentos], { encoding: "utf8", env });
}

function lineas(registro) {
  return readFileSync(registro, "utf8").trim().split("\n").map(l => JSON.parse(l));
}

function leerGlb(ruta) {
  const bytes = readFileSync(ruta);
  const longitud = bytes.readUInt32LE(12);
  return JSON.parse(bytes.subarray(20, 20 + longitud).toString("utf8"));
}

test("Lanza Blender sin shell, con autoexec desactivado y parámetros JSON; comprime y limpia los temporales", async t => {
  const { base, falso, registro, blend } = await prepararCaso(t);
  const salida = path.join(base, "salida");
  const r = ejecutar({ FALSO_REGISTRO: registro, PATH: falso + path.delimiter + process.env.PATH },
    [blend, "--salida", salida, "--titulo", "Prueba"]);
  assert.equal(r.status, 0, r.stdout + "\n" + r.stderr);
  const argv = lineas(registro)[0].argv.slice(1);
  assert.deepEqual(argv.slice(0, 5),
    ["--background", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1"]);
  const posicionBlend = argv.indexOf(blend);
  const posicionPython = argv.indexOf("--python");
  assert.ok(posicionBlend > 0 && posicionPython > posicionBlend, argv.join(" "));
  assert.equal(argv[posicionPython + 1], path.join(raiz, "blender", "convertir.py"));
  const parametros = JSON.parse(argv[argv.length - 1]);
  assert.equal(parametros.titulo, "Prueba");
  assert.equal(parametros.distancia, 1);
  assert.equal(parametros.altura, 1.6);
  assert.equal(parametros.radio, 0.35);
  assert.equal(parametros.fov, 100);
  assert.equal(parametros.max_posiciones, 2000);
  assert.equal(parametros.rumbo, 0);
  assert.equal(parametros.salida, salida);
  assert.ok(existsSync(path.join(salida, "escenario.json")));
  assert.ok(existsSync(path.join(salida, "escena.glb")));
  assert.ok(!existsSync(path.join(salida, "escena.bruto.glb")));
  assert.ok(!existsSync(path.join(salida, "escenario.datos.json")));
  const escenario = JSON.parse(readFileSync(path.join(salida, "escenario.json"), "utf8"));
  assert.equal(escenario.version, 2);
  assert.equal(escenario.titulo, "Prueba");
  assert.equal(escenario.modelo, "escena.glb");
  assert.equal(escenario.encuadre, undefined);
  assert.equal(escenario.escenario, undefined);
  const glb = leerGlb(path.join(salida, "escena.glb"));
  assert.ok(glb.extensionsUsed.includes("KHR_mesh_quantization"));
  assert.ok(glb.extensionsUsed.includes("EXT_meshopt_compression"));
  assert.ok(glb.extensionsRequired.includes("EXT_meshopt_compression"));
  assert.match(r.stdout, /Conversión completada/);
  assert.match(r.stdout, /El visor abre escenas v2/);
});

test("Aplica el encuadre temporal como padre del GLB y no lo escribe en escenario.json", async t => {
  const { base, falso, registro, blend } = await prepararCaso(t);
  const salida = path.join(base, "salida");
  const r = ejecutar({
    FALSO_REGISTRO: registro,
    FALSO_ENCUADRE: JSON.stringify({ escala: 2, posicion: [1, 0, 0] }),
    PATH: falso + path.delimiter + process.env.PATH
  }, [blend, "--salida", salida]);
  assert.equal(r.status, 0, r.stdout + "\n" + r.stderr);
  const escenario = JSON.parse(readFileSync(path.join(salida, "escenario.json"), "utf8"));
  assert.equal(escenario.encuadre, undefined);
  assert.equal(escenario.escenario, undefined);
  const io = new NodeIO().setLogger(new Logger(Logger.Verbosity.SILENT)).registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  const doc = await io.readBinary(new Uint8Array(readFileSync(path.join(salida, "escena.glb"))));
  const caja = getBounds(doc.getRoot().listScenes()[0]);
  assert.ok(Math.abs(caja.min[0] - 1) < 0.03 && Math.abs(caja.max[0] - 3) < 0.03, JSON.stringify(caja));
  assert.ok(Math.abs(caja.min[1]) < 0.03 && Math.abs(caja.max[1]) < 0.03, JSON.stringify(caja));
  assert.ok(Math.abs(caja.min[2]) < 0.03 && Math.abs(caja.max[2] - 2) < 0.03, JSON.stringify(caja));
});

test("Conserva rutas y títulos con espacios y acentos", async t => {
  const { base, falso, registro } = await prepararCaso(t);
  const blendAcentos = path.join(base, "café ñoño", "escenario ñ.blend");
  await mkdir(path.join(base, "café ñoño"), { recursive: true });
  await writeFile(blendAcentos, "BLENDER-v533");
  const salida = path.join(base, "salida ñ (1)");
  const r = ejecutar({ FALSO_REGISTRO: registro, PATH: falso + path.delimiter + process.env.PATH },
    [blendAcentos, "--salida", salida, "--titulo", "Escena Ñoño"]);
  assert.equal(r.status, 0, r.stdout + "\n" + r.stderr);
  const argv = lineas(registro)[0].argv.slice(1);
  assert.ok(argv.includes(blendAcentos), argv.join(" "));
  const manifiesto = JSON.parse(await readFile(path.join(salida, "escenario.json"), "utf8"));
  assert.equal(manifiesto.titulo, "Escena Ñoño");
});

test("Informa el fallo de Blender con su código y no escribe escenario", async t => {
  const { base, falso, registro, blend } = await prepararCaso(t);
  const salida = path.join(base, "salida");
  const r = ejecutar({ FALSO_REGISTRO: registro, FALSO_FALLA: "3", PATH: falso + path.delimiter + process.env.PATH },
    [blend, "--salida", salida]);
  assert.equal(r.status, 3);
  assert.match(r.stderr, /Blender terminó con el código 3/);
  assert.match(r.stderr, /Error de exportación ficticio/);
  assert.ok(!existsSync(path.join(salida, "escenario.json")));
});

test("Rechaza datos v2 inválidos sin escribir escenario y limpia temporales", async t => {
  const casos = [
    ["version", /Campo version inválido/],
    ["salida", /Salida desconocida en salidas: zz/],
    ["luz", /Tipo de luz desconocido: disco/],
    ["modelo", /URL no permitida en modelo/]
  ];
  for (const [valor, patron] of casos) {
    const { base, falso, registro, blend } = await prepararCaso(t);
    const salida = path.join(base, "salida");
    const r = ejecutar({
      FALSO_REGISTRO: registro, FALSO_DATOS_MALOS: valor,
      PATH: falso + path.delimiter + process.env.PATH
    }, [blend, "--salida", salida]);
    assert.equal(r.status, 1, valor + ": " + r.stdout + "\n" + r.stderr);
    assert.match(r.stderr, patron, valor);
    assert.ok(!existsSync(path.join(salida, "escenario.json")), valor);
    assert.ok(!existsSync(path.join(salida, "escena.glb")), valor);
    assert.ok(!existsSync(path.join(salida, "escena.bruto.glb")), valor);
    assert.ok(!existsSync(path.join(salida, "escenario.datos.json")), valor);
  }
});

test("Un GLB bruto inválido no deja escenario ni temporales", async t => {
  const { base, falso, registro, blend } = await prepararCaso(t);
  const salida = path.join(base, "salida");
  const r = ejecutar({
    FALSO_REGISTRO: registro, FALSO_BRUTO_ROTO: "1",
    PATH: falso + path.delimiter + process.env.PATH
  }, [blend, "--salida", salida]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Error/);
  assert.ok(!existsSync(path.join(salida, "escenario.json")));
  assert.ok(!existsSync(path.join(salida, "escena.bruto.glb")));
  assert.ok(!existsSync(path.join(salida, "escenario.datos.json")));
});

test("Limpia lo que escribió si falla la escritura del modelo o del escenario y permite reintentar", async t => {
  const { principal } = await import(COMANDO);
  const casos = [
    ["modelo", {
      comprimir: async ({ salida }) => {
        writeFileSync(salida, "glb parcial");
        throw new Error("fallo al escribir el modelo");
      }
    }, /fallo al escribir el modelo/],
    ["escenario", {
      escribir: ruta => {
        writeFileSync(ruta, "json parcial");
        throw new Error("fallo al escribir el escenario");
      }
    }, /fallo al escribir el escenario/]
  ];
  for (const [nombre, dependencias, patron] of casos) {
    const { base, falso, blend } = await prepararCaso(t);
    const salida = path.join(base, "salida");
    const argv = [blend, "--blender", path.join(falso, "blender"), "--salida", salida, "--titulo", "Falla"];
    let codigo;
    const errorOriginal = console.error;
    let errores = "";
    console.error = (...partes) => { errores += partes.join(" ") + "\n"; };
    try {
      codigo = await principal(argv, dependencias);
    } finally {
      console.error = errorOriginal;
    }
    assert.equal(codigo, 1, nombre);
    assert.match(errores, patron, nombre);
    assert.deepEqual(await readdir(salida), [], nombre);
    const reintento = await principal(argv);
    assert.equal(reintento, 0, nombre);
    assert.deepEqual((await readdir(salida)).sort(), ["escena.glb", "escenario.json"], nombre);
  }
});

test("Un fallo no borra archivos ajenos que lleguen a la carpeta durante la conversión", async t => {
  const { base, falso, registro, blend } = await prepararCaso(t);
  const salida = path.join(base, "salida");
  const aviso = path.join(base, "seguir");
  const hijo = spawn(process.execPath, [COMANDO, blend, "--salida", salida], {
    env: { ...process.env, BLENDER: path.join(falso, "blender"), FALSO_REGISTRO: registro, FALSO_ESPERA: aviso, FALSO_BRUTO_ROTO: "1" },
    stdio: "ignore"
  });
  const fin = new Promise(resolver => hijo.on("close", resolver));
  try {
    for (let i = 0; i < 500 && !existsSync(registro); i++) await new Promise(r => setTimeout(r, 20));
    await mkdir(path.join(salida, "carpeta"));
    await writeFile(path.join(salida, "carpeta", "ajeno.txt"), "usuario");
    await writeFile(path.join(salida, "nota.txt"), "usuario");
  } finally {
    await writeFile(aviso, "");
  }
  assert.equal(await fin, 1);
  assert.deepEqual((await readdir(salida)).sort(), ["carpeta", "nota.txt"]);
  assert.equal(await readFile(path.join(salida, "carpeta", "ajeno.txt"), "utf8"), "usuario");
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
    [blend, "--salida", salida, "--simular"]);
  assert.equal(r.status, 0, r.stdout + "\n" + r.stderr);
  assert.match(r.stdout, /Posiciones detectadas: 2/);
  assert.ok(!existsSync(salida), "--simular no debe crear la carpeta de salida");
  const parametros = JSON.parse(lineas(registro)[0].argv.slice(1).at(-1));
  assert.equal(parametros.simular, true);
  assert.equal(parametros.salida, undefined);
  assert.match(r.stdout, /Simulación completada: no se escribió ningún archivo/);
});

test("Escribe la salida por defecto bajo visor/escenarios/local", async t => {
  const { base, falso, registro, blend } = await prepararCaso(t);
  // Copia aislada del proyecto: la prueba nunca toca los recorridos de quien la ejecuta.
  const proyecto = path.join(base, "proyecto");
  await mkdir(proyecto);
  for (const nombre of ["scripts", "blender", "package.json"]) {
    await cp(path.join(raiz, nombre), path.join(proyecto, nombre), { recursive: true });
  }
  await cp(path.join(raiz, "visor", "contrato-v2.js"), path.join(proyecto, "visor", "contrato-v2.js"));
  await symlink(path.join(raiz, "node_modules"), path.join(proyecto, "node_modules"), "junction");
  const r = spawnSync(process.execPath, [path.join(proyecto, "scripts", "convertir-blender.mjs"), blend, "--titulo", "Local de prueba"],
    { encoding: "utf8", env: { ...process.env, BLENDER: path.join(falso, "blender"), FALSO_REGISTRO: registro } });
  assert.equal(r.status, 0, r.stdout + "\n" + r.stderr);
  const esperada = path.join(proyecto, "visor", "escenarios", "local", "local-de-prueba");
  assert.deepEqual((await readdir(esperada)).sort(), ["escena.glb", "escenario.json"]);
});

test("Los comandos de Blender funcionan a través de un enlace simbólico", async t => {
  const { base } = await prepararCaso(t);
  const enlace = path.join(base, "repo");
  await symlink(raiz, enlace, "junction");
  for (const nombre of ["capturar-blender.mjs", "convertir-blender.mjs"]) {
    const r = spawnSync(process.execPath, [path.join(enlace, "scripts", nombre), "nada.blend"], { encoding: "utf8" });
    assert.equal(r.status, 1, nombre);
    assert.match(r.stderr, /El archivo Blender no existe: nada\.blend/, nombre);
  }
});

test("Dos conversiones a la misma carpeta no se mezclan", async t => {
  const { base, falso, registro, blend } = await prepararCaso(t);
  const salida = path.join(base, "salida");
  const aviso = path.join(base, "seguir");
  const env = { ...process.env, BLENDER: path.join(falso, "blender"), FALSO_REGISTRO: registro, FALSO_ESPERA: aviso };
  const primera = spawn(process.execPath, [COMANDO, blend, "--salida", salida, "--titulo", "Primera"], { env, stdio: "ignore" });
  const fin = new Promise(resolver => primera.on("close", resolver));
  try {
    for (let i = 0; i < 500 && !existsSync(registro); i++) await new Promise(r => setTimeout(r, 20));
    assert.ok(existsSync(registro), "la primera conversión no llegó a lanzar Blender");
    const segunda = ejecutar({ BLENDER: env.BLENDER }, [blend, "--salida", salida, "--titulo", "Segunda"]);
    assert.equal(segunda.status, 1, segunda.stdout + "\n" + segunda.stderr);
    assert.match(segunda.stderr, /no está vacía|otra conversión/);
  } finally {
    await writeFile(aviso, "");
  }
  assert.equal(await fin, 0);
  assert.equal(JSON.parse(await readFile(path.join(salida, "escenario.json"), "utf8")).titulo, "Primera");
  assert.deepEqual((await readdir(salida)).sort(), ["escena.glb", "escenario.json"]);
});

test("La reserva de la carpeta es exclusiva y respeta un resultado ajeno", async t => {
  const { base } = await prepararCaso(t);
  const liberar = reservarCarpeta(base + "/nueva");
  assert.throws(() => reservarCarpeta(base + "/nueva"), /otra conversión/);
  await writeFile(path.join(base, "nueva", "escenario.json"), "{}");
  liberar();
  assert.throws(() => reservarCarpeta(base + "/nueva"), /no está vacía/);
  assert.deepEqual(await readdir(path.join(base, "nueva")), ["escenario.json"]);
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
    [["--max-posiciones", "0"], /--max-posiciones/],
    [["--max-posiciones", "2001"], /--max-posiciones.*2000/],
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

test("--ayuda imprime el uso con las opciones y sus valores por defecto", async t => {
  const { base, falso, registro } = await prepararCaso(t);
  const r = ejecutar({ FALSO_REGISTRO: registro, PATH: falso + path.delimiter + process.env.PATH }, ["--ayuda"]);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /--distancia/);
  assert.match(r.stdout, /--altura/);
  assert.match(r.stdout, /--simular/);
  assert.match(r.stdout, /--salida/);
  assert.match(r.stdout, /2000/);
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
  assert.ok(existsSync(path.join(salida, "escena.glb")));
});
