// La web construida, servida como GitHub Pages: bajo una subruta y sin cabeceras de seguridad.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { construirWeb } from "../../scripts/construir-web.mjs";

const BASE = "/invisible-engine/";
const TIPOS = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
let destino, servidor, navegador, origen;

before(async () => {
  destino = await mkdtemp(path.join(os.tmpdir(), "web-navegador-"));
  await construirWeb({ destino });
  servidor = http.createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, "http://localhost");
      if (!pathname.startsWith(BASE)) throw Error();
      const ruta = pathname.slice(BASE.length);
      const archivo = path.join(destino, ruta === "" || ruta.endsWith("/") ? ruta + "index.html" : ruta);
      const datos = await readFile(archivo);
      res.writeHead(200, { "Content-Type": TIPOS[path.extname(archivo)] ?? "application/octet-stream" });
      res.end(datos);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise(resolve => servidor.listen(0, "127.0.0.1", resolve));
  origen = "http://127.0.0.1:" + servidor.address().port;
  navegador = await chromium.launch();
});

after(async () => {
  await navegador?.close();
  servidor?.closeAllConnections();
  servidor?.close();
  if (destino) await rm(destino, { recursive: true, force: true });
});

async function abrir(t, ruta) {
  const contexto = await navegador.newContext();
  t.after(() => contexto.close());
  const pagina = await contexto.newPage();
  pagina.setDefaultTimeout(10_000);
  const errores = [];
  pagina.on("pageerror", error => errores.push(error.message));
  // Incluye los bloqueos de la política de seguridad y los recursos ausentes.
  pagina.on("console", m => {
    if (m.type() === "error" && !m.location().url.endsWith("/favicon.ico")) errores.push(m.text());
  });
  await pagina.goto(origen + BASE + ruta);
  return { pagina, errores };
}

for (const [nombre, ruta] of [["sala", ""], ["galería", "?escenario=escenarios/galeria/escenario.json"]]) {
  test(`Web: la ${nombre} se recorre bajo la subruta`, async t => {
    const { pagina, errores } = await abrir(t, ruta);
    const avanzar = pagina.locator('button[data-key="ArrowUp"]:enabled');
    await avanzar.waitFor();
    const inicial = await pagina.getAttribute("#marker", "transform");
    await avanzar.click();
    await pagina.waitForFunction(antes => document.getElementById("marker").getAttribute("transform") !== antes, inicial);
    assert.deepEqual(errores, []);
  });
}

test("Web: Studio arranca y la política bloquea scripts ajenos", async t => {
  const { pagina, errores } = await abrir(t, "studio/");
  assert.equal(await pagina.evaluate(() => typeof ProyectoStudio), "object");
  assert.deepEqual(errores, []);
  const ejecutado = await pagina.evaluate(() => {
    const script = document.createElement("script");
    script.textContent = "window.ajeno = true";
    document.body.append(script);
    return window.ajeno === true;
  });
  assert.equal(ejecutado, false);
});
