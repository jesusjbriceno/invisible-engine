import http from "node:http";
import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT_POR_DEFECTO = fileURLToPath(new URL("./visor/", import.meta.url));
export const HOST_POR_DEFECTO = "127.0.0.1";
export const PUERTO_POR_DEFECTO = 8174;

const BINARIOS = new Set(["image/jpeg", "image/png", "image/webp", "font/woff2", "model/gltf-binary"]);
const types = new Map(Object.entries({
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".svg": "image/svg+xml",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
  ".woff2": "font/woff2", ".glb": "model/gltf-binary"
}));

function construirCsp(hashesScript = []) {
  const scriptSrc = ["'self'", ...hashesScript].join(" ");
  return `default-src 'none'; script-src ${scriptSrc}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`;
}

function cabecerasSeguridad(csp) {
  return {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Content-Security-Policy": csp
  };
}

function hashesScriptsInline(html) {
  const hashes = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  // El navegador normaliza CRLF y CR a LF antes de calcular el hash.
  for (const match of html.replace(/\r\n?/g, "\n").matchAll(re)) {
    if (/\bsrc\s*=/i.test(match[1]) || !match[2]) continue;
    const digest = createHash("sha256").update(match[2], "utf8").digest("base64");
    hashes.push(`'sha256-${digest}'`);
  }
  return hashes;
}

// Los scripts inline (Studio) se autorizan por hash del contenido.
export function cspDeHtml(html) {
  return construirCsp(hashesScriptsInline(html));
}

export function resolverConfiguracion({ root = ROOT_POR_DEFECTO, host, port, env = process.env } = {}) {
  return {
    root: path.resolve(root),
    host: host ?? (env.VISOR_HOST || HOST_POR_DEFECTO),
    port: port ?? Number(env.VISOR_PORT ?? PUERTO_POR_DEFECTO)
  };
}

export function crearServidor({ root, host, port, env = process.env } = {}) {
  const config = resolverConfiguracion({ root, host, port, env });
  const rootReal = realpathSync(config.root);
  const prefijoRoot = rootReal.endsWith(path.sep) ? rootReal : rootReal + path.sep;
  const cspDefecto = construirCsp();

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      const ruta = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
      const file = path.resolve(rootReal, "." + ruta);
      const real = await realpath(file);
      if (!real.startsWith(prefijoRoot)) throw Error();
      const type = types.get(path.extname(real));
      if (!type) throw Error();
      const info = await stat(real);
      if (!info.isFile()) throw Error();
      const data = await readFile(real);
      const csp = type === "text/html" ? cspDeHtml(data.toString("utf8")) : cspDefecto;
      res.writeHead(200, {
        "Content-Type": BINARIOS.has(type) ? type : type + "; charset=utf-8",
        "Cache-Control": "no-store",
        ...cabecerasSeguridad(csp)
      });
      res.end(data);
    } catch {
      if (!res.headersSent) {
        res.writeHead(404, {
          "Cache-Control": "no-store",
          ...cabecerasSeguridad(cspDefecto)
        });
      }
      res.end();
    }
  });
  server.host = config.host;
  server.port = config.port;
  return server;
}

function esModuloPrincipal() {
  if (typeof import.meta.main === "boolean") return import.meta.main;
  return Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
}

if (esModuloPrincipal()) {
  const config = resolverConfiguracion();
  const server = crearServidor(config);
  server.listen(config.port, config.host, () => {
    const { address, port } = server.address();
    console.log("Visor HTTP activo en el puerto", port);
    console.log("Dirección de escucha:", address);
  });
}
