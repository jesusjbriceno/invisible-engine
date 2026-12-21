import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { preparar } from '../../visor/motor.js';

const local = name => new URL(name, import.meta.url);
const read = name => readFileSync(local(name), 'utf8');
const data = (mime, bytes) => 'data:' + mime + ';base64,' + Buffer.from(bytes).toString('base64');
const source = process.argv[2] ? pathToFileURL(process.argv[2]) : local('escenario.json');
const manifest = JSON.parse(readFileSync(source, 'utf8'));
const missing = [];
for (const node of Object.values(manifest.nodos)) {
  for (const [heading, file] of Object.entries(node.vistas)) {
    try {
      node.vistas[heading] = data('image/jpeg', readFileSync(new URL(file, source)));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      missing.push(file);
    }
  }
}
preparar(manifest, source.href);
if (missing.length) {
  console.error('Faltan estas fotos:\n' + missing.join('\n'));
  process.exit(1);
}

const engine = data('text/javascript', read('../../visor/motor.js'));
const viewer = read('../../visor/visor.js')
  .replace('"./motor.js"', () => JSON.stringify(engine))
  .replace(/  const ruta = [\s\S]*?preparar\(await response\.json\(\), response\.url\);/, 
    '  const escenario = preparar(JSON.parse(document.getElementById("escenario").textContent), document.baseURI);');
const payload = JSON.stringify(manifest, null, 2).replaceAll('<', '\\u003c');
const scripts = '<script id="escenario" type="application/json">' + payload +
  '</script>\n<script type="module">' + viewer + '</script>';
const html = read('../../visor/index.html')
  .replace('<link rel="stylesheet" href="visor.css">', () => '<style>' + read('../../visor/visor.css') + '</style>')
  .replace('<script type="module" src="visor.js"></script>', () => scripts);
writeFileSync(new URL(process.argv[3] ?? 'recorrido-fotografico.html', source), html);