// Compresión del GLB en Node con @gltf-transform.
//
// Se usa cuantización (KHR_mesh_quantization), que no necesita decodificador
// WebAssembly en el navegador, y se unen mallas estáticas por material para
// reducir llamadas de dibujo. No se usa Draco ni Meshopt.

import { readFileSync, writeFileSync } from "node:fs";

export function contarLlamadas(documento) {
  let llamadas = 0;
  for (const nodo of documento.getRoot().listNodes()) {
    const malla = nodo.getMesh();
    if (malla) llamadas += malla.listPrimitives().length;
  }
  return llamadas;
}

export function aplicarEncuadre(documento, encuadre) {
  const escala = encuadre?.escala;
  const posicion = encuadre?.posicion;
  if (
    typeof escala !== "number" || !Number.isFinite(escala) || escala <= 0 ||
    !Array.isArray(posicion) || posicion.length !== 3 ||
    !posicion.every(valor => typeof valor === "number" && Number.isFinite(valor))
  ) {
    throw new Error("Encuadre temporal inválido");
  }
  for (const escena of documento.getRoot().listScenes()) {
    const padre = documento.createNode("__encuadre");
    padre.setScale([escala, escala, escala]);
    padre.setTranslation(posicion.slice());
    for (const hijo of escena.listChildren()) {
      escena.removeChild(hijo);
      padre.addChild(hijo);
    }
    escena.addChild(padre);
  }
}

export async function comprimirGlb({ entrada, salida, encuadre }) {
  const { Logger, NodeIO } = await import("@gltf-transform/core");
  const { ALL_EXTENSIONS } = await import("@gltf-transform/extensions");
  const { dedup, flatten, join, prune, quantize } = await import("@gltf-transform/functions");
  const io = new NodeIO()
    .setLogger(new Logger(Logger.Verbosity.SILENT))
    .registerExtensions(ALL_EXTENSIONS);
  const documento = await io.readBinary(new Uint8Array(readFileSync(entrada)));
  aplicarEncuadre(documento, encuadre);
  await documento.transform(
    dedup(),
    flatten(),
    join({ keepNamed: false }),
    prune({ keepAttributes: true, keepIndices: true, keepLeaves: false }),
    quantize()
  );
  const bytes = await io.writeBinary(documento);
  writeFileSync(salida, bytes);
  return {
    bytes: bytes.length,
    llamadas: contarLlamadas(documento),
    nodos: documento.getRoot().listNodes().length,
    mallas: documento.getRoot().listMeshes().length
  };
}
