import { readFileSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const MODULOS = [
  { fuente: "motor", salida: "motor", modo: "modulo" },
  { fuente: "contrato-v2", salida: "contrato-v2", modo: "modulo" },
  { fuente: "escena", salida: "escena", modo: "modulo" },
  { fuente: "idioma", salida: "idioma", modo: "modulo" },
  { fuente: "idioma-visor", salida: "idioma-visor", modo: "modulo" },
  { fuente: "cache", salida: "cache", modo: "modulo" },
  { fuente: "controlador", salida: "controlador", modo: "modulo" },
  { fuente: "visor", salida: "visor", modo: "modulo" },
  { fuente: "studio/proyecto", salida: "studio/proyecto", modo: "clasico" },
  { fuente: "studio/edicion", salida: "studio/edicion", modo: "clasico" },
  { fuente: "studio/exportar", salida: "studio/exportar", modo: "clasico" },
  { fuente: "studio/autoguardado", salida: "studio/autoguardado", modo: "clasico" },
  {
    fuente: "motor", salida: "studio/motor", modo: "adaptador", nombre: "Motor",
    api: [
      "LIMITE_NODOS",
      "LIMITE_CARTELAS",
      "LIMITE_URL_DATOS",
      "rutaEscenarioPermitida",
      "resolver",
      "imagenDe",
      "seleccionar",
      "preparar"
    ]
  },
  {
    fuente: "idioma", salida: "studio/idioma", modo: "adaptador", nombre: "Idioma",
    api: ["INGLES", "idiomaActual", "t", "traducir", "elegirIdioma", "iniciarIdioma"]
  }
];

// Studio carga scripts clásicos para abrirse también como archivo local.
function generarClasico(fuente, archivo, nombre, api) {
  const exportados = [...fuente.matchAll(/^export\s+(?:const|function|let|var|class)\s+([A-Za-z0-9_$]+)/gm)]
    .map(match => match[1]);
  if (
    exportados.length !== api.length ||
    new Set(exportados).size !== exportados.length ||
    !api.every(exportado => exportados.includes(exportado))
  ) {
    throw new Error("El módulo " + archivo + ".ts cambió su API exportada; actualiza el adaptador clásico de Studio.");
  }
  const sinExport = stripTypeScriptTypes(fuente)
    .replace(/^export\s+(?=(?:const|function|let|var|class)\b)/gm, "");
  if (/^[ \t]*(?:export|import)\b/m.test(sinExport)) {
    throw new Error("El adaptador clásico de " + archivo + ".ts no admite exportaciones ni importaciones ESM.");
  }
  return `var ${nombre} = (() => {\n"use strict";\n${sinExport}\nreturn { ${api.join(", ")} };\n})();\n`;
}

const generados = new Map();
for (const { fuente, salida, modo, nombre, api } of MODULOS) {
  const contenidoFuente = readFileSync(new URL(fuente + ".ts", import.meta.url), "utf8");
  let generado = modo === "adaptador"
    ? generarClasico(contenidoFuente, fuente, nombre, api)
    : stripTypeScriptTypes(contenidoFuente);
  if (salida.startsWith("studio/")) generado = generado.replace(/[ \t]+$/gm, "");
  generados.set(salida + ".js", generado);
}

// El visor 3D concentra three.js, el cargador GLB, las luces de área y el
// decodificador de meshopt en un módulo que solo se descarga al abrir una
// escena v2. Se compila con recorte de código muerto y sin CDN.
const paquete3d = await build({
  entryPoints: [fileURLToPath(new URL("escena3d.mjs", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
  legalComments: "none",
  treeShaking: true,
  logLevel: "silent"
});
generados.set("escena3d.js", paquete3d.outputFiles[0].text);

if (process.argv.includes("--check")) {
  const desactualizados = [];
  for (const [archivo, esperado] of generados) {
    let actual = null;
    try {
      actual = readFileSync(new URL(archivo, import.meta.url), "utf8");
    } catch {
      actual = null;
    }
    if (actual !== esperado) desactualizados.push(archivo);
  }
  if (desactualizados.length) {
    console.error("JavaScript generado desactualizado: " + desactualizados.join(", "));
    process.exitCode = 1;
  }
} else {
  for (const [archivo, contenido] of generados) {
    writeFileSync(new URL(archivo, import.meta.url), contenido);
  }
}
