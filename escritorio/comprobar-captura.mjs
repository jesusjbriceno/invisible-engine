// Comprobación de la captura simulada con Blender real: el ejecutable debe dar el mismo
// informe que scripts/capturar-blender.mjs, sin ejecutar los scripts del .blend ni modificarlo.
// Requiere BLENDER con la ruta de Blender 4.2 o superior.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const aqui = path.dirname(fileURLToPath(import.meta.url));
const exe = process.env.INVISIBLE_ENGINE_EXE ?? path.join(aqui, "target", "release", "invisible-engine.exe");
const comandoActual = path.join(aqui, "..", "scripts", "capturar-blender.mjs");
const blender = process.env.BLENDER;
assert.ok(blender && existsSync(blender), "Indica la ruta de Blender en la variable BLENDER");

// Sala cerrada de 5 por 5 metros con dos trampas: un texto registrado y un driver que
// escriben una marca si Blender ejecuta los scripts del archivo.
const ESCENA = String.raw`
import bpy, json, sys
salida, marca, marca_driver = json.loads(sys.argv[sys.argv.index("--") + 1])
bpy.ops.wm.read_factory_settings(use_empty=True)
for centro, escala in [
    ((0, 0, -0.05), (5, 5, 0.1)), ((0, 0, 3.05), (5, 5, 0.1)),
    ((0, 2.5, 1.5), (5, 0.1, 3)), ((0, -2.5, 1.5), (5, 0.1, 3)),
    ((2.5, 0, 1.5), (0.1, 5, 3)), ((-2.5, 0, 1.5), (0.1, 5, 3)),
]:
    bpy.ops.mesh.primitive_cube_add(size=1, location=centro)
    bpy.context.object.scale = escala
camara = bpy.data.objects.new("camara", bpy.data.cameras.new("camara"))
camara.location = (0, 0, 1.6)
bpy.context.scene.collection.objects.link(camara)
bpy.context.scene.camera = camara
texto = bpy.data.texts.new("trampa")
texto.write("open(%r, 'w').close()\n" % marca)
texto.use_module = True
camara["trampa"] = 1.0
camara.driver_add('["trampa"]').driver.expression = "open(%r, 'w').close() or 1.0" % marca_driver
bpy.ops.wm.save_as_mainfile(filepath=salida)
`;

const ejecutar = (programa, argumentos) => {
  const inicio = performance.now();
  const r = spawnSync(programa, argumentos, { encoding: "utf8", timeout: 240_000 });
  assert.ifError(r.error);
  return { ...r, ms: Math.round(performance.now() - inicio), texto: `${r.stdout}\n${r.stderr}` };
};
const informe = lineas => lineas.map(linea => linea.trim())
  .filter(linea => /^(Posiciones detectadas|Imágenes a capturar|Extensión|Aviso):/.test(linea));

const base = mkdtempSync(path.join(os.tmpdir(), "captura-escritorio-"));
try {
  const carpeta = path.join(base, "Mis escenas ñ");
  mkdirSync(carpeta);
  const blend = path.join(carpeta, "sala de prueba.blend");
  const constructor = path.join(base, "escena.py");
  const marcas = [path.join(base, "marca-texto"), path.join(base, "marca-driver")];
  writeFileSync(constructor, ESCENA);
  const construida = ejecutar(blender, ["--background", "--factory-startup", "--disable-autoexec",
    "--python-exit-code", "1", "--python", constructor, "--", JSON.stringify([blend, ...marcas])]);
  assert.ok(existsSync(blend), construida.texto);

  // Control: con los scripts activados las dos trampas sí dejan su marca.
  const control = ejecutar(blender, ["--background", "--factory-startup", "--enable-autoexec", blend,
    "--python-expr", "import bpy; bpy.context.view_layer.update()"]);
  for (const marca of marcas) {
    assert.ok(existsSync(marca), `la trampa no funciona: ${marca}\n${control.texto}`);
    rmSync(marca);
  }

  const huella = () => createHash("sha256").update(readFileSync(blend)).digest("hex");
  const original = huella();
  const contenido = readdirSync(carpeta);

  const actual = ejecutar(process.execPath, [comandoActual, blend, "--simular"]);
  assert.equal(actual.status, 0, actual.texto);
  const esperado = informe(actual.stdout.split(/\r?\n/));
  assert.ok(esperado.length >= 3, actual.texto);

  const salida = path.join(base, "resultado.json");
  const app = ejecutar(exe, ["--simular", blend, salida]);
  const resultado = JSON.parse(readFileSync(salida, "utf8"));
  assert.equal(app.status, 0, JSON.stringify(resultado));
  assert.equal(resultado.ok, true);
  assert.deepEqual(resultado.salida, esperado, "mismo informe que el comando actual");

  for (const marca of marcas) assert.ok(!existsSync(marca), `se ejecutó un script del .blend: ${marca}`);
  assert.equal(huella(), original, "el .blend no se modifica");
  assert.deepEqual(readdirSync(carpeta), contenido, "no se escriben archivos junto al .blend");

  // Un archivo que no existe termina con error y sin lanzar Blender.
  const ausente = ejecutar(exe, ["--simular", path.join(carpeta, "no-existe.blend"), salida]);
  assert.equal(ausente.status, 1);
  assert.match(JSON.parse(readFileSync(salida, "utf8")).error, /^El archivo Blender no existe: /);

  console.log(`Captura comprobada: ${esperado.join(" · ")}`);
  console.log(`Tiempos: comando actual ${actual.ms} ms, aplicación ${app.ms} ms`);
} finally {
  rmSync(base, { recursive: true, force: true });
}
