# Invisible Engine

[English](README.en.md) · [Diseño y laboratorio](docs/laboratorio.md) · [Captura desde Blender](docs/captura-blender.md) · [Despliegue](docs/despliegue.md) · [Contribuir](CONTRIBUTING.md)

Motor web experimental para visitar espacios con fotografías o renders. Cada posición conserva un rumbo. El grafo decide qué pasos están permitidos y el visor confirma el movimiento cuando termina la transición.

## Usar online

Sin instalar nada: [Studio](https://engine.universo-invisible.es/studio/), [sala original](https://engine.universo-invisible.es/) y [galería verde](https://engine.universo-invisible.es/?escenario=escenarios/galeria/escenario.json). Studio procesa las fotos en tu navegador y no las envía a ningún servidor. Además, guarda el borrador automáticamente en el dispositivo cuando el navegador lo permite; si no está disponible, guarda el borrador antes de cerrar la pestaña.

Studio y el visor están en español y en inglés. El botón «EN»/«ES» cambia el idioma al momento y recuerda la elección; la primera vez depende del dominio (`.es` en español, `.com` en inglés) y, en los demás, del navegador. Para enlazar en un idioma concreto, añade `?idioma=en` o `?idioma=es` a la dirección. Los nombres y las cartelas de tus escenarios se muestran como los escribiste; solo se traducen los dos ejemplos.

También puedes instalar Studio como aplicación web (PWA) desde el navegador («Instalar aplicación» en Chrome o Edge, «Añadir a pantalla de inicio» en Safari) y usarla sin conexión después de la primera visita. La aplicación instalada abre Studio y su ámbito cubre también el visor. La instalación y el modo sin conexión solo existen en la web construida con `npm run construir:web`, no en las páginas fuente ni abriendo el HTML como archivo. Las actualizaciones se descargan en segundo plano y no se aplican hasta que cierras todas las pestañas abiertas de la aplicación; al volver a abrirla ya usan la versión nueva.

## Probar en local

Descarga el código de una [versión publicada](https://github.com/jesusjbriceno/invisible-engine/releases) o clona el repositorio. Con Node.js 24 desde la raíz, y sin instalar dependencias, ejecuta `node servir-visor.mjs`. El servidor escucha en `127.0.0.1:8174` por defecto. Para probar desde la red local, ejecuta `VISOR_HOST=0.0.0.0 node servir-visor.mjs` solo en una red de confianza.

- [Sala original](http://localhost:8174/) con cinco posiciones y una cartela interactiva.
- [Galería verde](http://localhost:8174/index.html?escenario=escenarios/galeria/escenario.json) con tres posiciones y dos tramos de distinta longitud.
- [Studio](http://localhost:8174/studio/index.html) para crear o abrir un proyecto y probar el recorrido. También funciona abriendo el HTML directamente.

Usa ↑ y ↓ para caminar, ← y → para girar y Q/E para los laterales. El visor admite gestos táctiles. Prueba ↑ → ↑ ↑. El último avance debe conservar el marcador y el rumbo.

## Preparar una visita

En la pestaña Imágenes de Studio abre el banco de imágenes, selecciona fotos horizontales y asigna cada miniatura a la posición y orientación activas. Studio organiza la edición en las pestañas Posición, Imágenes y Pendientes; la guía de captura está en Imágenes y se abre sola si una foto es vertical o cuadrada. Guarda el borrador JSON con las imágenes incluidas. Además, Studio guarda automáticamente el borrador completo en el dispositivo tras cada cambio, agrupando ediciones seguidas, y lo restaura al volver a abrirlo indicándolo en el estado; ese borrador sigue pendiente de descargar. El formato editable invisible-studio/0.1 admite vistas pendientes. Al abrir un archivo, Studio valida el borrador antes de cargarlo: un archivo dañado muestra una indicación en español y conserva el proyecto activo; si hay cambios sin guardar, pide confirmación antes de reemplazarlos. Guardar y reabrir conserva todos los datos admitidos y los campos adicionales del borrador.

Si eliges un escenario v1 en Studio, el mensaje indica que lo abras en el visor; si abres un borrador de Studio en el visor, te remite a Studio para exportarlo. Pulsa **Exportar escenario** para descargar `escenario.json` con las imágenes incluidas. La exportación valida el resultado final con el mismo motor del visor sobre una copia independiente y conserva los campos admitidos del escenario, incluidas cartelas e intermedias, sin modificar el borrador ni reescribir las referencias relativas originales (por ejemplo, una intermedia bajo `file:///`). Al eliminar una posición se eliminan solo sus cartelas asociadas, de modo que reutilizar su identificador no las reasigna; deshacer restaura la posición, sus caminos y sus cartelas. La pestaña Pendientes lleva a cada orientación sin foto y a las posiciones sin conexión. Studio comprueba la decodificación y el formato horizontal. Cada casilla equivale a un metro y cada camino genera dos salidas. Abre el JSON en el [visor local](http://localhost:8174/?abrir). Para publicarlo, sirve el archivo junto al visor y utiliza `?escenario=escenario.json`.

El visor consume manifiestos v1 con cuatro vistas por posición de forma predeterminada.

Activa **Permitir vistas parciales** en la pestaña Pendientes de Studio para exportar con `vistasParciales: true`. Cada posición necesita una imagen como mínimo y la vista de inicio debe existir. Dos posiciones conectadas necesitan al menos una orientación común. Avanzar, retroceder o dar un paso lateral conserva el rumbo y exige esa foto en destino. Cada giro busca la siguiente vista disponible en el sentido elegido. Con este y oeste se da media vuelta. Con una sola vista el giro queda bloqueado. La prueba de veinte vueltas requiere las cuatro vistas.

 Usa [la galería](visor/escenarios/galeria/escenario.json) como ejemplo. Los ejes son este y norte en metros. Las claves 0, 90, 180 y 270 representan norte, este, sur y oeste. Cada salida requiere un destino explícito. Revisa las oclusiones y todo el trayecto entre cámaras antes de publicar. Las rutas de recursos son relativas al manifiesto.

## Capturar desde Blender

Con Blender 4.2 o superior instalado, `npm run capturar -- ruta/al/escenario.blend` recorre la escena sola (sin IA) y deja el resultado listo para el visor: imágenes y `escenario.json` v1 en `visor/escenarios/local/<título>/`, con la URL para abrirlo impresa al final. Ajusta el punto inicial (`--inicio`), la distancia entre posiciones (`--distancia`), la altura de cámara (`--altura`), el campo de visión (`--fov`), la resolución (`--resolucion`), la zona (`--zona`) y el motor de render (`--motor`). Prueba primero con `--simular` y lee los requisitos y límites en [docs/captura-blender.md](docs/captura-blender.md). Los scripts incluidos en el `.blend` no se ejecutan y el archivo no se modifica.

## Convertir a escena 3D

Con Blender 4.2 o superior instalado, `npm run convertir -- ruta/al/escenario.blend` convierte el `.blend` en una escena 3D de datos: un modelo `escena.glb` comprimido con Meshopt y cuantización y un manifiesto `escenario.json` v2 en `visor/escenarios/local/<título>/`. El origen del modelo queda en el suelo del punto inicial, en metros, y las luces, posiciones y modelo comparten el mismo marco. Ajusta `--inicio`, `--distancia`, `--altura`, `--fov`, `--zona`, `--max-posiciones` y otras opciones; prueba primero con `--simular`. Los materiales procedurales necesitan hornearse y las luces no se ven igual que en Cycles. Lee la guía en [docs/convertir-blender.md](docs/convertir-blender.md) y el formato en [docs/contrato-v2.md](docs/contrato-v2.md). El visor abre escenas v2 con three.js y los mismos controles, plano, táctil, cartelas e idiomas; descarga el código 3D solo al abrir una escena v2. Studio todavía no abre escenas v2; los recorridos con fotos del contrato v1 siguen funcionando igual y no descargan three.js. Los scripts incluidos en el `.blend` no se ejecutan y el archivo no se modifica.

## Desarrollo

El motor en [TypeScript](visor/motor.ts) valida el grafo, resuelve acciones y selecciona vistas. El [controlador](visor/controlador.ts) guarda el estado del recorrido, carga y precarga las vistas sin tocar el DOM; el [visor](visor/visor.ts) pinta y anima ([cómo conectar otra interfaz](docs/controlador-visor.md)). La lógica de Studio se reparte en módulos TypeScript: [proyecto.ts](visor/studio/proyecto.ts) para el proyecto inicial, la validación de borradores, la lectura y la serialización; [edicion.ts](visor/studio/edicion.ts) para las operaciones de edición, el historial y la navegación con las reglas del motor; y [exportar.ts](visor/studio/exportar.ts) para la conversión, la validación final del escenario y la proyección ligera y permisiva que usa la navegación (omite cartelas e intermedias y no las serializa en cada pulsación); [autoguardado.ts](visor/studio/autoguardado.ts) concentra el guardado automático en IndexedDB con temporizadores y bloqueos inyectables. Se distribuyen como scripts clásicos (`proyecto.js`, `exportar.js`, `edicion.js`, `autoguardado.js`) y `visor/studio/motor.js` es un adaptador clásico generado desde el mismo `motor.ts` para funcionar también abriendo el HTML con `file://`. El formato del manifiesto, las unidades, la política de URL, los límites y la compatibilidad están descritos en el [contrato del manifiesto v1](docs/contrato-v1.md). Ejecuta `node visor/compilar.mjs` para regenerar JavaScript y `node --test` para verificar los ejemplos.

## Próximos hitos

1. Permitir ajustar la distancia entre posiciones y exportar recursos externos.
2. Probar recuperación de cargas fallidas y consumo de memoria en móvil.
3. Documentar la integración externa.

## Licencia

© 2026 Jesús Briceño. Proyecto en versión inicial (0.x), bajo [Apache 2.0](LICENSE). Puedes usarlo, modificarlo y distribuirlo, también con fines comerciales. Al redistribuirlo, incluye la licencia, indica los archivos que hayas modificado y conserva los avisos de [NOTICE](NOTICE).

Las fuentes DM Sans y Space Grotesk incluidas en `visor/fuentes/` se distribuyen bajo SIL Open Font License 1.1, con sus licencias y el aviso en [NOTICE](NOTICE).

La excepción es [blender/capturar.py](blender/capturar.py), [blender/convertir.py](blender/convertir.py) y [blender/escena.py](blender/escena.py), que usan la API de Blender y se distribuyen bajo [GPL 3.0 o posterior](blender/LICENSE-GPL-3.0.txt), como [pide Blender](https://www.blender.org/support/faq/). Los avisos de las dependencias locales de conversión están en [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
