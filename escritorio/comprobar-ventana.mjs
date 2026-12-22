// Comprobación de la ventana Tauri en Windows con el WebView2 del ejecutable suelto.
// Se conecta por CDP sin cambiar el ejecutable: abre el puerto de depuración con
// WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS, que WebView2 añade a los argumentos de wry.
// Como administrador WebView2 ignora esa variable: hay que fijar el puerto con la
// política de HKLM e indicarlo en INVISIBLE_ENGINE_PUERTO_CDP (véase escritorio.yml).
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const exe = process.env.INVISIBLE_ENGINE_EXE
  ?? fileURLToPath(new URL("./target/release/invisible-engine.exe", import.meta.url));
const ORIGEN = "http://visor.localhost";

function puertoLibre() {
  return new Promise((resolve, reject) => {
    const servidor = net.createServer();
    servidor.once("error", reject);
    servidor.listen(0, "127.0.0.1", () => {
      const { port } = servidor.address();
      servidor.close(() => resolve(port));
    });
  });
}

const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));

async function esperarCdp(url, hijo, salida) {
  const limite = Date.now() + 30_000;
  while (Date.now() < limite) {
    if (hijo.exitCode !== null) {
      throw new Error(`El ejecutable terminó antes de abrir CDP (código ${hijo.exitCode}).\n${salida()}`);
    }
    if (hijo.errorInicio) {
      throw new Error(`No se pudo ejecutar ${exe}: ${hijo.errorInicio.message}`);
    }
    try {
      const respuesta = await fetch(url);
      if (respuesta.ok) return;
    } catch {
      // La ventana y el puerto aún no están listos.
    }
    await esperar(200);
  }
  throw new Error(`No se abrió el puerto CDP.\n${salida()}`);
}

const puerto = Number(process.env.INVISIBLE_ENGINE_PUERTO_CDP) || await puertoLibre();
let textoSalida = "";
const hijo = spawn(exe, [], {
  cwd: path.dirname(exe),
  env: {
    ...process.env,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${puerto}`,
  },
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: false,
});
hijo.on("error", error => { hijo.errorInicio = error; textoSalida += `${error.message}\n`; });
hijo.stdout.on("data", datos => { textoSalida += datos; });
hijo.stderr.on("data", datos => { textoSalida += datos; });

let navegador;
try {
  await esperarCdp(`http://127.0.0.1:${puerto}/json/version`, hijo, () => textoSalida);
  navegador = await chromium.connectOverCDP(`http://127.0.0.1:${puerto}`);

  let pagina;
  const limite = Date.now() + 30_000;
  while (Date.now() < limite) {
    pagina = navegador.contexts().flatMap(contexto => contexto.pages())
      .find(candidata => candidata.url().startsWith(ORIGEN));
    if (pagina) break;
    await esperar(200);
  }
  assert.ok(pagina, `No apareció la página del visor.\n${textoSalida}`);
  pagina.setDefaultTimeout(15_000);

  const errores = [];
  pagina.on("pageerror", error => errores.push(`pageerror: ${error.message}`));
  pagina.on("console", mensaje => {
    const { url } = mensaje.location();
    // El navegador pide este icono por su cuenta y el visor no lo tiene.
    if (url === `${ORIGEN}/favicon.ico`) return;
    if (mensaje.type() === "error") errores.push(`console: ${mensaje.text()} (${url})`);
  });
  await pagina.addInitScript(() => {
    window.__violacionesCsp = [];
    document.addEventListener("securitypolicyviolation", evento => {
      window.__violacionesCsp.push(`${evento.violatedDirective} ${evento.blockedURI}`);
    });
  });

  // El visor carga el escenario por defecto sin errores ni violaciones de CSP.
  await pagina.reload({ waitUntil: "load" });
  await pagina.waitForFunction(() =>
    document.getElementById("estado")?.textContent === "Entrada · Norte"
    && document.querySelector("button[data-key]:enabled") !== null);
  assert.equal(await pagina.title(), "Recorrido por la sala · Invisible Engine", "título del visor");
  assert.deepEqual(await pagina.evaluate(() => window.__violacionesCsp), [], "CSP del visor");
  assert.deepEqual(errores, [], "consola del visor");

  // Studio carga y su script en línea se ejecuta (rellena el resumen y el título).
  await pagina.goto(`${ORIGEN}/studio/index.html`, { waitUntil: "load" });
  assert.equal(await pagina.title(), "Invisible Engine · Studio", "título de Studio");
  await pagina.waitForFunction(() => document.getElementById("summary").textContent.includes("posiciones"));
  assert.ok((await pagina.inputValue("#title")).length > 0, "script en línea de Studio");
  assert.deepEqual(await pagina.evaluate(() => window.__violacionesCsp), [], "CSP de Studio");
  assert.deepEqual(errores, [], "consola de Studio");

  // La navegación a otro origen se cancela y la página sigue en el origen propio.
  const urlAntes = new URL(pagina.url());
  await pagina.evaluate(() => { window.location.href = "https://example.invalid/"; });
  await esperar(800);
  const urlDespues = new URL(pagina.url());
  assert.equal(urlDespues.origin, urlAntes.origin, "la navegación externa debe quedar bloqueada");

  // Una petición que intenta salir de la carpeta del visor recibe 404 sin cuerpo.
  for (const ruta of ["/..%2f..%2fservir-visor.mjs", "/servir-visor.mjs"]) {
    const respuesta = await pagina.evaluate(async destino => {
      const r = await fetch(destino);
      return { estado: r.status, cuerpo: await r.text() };
    }, ruta);
    assert.equal(respuesta.estado, 404, `estado de ${ruta}`);
    assert.equal(respuesta.cuerpo, "", `cuerpo de ${ruta}`);
  }

  // Sin capabilities ni comandos IPC, la página no puede invocar nada.
  const interno = await pagina.evaluate(async () => {
    const api = window.__TAURI_INTERNALS__;
    if (!api || typeof api.invoke !== "function") return "ausente";
    try {
      await Promise.race([
        api.invoke("comando_inexistente"),
        new Promise((_, rechazar) => setTimeout(() => rechazar(new Error("tiempo agotado")), 5000)),
      ]);
      return "permitido";
    } catch {
      return "rechazado";
    }
  });
  assert.ok(interno === "ausente" || interno === "rechazado",
    `__TAURI_INTERNALS__ no debe poder invocar comandos: ${interno}`);

  console.log("Ventana comprobada: visor, Studio, navegación externa, 404 y sin IPC.");
} finally {
  await navegador?.close().catch(() => {});
  if (hijo.exitCode === null) {
    hijo.kill();
    await Promise.race([
      new Promise(resolve => hijo.once("exit", resolve)),
      esperar(3000),
    ]);
    if (hijo.exitCode === null) hijo.kill("SIGKILL");
  }
}
