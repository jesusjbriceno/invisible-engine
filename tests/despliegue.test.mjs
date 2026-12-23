import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const leer = archivo => readFile(path.join(RAIZ, archivo), "utf8");
const COMPOSE = "deploy/coolify/engine.compose.yaml";
const EJEMPLO = ".env.example";
const GUIA = "docs/despliegue.md";

const ignorado = archivo =>
  spawnSync("git", ["check-ignore", "-q", "--no-index", archivo], { cwd: RAIZ }).status === 0;

test("git ignora los archivos de entorno reales y admite solo el de ejemplo", () => {
  assert.equal(ignorado(EJEMPLO), false);
  for (const real of [".env", ".env.local", ".env.production", "deploy/coolify/.env"]) {
    assert.equal(ignorado(real), true, real);
  }
});

test("el compose usa solo la imagen publicada, sin indexar por defecto y sin puertos propios", async () => {
  const compose = await leer(COMPOSE);
  assert.match(compose, /^\s+image: ghcr\.io\/jesusjbriceno\/invisible-engine:\$\{ENGINE_IMAGE_TAG:-latest\}$/m);
  assert.match(compose, /^\s+SITE_INDEXABLE: \$\{SITE_INDEXABLE:-false\}$/m);
  // Coolify asocia el dominio por el nombre del servicio y el puerto del contenedor.
  assert.match(compose, /^  engine:$/m);
  assert.match(compose, /^\s+SERVICE_URL_ENGINE_8080: \/$/m);
  assert.match(compose, /http:\/\/127\.0\.0\.1:8080\/healthz/);
  assert.doesNotMatch(compose, /^\s+(?:build|ports|container_name):/m);
});

test("cada variable del compose y de la guía está en el ejemplo", async () => {
  const [compose, ejemplo, guia] = await Promise.all([COMPOSE, EJEMPLO, GUIA].map(leer));
  const nombres = [...ejemplo.matchAll(/^([A-Z_]+)=/gm)].map(m => m[1]);
  assert.deepEqual(nombres, ["ENGINE_IMAGE_TAG", "SITE_INDEXABLE", "SITE_URL", "COOLIFY_WEBHOOK_URL", "COOLIFY_API_TOKEN"]);
  for (const [, nombre] of compose.matchAll(/\$\{([A-Z_]+)/g)) assert.ok(nombres.includes(nombre), nombre);
  for (const nombre of nombres) assert.ok(guia.includes(`\`${nombre}\``), `la guía no explica ${nombre}`);
});

test("ningún archivo de despliegue fija el subdominio real", async () => {
  for (const archivo of [COMPOSE, EJEMPLO, GUIA]) {
    const texto = await leer(archivo);
    // Se afirma un booleano para que un fallo no imprima el archivo en el registro.
    assert.ok(!/universo-invisible\.es|invisible-universe\.com/.test(texto), `${archivo} lleva un dominio real`);
    for (const [, host] of texto.matchAll(/https:\/\/((?:engine|coolify)\.[a-z.-]+)/g)) {
      assert.ok(host.endsWith(".example.com"), `${archivo} lleva una dirección que no es de ejemplo`);
    }
  }
});

test("el ejemplo solo lleva datos ficticios", async () => {
  const valores = Object.fromEntries([...(await leer(EJEMPLO)).matchAll(/^([A-Z_]+)=(.*)$/gm)].map(m => [m[1], m[2].trim()]));
  // Solo se informa del nombre: un valor real no debe acabar en el registro de la prueba.
  const ficticio = {
    ENGINE_IMAGE_TAG: v => v === "latest",
    SITE_INDEXABLE: v => v === "false",
    SITE_URL: v => v === "https://engine.example.com",
    COOLIFY_WEBHOOK_URL: v => v === "https://coolify.example.com/api/v1/deploy?uuid=uuid-de-ejemplo&force=false",
    COOLIFY_API_TOKEN: v => v === "token-de-ejemplo"
  };
  for (const [nombre, valor] of Object.entries(valores)) {
    assert.ok(ficticio[nombre]?.(valor), `${nombre} no lleva el valor de ejemplo previsto`);
  }
});
