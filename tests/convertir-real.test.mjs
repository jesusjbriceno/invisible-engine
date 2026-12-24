import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO, Logger } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dequantize, getBounds } from "@gltf-transform/functions";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const COMANDO = path.join(raiz, "scripts", "convertir-blender.mjs");
const BLENDER_WINDOWS = "/mnt/c/Program Files/Blender Foundation/Blender 5.3/blender.exe";

function blenderDisponible() {
  if (!process.env.CONVERTIR_BLENDER_REAL) return null;
  if (process.env.BLENDER) return process.env.BLENDER;
  if (process.platform === "linux" && existsSync(BLENDER_WINDOWS)) return BLENDER_WINDOWS;
  return null;
}

// Escena en centímetros (100 BU = 1 m) con el inicio lejos del origen y
// objetos que el depsgraph puede recolocar: animación, restricción, padre
// oculto para el render e instancia de colección. También dos luces para
// comprobar la visibilidad de render frente a la de viewport.
const CONSTRUCTOR = String.raw`
import bpy, json, sys
bpy.ops.wm.read_factory_settings(use_empty=True)
salida = sys.argv[sys.argv.index("--") + 1]
parametros = json.loads(sys.argv[sys.argv.index("--") + 2])
escena = bpy.context.scene
escena.unit_settings.scale_length = 0.01
INICIO = (4.0, -2.0)

def bu(valor):
    return valor * 100.0

def cubo(nombre, posicion_m, tamano_m=0.5):
    bpy.ops.mesh.primitive_cube_add(size=bu(tamano_m), location=tuple(bu(v) for v in posicion_m))
    objeto = bpy.context.object
    objeto.name = nombre
    return objeto

# Suelo de 12 por 12 m con 1 m de grosor; su cara superior está en z = 0.
suelo = cubo("suelo", (INICIO[0], INICIO[1], -0.5), 1.0)
suelo.scale = (12.0, 12.0, 1.0)

# Raíz animada: dos fotogramas en una posición conocida.
animado = cubo("animado", (INICIO[0] + 1, INICIO[1], 0.25))
animado.keyframe_insert(data_path="location", frame=1)
animado.location.x = bu(INICIO[0] + 1.5)
animado.keyframe_insert(data_path="location", frame=10)
escena.frame_set(1)

# Raíz con restricción que la fija en la zona original en unidades de escena.
restringido = cubo("restringido", (INICIO[0], INICIO[1] + 1, 0.25))
limite = restringido.constraints.new("LIMIT_LOCATION")
limite.use_min_x = limite.use_max_x = True
limite.min_x = bu(INICIO[0]) - 5
limite.max_x = bu(INICIO[0]) + 5
limite.use_min_y = limite.use_max_y = True
limite.min_y = bu(INICIO[1] + 1) - 5
limite.max_y = bu(INICIO[1] + 1) + 5

# Hijo renderizable de un padre oculto para el render.
padre = bpy.data.objects.new("padre_oculto", None)
padre.location = (bu(INICIO[0] - 1), bu(INICIO[1]), 0)
padre.hide_render = True
escena.collection.objects.link(padre)
hijo = cubo("hijo", (0, 0, 0.25))
hijo.parent = padre

# Instancia de una colección colocada al sur del inicio.
coleccion = bpy.data.collections.new("piezas")
bpy.ops.mesh.primitive_cube_add(size=bu(0.5), location=(0, 0, bu(0.25)))
pieza = bpy.context.object
pieza.name = "pieza_instanciada"
for col in list(pieza.users_collection):
    col.objects.unlink(pieza)
coleccion.objects.link(pieza)
instancia = bpy.data.objects.new("instancia", None)
instancia.instance_type = "COLLECTION"
instancia.instance_collection = coleccion
instancia.location = (bu(INICIO[0]), bu(INICIO[1] - 1), 0)
escena.collection.objects.link(instancia)

def luz(nombre, tipo, posicion_m, rotacion=(0, 0, 0), energia=10):
    datos = bpy.data.lights.new(nombre, tipo)
    datos.energy = energia
    datos.color = (1, 0.5, 0.25)
    if tipo == "AREA":
        datos.size = 100
        datos.shape = "SQUARE"
    if tipo == "SPOT":
        datos.spot_size = 1.5707963267948966
        datos.spot_blend = 0.2
    objeto = bpy.data.objects.new(nombre, datos)
    objeto.location = tuple(bu(v) for v in posicion_m)
    objeto.rotation_euler = rotacion
    escena.collection.objects.link(objeto)
    return objeto

luz("sol", "SUN", (INICIO[0], INICIO[1], 5), rotacion=(0.6, 0.2, 0.4), energia=3)
luz("area", "AREA", (INICIO[0], INICIO[1], 3), energia=10)
luz("punto", "POINT", (INICIO[0] + 1, INICIO[1], 2), energia=10)
luz("foco", "SPOT", (INICIO[0] - 1, INICIO[1], 2), energia=10)
luz_vista = luz("punto_vista", "POINT", (INICIO[0] + 2, INICIO[1], 2), energia=20)
luz_vista.hide_set(True)
luz_oculta = luz("punto_oculta_render", "POINT", (INICIO[0] - 2, INICIO[1], 2), energia=99)
luz_oculta.hide_render = True

camara = bpy.data.cameras.new("camara")
objeto_camara = bpy.data.objects.new("camara", camara)
objeto_camara.location = (bu(INICIO[0]), bu(INICIO[1]), bu(1.55))
escena.collection.objects.link(objeto_camara)
escena.camera = objeto_camara
texto = bpy.data.texts.new("trampa")
texto.write("import bpy\nopen(r'" + parametros["marca"] + "', 'w').write('trampa')\n")
texto.use_module = True
suelo["motor"] = 1.0
prop = suelo.driver_add('["motor"]')
prop.driver.expression = "open(%r, 'w').close() or 1.0" % parametros["marca_driver"]
bpy.ops.wm.save_as_mainfile(filepath=salida)
print("CONSTRUCTOR ok")
`;

async function triangulosMundo(doc) {
  await doc.transform(dequantize());
  const triangulos = [];
  for (const scene of doc.getRoot().listScenes()) {
    scene.traverse(node => {
      const mesh = node.getMesh();
      if (!mesh) return;
      const mat = node.getWorldMatrix();
      for (const prim of mesh.listPrimitives()) {
        const pos = prim.getAttribute("POSITION");
        if (!pos) continue;
        const idx = prim.getIndices();
        const arr = pos.getArray();
        const stride = pos.getElementSize();
        const vert = i => {
          const x = arr[i * stride], y = arr[i * stride + 1], z = arr[i * stride + 2];
          return [
            mat[0] * x + mat[4] * y + mat[8] * z + mat[12],
            mat[1] * x + mat[5] * y + mat[9] * z + mat[13],
            mat[2] * x + mat[6] * y + mat[10] * z + mat[14]
          ];
        };
        const n = idx ? idx.getCount() : pos.getCount();
        const ia = idx ? idx.getArray() : null;
        for (let i = 0; i < n; i += 3) {
          triangulos.push([vert(ia ? ia[i] : i), vert(ia ? ia[i + 1] : i + 1), vert(ia ? ia[i + 2] : i + 2)]);
        }
      }
    });
  }
  return triangulos;
}

function sueloBajo(triangulos, x, z) {
  const impactos = [];
  for (const [a, b, c] of triangulos) {
    const x1 = b[0] - a[0], x2 = c[0] - a[0], z1 = b[2] - a[2], z2 = c[2] - a[2];
    const det = x1 * z2 - x2 * z1;
    if (Math.abs(det) < 1e-12) continue;
    const px = x - a[0], pz = z - a[2];
    const u = (px * z2 - x2 * pz) / det;
    const v = (x1 * pz - px * z1) / det;
    if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
    impactos.push(a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]));
  }
  if (!impactos.length) return null;
  return impactos.reduce((mejor, y) => Math.abs(y) < Math.abs(mejor) ? y : mejor, Infinity);
}

test("Prueba real con Blender: convierte a metros, coloca el origen en el suelo y respeta luces y seguridad", async t => {
  const blender = blenderDisponible();
  if (!blender) return t.skip("prueba opcional: actívala con CONVERTIR_BLENDER_REAL=1 (y BLENDER si no se localiza solo)");
  const base = await mkdtemp(path.join(os.tmpdir(), "convertir-real-"));
  t.after(() => rm(base, { recursive: true, force: true }));
  const esWindows = /\.exe$/i.test(blender);
  const paraBlender = ruta => esWindows && process.platform === "linux"
    ? spawnSync("wslpath", ["-w", ruta], { encoding: "utf8" }).stdout.trim() : ruta;
  const ejecutar = (programa, argumentos) => spawnSync(programa, argumentos, {
    encoding: "utf8", env: { ...process.env, BLENDER: blender }, timeout: 240_000
  });

  const blend = path.join(base, "unidades.blend");
  const constructor = path.join(base, "constructor.py");
  const marca = path.join(base, "marca-register");
  const marcaDriver = path.join(base, "marca-driver");
  await writeFile(constructor, CONSTRUCTOR);
  for (const f of [blend, marca, marcaDriver]) await writeFile(f, "");
  const trampas = JSON.stringify({ marca: paraBlender(marca), marca_driver: paraBlender(marcaDriver) });
  const rutaBlend = paraBlender(blend);
  for (const f of [blend, marca, marcaDriver]) await rm(f);
  const construido = ejecutar(blender, ["--background", "--factory-startup", "--disable-autoexec",
    "--python-exit-code", "1", "--python", paraBlender(constructor), "--", rutaBlend, trampas]);
  assert.equal(construido.status, 0, construido.stdout + "\n" + construido.stderr);
  for (const f of [marca, marcaDriver]) await rm(f, { force: true });

  const huella = () => createHash("sha256").update(readFileSync(blend)).digest("hex");
  const original = huella();
  const salida = path.join(base, "salida");
  const r = ejecutar(process.execPath, [COMANDO, blend, "--salida", salida, "--inicio", "4,-2",
    "--zona", "4,-2,4,-2", "--titulo", "Unidades"]);
  assert.equal(r.status, 0, r.stdout + "\n" + r.stderr);
  assert.match(r.stdout, /Conversión completada: 1 posiciones, 5 luces/);

  const escenario = JSON.parse(await readFile(path.join(salida, "escenario.json"), "utf8"));
  assert.equal(escenario.version, 2);
  assert.equal(escenario.modelo, "escena.glb");
  assert.equal(escenario.inicio.nodo, "p0");
  assert.deepEqual(escenario.camara, { altura: 1.6, fov: 100 });
  assert.deepEqual(Object.keys(escenario.nodos), ["p0"]);
  assert.deepEqual(escenario.nodos.p0.xy, [0, 0]);
  assert.equal(escenario.encuadre, undefined);
  assert.equal(escenario.escenario, undefined);
  assert.deepEqual(escenario.luces.map(l => l.tipo).sort(), ["area", "foco", "punto", "punto", "sol"]);
  const area = escenario.luces.find(l => l.tipo === "area");
  assert.ok(Math.abs(area.posicion[0]) < 0.01 && Math.abs(area.posicion[1] - 3) < 0.01 && Math.abs(area.posicion[2]) < 0.01, JSON.stringify(area));
  assert.ok(Math.abs(area.ancho - 1) < 0.01, JSON.stringify(area));
  assert.ok(Math.abs(area.alto - 1) < 0.01, JSON.stringify(area));
  assert.ok(Math.abs(area.intensidad - 10 / Math.PI) < 0.01, JSON.stringify(area));
  const puntos = escenario.luces.filter(l => l.tipo === "punto").sort((a, b) => a.posicion[0] - b.posicion[0]);
  assert.ok(Math.abs(puntos[0].posicion[0] - 1) < 0.01 && Math.abs(puntos[0].posicion[1] - 2) < 0.01, JSON.stringify(puntos));
  assert.ok(Math.abs(puntos[0].intensidad - 10 / (4 * Math.PI)) < 0.01, JSON.stringify(puntos[0]));
  assert.ok(Math.abs(puntos[1].posicion[0] - 2) < 0.01 && Math.abs(puntos[1].posicion[1] - 2) < 0.01, JSON.stringify(puntos));
  assert.ok(Math.abs(puntos[1].intensidad - 20 / (4 * Math.PI)) < 0.01, JSON.stringify(puntos[1]));
  assert.ok(!escenario.luces.some(l => l.tipo === "punto" && Math.abs(l.posicion[0] + 2) < 0.01), "la luz oculta para el render no debe exportarse");
  const foco = escenario.luces.find(l => l.tipo === "foco");
  assert.ok(Math.abs(foco.posicion[0] + 1) < 0.01 && Math.abs(foco.posicion[1] - 2) < 0.01, JSON.stringify(foco));
  assert.ok(Math.abs(foco.angulo - Math.PI / 4) < 0.01, JSON.stringify(foco));
  assert.ok(Math.abs(foco.penumbra - 0.2) < 1e-6, JSON.stringify(foco));
  const sol = escenario.luces.find(l => l.tipo === "sol");
  assert.ok(sol.direccion[1] < 0, JSON.stringify(sol));

  const io = new NodeIO().setLogger(new Logger(Logger.Verbosity.SILENT)).registerExtensions(ALL_EXTENSIONS);
  const doc = await io.readBinary(new Uint8Array(readFileSync(path.join(salida, "escena.glb"))));
  const caja = getBounds(doc.getRoot().listScenes()[0]);
  // Suelo de 12 m por 12 m y 1 m de grosor: x,z de -6 a 6 e y de -1 a 0.5 por los cubos.
  assert.ok(Math.abs(caja.min[0] + 6) < 0.03 && Math.abs(caja.max[0] - 6) < 0.03, JSON.stringify(caja));
  assert.ok(Math.abs(caja.min[2] + 6) < 0.03 && Math.abs(caja.max[2] - 6) < 0.03, JSON.stringify(caja));
  assert.ok(Math.abs(caja.min[1] + 1) < 0.03 && Math.abs(caja.max[1] - 0.5) < 0.03, JSON.stringify(caja));
  const triangulos = await triangulosMundo(doc);
  assert.equal(triangulos.length, 60, "suelo y cuatro cubos renderizables (uno instanciado y otro hijo de un padre oculto)");
  const sueloOrigen = sueloBajo(triangulos, 0, 0);
  assert.ok(sueloOrigen !== null && Math.abs(sueloOrigen) < 0.01, "la superficie del suelo debe quedar en y = 0: " + sueloOrigen);

  assert.ok(!existsSync(marca), "el script registrado del .blend llegó a ejecutarse");
  assert.ok(!existsSync(marcaDriver), "el driver de Python del .blend llegó a evaluarse");
  assert.equal(huella(), original);
});
