import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAICES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const leer = archivo => readFile(path.join(RAICES, archivo), "utf8");

const CABECERAS = [
  'add_header X-Content-Type-Options "nosniff" always;',
  'add_header Referrer-Policy "no-referrer" always;',
  'add_header X-Frame-Options "DENY" always;',
  'add_header Cross-Origin-Opener-Policy "same-origin" always;',
  'add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;',
  'add_header Content-Security-Policy "frame-ancestors \'none\'" always;',
  "add_header X-Robots-Tag $x_robots_tag always;",
  "add_header Cache-Control $cache_control always;"
];

test("Dockerfile: dos etapas con digests fijados, build npm ci y nginx sin root en 8080", async () => {
  const dockerfile = await leer("Dockerfile");
  const etapas = dockerfile.match(/^FROM .*$/gm) ?? [];
  assert.equal(etapas.length, 2);
  assert.match(etapas[0], /^FROM node:24-alpine@sha256:[0-9a-f]{64} AS build$/);
  assert.match(etapas[1], /^FROM nginxinc\/nginx-unprivileged:1\.30\.\d+-alpine@sha256:[0-9a-f]{64}$/);
  assert.match(dockerfile, /RUN npm ci\n/);
  assert.match(dockerfile, /RUN node scripts\/construir-web\.mjs\n/);
  assert.match(dockerfile, /COPY --from=build \/app\/_site\/ \/usr\/share\/nginx\/html\//);
  assert.match(dockerfile, /COPY deploy\/nginx\/default\.conf\.template \/etc\/nginx\/templates\/default\.conf\.template/);
  assert.match(dockerfile, /^EXPOSE 8080$/m);
  assert.match(dockerfile, /^ENV SITE_INDEXABLE=false$/m);
  assert.match(dockerfile, /^ENV NGINX_ENVSUBST_FILTER=\^SITE_$/m);
  assert.match(dockerfile, /^ARG SOURCE_KEY=local$/m);
  assert.match(dockerfile, /^ENV SITE_SOURCE_KEY=\$SOURCE_KEY$/m);
  assert.match(dockerfile, /LABEL dev\.invisible-universe\.source-key=\$SOURCE_KEY/);
  // Root solo para actualizar paquetes; la imagen termina sin privilegios.
  assert.deepEqual(dockerfile.match(/^USER .*$/gm), ["USER 0", "USER 101"]);
  assert.doesNotMatch(dockerfile, /universo-invisible\.es|invisible-universe\.com/);
});

test(".dockerignore excluye repositorio, dependencias, salida, material local, secretos y escenarios locales", async () => {
  const lineas = new Set((await leer(".dockerignore")).split("\n").map(linea => linea.trim())
    .filter(linea => linea && !linea.startsWith("#")));
  for (const patron of [
    ".git", "node_modules", "**/node_modules", ".local", "_site", "odd", "design", "laboratorio",
    ".env", ".env.*", "**/.env", "**/.env.*", "visor/escenarios/local", "**/escenarios/local"
  ]) {
    assert.ok(lineas.has(patron), `falta ${patron}`);
  }
});

test("nginx: /healthz responde ok <clave> de la imagen sin pasar por el registro de acceso", async () => {
  const conf = await leer("deploy/nginx/default.conf.template");
  assert.match(conf, /location = \/healthz \{\n\s+access_log off;\n\s+default_type text\/plain;\n\s+return 200 "ok \$\{SITE_SOURCE_KEY\}\\n";\n\s+\}/);
  assert.match(conf, /"200 \/healthz" "no-store";/);
});

test("nginx: cabeceras de seguridad en todas las respuestas y CSP solo frame-ancestors", async () => {
  const conf = await leer("deploy/nginx/default.conf.template");
  for (const cabecera of CABECERAS) {
    assert.ok(conf.includes("\n" + cabecera) || conf.startsWith(cabecera), `falta ${cabecera}`);
  }
  const lineas = conf.split("\n");
  const cabeceras = lineas.filter(linea => /^\s*add_header\b/.test(linea));
  assert.equal(cabeceras.length, CABECERAS.length, "ninguna location añade add_header que descarte las heredadas");
  const primeraCabecera = lineas.findIndex(linea => /^\s*add_header\b/.test(linea));
  const primerServidor = lineas.findIndex(linea => /^server \{/.test(linea));
  assert.ok(primeraCabecera < primerServidor, "las cabeceras van en contexto http/server superior");
  assert.equal(lineas.filter(linea => /add_header\s+Content-Security-Policy\b/i.test(linea)).length, 1);
  assert.match(conf, /map "\$\{SITE_INDEXABLE\}" \$x_robots_tag \{\n\s+"~\^true\$" "";\n\s+default "noindex, nofollow";\n\}/);
});

test("nginx: caché, MIME, redirección relativa de Studio, 404 de ocultos, gzip y sin dominio fijo", async () => {
  const conf = await leer("deploy/nginx/default.conf.template");
  // Sin huella en los nombres, solo imágenes y fuentes se guardan sin revalidar.
  const mapa = conf.match(/map "\$status \$uri" \$cache_control \{\n([\s\S]*?)\n\}/)[1];
  const reglas = mapa.trim().split("\n").map(linea => linea.trim().replace(/\s+/g, " "));
  assert.deepEqual(reglas, [
    '"200 /healthz" "no-store";',
    '"~*^(?:200|206|304) .*\\.(?:svg|png|jpe?g|webp|avif|ico|woff2?)$" "public, max-age=3600";',
    'default "no-cache";'
  ]);
  assert.doesNotMatch(conf, /immutable|31536000/);
  assert.match(conf, /application\/manifest\+json\s+webmanifest;/);
  assert.match(conf, /font\/woff2\s+woff2;/);
  assert.match(conf, /text\/javascript\s+js;/);
  assert.match(conf, /location = \/studio \{\n\s+return 301 \/studio\/\$is_args\$args;\n\s+\}/);
  assert.match(conf, /absolute_redirect off;/);
  assert.match(conf, /location ~ \/\\\. \{\n\s+return 404;\n\s+\}/);
  assert.match(conf, /server_tokens off;/);
  assert.match(conf, /gzip on;/);
  assert.match(conf, /gzip_types[^;]*application\/manifest\+json[^;]*image\/svg\+xml[^;]*model\/gltf-binary;/);
  assert.match(conf, /model\/gltf-binary\s+glb;/);
  assert.doesNotMatch(conf, /universo-invisible\.es|invisible-universe\.com/);
  for (const nombre of conf.matchAll(/^\s*server_name\s+([^;]+);/gm)) {
    assert.equal(nombre[1], "_");
  }
});

test("package.json añade la prueba de humo como probar:imagen", async () => {
  const paquete = JSON.parse(await leer("package.json"));
  assert.equal(paquete.scripts["probar:imagen"], "node scripts/probar-imagen.mjs");
  const script = await leer("scripts/probar-imagen.mjs");
  assert.match(script, /^#!\/usr\/bin\/env node\n/);
});

test("probar-imagen falla con explicación si no hay Docker", async t => {
  const vacio = await mkdtemp(path.join(os.tmpdir(), "sin-docker-"));
  t.after(() => rm(vacio, { recursive: true, force: true }));
  const resultado = await new Promise(resolve => {
    execFile(process.execPath, [path.join(RAICES, "scripts", "probar-imagen.mjs"), "invisible-engine:prueba"], {
      cwd: RAICES,
      env: { ...process.env, PATH: vacio }
    }, (error, stdout, stderr) => resolve({ code: error?.code ?? 0, stdout, stderr }));
  });
  assert.notEqual(resultado.code, 0);
  assert.match(resultado.stderr + resultado.stdout, /Docker/i);
});
