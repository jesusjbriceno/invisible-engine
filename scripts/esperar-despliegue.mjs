#!/usr/bin/env node
// Espera a que la dirección pública sirva la imagen recién publicada.
//
//   SITE_URL=https://engine.example.com CLAVE=src-… node scripts/esperar-despliegue.mjs
//
// No basta con que responda: el contenedor anterior también lo hace. Solo vale
// que /healthz devuelva exactamente `ok <CLAVE>`. LIMITE son los milisegundos de espera.
import path from "node:path";
import { fileURLToPath } from "node:url";

const dormir = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function esperarDespliegue({ url, clave, limite = 300_000, pausa = 10_000 }) {
  const salud = new URL("healthz", url.replace(/\/*$/, "/"));
  if (!/^https?:$/.test(salud.protocol)) throw new Error("SITE_URL debe empezar por https://");
  const esperado = `ok ${clave}`;
  const fin = Date.now() + limite;
  let ultimo = "sin respuesta";
  for (;;) {
    const resto = Math.max(1, fin - Date.now());
    try {
      const respuesta = await fetch(salud, { signal: AbortSignal.timeout(Math.min(10_000, resto)), cache: "no-store" });
      const texto = (await respuesta.text()).trim();
      if (respuesta.ok && texto === esperado && Date.now() <= fin) return salud.href;
      ultimo = `HTTP ${respuesta.status} ${JSON.stringify(texto.slice(0, 80))}`;
    } catch (error) {
      // Si lo corta el plazo, dice más la respuesta anterior.
      const cortado = error.name === "TimeoutError" && resto < 10_000;
      if (!cortado || ultimo === "sin respuesta") ultimo = error.cause?.code ?? error.message;
    }
    // Cerca del final, pausas cada vez más cortas para apurar el plazo.
    const queda = fin - Date.now();
    if (queda < 50) {
      throw new Error(`${salud.href} no ha respondido '${esperado}' a tiempo. Última respuesta: ${ultimo}`);
    }
    await dormir(Math.min(pausa, queda / 2));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { SITE_URL: url, CLAVE: clave, LIMITE: limite } = process.env;
  try {
    if (!url || !clave) throw new Error("Faltan SITE_URL o CLAVE");
    console.log(`${await esperarDespliegue({ url, clave, limite: limite ? Number(limite) : undefined })} sirve ya ${clave}`);
  } catch (error) {
    console.error(`FALLO: ${error.message}`);
    process.exitCode = 1;
  }
}
