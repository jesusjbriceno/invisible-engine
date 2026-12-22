#!/usr/bin/env node
// Captura automática de escenarios desde Blender.
//
// Uso: node scripts/capturar-blender.mjs archivo.blend [opciones]
// Localiza Blender, lo lanza sin shell con los scripts del .blend
// desactivados, transmite el progreso y, al terminar, comprueba el
// manifiesto con el motor del visor y que todas las imágenes existan.

import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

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

export function slug(texto) {
  const limpio = texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return limpio || "escenario";
}

function numero(opcion, valor) {
  const n = String(valor).trim() ? Number(valor) : NaN;
  if (!Number.isFinite(n)) throw new Error(`El valor de ${opcion} debe ser un número: ${valor}`);
  return n;
}

// Lista de números separados por comas, o null si alguno falta o no lo es.
function coordenadas(valor) {
  const partes = String(valor).split(",");
  const numeros = partes.map(Number);
  return partes.every(p => p.trim()) && numeros.every(Number.isFinite) ? numeros : null;
}

function esArchivo(ruta) {
  try {
    return statSync(ruta).isFile();
  } catch {
    return false;
  }
}

export function parsearArgumentos(argv, { existe = esArchivo } = {}) {
  const o = {
    rumbo: 0, distancia: 1, altura: 1.6, radio: 0.35, fov: 100,
    resolucion: "1280x720", maxPosiciones: 200, intermedias: false, simular: false
  };
  let blend = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (OPCIONES_CON_VALOR.has(a)) {
      const valor = argv[i + 1];
      if (valor === undefined || valor.startsWith("--")) throw new Error(`La opción ${a} necesita un valor`);
      o[OPCIONES_CON_VALOR.get(a)] = valor;
      i++;
    } else if (a === "--intermedias") o.intermedias = true;
    else if (a === "--simular") o.simular = true;
    else if (a === "--ayuda") o.ayuda = true;
    else if (a.startsWith("--")) throw new Error(`Opción desconocida: ${a}`);
    else if (blend === null) blend = a;
    else throw new Error(`Argumento inesperado: ${a}`);
  }
  if (o.ayuda) return o;
  if (blend === null) throw new Error("Falta la ruta del archivo .blend");
  if (!existe(blend)) throw new Error(`El archivo Blender no existe: ${blend}`);
  o.blend = path.resolve(blend);
  if (o.titulo === undefined) o.titulo = path.basename(blend).replace(/\.blend\d?$/i, "");
  if (!o.titulo.trim()) throw new Error("El valor de --titulo no puede quedar vacío");
  o.rumbo = numero("--rumbo", o.rumbo);
  if (![0, 90, 180, 270].includes(o.rumbo)) throw new Error(`El valor de --rumbo debe ser 0, 90, 180 o 270`);
  o.distancia = numero("--distancia", o.distancia);
  if (!(o.distancia > 0)) throw new Error(`El valor de --distancia debe ser un número mayor que cero`);
  o.altura = numero("--altura", o.altura);
  if (!(o.altura > 0)) throw new Error(`El valor de --altura debe ser un número mayor que cero`);
  o.radio = numero("--radio", o.radio);
  if (!(o.radio > 0)) throw new Error(`El valor de --radio debe ser un número mayor que cero`);
  o.fov = numero("--fov", o.fov);
  if (!(o.fov > 0 && o.fov < 180)) throw new Error(`El valor de --fov debe ser un número de grados entre 1 y 179`);
  const medida = /^(\d{1,5})[xX](\d{1,5})$/.exec(String(o.resolucion));
  if (!medida || Number(medida[1]) < 1 || Number(medida[2]) < 1 || Number(medida[1]) > 16384 || Number(medida[2]) > 16384) {
    throw new Error(`El valor de --resolucion debe tener el formato anchoxalto, por ejemplo 1280x720`);
  }
  o.resolucion = { ancho: Number(medida[1]), alto: Number(medida[2]) };
  o.maxPosiciones = numero("--max-posiciones", o.maxPosiciones);
  if (!Number.isInteger(o.maxPosiciones) || o.maxPosiciones < 1) {
    throw new Error(`El valor de --max-posiciones debe ser un número entero mayor que cero`);
  }
  if (o.inicio !== undefined) {
    const punto = coordenadas(o.inicio);
    if (!punto || (punto.length !== 2 && punto.length !== 3)) {
      throw new Error(`El valor de --inicio debe tener el formato x,y o x,y,z en metros`);
    }
    o.inicio = { x: punto[0], y: punto[1] };
    if (punto.length === 3) o.inicio.z = punto[2];
  }
  if (o.zona !== undefined) {
    const esquinas = coordenadas(o.zona);
    if (!esquinas || esquinas.length !== 4) {
      throw new Error(`El valor de --zona debe tener el formato x1,y1,x2,y2 en metros`);
    }
    const [x1, y1, x2, y2] = esquinas;
    o.zona = { x1: Math.min(x1, x2), y1: Math.min(y1, y2), x2: Math.max(x1, x2), y2: Math.max(y1, y2) };
  }
  if (o.motor !== undefined && !o.motor.trim()) throw new Error(`El valor de --motor no puede quedar vacío`);
  return o;
}

function esWsl(env = process.env) {
  if (process.platform !== "linux") return false;
  if (env.WSL_DISTRO_NAME) return true;
  try {
    return /microsoft/i.test(readFileSync("/proc/version", "utf8"));
  } catch {
    return false;
  }
}

function rutasPatron(dir, patron, nombre) {
  try {
    return readdirSync(dir).filter(f => patron.test(f)).sort().reverse()
      .map(f => path.join(dir, f, nombre));
  } catch {
    return [];
  }
}

function versionDe(ruta) {
  const m = ruta.match(/[\\/][Bb]lender[\\/. -]*([\d.]+)/);
  return m ? m[1].split(".").map(Number) : [0];
}

// De la versión más reciente a la más antigua; sin versión en la ruta, al final.
export function ordenarCandidatos(rutas) {
  return [...rutas].sort((a, b) => {
    const va = versionDe(a), vb = versionDe(b);
    for (let i = 0; i < Math.max(va.length, vb.length); i++) {
      const diferencia = (vb[i] || 0) - (va[i] || 0);
      if (diferencia) return diferencia;
    }
    return a < b ? -1 : 1;
  });
}

export function candidatosInstalados(env = process.env) {
  const lista = [];
  const acumular = rutas => lista.push(...rutas);
  if (process.platform === "darwin") {
    acumular(rutasPatron("/Applications", /^Blender/, "Contents/MacOS/Blender"));
  } else if (process.platform === "win32") {
    for (const raizW of ["C:/Program Files", "C:/Program Files (x86)"]) {
      acumular(rutasPatron(path.join(raizW, "Blender Foundation"), /^Blender/, "blender.exe"));
    }
  } else if (process.platform === "linux") {
    acumular(["/usr/bin/blender", "/usr/local/bin/blender", "/snap/bin/blender"]);
    acumular(rutasPatron("/opt", /^blender/, "blender"));
    if (esWsl(env)) {
      acumular(rutasPatron("/mnt/c/Program Files/Blender Foundation", /^Blender/, "blender.exe"));
    }
  }
  return ordenarCandidatos(lista);
}

export function localizarBlender(opciones, {
  env = process.env,
  existe = esArchivo,
  candidatos = () => candidatosInstalados(env)
} = {}) {
  if (opciones.blender !== undefined) {
    if (!existe(opciones.blender)) throw new Error(`El Blender indicado con --blender no existe: ${opciones.blender}`);
    return opciones.blender;
  }
  if (env.BLENDER) {
    if (!existe(env.BLENDER)) throw new Error(`El Blender de la variable de entorno BLENDER no existe: ${env.BLENDER}`);
    return env.BLENDER;
  }
  for (const dir of (env.PATH || "").split(path.delimiter).filter(Boolean)) {
    for (const nombre of (process.platform === "win32" ? ["blender.exe", "blender"] : ["blender", "blender.exe"])) {
      const ruta = path.join(dir, nombre);
      if (existe(ruta)) return ruta;
    }
  }
  for (const ruta of candidatos()) {
    if (existe(ruta)) return ruta;
  }
  throw new Error("No se encontró Blender: instálalo o indica su ruta con --blender o con la variable de entorno BLENDER");
}

function ejecutarWslpath(ruta) {
  return execFileSync("wslpath", ["-w", ruta], { encoding: "utf8" }).trim();
}

export function rutasParaBlender(ejecutable, rutas, { esWsl: enWsl = esWsl, ejecutar = ejecutarWslpath } = {}) {
  if (!/\.exe$/i.test(ejecutable) || !enWsl(process.env)) return rutas;
  return rutas.map(r => ejecutar(r));
}

export function rutaSalida(opciones, { raizProyecto = raiz } = {}) {
  if (opciones.salida !== undefined) return path.resolve(opciones.salida);
  return path.join(raizProyecto, "visor", "escenarios", "local", slug(opciones.titulo));
}

function prepararCarpeta(ruta) {
  if (existsSync(ruta)) {
    if (!statSync(ruta).isDirectory()) throw new Error(`La carpeta de salida no es una carpeta: ${ruta}`);
    if (readdirSync(ruta).length > 0) {
      throw new Error(`La carpeta de salida no está vacía: ${ruta}. Elige otra --salida o vacía tú mismo su contenido`);
    }
  } else {
    mkdirSync(ruta, { recursive: true });
  }
}

export function construirComando({ blend, script, json }) {
  return [
    "--background", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1",
    blend, "--python", script, "--", json
  ];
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
  const destino = rutaSalida(o);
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
  const codigo = await new Promise(resolver => {
    const hijo = spawn(blender, comando, { stdio: ["ignore", "pipe", "pipe"] });
    hijo.stdout.on("data", d => process.stdout.write(d));
    hijo.stderr.on("data", d => process.stderr.write(d));
    hijo.on("error", error => {
      console.error("Error: no se pudo ejecutar Blender:", error.message);
      resolver(1);
    });
    hijo.on("close", codigo => resolver(codigo === null ? 1 : codigo));
  });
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

if (esModuloPrincipal()) {
  principal(process.argv.slice(2))
    .then(codigo => { process.exitCode = codigo; })
    .catch(error => {
      console.error("Error: " + error.message);
      process.exitCode = 1;
    });
}

function esModuloPrincipal() {
  if (typeof import.meta.main === "boolean") return import.meta.main;
  return Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
}
