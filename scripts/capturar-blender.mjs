#!/usr/bin/env node
// Captura automática de escenarios desde Blender.
//
// Uso: node scripts/capturar-blender.mjs archivo.blend [opciones]
// Localiza Blender, lo lanza sin shell con los scripts del .blend
// desactivados, transmite el progreso y, al terminar, comprueba el
// manifiesto con el motor del visor y que todas las imágenes existan.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  analizarArgumentos, construirComando, ejecutarBlender, esArchivo, esModuloPrincipal,
  localizarBlender, ordenarCandidatos, prepararCarpeta, rutaSalidaLocal, rutasParaBlender,
  slug, validarRecorridoComun
} from "./lib/blender-comun.mjs";

export { slug, ordenarCandidatos, localizarBlender, rutasParaBlender };

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const OPCIONES_CON_VALOR = new Map(Object.entries({
  "--inicio": "inicio",
  "--zona": "zona",
  "--rumbo": "rumbo",
  "--distancia": "distancia",
  "--altura": "altura",
  "--radio": "radio",
  "--fov": "fov",
  "--resolucion": "resolucion",
  "--motor": "motor",
  "--max-posiciones": "maxPosiciones",
  "--titulo": "titulo",
  "--salida": "salida",
  "--blender": "blender"
}));

const MARCAS = new Map(Object.entries({
  "--intermedias": "intermedias",
  "--simular": "simular",
  "--ayuda": "ayuda"
}));

const AYUDA = `Captura automática de un escenario desde Blender.

Uso: node scripts/capturar-blender.mjs archivo.blend [opciones]

Opciones:
  --inicio x,y[,z]   Punto inicial en metros (por defecto, la cámara activa).
  --zona x1,y1,x2,y2 Zona a recorrer en coordenadas de la escena (todo el escenario).
  --rumbo R          Rumbo inicial: 0 norte, 90 este, 180 sur, 270 oeste (0).
  --distancia D      Distancia entre posiciones en metros (1).
  --altura A         Altura de la cámara sobre el suelo en metros (1.6).
  --radio R          Radio del cuerpo que debe pasar entre posiciones (0.35).
  --fov G            Campo de visión horizontal en grados (100).
  --resolucion WxH   Resolución de las imágenes (1280x720).
  --intermedias      Captura también las vistas intermedias 45/135/225/315.
  --motor M          Motor de render de Blender (por defecto, el de la escena).
  --max-posiciones N Límite de posiciones del recorrido (200).
  --titulo T         Título de la visita (por defecto, el nombre del archivo).
  --salida RUTA      Carpeta de salida (por defecto, visor/escenarios/local/).
  --simular          Detecta las posiciones y cuenta las imágenes sin renderizar.
  --blender RUTA     Ruta del ejecutable de Blender.
  --ayuda            Muestra esta ayuda.

El resultado queda listo para el visor: abre la URL impresa al final con
node servir-visor.mjs.`;

export function parsearArgumentos(argv, { existe = esArchivo } = {}) {
  const { opciones, posicional } = analizarArgumentos(argv, { conValor: OPCIONES_CON_VALOR, marcas: MARCAS });
  const o = {
    rumbo: 0, distancia: 1, altura: 1.6, radio: 0.35, fov: 100,
    resolucion: "1280x720", maxPosiciones: 200, intermedias: false, simular: false,
    ...opciones
  };
  if (o.ayuda) return o;
  if (posicional === null) throw new Error("Falta la ruta del archivo .blend");
  if (!existe(posicional)) throw new Error(`El archivo Blender no existe: ${posicional}`);
  o.blend = path.resolve(posicional);
  if (o.titulo === undefined) o.titulo = path.basename(posicional).replace(/\.blend\d?$/i, "");
  if (!o.titulo.trim()) throw new Error("El valor de --titulo no puede quedar vacío");
  validarRecorridoComun(o, {
    entreFovYMax: valores => {
      const medida = /^(\d{1,5})[xX](\d{1,5})$/.exec(String(valores.resolucion));
      if (!medida || Number(medida[1]) < 1 || Number(medida[2]) < 1 || Number(medida[1]) > 16384 || Number(medida[2]) > 16384) {
        throw new Error(`El valor de --resolucion debe tener el formato anchoxalto, por ejemplo 1280x720`);
      }
      valores.resolucion = { ancho: Number(medida[1]), alto: Number(medida[2]) };
    }
  });
  if (o.motor !== undefined && !o.motor.trim()) throw new Error(`El valor de --motor no puede quedar vacío`);
  return o;
}

export async function validarSalida(rutaSalida) {
  const rutaManifiesto = path.join(rutaSalida, "escenario.json");
  if (!existsSync(rutaManifiesto)) {
    throw new Error(`La captura no escribió el manifiesto ${rutaManifiesto}: puede que Blender se interrumpiera a mitad`);
  }
  let original;
  try {
    original = JSON.parse(readFileSync(rutaManifiesto, "utf8"));
  } catch {
    throw new Error(`El manifiesto ${rutaManifiesto} no es JSON válido`);
  }
  const copia = JSON.parse(JSON.stringify(original));
  const motor = await import(pathToFileURL(path.join(raiz, "visor", "motor.ts")).href);
  motor.preparar(copia, pathToFileURL(rutaManifiesto).href);
  const faltantes = [];
  for (const [id, nodo] of Object.entries(original.nodos)) {
    for (const relativa of [...Object.values(nodo.vistas ?? {}), ...Object.values(nodo.intermedias ?? {})]) {
      if (!existsSync(path.join(rutaSalida, relativa))) faltantes.push(`${relativa} (${id})`);
    }
  }
  if (faltantes.length) throw new Error("Falta la imagen " + faltantes.join(", "));
  return original;
}

function urlVisor(destino) {
  const raizVisor = path.join(raiz, "visor");
  const relativa = path.relative(raizVisor, destino);
  if (!relativa || relativa.startsWith("..") || path.isAbsolute(relativa)) return null;
  const ruta = relativa.split(path.sep).map(encodeURIComponent).join("/") + "/escenario.json";
  const puerto = process.env.VISOR_PORT || "8174";
  return `http://localhost:${puerto}/index.html?escenario=${ruta}`;
}

export async function principal(argv) {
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
    radio: o.radio, fov: o.fov, resolucion: o.resolucion, intermedias: o.intermedias,
    max_posiciones: o.maxPosiciones, simular: o.simular
  };
  if (o.motor !== undefined) parametros.motor = o.motor;
  if (o.inicio !== undefined) parametros.inicio = o.inicio;
  if (o.zona !== undefined) parametros.zona = o.zona;
  const [blendReal, scriptReal] = rutasParaBlender(blender, [o.blend, path.join(raiz, "blender", "capturar.py")]);
  if (!o.simular) [parametros.salida] = rutasParaBlender(blender, [destino]);
  const comando = construirComando({ blend: blendReal, script: scriptReal, json: JSON.stringify(parametros) });
  console.log("Lanzando Blender:", blender);
  const codigo = await ejecutarBlender(blender, comando);
  if (codigo !== 0) {
    console.error(`Error: Blender terminó con el código ${codigo}. Revisa los mensajes anteriores.`);
    return codigo === null ? 1 : codigo;
  }
  if (o.simular) {
    console.log("Simulación completada: no se escribió ningún archivo.");
    return 0;
  }
  let manifiesto;
  try {
    manifiesto = await validarSalida(destino);
  } catch (error) {
    console.error("Error: " + error.message);
    return 1;
  }
  const imagenes = Object.values(manifiesto.nodos)
    .reduce((n, nodo) => n + Object.keys(nodo.vistas ?? {}).length + Object.keys(nodo.intermedias ?? {}).length, 0);
  console.log(`Captura completada: ${Object.keys(manifiesto.nodos).length} posiciones, ${imagenes} imágenes en ${destino}`);
  const url = urlVisor(destino);
  if (url) console.log("Abre el visor en: " + url);
  return 0;
}

if (esModuloPrincipal(import.meta)) {
  principal(process.argv.slice(2))
    .then(codigo => { process.exitCode = codigo; })
    .catch(error => {
      console.error("Error: " + error.message);
      process.exitCode = 1;
    });
}
