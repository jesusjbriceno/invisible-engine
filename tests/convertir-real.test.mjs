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
import { MeshoptDecoder } from "meshoptimizer";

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
luz_viewport = luz("punto_hide_viewport", "POINT", (INICIO[0] + 3, INICIO[1], 2), energia=30)
luz_viewport.hide_viewport = True
luz_oculta = luz("punto_oculta_render", "POINT", (INICIO[0] - 2, INICIO[1], 2), energia=99)
luz_oculta.hide_render = True
luz_oculta.hide_set(False)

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
  assert.match(r.stdout, /Conversión completada: 1 posiciones, 6 luces/);

  const escenario = JSON.parse(await readFile(path.join(salida, "escenario.json"), "utf8"));
  assert.equal(escenario.version, 2);
  assert.equal(escenario.modelo, "escena.glb");
  assert.equal(escenario.inicio.nodo, "p0");
  assert.deepEqual(escenario.camara, { altura: 1.6, fov: 100 });
  assert.deepEqual(Object.keys(escenario.nodos), ["p0"]);
  assert.deepEqual(escenario.nodos.p0.xy, [0, 0]);
  assert.equal(escenario.encuadre, undefined);
  assert.equal(escenario.escenario, undefined);
  assert.deepEqual(escenario.luces.map(l => l.tipo).sort(), ["area", "foco", "punto", "punto", "punto", "sol"]);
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
  assert.ok(Math.abs(puntos[2].posicion[0] - 3) < 0.01 && Math.abs(puntos[2].posicion[1] - 2) < 0.01, JSON.stringify(puntos));
  assert.ok(Math.abs(puntos[2].intensidad - 30 / (4 * Math.PI)) < 0.01, JSON.stringify(puntos[2]));
  assert.ok(!escenario.luces.some(l => l.tipo === "punto" && Math.abs(l.posicion[0] + 2) < 0.01), "la luz oculta para el render no debe exportarse");
  const foco = escenario.luces.find(l => l.tipo === "foco");
  assert.ok(Math.abs(foco.posicion[0] + 1) < 0.01 && Math.abs(foco.posicion[1] - 2) < 0.01, JSON.stringify(foco));
  assert.ok(Math.abs(foco.angulo - Math.PI / 4) < 0.01, JSON.stringify(foco));
  assert.ok(Math.abs(foco.penumbra - 0.2) < 1e-6, JSON.stringify(foco));
  const sol = escenario.luces.find(l => l.tipo === "sol");
  assert.ok(sol.direccion[1] < 0, JSON.stringify(sol));

  const io = new NodeIO().setLogger(new Logger(Logger.Verbosity.SILENT)).registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.decoder": MeshoptDecoder });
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

async function convertirReal(t, constructor, argumentosExtra = []) {
  const blender = blenderDisponible();
  if (!blender) {
    t.skip("prueba opcional: actívala con CONVERTIR_BLENDER_REAL=1 (y BLENDER si no se localiza solo)");
    return null;
  }
  const base = await mkdtemp(path.join(os.tmpdir(), "convertir-real-"));
  t.after(() => rm(base, { recursive: true, force: true }));
  const esWindows = /\.exe$/i.test(blender);
  const paraBlender = ruta => esWindows && process.platform === "linux"
    ? spawnSync("wslpath", ["-w", ruta], { encoding: "utf8" }).stdout.trim() : ruta;
  const ejecutar = (programa, argumentos) => spawnSync(programa, argumentos, {
    encoding: "utf8", env: { ...process.env, BLENDER: blender }, timeout: 240_000
  });
  const blend = path.join(base, "escena.blend");
  const constructorPy = path.join(base, "constructor.py");
  await writeFile(constructorPy, constructor);
  const construido = ejecutar(blender, ["--background", "--factory-startup", "--disable-autoexec",
    "--python-exit-code", "1", "--python", paraBlender(constructorPy), "--", paraBlender(blend)]);
  assert.equal(construido.status, 0, construido.stdout + "\n" + construido.stderr);
  const salida = path.join(base, "salida");
  const r = ejecutar(process.execPath, [COMANDO, blend, "--salida", salida, "--titulo", "Prueba", ...argumentosExtra]);
  assert.equal(r.status, 0, r.stdout + "\n" + r.stderr);
  const escenario = JSON.parse(await readFile(path.join(salida, "escenario.json"), "utf8"));
  const glbRuta = path.join(salida, "escena.glb");
  const glbBytes = readFileSync(glbRuta);
  const glbJson = JSON.parse(glbBytes.subarray(20, 20 + glbBytes.readUInt32LE(12)).toString("utf8"));
  const io = new NodeIO().setLogger(new Logger(Logger.Verbosity.SILENT)).registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  const doc = await io.readBinary(new Uint8Array(glbBytes));
  return { r, salida, escenario, glbJson, doc };
}

const CONSTRUCTOR_INSTANCIAS = String.raw`
import bpy, sys
bpy.ops.wm.read_factory_settings(use_empty=True)
escena = bpy.context.scene
escena.unit_settings.scale_length = 1.0

def material(nombre, color):
    m = bpy.data.materials.new(nombre)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (color[0], color[1], color[2], 1.0)
    return m

def cubo(nombre, loc, tam, color=None, nombre_material=None, desenlazar=False):
    bpy.ops.mesh.primitive_cube_add(size=tam, location=loc)
    objeto = bpy.context.object
    objeto.name = nombre
    if color is not None:
        objeto.data.materials.append(material(nombre_material, color))
    if desenlazar:
        for col in list(objeto.users_collection):
            col.objects.unlink(objeto)
        objeto.use_fake_user = True
    return objeto

def instanciador_gn(nombre, cantidad, offset, objeto):
    base = cubo(nombre, (0, 0, 0), 0.01)
    mod = base.modifiers.new("GN", "NODES")
    ng = bpy.data.node_groups.new("NG_" + nombre, "GeometryNodeTree")
    mod.node_group = ng
    ng.interface.new_socket(name="Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    ng.interface.new_socket(name="Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    salida = ng.nodes.new("NodeGroupOutput")
    linea = ng.nodes.new("GeometryNodeMeshLine")
    linea.inputs["Count"].default_value = cantidad
    linea.inputs["Start Location"].default_value = (0, 0, 0)
    linea.inputs["Offset"].default_value = offset
    iop = ng.nodes.new("GeometryNodeInstanceOnPoints")
    info = ng.nodes.new("GeometryNodeObjectInfo")
    info.inputs["Object"].default_value = objeto
    ng.links.new(linea.outputs["Mesh"], iop.inputs["Points"])
    ng.links.new(info.outputs["Geometry"], iop.inputs["Instance"])
    ng.links.new(iop.outputs["Instances"], salida.inputs["Geometry"])
    return base

# Suelo de 10 por 10 m con 0,2 m de grosor y cara superior en z = 0.
suelo = cubo("suelo", (0, 0, -0.1), 1.0)
suelo.scale = (10, 10, 0.2)

# Geometry Nodes: cuatro cubos instanciados.
cubo_gn = cubo("cubo_gn", (0, 0, 0), 0.25, (1, 0.1, 0.1), "rojo_gn", desenlazar=True)
gn = instanciador_gn("gn_base", 4, (1.0, 0, 0), cubo_gn)
gn.location = (-1.5, 0, 0.125)

# Geometry Nodes anidado: 2 x 2 cubos.
cubo_anidado = cubo("cubo_anidado", (0, 0, 0), 0.25, (0.1, 0.2, 0.8), "azul_anidado", desenlazar=True)
gn_inner = instanciador_gn("gn_inner", 2, (0.4, 0, 0), cubo_anidado)
for col in list(gn_inner.users_collection):
    col.objects.unlink(gn_inner)
gn_outer = instanciador_gn("gn_outer", 2, (0, 0.4, 0), gn_inner)
gn_outer.location = (0, -2, 0.125)

# Instanciación clásica por vértices.
bpy.ops.mesh.primitive_plane_add(size=0.01, location=(3, 0, 0.02))
padre_vertices = bpy.context.object
padre_vertices.name = "padre_vertices"
padre_vertices.instance_type = "VERTS"
hijo_vertices = cubo("hijo_vertices", (0, 0, 0.105), 0.25, (0.1, 0.8, 0.2), "verde_vertices")
hijo_vertices.parent = padre_vertices
hijo_vertices.location = (0, 0, 0.105)

# Instanciación clásica por caras.
bpy.ops.mesh.primitive_plane_add(size=0.01, location=(4, 0, 0.02))
padre_caras = bpy.context.object
padre_caras.name = "padre_caras"
padre_caras.instance_type = "FACES"
hijo_caras = cubo("hijo_caras", (0, 0, 0.105), 0.25, (0.9, 0.5, 0.1), "naranja_caras")
hijo_caras.parent = padre_caras
hijo_caras.location = (0, 0, 0.105)

# Sistema de partículas con objeto instanciado.
emisor = cubo("emisor", (-3, 0, 0.125), 0.25, (0.4, 0.4, 0.4), "gris_emisor")
particula = cubo("particula", (0, 0, 0), 0.25, (0.6, 0.1, 0.8), "morado_particula", desenlazar=True)
mod_ps = emisor.modifiers.new("Particulas", "PARTICLE_SYSTEM")
ps = emisor.particle_systems[0]
ps.settings.count = 3
ps.settings.frame_start = 1
ps.settings.frame_end = 1
ps.settings.lifetime = 100
ps.settings.effector_weights.gravity = 0.0
ps.settings.normal_factor = 0.0
ps.settings.factor_random = 0.0
ps.settings.tangent_factor = 0.0
ps.settings.render_type = "OBJECT"
ps.settings.instance_object = particula

camara = bpy.data.cameras.new("camara")
objeto_camara = bpy.data.objects.new("camara", camara)
objeto_camara.location = (0, 0, 1.5)
escena.collection.objects.link(objeto_camara)
escena.camera = objeto_camara
escena.frame_set(10)
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=sys.argv[sys.argv.index("--") + 1])
print("CONSTRUCTOR ok")
`;

const CONSTRUCTOR_TEXTOS = String.raw`
import bpy, sys
bpy.ops.wm.read_factory_settings(use_empty=True)
escena = bpy.context.scene
bpy.ops.mesh.primitive_plane_add(size=10, location=(0, 0, 0))
bpy.ops.object.text_add(location=(1, 1, 1))
texto = bpy.context.object
texto.data.body = "Aula"
texto.data.extrude = 0.05
bpy.ops.curve.primitive_bezier_circle_add(location=(-2, 1, 1))
curva = bpy.context.object
curva.data.bevel_depth = 0.05
coleccion = bpy.data.collections.new("rotulos")
bpy.ops.object.text_add(location=(0, 0, 0))
rotulo = bpy.context.object
rotulo.data.body = "B"
for col in list(rotulo.users_collection):
    col.objects.unlink(rotulo)
coleccion.objects.link(rotulo)
for y in (2, 3):
    instancia = bpy.data.objects.new("instancia", None)
    instancia.instance_type = "COLLECTION"
    instancia.instance_collection = coleccion
    instancia.location = (0, y, 1)
    escena.collection.objects.link(instancia)
camara = bpy.data.objects.new("camara", bpy.data.cameras.new("camara"))
camara.location = (0, 0, 1.5)
escena.collection.objects.link(camara)
escena.camera = camara
bpy.ops.wm.save_as_mainfile(filepath=sys.argv[sys.argv.index("--") + 1])
`;

test("Prueba real con Blender: textos y curvas se exportan una sola vez", async t => {
  const resultado = await convertirReal(t, CONSTRUCTOR_TEXTOS, ["--inicio", "0,0", "--zona", "0,0,0,0"]);
  if (!resultado) return;
  const vistos = new Set();
  const zonas = { texto: 0, curva: 0, rotulo2: 0, rotulo3: 0 };
  let repetidos = 0;
  for (const tri of await triangulosMundo(resultado.doc)) {
    const [a, b, c] = tri;
    const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]);
    const area = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
    if (area < 1e-6) continue;
    const clave = tri.map(p => p.map(v => Math.round(v * 5000)).join()).sort().join("|");
    if (vistos.has(clave)) repetidos++;
    vistos.add(clave);
    if (a[1] < 0.5) continue;
    if (a[0] < -0.9) zonas.curva++;
    else if (a[2] < -2.9) zonas.rotulo3++;
    else if (a[2] < -1.95) zonas.rotulo2++;
    else zonas.texto++;
  }
  assert.equal(repetidos, 0, "hay triángulos repetidos");
  for (const [zona, cantidad] of Object.entries(zonas)) assert.ok(cantidad > 0, "falta geometría: " + zona);
});

const CONSTRUCTOR_SESGO = String.raw`
import bpy, math, sys
bpy.ops.wm.read_factory_settings(use_empty=True)
escena = bpy.context.scene
bpy.ops.mesh.primitive_plane_add(size=20, location=(0, 0, 0))
# El material del objeto sustituye al de la malla.
suelo = bpy.context.object
suelo.data.materials.append(bpy.data.materials.new("de_malla"))
suelo.material_slots[0].link = "OBJECT"
suelo.material_slots[0].material = bpy.data.materials.new("de_objeto")
# Cubo girado 45 grados bajo un padre con escala desigual, normal y en espejo.
for y, escala in ((3, 3), (-3, -3)):
    padre = bpy.data.objects.new("padre", None)
    padre.location = (0, y, 1)
    padre.scale = (escala, 1, 1)
    escena.collection.objects.link(padre)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0))
    hijo = bpy.context.object
    hijo.parent = padre
    hijo.rotation_euler = (0, 0, math.pi / 4)
camara = bpy.data.objects.new("camara", bpy.data.cameras.new("camara"))
camara.location = (0, 0, 1.5)
escena.collection.objects.link(camara)
escena.camera = camara
bpy.ops.wm.save_as_mainfile(filepath=sys.argv[sys.argv.index("--") + 1])
`;

test("Prueba real con Blender: conserva piezas inclinadas por un padre de escala desigual y materiales de objeto", async t => {
  const resultado = await convertirReal(t, CONSTRUCTOR_SESGO, ["--inicio", "0,0", "--zona", "0,0,0,0"]);
  if (!resultado) return;
  const materiales = (resultado.glbJson.materials ?? []).map(m => m.name);
  assert.ok(materiales.includes("de_objeto") && !materiales.includes("de_malla"), "materiales: " + materiales);
  const triangulos = await triangulosMundo(resultado.doc);
  for (const z of [-3, 3]) {
    // Cara superior: un rombo de 4,24 por 1,41 m que mira hacia arriba.
    const tapa = triangulos.filter(tri => tri.every(p => Math.abs(p[1] - 1.5) < 0.01 && Math.abs(p[2] - z) < 1));
    assert.equal(tapa.length, 2, "cara superior en z = " + z);
    for (const [x, dz] of [[2.1213, 0], [-2.1213, 0], [0, 0.7071], [0, -0.7071]]) {
      assert.ok(tapa.flat().some(p => Math.hypot(p[0] - x, p[2] - z - dz) < 0.01), "falta la esquina " + [x, z + dz]);
    }
    for (const [a, b, c] of tapa) {
      const normal = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
      assert.ok(normal > 0, "la cara superior mira hacia abajo en z = " + z);
    }
  }
});

const CONSTRUCTOR_LUCES = String.raw`
import bpy, sys
bpy.ops.wm.read_factory_settings(use_empty=True)
escena = bpy.context.scene
escena.unit_settings.scale_length = 1.0

def cubo(nombre, loc, tam):
    bpy.ops.mesh.primitive_cube_add(size=tam, location=loc)
    objeto = bpy.context.object
    objeto.name = nombre
    return objeto

suelo = cubo("suelo", (0, 0, -0.1), 1.0)
suelo.scale = (10, 10, 0.2)

# Mundo con dos salidas: la activa conecta a un fondo con Color enlazado a ruido.
mundo = bpy.data.worlds.new("MundoNodos")
escena.world = mundo
mundo.use_nodes = True
nt = mundo.node_tree
nt.nodes.clear()
salida_vieja = nt.nodes.new("ShaderNodeOutputWorld")
fondo_viejo = nt.nodes.new("ShaderNodeBackground")
fondo_viejo.inputs["Color"].default_value = (0, 1, 0, 1)
fondo_viejo.inputs["Strength"].default_value = 9
nt.links.new(fondo_viejo.outputs[0], salida_vieja.inputs[0])
salida_activa = nt.nodes.new("ShaderNodeOutputWorld")
fondo = nt.nodes.new("ShaderNodeBackground")
fondo.inputs["Color"].default_value = (0.2, 0.4, 0.6, 1)
fondo.inputs["Strength"].default_value = 2
ruido = nt.nodes.new("ShaderNodeTexNoise")
nt.links.new(ruido.outputs["Color"], fondo.inputs["Color"])
nt.links.new(fondo.outputs[0], salida_activa.inputs[0])
salida_vieja.is_active_output = False
salida_activa.is_active_output = True

def luz_punto(nombre, x, energia, color):
    datos = bpy.data.lights.new(nombre, "POINT")
    datos.energy = energia
    datos.color = color
    objeto = bpy.data.objects.new(nombre, datos)
    objeto.location = (x, 0, 2)
    escena.collection.objects.link(objeto)
    return datos

# Point 100 W rojo: la salida activa conecta a una emisión blanca de fuerza 5.
datos = luz_punto("luz_nodos", 0, 100, (1, 0, 0))
datos.use_nodes = True
nt = datos.node_tree
nt.nodes.clear()
emision_ajena = nt.nodes.new("ShaderNodeEmission")
emision_ajena.inputs["Color"].default_value = (0, 1, 0, 1)
emision_ajena.inputs["Strength"].default_value = 7
salida_ajena = nt.nodes.new("ShaderNodeOutputLight")
nt.links.new(emision_ajena.outputs[0], salida_ajena.inputs[0])
emision = nt.nodes.new("ShaderNodeEmission")
emision.inputs["Color"].default_value = (1, 1, 1, 1)
emision.inputs["Strength"].default_value = 5
salida = nt.nodes.new("ShaderNodeOutputLight")
nt.links.new(emision.outputs[0], salida.inputs[0])
salida_ajena.is_active_output = False
salida.is_active_output = True

# Point 10 W con Color y Strength enlazados: usa los valores sin conectar y avisa.
datos = luz_punto("luz_textura", 1, 10, (1, 1, 1))
datos.use_nodes = True
nt = datos.node_tree
nt.nodes.clear()
emision = nt.nodes.new("ShaderNodeEmission")
emision.inputs["Color"].default_value = (0.2, 0.4, 0.6, 1)
emision.inputs["Strength"].default_value = 2
ruido = nt.nodes.new("ShaderNodeTexNoise")
nt.links.new(ruido.outputs["Color"], emision.inputs["Color"])
valor = nt.nodes.new("ShaderNodeValue")
valor.outputs[0].default_value = 9
nt.links.new(valor.outputs[0], emision.inputs["Strength"])
salida = nt.nodes.new("ShaderNodeOutputLight")
nt.links.new(emision.outputs[0], salida.inputs[0])

def luz_area(nombre, x, forma, normalizar):
    datos = bpy.data.lights.new(nombre, "AREA")
    datos.shape = forma
    datos.size = 2.0
    datos.energy = 100
    datos.color = (1, 1, 1)
    datos.normalize = normalizar
    datos.use_nodes = False
    objeto = bpy.data.objects.new(nombre, datos)
    objeto.location = (x, 3, 0)
    objeto.rotation_euler = (3.141592653589793, 0, 0)
    escena.collection.objects.link(objeto)

luz_area("area_normalizada", -1, "SQUARE", True)
luz_area("area_sin_normalizar", -2, "SQUARE", False)
luz_area("area_disco", -3, "DISK", True)
luz_area("area_disco_sin_normalizar", -4, "DISK", False)

camara = bpy.data.cameras.new("camara")
objeto_camara = bpy.data.objects.new("camara", camara)
objeto_camara.location = (0, 0, 1.5)
escena.collection.objects.link(objeto_camara)
escena.camera = objeto_camara
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=sys.argv[sys.argv.index("--") + 1])
print("CONSTRUCTOR ok")
`;

test("Prueba real con Blender: exporta geometría de Geometry Nodes, anidada, clásica y partículas con sus materiales", async t => {
  const resultado = await convertirReal(t, CONSTRUCTOR_INSTANCIAS,
    ["--inicio", "0,0", "--zona", "0,0,0,0"]);
  if (!resultado) return;
  const { r, escenario, glbJson, doc } = resultado;
  assert.match(r.stdout, /Conversión completada: 1 posiciones, 0 luces/);
  assert.deepEqual(escenario.luces, []);
  const triangulos = await triangulosMundo(doc);
  // Suelo 12 + GN directo 48 + GN anidado 48 + vértices 62 + caras 26 + partículas 48.
  assert.equal(triangulos.length, 244);
  const materiales = new Set((glbJson.materials ?? []).map(m => m.name));
  for (const nombre of ["rojo_gn", "azul_anidado", "verde_vertices", "naranja_caras", "morado_particula"]) {
    assert.ok(materiales.has(nombre), "falta el material " + nombre + " en " + JSON.stringify([...materiales]));
  }
  const caja = getBounds(doc.getRoot().listScenes()[0]);
  assert.ok(caja.min[0] >= -5.2 && caja.max[0] <= 5.2, JSON.stringify(caja));
  assert.ok(caja.min[2] >= -5.2 && caja.max[2] <= 5.2, JSON.stringify(caja));
  assert.ok(caja.min[1] > -0.25 && caja.max[1] < 0.45, JSON.stringify(caja));
  const sueloOrigen = sueloBajo(triangulos, 0, 0);
  assert.ok(sueloOrigen !== null && Math.abs(sueloOrigen) < 0.01, "suelo en y = 0: " + sueloOrigen);
});

test("Prueba real con Blender: sigue los nodos de luz y mundo, avisa de texturas y normaliza áreas", async t => {
  const resultado = await convertirReal(t, CONSTRUCTOR_LUCES,
    ["--inicio", "0,0", "--zona", "0,0,0,0"]);
  if (!resultado) return;
  const { r, escenario } = resultado;
  assert.match(r.stdout, /Aviso:.*luz_textura/);
  assert.match(r.stdout, /Aviso:.*MundoNodos/);
  assert.equal(escenario.luces.length, 6);
  assert.deepEqual(escenario.ambiente.color, [0.20000000298023224, 0.4000000059604645, 0.6000000238418579]);
  assert.ok(Math.abs(escenario.ambiente.intensidad - 2) < 1e-6, JSON.stringify(escenario.ambiente));
  const puntos = escenario.luces.filter(l => l.tipo === "punto").sort((a, b) => a.posicion[0] - b.posicion[0]);
  assert.equal(puntos.length, 2);
  assert.ok(Math.abs(puntos[0].posicion[0]) < 0.01, JSON.stringify(puntos[0]));
  assert.deepEqual(puntos[0].color.map(v => Math.round(v * 1000) / 1000), [1, 0, 0]);
  assert.ok(Math.abs(puntos[0].intensidad - 100 * 5 / (4 * Math.PI)) < 0.01, JSON.stringify(puntos[0]));
  assert.ok(Math.abs(puntos[1].posicion[0] - 1) < 0.01, JSON.stringify(puntos[1]));
  assert.deepEqual(puntos[1].color.map(v => Math.round(v * 1000) / 1000), [0.2, 0.4, 0.6]);
  assert.ok(Math.abs(puntos[1].intensidad - 10 * 2 / (4 * Math.PI)) < 0.01, JSON.stringify(puntos[1]));
  const areas = escenario.luces.filter(l => l.tipo === "area").sort((a, b) => b.posicion[0] - a.posicion[0]);
  assert.equal(areas.length, 4);
  const intensidades = areas.map(l => l.intensidad);
  assert.ok(Math.abs(intensidades[0] - 100 / (Math.PI * 4)) < 0.01, JSON.stringify(areas));
  assert.ok(Math.abs(intensidades[1] - 100 / Math.PI) < 0.01, JSON.stringify(areas));
  assert.ok(Math.abs(intensidades[2] - 100 / (Math.PI * 4)) < 0.01, JSON.stringify(areas));
  assert.ok(Math.abs(intensidades[3] - 25) < 0.01, JSON.stringify(areas));
  assert.ok(areas.every(l => Math.abs(l.ancho - 2) < 0.01 && Math.abs(l.alto - 2) < 0.01), JSON.stringify(areas));
});
