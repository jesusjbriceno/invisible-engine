#!/usr/bin/env node
// Conversión de una escena de Blender al contrato v2.
//
// Uso: node scripts/convertir-blender.mjs archivo.blend [opciones]
// Localiza Blender, lo lanza sin shell con los scripts del .blend
// desactivados, recibe el GLB bruto y los datos v2, comprime el GLB en Node
// y escribe escenario.json al final.

import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  analizarArgumentos, construirComando, ejecutarBlender, esArchivo, esModuloPrincipal,
  localizarBlender, prepararCarpeta, reservarCarpeta, rutaSalidaLocal, rutasParaBlender, validarRecorridoComun
} from "./lib/blender-comun.mjs";
import { LIMITE_NODOS, validarEscenarioV2 } from "./lib/contrato-v2.mjs";
import { comprimirGlb } from "./lib/glb.mjs";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const MODELO = "escena.glb";
const GLB_BRUTO = "escena.bruto.glb";
const DATOS_TEMPORALES = "escenario.datos.json";

const OPCIONES_CON_VALOR = new Map(Object.entries({
  "--inicio": "inicio",
  "--zona": "zona",
  "--rumbo": "rumbo",
  "--distancia": "distancia",
  "--altura": "altura",
  "--radio": "radio",
  "--fov": "fov",
  "--max-posiciones": "maxPosiciones",
  "--titulo": "titulo",
  "--salida": "salida",
  "--blender": "blender"
}));

const MARCAS = new Map(Object.entries({
  "--simular": "simular",
  "--ayuda": "ayuda"
}));

const AYUDA = `Convierte un archivo .blend en una escena 3D (contrato v2).

Uso: node scripts/convertir-blender.mjs archivo.blend [opciones]

Opciones:
  --inicio x,y[,z]   Punto inicial en metros (por defecto, la cámara activa).
  --zona x1,y1,x2,y2 Zona a recorrer en coordenadas de la escena (todo el escenario).
  --rumbo R          Rumbo inicial: 0 norte, 90 este, 180 sur, 270 oeste (0).
  --distancia D      Distancia entre posiciones en metros (1).
  --altura A         Altura de la cámara sobre el suelo en metros (1.6).
  --radio R          Radio del cuerpo que debe pasar entre posiciones (0.35).
  --fov G            Campo de visión horizontal en grados (100).
  --max-posiciones N Límite de posiciones del recorrido (2000; máximo 2000).
  --titulo T         Título de la escena (por defecto, el nombre del archivo).
  --salida RUTA      Carpeta de salida (por defecto, visor/escenarios/local/).
  --simular          Detecta las posiciones y las cuenta sin exportar nada.
  --blender RUTA     Ruta del ejecutable de Blender.
  --ayuda            Muestra esta ayuda.

El resultado queda en la carpeta de salida como escena.glb y escenario.json.
El visor y Studio todavía no abren escenas v2.`;

export function parsearArgumentos(argv, { existe = esArchivo } = {}) {
  const { opciones, posicional } = analizarArgumentos(argv, { conValor: OPCIONES_CON_VALOR, marcas: MARCAS });
  const o = {
    rumbo: 0, distancia: 1, altura: 1.6, radio: 0.35, fov: 100, maxPosiciones: 2000,
    simular: false, ...opciones
  };
  if (o.ayuda) return o;
  if (posicional === null) throw new Error("Falta la ruta del archivo .blend");
  if (!existe(posicional)) throw new Error(`El archivo Blender no existe: ${posicional}`);
  o.blend = path.resolve(posicional);
  if (o.titulo === undefined) o.titulo = path.basename(posicional).replace(/\.blend\d?$/i, "");
  if (!o.titulo.trim()) throw new Error("El valor de --titulo no puede quedar vacío");
  validarRecorridoComun(o);
  if (o.maxPosiciones > LIMITE_NODOS) {
    throw new Error(`El valor de --max-posiciones no puede superar ${LIMITE_NODOS}`);
  }
  return o;
}

function limpiarTemporales(destino) {
  for (const nombre of [GLB_BRUTO, DATOS_TEMPORALES]) {
    try {
      rmSync(path.join(destino, nombre), { force: true });
    } catch {
      // La limpieza no debe ocultar el error original.
    }
  }
}

function limpiarCarpeta(destino) {
  try {
    for (const entrada of readdirSync(destino)) {
      rmSync(path.join(destino, entrada), { recursive: true, force: true });
    }
  } catch {
    // La limpieza no debe ocultar el error original.
  }
}

function formatoTamano(bytes) {
  return (bytes / 1e6).toFixed(2) + " MB";
}

export async function validarSalida(rutaSalida) {
  const rutaEscenario = path.join(rutaSalida, "escenario.json");
  if (!existsSync(rutaEscenario)) {
    throw new Error(`La conversión no escribió el escenario ${rutaEscenario}: puede que Blender se interrumpiera a mitad`);
  }
  let original;
  try {
    original = JSON.parse(readFileSync(rutaEscenario, "utf8"));
  } catch {
    throw new Error(`El escenario ${rutaEscenario} no es JSON válido`);
  }
  const copia = JSON.parse(JSON.stringify(original));
  validarEscenarioV2(copia, pathToFileURL(rutaEscenario).href);
  if (!existsSync(fileURLToPath(copia.modelo))) {
    throw new Error(`Falta el modelo referenciado: ${original.modelo}`);
  }
  return original;
}

export async function principal(argv, { comprimir = comprimirGlb, escribir = writeFileSync } = {}) {
  const o = parsearArgumentos(argv);
  if (o.ayuda) {
    console.log(AYUDA);
    return 0;
  }
  const blender = localizarBlender(o);
  const destino = rutaSalidaLocal(o, { raizProyecto: raiz });
  if (!o.simular) prepararCarpeta(destino);
  const parametros = {
    titulo: o.titulo, rumbo: o.rumbo, distancia: o.distancia, altura: o.altura,
    radio: o.radio, fov: o.fov, max_posiciones: o.maxPosiciones, simular: o.simular,
    limite_posiciones: LIMITE_NODOS
  };
  if (o.inicio !== undefined) parametros.inicio = o.inicio;
  if (o.zona !== undefined) parametros.zona = o.zona;
  const [blendReal, scriptReal] = rutasParaBlender(blender, [o.blend, path.join(raiz, "blender", "convertir.py")]);
  if (!o.simular) [parametros.salida] = rutasParaBlender(blender, [destino]);
  const comando = construirComando({ blend: blendReal, script: scriptReal, json: JSON.stringify(parametros) });
  console.log("Lanzando Blender:", blender);
  if (o.simular) return lanzar({ o, blender, destino, comando, comprimir, escribir });
  const liberar = reservarCarpeta(destino);
  try {
    return await lanzar({ o, blender, destino, comando, comprimir, escribir });
  } finally {
    liberar();
  }
}

async function lanzar({ o, blender, destino, comando, comprimir, escribir }) {
  const inicioReloj = Date.now();
  const codigo = await ejecutarBlender(blender, comando);
  if (codigo !== 0) {
    console.error(`Error: Blender terminó con el código ${codigo}. Revisa los mensajes anteriores.`);
    if (!o.simular) limpiarCarpeta(destino);
    return codigo === null ? 1 : codigo;
  }
  if (o.simular) {
    console.log("Simulación completada: no se escribió ningún archivo.");
    return 0;
  }
  const segundos = ((Date.now() - inicioReloj) / 1000).toFixed(1);
  const rutaBruto = path.join(destino, GLB_BRUTO);
  const rutaDatos = path.join(destino, DATOS_TEMPORALES);
  const rutaEscenario = path.join(destino, "escenario.json");
  try {
    if (!existsSync(rutaBruto)) {
      throw new Error(`Falta el modelo bruto ${rutaBruto}: puede que Blender se interrumpiera a mitad`);
    }
    if (!existsSync(rutaDatos)) {
      throw new Error(`Faltan los datos v2 ${rutaDatos}: puede que Blender se interrumpiera a mitad`);
    }
    let sobre;
    try {
      sobre = JSON.parse(readFileSync(rutaDatos, "utf8"));
    } catch {
      throw new Error(`Los datos v2 ${rutaDatos} no son JSON válido`);
    }
    if (!sobre || typeof sobre !== "object" || !sobre.escenario || !sobre.encuadre) {
      throw new Error("Los datos v2 temporales no tienen escenario y encuadre");
    }
    const datos = sobre.escenario;
    const copia = JSON.parse(JSON.stringify(datos));
    validarEscenarioV2(copia, pathToFileURL(rutaEscenario).href);
    const resultado = await comprimir({
      entrada: rutaBruto, salida: path.join(destino, MODELO), encuadre: sobre.encuadre
    });
    if (!existsSync(fileURLToPath(copia.modelo))) {
      throw new Error(`El escenario no apunta al modelo generado: ${datos.modelo}`);
    }
    // escenario.json se escribe al final: si algo se interrumpe antes, la
    // carpeta no parece completa.
    escribir(rutaEscenario, JSON.stringify(datos, null, 2) + "\n", "utf8");
    limpiarTemporales(destino);
    console.log(
      `Conversión completada: ${Object.keys(datos.nodos).length} posiciones, ${datos.luces.length} luces, ` +
      `${resultado.llamadas} llamadas de dibujo, modelo de ${formatoTamano(resultado.bytes)} en ${destino} (${segundos} s)`
    );
    console.log("El visor y Studio todavía no abren escenas v2.");
    return 0;
  } catch (error) {
    limpiarCarpeta(destino);
    console.error("Error: " + error.message);
    return 1;
  }
}

if (esModuloPrincipal(import.meta)) {
  principal(process.argv.slice(2))
    .then(codigo => { process.exitCode = codigo; })
    .catch(error => {
      console.error("Error: " + error.message);
      process.exitCode = 1;
    });
}
