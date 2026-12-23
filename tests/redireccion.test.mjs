import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { construirRedireccion } from "../scripts/construir-redireccion.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function construir(t, direccion) {
  const destino = await mkdtemp(path.join(os.tmpdir(), "redireccion-"));
  t.after(() => rm(destino, { recursive: true, force: true }));
  await construirRedireccion({ destino, direccion });
  return destino;
}

test("cada página antigua lleva a su equivalente y conserva los parámetros", async t => {
  const destino = await construir(t, "https://engine.example.com/");
  assert.deepEqual((await readdir(destino, { recursive: true })).sort(), ["404.html", "index.html", "studio", "studio/index.html", "sw.js"]);
  for (const [archivo, nueva] of [["index.html", "https://engine.example.com/"], ["studio/index.html", "https://engine.example.com/studio/"], ["404.html", "https://engine.example.com/"]]) {
    const html = await readFile(path.join(destino, archivo), "utf8");
    assert.ok(html.includes(`<link rel="canonical" href="${nueva}">`), archivo);
    assert.ok(html.includes(`<a href="${nueva}">`), archivo);
    assert.ok(html.includes(`<noscript><meta http-equiv="refresh" content="0;url=${nueva}"></noscript>`), archivo);
    const visitadas = [];
    vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], {
      location: { search: "?escenario=escenarios/galeria/escenario.json", hash: "#a", replace: url => visitadas.push(url) }
    });
    assert.deepEqual(visitadas, [nueva + "?escenario=escenarios/galeria/escenario.json#a"], archivo);
  }
});

test("solo admite el origen de una dirección https", async t => {
  for (const mala of ["", "engine.example.com", "http://engine.example.com", "https://engine.example.com/ruta", "https://engine.example.com/?a=1", "https://u:c@engine.example.com", "javascript:alert(1)"]) {
    await assert.rejects(construir(t, mala), /https/, mala);
  }
  // Una dirección equivocada no borra la web ya construida; una correcta la sustituye entera.
  const destino = await mkdtemp(path.join(os.tmpdir(), "redireccion-"));
  t.after(() => rm(destino, { recursive: true, force: true }));
  await writeFile(path.join(destino, "visor.js"), "");
  await assert.rejects(construirRedireccion({ destino, direccion: "engine.example.com" }), /https/);
  assert.deepEqual(await readdir(destino), ["visor.js"]);
  await construirRedireccion({ destino, direccion: "https://engine.example.com" });
  assert.ok(!(await readdir(destino)).includes("visor.js"));
  const orden = spawnSync(process.execPath, ["scripts/construir-redireccion.mjs"], { cwd: RAIZ, encoding: "utf8" });
  assert.equal(orden.status, 1);
});

test("el service worker retira solo la copia guardada de esta web y se da de baja", async t => {
  const codigo = await readFile(path.join(await construir(t, "https://engine.example.com"), "sw.js"), "utf8");
  const eventos = {}, borradas = [];
  let bajas = 0;
  vm.runInNewContext(codigo, {
    URL, Promise,
    self: {
      registration: { scope: "https://usuario.example.com/invisible-engine/", unregister: async () => { bajas++; return true; } },
      addEventListener: (nombre, f) => { eventos[nombre] = f; }
    },
    caches: {
      keys: async () => ["invisible-engine-web-/invisible-engine/@a", "invisible-engine-web-/otra/@a", "ajena"],
      delete: async nombre => { borradas.push(nombre); return true; }
    }
  });
  // Sin `install` ni `fetch`: espera a que se cierren las pestañas y no intercepta nada.
  assert.deepEqual(Object.keys(eventos), ["activate"]);
  let trabajo;
  eventos.activate({ waitUntil: p => { trabajo = p; } });
  await trabajo;
  assert.deepEqual(borradas, ["invisible-engine-web-/invisible-engine/@a"]);
  assert.equal(bajas, 1);
});

test("GitHub Pages redirige solo si hay una dirección configurada", async () => {
  const flujo = await readFile(path.join(RAIZ, ".github/workflows/web.yml"), "utf8");
  assert.match(flujo, /- if: vars\.PAGES_REDIRECT_URL == ''\n\s+run: npm run construir:web/);
  assert.match(flujo, /- if: vars\.PAGES_REDIRECT_URL != ''\n\s+env:\n\s+DIRECCION: \$\{\{ vars\.PAGES_REDIRECT_URL \}\}\n\s+run: node scripts\/construir-redireccion\.mjs "\$DIRECCION"/);
});
