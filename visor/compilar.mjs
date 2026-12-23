import { readFileSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const MODULOS = [
  { fuente: "motor", salida: "motor", modo: "modulo" },
  { fuente: "cache", salida: "cache", modo: "modulo" },
  { fuente: "controlador", salida: "controlador", modo: "modulo" },
  { fuente: "visor", salida: "visor", modo: "modulo" },
  { fuente: "studio/proyecto", salida: "studio/proyecto", modo: "clasico" },
  { fuente: "studio/edicion", salida: "studio/edicion", modo: "clasico" },
  { fuente: "studio/exportar", salida: "studio/exportar", modo: "clasico" },
  { fuente: "studio/autoguardado", salida: "studio/autoguardado", modo: "clasico" },
  { fuente: "motor", salida: "studio/motor", modo: "adaptador" }
];

const API_MOTOR = [
  "LIMITE_NODOS",
  "LIMITE_CARTELAS",
  "LIMITE_URL_DATOS",
  "rutaEscenarioPermitida",
  "resolver",
  "imagenDe",
  "seleccionar",
  "preparar"
];

function generarMotorClasico(fuente) {
  const exportados = [...fuente.matchAll(/^export\s+(?:const|function|let|var|class)\s+([A-Za-z0-9_$]+)/gm)]
    .map(match => match[1]);
  if (
    exportados.length !== API_MOTOR.length ||
    new Set(exportados).size !== exportados.length ||
    !API_MOTOR.every(nombre => exportados.includes(nombre))
  ) {
    throw new Error("El módulo motor.ts cambió su API exportada; actualiza el adaptador clásico de Studio.");
  }
  const sinExport = stripTypeScriptTypes(fuente)
    .replace(/^export\s+(?=(?:const|function|let|var|class)\b)/gm, "");
  if (/^[ \t]*(?:export|import)\b/m.test(sinExport)) {
    throw new Error("El adaptador clásico del motor no admite exportaciones ni importaciones ESM.");
  }
  return `var Motor = (() => {\n"use strict";\n${sinExport}\nreturn { ${API_MOTOR.join(", ")} };\n})();\n`;
}

const generados = new Map();
for (const { fuente, salida, modo } of MODULOS) {
  const contenidoFuente = readFileSync(new URL(fuente + ".ts", import.meta.url), "utf8");
  let generado = modo === "adaptador"
    ? generarMotorClasico(contenidoFuente)
    : stripTypeScriptTypes(contenidoFuente);
  if (salida.startsWith("studio/")) generado = generado.replace(/[ \t]+$/gm, "");
  generados.set(salida + ".js", generado);
}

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
