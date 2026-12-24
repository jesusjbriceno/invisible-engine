# Registro de cambios

## Sin publicar

- Nuevo comando local `npm run convertir -- archivo.blend`: convierte un `.blend` en una escena 3D de datos con un modelo `escena.glb` comprimido con Meshopt y cuantización y un manifiesto `escenario.json` v2 con posiciones, luces, cámara y ambiente. Reutiliza el sondeo y la detección de posiciones de la captura automática, respeta la escala de unidades de Blender, coloca el origen en el suelo del inicio y no guarda ni modifica el `.blend`. El GLB se exporta a partir de copias en memoria: la escala y el desplazamiento al inicio se aplican como transformación padre en Node antes de comprimir, y las luces se pasan con la misma matriz. El GLB se comprime en Node con `@gltf-transform` (Meshopt `EXT_meshopt_compression`, cuantización `KHR_mesh_quantization` y unión de mallas estáticas por material, sin Draco para no relajar la política de seguridad) y `escenario.json` se escribe al final. El visor decodifica Meshopt con la implementación de referencia en JavaScript, sin WebAssembly ni `'wasm-unsafe-eval'`; en la muestra de `.local/pruebas-glb/` el tamaño baja de 13,1 MB a 3,54 MB (de 4,18 MB a 1,02 MB con gzip) y la decodificación de referencia tarda unos 156 ms. El límite de posiciones para convertir es 2000 (la captura sigue en 200) y no se puede superar. Exporta también las instancias de Geometry Nodes, las instancias clásicas y los objetos de partículas que ve el sondeo, sigue los nodos de luz y de mundo con avisos si hay texturas enlazadas, tiene en cuenta `normalize` en las luces de área y si falla, borra solo los archivos que escribió. Documentado en `docs/contrato-v2.md` y `docs/convertir-blender.md`.
- El visor abre escenas v2 con three.js y permite recorrerlas en directo, paso a paso, con los mismos botones, teclado, gestos táctiles, plano, caminos destacados, cartelas, cambio de idioma y marco 16/9 que los recorridos con fotos. Los giros de 90° son suaves y por el camino más corto, los avances deslizan a altura constante; con `prefers-reduced-motion` se pasa de una posición a otra sin animación. Las escenas v2 admiten `cartelas` opcionales con la forma de v1. La validación v2 se comparte entre el visor y la conversión en una sola copia (`visor/contrato-v2.ts`). Se muestra el progreso de carga y avisos claros en español e inglés si falta WebGL, falla el modelo o la escena no es válida; se gestiona la pérdida del contexto WebGL, se libera la escena al cerrarla o sustituirla, se dibuja bajo demanda y se limita la proporción de píxeles. Las luces aplican AgX, exposición `2^exposicion`, sol con sombras, luces de área con RectAreaLight (las más cercanas al visitante, hasta ocho, con fundido), punto, foco y ambiente derivado del fondo. three.js se empaqueta recortado y autoalojado en `visor/escena3d.js`; se descarga solo al abrir una escena v2 y el service worker lo guarda la primera vez que se pide, no al instalarse. Studio todavía no abre escenas v2; el contrato v1 sigue igual. Documentado en `docs/contrato-v2.md` y el README.

## 0.5.1 - 2026-12-23

- Los dos escenarios de ejemplo se ven enteros en inglés: título, lugares y cartela. Los escenarios propios se siguen mostrando como se escribieron.
- En Studio, el botón de idioma pasa a la derecha, separado de las acciones del proyecto. A su lado, «Ir al visor» lleva de vuelta al visor. En móvil, los dos cierran el menú Proyecto, tras una línea. En pantallas intermedias, los botones ya no se parten en varias filas ni la pestaña Pendientes toca el borde.

## 0.5.0 - 2026-12-23

- La portada del visor lleva a Studio con el botón «Crear con Studio». No aparece al abrir un escenario compartido con `?escenario=`.
- En la primera visita, un dominio `.es` se abre en español y uno `.com`, en inglés. En los demás sigue decidiendo el navegador. La última elección y `?idioma=` mandan sobre el dominio.
- GitHub Pages puede redirigir a la dirección nueva con la variable `PAGES_REDIRECT_URL`, conservando los parámetros. Quien tuviera la web instalada la deja de ver al cerrar sus pestañas.

## 0.4.0 - 2026-12-23

- Studio y el visor adoptan la identidad visual de Universo Invisible (dirección C, «Mesa de trabajo»): paleta amarilla, azul tinta y celeste y blanca; fuentes DM Sans y Space Grotesk autoalojadas con sus licencias, precargadas sin conexión y servidas con su tipo MIME; icono Umbral en tinta; y manifiesto con colores coherentes. La política de seguridad incluye `font-src 'self'`.
- Studio organiza la edición en pestañas accesibles Posición, Imágenes y Pendientes. El banco de imágenes y la guía de captura pasan a Imágenes; las vistas parciales y la lista de pendientes, a Pendientes. El aviso de foto vertical o cuadrada abre la guía en su pestaña y en móvil las acciones del proyecto se agrupan en el menú Proyecto. Se corrige el espacio visible entre el título y el banco de imágenes, entre la ayuda y el encabezado de pendientes y entre este y sus botones.
- El visor aplica la misma identidad visual, con el minimapa fuera de la foto en móvil y la escena 16/9 intacta para no desplazar las cartelas. Los diálogos, estados vacíos, avisos y errores se estilan con el mismo sistema, con contraste AA, foco visible, objetivos de 44 px y respeto a prefers-reduced-motion sin alterar la transición de giro.
- Studio y el visor se pueden desplegar como imagen de nginx sin root, con `/healthz`, cabeceras de seguridad e indexación desactivada por defecto. GitHub Actions la prueba, la analiza con Trivy, la publica en GHCR desde `main` y avisa a Coolify. La guía está en `docs/despliegue.md`.
- Studio y el visor están en español y en inglés. El botón «EN»/«ES» cambia el idioma al momento, sin perder el trabajo, y recuerda la elección. La primera vez se usa el idioma del navegador, y `?idioma=en` o `?idioma=es` lo fijan en un enlace. Los nombres, las cartelas y el formato de los archivos no cambian.

## 0.3.0 - 2026-12-23

- Studio guarda automáticamente el borrador, con sus fotos, en el dispositivo y lo recupera al volver a abrirlo. Con varias pestañas abiertas solo guarda la primera. Si el navegador no permite guardar o coordinar las pestañas (por ejemplo, por HTTP en la red local), Studio avisa y sigue funcionando. Si el borrador guardado está dañado, conserva una copia. Conviene descargar el proyecto como copia: el navegador puede borrar sus datos.
- La web publicada se puede instalar como aplicación (PWA) y usar sin conexión: Studio, la sala y la galería quedan guardados tras la primera visita. Las actualizaciones se aplican solo al cerrar todas las pestañas de la aplicación y respetan las cachés de otros proyectos del mismo origen. El service worker no guarda fotos ni borradores, que siguen en IndexedDB. Las páginas fuente de `visor/`, `servir-visor.mjs` y `file://` siguen sin service worker.

## 0.2.0 - 2026-12-22

- Studio y el visor se publican en GitHub Pages desde `main`. `npm run construir:web` prepara la web en `_site/`, con la política de seguridad dentro de cada página.
- Studio y el visor se ofrecerán online y como aplicación web instalable (PWA), sin instalador. Se retira la prueba de aplicación de escritorio (`escritorio/` y su flujo de CI), que sigue disponible en la versión 0.1.0. El motivo está en `docs/viabilidad-escritorio.md`.

## 0.1.0 - 2026-12-22

Primera versión publicada: visor, Studio y captura desde Blender, como código fuente. Requiere Node.js 24; no incluye la aplicación de escritorio. En las versiones 0.x puede haber cambios incompatibles, que se indicarán en este registro.

- Con varias versiones de Blender instaladas, la captura elige la más reciente comparando todos los números de la versión (5.10 antes que 5.9). Antes solo comparaba el primero y podía elegir una anterior.

- Licencia Apache 2.0 para el proyecto, con `NOTICE`. `blender/capturar.py` usa la API de Blender y se distribuye bajo GPL 3.0 o posterior. Los textos de ambas licencias se incluyen en la aplicación de escritorio.

- Prueba de viabilidad de la aplicación de escritorio en `escritorio/`, con Tauri: una ventana de Windows abre el visor y Studio sin modificarlos y lanza la captura simulada de un `.blend`. Un flujo de CI la compila, mide el instalador y el arranque y comprueba la ventana y la captura con Blender. Todavía no se distribuye, porque falta firmarla. Medidas y recomendación en `docs/viabilidad-escritorio.md`.

- Controlador del visor sin DOM en `visor/controlador.ts`: posición, acciones, carga, reintento y precarga quedan separados de la interfaz, que solo pinta y anima. Sin cambios visuales. Documentado en `docs/controlador-visor.md`.

- El visor conserva en memoria como máximo las 32 últimas vistas usadas (`visor/cache.ts`), suficientes para un giro completo con intermedias y posiciones vecinas. Antes la caché crecía con cada posición visitada.

- Pruebas del visor en Chromium con `npm run test:navegador` y en la CI: teclado, botones, gestos táctiles, cartelas, giros intermedios, fallos de carga con reintento, rechazo de manifiestos de otro origen (también tras una redirección) y arranque de Studio por HTTP y `file://`. `playwright-core` es una dependencia de desarrollo; `npm run check` no necesita navegador.

- `servir-visor.mjs` sirve también imágenes JPEG, PNG y WebP, de modo que los escenarios con imágenes externas funcionan en local.

- Captura automática desde Blender: `npm run capturar -- archivo.blend` recorre la escena en anchura por una cuadrícula cardinal sondeando la geometría con un BVHTree del depsgraph evaluado (posiciones a la altura del suelo inicial ±5 cm, trayectos libres para un cuerpo de radio a varias alturas, sin depender de las normales) y genera imágenes JPEG y un manifiesto v1 aceptado por `preparar`, con metros relativos al inicio y el norte hacia +Y. Opciones: `--inicio`, `--zona`, `--rumbo`, `--distancia`, `--altura`, `--radio`, `--fov`, `--resolucion`, `--intermedias`, `--motor`, `--max-posiciones`, `--titulo`, `--salida`, `--simular`, `--blender`. Seguridad: no guarda ni modifica el `.blend`, desactiva sus scripts (verificado con texto registrado y driver de Python), silencia los nodos File Output del compositor en ambas API (4.x y 5.x, grupos anidados incluidos) y lanza Blender sin shell con parámetros en JSON. La salida por defecto bajo `visor/escenarios/local/` está ignorada por Git. Documentado en `docs/captura-blender.md`.

- Studio separa la edición, el historial y la navegación en `visor/studio/edicion.ts` (script clásico `edicion.js`) y la exportación en `visor/studio/exportar.ts` (`exportar.js`). La navegación reutiliza `resolver` del motor mediante un adaptador clásico generado desde `visor/motor.ts` para `file://`. La exportación valida el escenario final con el motor canónico sobre una copia separada y devuelve otra copia independiente con las referencias originales, de modo que las intermedias relativas bajo `file:///` no se convierten en rutas locales absolutas en la descarga. Conserva cartelas e intermedias cuando están presentes y no modifica el borrador. Eliminar una posición quita solo sus cartelas asociadas en la misma operación deshacible, evitando reasignarlas al reutilizar el identificador. La navegación usa una proyección ligera y permisiva que omite cartelas e intermedias y no las serializa en cada pulsación. Se conservan las vistas parciales, los borradores incompletos y `revisarEscenario`.

- Studio separa la lógica de proyecto en `visor/studio/proyecto.ts` (script clásico `visor/studio/proyecto.js`): proyecto inicial, validación de borradores incompletos, lectura y serialización conservan todos los datos admitidos y los campos adicionales. Abrir un escenario v1 o un archivo mal formado muestra una indicación en español sin reemplazar el proyecto activo, y reemplazar un borrador con cambios sin guardar mantiene la confirmación.

- Contrato del manifiesto v1 documentado y reforzado: validación en español sin excepciones nativas y con mensajes específicos por campo, identificadores reservados, política de URL con orígenes ampliables (`opciones.origenes` en código), límites exportados, carga del visor restringida al mismo origen y ejemplos versionados con pruebas tabulares. Los manifiestos v1 que antes se aceptaban ahora se rechazan si usan URLs de otros orígenes o `data:` que no sean de imagen, o si tienen `titulo`, `nombre` o títulos de cartela en blanco.

- Servidor del visor enlazado a 127.0.0.1 por defecto (VISOR_HOST opcional), contención de symlinks con realpath y cabeceras de seguridad (nosniff, Referrer-Policy, X-Frame-Options, COOP, Permissions-Policy y CSP). La CSP solo admite manifiestos e imágenes del mismo origen o incrustados (`data:`, `blob:`).

- Vistas parciales opcionales en Studio y visor, con giros entre fotos disponibles y validación del rumbo compartido.

- Exportación de Studio a v1, diagnóstico de vistas y apertura local desde el visor.

- Visor estático compartido, dos escenarios, control táctil y minimapa.
- Studio con edición de conexiones, revisión de capturas y selección múltiple de imágenes.
- Pruebas del grafo y verificación de los módulos distribuidos.
