// Escena v2 mínima para las pruebas del visor 3D: un par de paredes, suelo
// y un cubo, comprimida con Meshopt para ejercitar el decodificador JavaScript.
import { Document, NodeIO, Logger } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { quantize, meshopt } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";

function agregarMalla(doc, buffer, nombre, triangulos, color) {
  const posiciones = [];
  const normales = [];
  for (const [a, b, c] of triangulos) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const largo = Math.hypot(nx, ny, nz) || 1;
    nx /= largo; ny /= largo; nz /= largo;
    for (const vertice of [a, b, c]) {
      posiciones.push(...vertice);
      normales.push(nx, ny, nz);
    }
  }
  const material = doc.createMaterial(nombre)
    .setBaseColorFactor([...color, 1])
    .setMetallicFactor(0)
    .setRoughnessFactor(0.85);
  const primitiva = doc.createPrimitive()
    .setAttribute("POSITION", doc.createAccessor(nombre + "-pos").setType("VEC3").setArray(new Float32Array(posiciones)).setBuffer(buffer))
    .setAttribute("NORMAL", doc.createAccessor(nombre + "-nor").setType("VEC3").setArray(new Float32Array(normales)).setBuffer(buffer))
    .setMaterial(material);
  const malla = doc.createMesh(nombre).addPrimitive(primitiva);
  const nodo = doc.createNode(nombre).setMesh(malla);
  doc.getRoot().listScenes()[0].addChild(nodo);
}

export async function crearGlbV2() {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const escena = doc.createScene("escena");
  doc.getRoot().setDefaultScene(escena);
  // Suelo de 6 x 6 m en y = 0.
  agregarMalla(doc, buffer, "suelo", [
    [[-3, 0, 3], [3, 0, 3], [3, 0, -3]],
    [[-3, 0, 3], [3, 0, -3], [-3, 0, -3]]
  ], [0.55, 0.55, 0.55]);
  // Pared norte (z = -3) en rojo, visible desde el inicio.
  agregarMalla(doc, buffer, "norte", [
    [[-3, 0, -3], [3, 0, -3], [3, 3, -3]],
    [[-3, 0, -3], [3, 3, -3], [-3, 3, -3]]
  ], [0.8, 0.2, 0.15]);
  // Pared este (x = 3) en azul, visible al girar.
  agregarMalla(doc, buffer, "este", [
    [[3, 0, 3], [3, 0, -3], [3, 3, -3]],
    [[3, 0, 3], [3, 3, -3], [3, 3, 3]]
  ], [0.15, 0.3, 0.85]);
  // Cubo verde cerca del pasillo del norte.
  const x = 0.8, z = -1.6, r = 0.35, alto = 1.2;
  const v = [
    [x - r, 0, z - r], [x + r, 0, z - r], [x + r, alto, z - r], [x - r, alto, z - r],
    [x - r, 0, z + r], [x + r, 0, z + r], [x + r, alto, z + r], [x - r, alto, z + r]
  ];
  agregarMalla(doc, buffer, "cubo", [
    [v[0], v[1], v[2]], [v[0], v[2], v[3]],
    [v[5], v[4], v[7]], [v[5], v[7], v[6]],
    [v[4], v[0], v[3]], [v[4], v[3], v[7]],
    [v[1], v[5], v[6]], [v[1], v[6], v[2]],
    [v[3], v[2], v[6]], [v[3], v[6], v[7]],
    [v[4], v[5], v[1]], [v[4], v[1], v[0]]
  ], [0.2, 0.7, 0.3]);

  await MeshoptEncoder.ready;
  await doc.transform(quantize(), meshopt({ encoder: MeshoptEncoder }));
  const io = new NodeIO()
    .setLogger(new Logger(Logger.Verbosity.SILENT))
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
  return Buffer.from(await io.writeBinary(doc));
}

export function escenarioBase() {
  return {
    version: 2,
    titulo: "Escena de prueba",
    inicio: { nodo: "p0", rumbo: 0 },
    modelo: "escena.glb",
    camara: { altura: 1.6, fov: 100 },
    ambiente: { color: [0.42, 0.66, 1], intensidad: 1, exposicion: 0 },
    luces: [
      { tipo: "sol", direccion: [0, -1, -0.4], color: [1, 0.95, 0.85], intensidad: 3 },
      {
        tipo: "area", posicion: [0, 2.8, 0], orientacion: [-0.7071067811865476, 0, 0, 0.7071067811865476],
        ancho: 2, alto: 2, color: [1, 0.9, 0.75], intensidad: 8
      },
      { tipo: "punto", posicion: [0, 2, -1], color: [0.8, 0.9, 1], intensidad: 4 },
      {
        tipo: "foco", posicion: [0, 2.5, 0], direccion: [0, -1, 0],
        angulo: 0.8, penumbra: 0.2, color: [1, 1, 1], intensidad: 5
      }
    ],
    nodos: {
      p0: { nombre: "Entrada", xy: [0, 0], salidas: { "0": "p1", "90": "p2" } },
      p1: { nombre: "Pasillo", xy: [0, 2], salidas: { "180": "p0" } },
      p2: { nombre: "Ala", xy: [2, 0], salidas: { "270": "p0" } }
    },
    cartelas: [
      {
        vista: { nodo: "p0", rumbo: 0 },
        rect: [0.05, 0.05, 0.25, 0.25],
        titulo: "Cartel de prueba",
        texto: "Texto de la cartela de prueba."
      }
    ]
  };
}
