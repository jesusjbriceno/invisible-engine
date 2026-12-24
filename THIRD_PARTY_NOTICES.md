# Avisos de terceros

`three` y la implementación de referencia de `meshoptimizer` se incluyen en la web construida dentro de `visor/escena3d.js` y del decodificador de `visor/decodificador-meshopt.mjs`; el resto de dependencias de desarrollo no se publica. Todo se instala con `npm ci` y vive en `node_modules/`.

| Paquete | Versión | Licencia | Uso |
|---|---|---|---|
| `three` | 0.188.0 | MIT | Visor 3D: render, cargador GLB y luces de área (incluido en `escena3d.js`) |
| `meshoptimizer` | 1.2.0 | MIT | Codificador en la conversión y decodificador de referencia en JavaScript en el visor |
| `esbuild` | 0.28.2 | MIT | Empaquetado y recorte de `escena3d.js` en la compilación |
| `@gltf-transform/core` | 4.5.1 | MIT | Conversión local |
| `@gltf-transform/extensions` | 4.5.1 | MIT | Desarrollo local |
| `@gltf-transform/functions` | 4.5.1 | MIT | Desarrollo local |
| `property-graph` | 4.1.0 | MIT | Desarrollo local |
| `ktx-parse` | 1.1.0 | MIT | Desarrollo local |
| `ndarray` | 1.1.1 | MIT | Desarrollo local |
| `ndarray-lanczos` | 0.3.0 | MIT | Desarrollo local |
| `ndarray-pixels` | 5.2.0 | MIT | Desarrollo local |
| `ndarray-ops` | 1.2.2 | MIT | Desarrollo local |
| `cwise-compiler` | 1.1.3 | MIT | Desarrollo local |
| `uniq` | 1.0.1 | MIT | Desarrollo local |
| `iota-array` | 1.0.0 | MIT | Desarrollo local |
| `is-buffer` | 1.1.6 | MIT | Desarrollo local |
| `@types/ndarray` | 1.1.0 | MIT | Desarrollo local |
| `sharp` | 0.35.6 | Apache-2.0 | Desarrollo local |
| `@img/colour` | 1.1.0 | MIT | Desarrollo local |
| `@img/sharp-win32-*` | 0.35.6 (opcional) | Apache-2.0 AND LGPL-3.0-or-later | Desarrollo local |
| `@img/sharp-wasm32` | 0.35.6 (opcional) | Apache-2.0 AND LGPL-3.0-or-later AND MIT | Desarrollo local |
| `detect-libc` | 2.1.2 | Apache-2.0 | Desarrollo local |
| `semver` | 7.8.6 | ISC | Desarrollo local |
| `tslib` | 2.9.1 (opcional) | 0BSD | Desarrollo local |
| `@emnapi/runtime` | 1.11.3 (opcional) | MIT | Desarrollo local |

`sharp` y sus binarios opcionales por plataforma se instalan como dependencia transitiva de `@gltf-transform/functions`. Los binarios `@img/sharp-*` de otras plataformas usan Apache-2.0; los de win32 usan Apache-2.0 AND LGPL-3.0-or-later; `@img/sharp-wasm32` usa Apache-2.0 AND LGPL-3.0-or-later AND MIT; y los `@img/sharp-libvips-*` opcionales usan LGPL-3.0-or-later. La conversión no usa las funciones de textura que cargan `sharp`, pero se documenta su licencia por transparencia.

`blender/convertir.py` usa la API de Blender y se distribuye bajo GPL-3.0-or-later, igual que `blender/capturar.py` (véase `blender/LICENSE-GPL-3.0.txt`).
