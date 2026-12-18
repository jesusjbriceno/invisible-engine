import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("./visor/", import.meta.url));
const types = new Map(Object.entries({
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".svg": "image/svg+xml"
}));

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const file = path.resolve(root, "." + decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname));
    const type = types.get(path.extname(file));
    if (!file.startsWith(root) || !type) throw Error();
    const data = await readFile(file);
    res.writeHead(200, { "Content-Type": type + "; charset=utf-8", "Cache-Control": "no-store" });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end();
  }
}).listen(Number(process.env.VISOR_PORT ?? 8174), "0.0.0.0", () => console.log("Visor HTTP activo en el puerto", process.env.VISOR_PORT ?? 8174));

