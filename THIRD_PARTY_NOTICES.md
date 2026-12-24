# Avisos de terceros para herramientas locales

Las dependencias de desarrollo que usa la conversión a escena 3D no se incluyen en la web construida ni en el visor. Se instalan con `npm ci` y viven en `node_modules/`.

| Paquete | Versión | Licencia |
|---|---|---|
| `@gltf-transform/core` | 4.5.1 | MIT |
| `@gltf-transform/extensions` | 4.5.1 | MIT |
| `@gltf-transform/functions` | 4.5.1 | MIT |
| `property-graph` | 4.1.0 | MIT |
| `ktx-parse` | 1.1.0 | MIT |
| `ndarray` | 1.1.1 | MIT |
| `ndarray-lanczos` | 0.3.0 | MIT |
| `ndarray-pixels` | 5.2.0 | MIT |
| `ndarray-ops` | 1.2.2 | MIT |
| `cwise-compiler` | 1.1.3 | MIT |
| `uniq` | 1.0.1 | MIT |
| `iota-array` | 1.0.0 | MIT |
| `is-buffer` | 1.1.6 | MIT |
| `@types/ndarray` | 1.1.0 | MIT |
| `sharp` | 0.35.6 | Apache-2.0 |
| `@img/colour` | 1.1.0 | MIT |
| `@img/sharp-win32-*` | 0.35.6 (opcional) | Apache-2.0 AND LGPL-3.0-or-later |
| `@img/sharp-wasm32` | 0.35.6 (opcional) | Apache-2.0 AND LGPL-3.0-or-later AND MIT |
| `detect-libc` | 2.1.2 | Apache-2.0 |
| `semver` | 7.8.6 | ISC |
| `tslib` | 2.9.1 (opcional) | 0BSD |
| `@emnapi/runtime` | 1.11.3 (opcional) | MIT |

`sharp` y sus binarios opcionales por plataforma se instalan como dependencia transitiva de `@gltf-transform/functions`. Los binarios `@img/sharp-*` de otras plataformas usan Apache-2.0; los de win32 usan Apache-2.0 AND LGPL-3.0-or-later; `@img/sharp-wasm32` usa Apache-2.0 AND LGPL-3.0-or-later AND MIT; y los `@img/sharp-libvips-*` opcionales usan LGPL-3.0-or-later. La conversión no usa las funciones de textura que cargan `sharp`, pero se documenta su licencia por transparencia.

`blender/convertir.py` usa la API de Blender y se distribuye bajo GPL-3.0-or-later, igual que `blender/capturar.py` (véase `blender/LICENSE-GPL-3.0.txt`).
