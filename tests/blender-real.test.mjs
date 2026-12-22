import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const COMANDO = path.join(raiz, "scripts", "capturar-blender.mjs");

const BLENDER_WINDOWS = "/mnt/c/Program Files/Blender Foundation/Blender 5.3/blender.exe";

// Opcional: CAPTURA_BLENDER_REAL=1 npm test
function blenderDisponible() {
  if (!process.env.CAPTURA_BLENDER_REAL) return null;
  if (process.env.BLENDER) return process.env.BLENDER;
  if (process.platform === "linux" && existsSync(BLENDER_WINDOWS)) return BLENDER_WINDOWS;
  return null;
}

// Escena de prueba: sala cerrada de 5 por 5 con una columna central, cámara
// activa y dos trampas de seguridad: un texto registrado cuyo register()
// escribe una marca y un driver de Python que haría lo mismo si se
// evaluara. Con los scripts desactivados ninguna debe existir.
const CONSTRUCTOR = String.raw`
import bpy, json, sys
bpy.ops.wm.read_factory_settings(use_empty=True)
salida = sys.argv[sys.argv.index("--") + 1]
parametros = json.loads(sys.argv[sys.argv.index("--") + 2])
# La escena se construye en unidades de 1 cm para comprobar las conversiones.
bpy.context.scene.unit_settings.scale_length = 0.01
def caja(nombre, centro, escala):
    centro = [v * 100 for v in centro]
    escala = [v * 100 for v in escala]
    bpy.ops.mesh.primitive_cube_add(size=1, location=centro)
    objeto = bpy.context.object
    objeto.name = nombre
    objeto.scale = escala
    return objeto
caja("suelo", (0, 0, -0.05), (5, 5, 0.1))
caja("techo", (0, 0, 3.05), (5, 5, 0.1))
caja("N", (0, 2.5, 1.5), (5, 0.1, 3))
caja("S", (0, -2.5, 1.5), (5, 0.1, 3))
caja("E", (2.5, 0, 1.5), (0.1, 5, 3))
caja("O", (-2.5, 0, 1.5), (0.1, 5, 3))
caja("columna", (1, 1, 1.5), (0.6, 0.6, 3))
# Tablero fino en (-1, 0): ningún rayo horizontal lo toca.
caja("tablero", (-1, 0, 0.75), (0.5, 0.5, 0.02))
# Oculta en el render: no bloquea. Oculta solo en la vista: se renderiza y bloquea.
caja("oculta", (0, -1, 1.5), (1, 0.2, 3)).hide_render = True
caja("visible", (0, 1, 1.5), (0.5, 0.2, 3)).hide_set(True)
bpy.context.scene.render.image_settings.media_type = "VIDEO"
luz = bpy.data.lights.new("luz", "SUN")
luz.energy = 3
objeto = bpy.data.objects.new("luz", luz)
objeto.rotation_euler = (0.6, 0.2, 0.4)
bpy.context.scene.collection.objects.link(objeto)
camara = bpy.data.cameras.new("camara")
camara_objeto = bpy.data.objects.new("camara", camara)
camara_objeto.location = (0, 0, 160)
bpy.context.scene.collection.objects.link(camara_objeto)
bpy.context.scene.camera = camara_objeto
texto = bpy.data.texts.new("trampa")
texto.write("import bpy\nopen(r'" + parametros["marca"] + "', 'w').write('trampa')\n")
texto.use_module = True
objeto.rotation_euler[0] = objeto.rotation_euler[0]
objeto["motor"] = 1.0
propietario = objeto.driver_add('["motor"]')
propietario.driver.expression = "open(%r, 'w').close() or 1.0" % parametros["marca_driver"]
bpy.ops.wm.save_as_mainfile(filepath=salida)
print("CONSTRUCTOR ok")
`;

test("Prueba real con Blender: detecta en metros, no ejecuta los scripts del .blend y no lo modifica", async t => {
  const blender = blenderDisponible();
  if (!blender) return t.skip("prueba opcional: actívala con CAPTURA_BLENDER_REAL=1 (y BLENDER si no se localiza solo)");
  const base = await mkdtemp(path.join(os.tmpdir(), "captura-real-"));
  t.after(() => rm(base, { recursive: true, force: true }));
  const esWindows = /\.exe$/i.test(blender);
  const paraBlender = ruta => esWindows && process.platform === "linux"
    ? spawnSync("wslpath", ["-w", ruta], { encoding: "utf8" }).stdout.trim() : ruta;
  const ejecutar = (programa, argumentos) => spawnSync(programa, argumentos, {
    encoding: "utf8", env: { ...process.env, BLENDER: blender }, timeout: 240_000
  });

  const blend = path.join(base, "sala.blend");
  const constructor = path.join(base, "constructor.py");
  const marca = path.join(base, "marca-register");
  const marcaDriver = path.join(base, "marca-driver");
  await writeFile(constructor, CONSTRUCTOR);
  for (const f of [blend, marca, marcaDriver]) await writeFile(f, ""); // wslpath necesita que existan
  const trampas = JSON.stringify({ marca: paraBlender(marca), marca_driver: paraBlender(marcaDriver) });
  const rutaBlend = paraBlender(blend);
  for (const f of [blend, marca, marcaDriver]) await rm(f);
  const construido = ejecutar(blender, ["--background", "--factory-startup", "--disable-autoexec",
    "--python-exit-code", "1", "--python", paraBlender(constructor), "--", rutaBlend, trampas]);
  assert.equal(construido.status, 0, construido.stdout + "\n" + construido.stderr);

  // Control: con los scripts activados las dos trampas sí dejan su marca.
  const control = ejecutar(blender, ["--background", "--factory-startup", "--enable-autoexec", rutaBlend,
    "--python-expr", "import bpy; bpy.context.view_layer.update()"]);
  assert.ok(existsSync(marca) && existsSync(marcaDriver), "las trampas no funcionan: " + control.stdout + control.stderr);
  for (const f of [marca, marcaDriver]) await rm(f);

  const huella = () => createHash("sha256").update(readFileSync(blend)).digest("hex");
  const original = huella();

  // Cuadrícula de 3 por 3 a 2 m: el tablero corta (0,0)-(-2,0) y el panel
  // visible corta (0,0)-(0,2); quedan 9 posiciones y 24 - 4 enlaces.
  const salida = path.join(base, "salida");
  const captura = ejecutar(process.execPath, [COMANDO, blend, "--salida", salida, "--inicio", "0,0",
    "--distancia", "2", "--motor", "BLENDER_WORKBENCH", "--resolucion", "320x180"]);
  assert.equal(captura.status, 0, captura.stdout + "\n" + captura.stderr);
  assert.match(captura.stdout, /Captura completada: 9 posiciones, 36 imágenes/);
  const manifiesto = JSON.parse(await readFile(path.join(salida, "escenario.json"), "utf8"));
  const nodos = Object.values(manifiesto.nodos);
  assert.equal(nodos.reduce((n, nodo) => n + Object.keys(nodo.salidas).length, 0), 20);
  assert.deepEqual(Object.keys(manifiesto.nodos.n0.salidas).sort(), ["180", "90"]);
  assert.ok(nodos.every(nodo => nodo.xy.every(v => [-2, 0, 2].includes(v))));

  // La zona usa las coordenadas de la escena, igual que --inicio.
  const simulada = ejecutar(process.execPath, [COMANDO, blend, "--simular", "--inicio", "2,2",
    "--distancia", "2", "--zona", "2,2,0,0"]);
  assert.equal(simulada.status, 0, simulada.stdout + "\n" + simulada.stderr);
  assert.match(simulada.stdout, /Posiciones detectadas: 4\b/);
  assert.match(simulada.stdout, /x de 0\.00 a 2\.00, y de 0\.00 a 2\.00/);

  assert.ok(!existsSync(marca), "el script registrado del .blend llegó a ejecutarse");
  assert.ok(!existsSync(marcaDriver), "el driver de Python del .blend llegó a evaluarse");
  assert.equal(huella(), original);
});
