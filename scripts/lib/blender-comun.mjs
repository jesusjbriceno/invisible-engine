// Utilidades compartidas por los comandos que lanzan Blender desde Node.

import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function slug(texto) {
  const limpio = texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return limpio || "escenario";
}

export function numero(opcion, valor) {
  const n = String(valor).trim() ? Number(valor) : NaN;
  if (!Number.isFinite(n)) throw new Error(`El valor de ${opcion} debe ser un número: ${valor}`);
  return n;
}

// Lista de números separados por comas, o null si alguno falta o no lo es.
export function coordenadas(valor) {
  const partes = String(valor).split(",");
  const numeros = partes.map(Number);
  return partes.every(p => p.trim()) && numeros.every(Number.isFinite) ? numeros : null;
}

export function esArchivo(ruta) {
  try {
    return statSync(ruta).isFile();
  } catch {
    return false;
  }
}

// Recorre la línea de argumentos: opciones con valor, marcas booleanas y un
// único argumento posicional. Los mensajes son los que espera el usuario.
export function analizarArgumentos(argv, { conValor = new Map(), marcas = new Map() } = {}) {
  const opciones = {};
  let posicional = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (conValor.has(a)) {
      const valor = argv[i + 1];
      if (valor === undefined || valor.startsWith("--")) throw new Error(`La opción ${a} necesita un valor`);
      opciones[conValor.get(a)] = valor;
      i++;
    } else if (marcas.has(a)) {
      opciones[marcas.get(a)] = true;
    } else if (a.startsWith("--")) {
      throw new Error(`Opción desconocida: ${a}`);
    } else if (posicional === null) {
      posicional = a;
    } else {
      throw new Error(`Argumento inesperado: ${a}`);
    }
  }
  return { opciones, posicional };
}

// Valida y normaliza las opciones comunes de recorrido y cámara.
export function validarRecorridoComun(o, { entreFovYMax } = {}) {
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
  if (entreFovYMax) entreFovYMax(o);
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

export function rutaSalidaLocal(opciones, { raizProyecto } = {}) {
  if (opciones.salida !== undefined) return path.resolve(opciones.salida);
  return path.join(raizProyecto, "visor", "escenarios", "local", slug(opciones.titulo));
}

export function prepararCarpeta(ruta) {
  if (existsSync(ruta)) {
    if (!statSync(ruta).isDirectory()) throw new Error(`La carpeta de salida no es una carpeta: ${ruta}`);
    if (readdirSync(ruta).length > 0) {
      throw new Error(`La carpeta de salida no está vacía: ${ruta}. Elige otra --salida o vacía tú mismo su contenido`);
    }
  } else {
    mkdirSync(ruta, { recursive: true });
  }
}

// Reserva la carpeta para una sola ejecución. Devuelve la función que la
// libera. La segunda comprobación cubre una conversión que haya terminado
// entre prepararCarpeta y la reserva.
export function reservarCarpeta(ruta) {
  mkdirSync(ruta, { recursive: true });
  const reserva = path.join(ruta, ".en-curso");
  try {
    writeFileSync(reserva, "", { flag: "wx" });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    throw new Error(`Ya hay otra conversión en curso en la carpeta: ${ruta}. Si se interrumpió, vacía tú mismo su contenido`);
  }
  const liberar = () => rmSync(reserva, { force: true });
  if (readdirSync(ruta).length > 1) {
    liberar();
    throw new Error(`La carpeta de salida no está vacía: ${ruta}. Elige otra --salida o vacía tú mismo su contenido`);
  }
  return liberar;
}

export function construirComando({ blend, script, json }) {
  return [
    "--background", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1",
    blend, "--python", script, "--", json
  ];
}

export function ejecutarBlender(blender, comando) {
  return new Promise(resolver => {
    const hijo = spawn(blender, comando, { stdio: ["ignore", "pipe", "pipe"] });
    hijo.stdout.on("data", d => process.stdout.write(d));
    hijo.stderr.on("data", d => process.stderr.write(d));
    hijo.on("error", error => {
      console.error("Error: no se pudo ejecutar Blender:", error.message);
      resolver(1);
    });
    hijo.on("close", codigo => resolver(codigo === null ? 1 : codigo));
  });
}

export function esModuloPrincipal(meta) {
  if (typeof meta.main === "boolean") return meta.main;
  // Node resuelve los enlaces simbólicos del módulo, pero no los de argv.
  return Boolean(process.argv[1]) && existsSync(process.argv[1]) &&
    realpathSync(process.argv[1]) === realpathSync(fileURLToPath(meta.url));
}
