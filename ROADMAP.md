# Invisible Engine

Revisión del 22 de diciembre de 2026. Los números identifican áreas de trabajo que pueden avanzar en paralelo. La [memoria del laboratorio](docs/laboratorio.md) recoge las decisiones originales. El [README](README.md) explica cómo ejecutar el visor.

| Área | Estado y evidencia | Próximo resultado verificable |
| --- | --- | --- |
| 00 · Origen y concepción | Documentado en la memoria. Recorrer fotografías o renders desde posiciones conocidas. | Conservar la motivación al revisar el diseño. |
| 01 · Visión y definición del producto | Definida la visita web ligera con teclado, ratón y táctil. | Acordar límites de descarga, memoria y latencia para móvil. |
| 02 · Laboratorio y PoC | Dos escenarios en [visor/escenarios](visor/escenarios) comparten reproductor. | Repetir avance, giro, bloqueo y retorno en ambos escenarios y registrar resultados. |
| 03 · Arquitectura del motor | [Motor](visor/motor.ts) para validar y resolver acciones, [controlador](visor/controlador.ts) sin DOM para estado, carga y errores, y [visor](visor/visor.ts) para entrada, animación y minimapa. El ciclo de una acción está en [su documentación](docs/controlador-visor.md). | Decidir qué parte del controlador forma el SDK público. |
| 04 · Modelo espacial | Grafo dirigido, coordenadas en metros, rumbo cardinal y salidas explícitas. Vistas parciales integradas en la [PR 2](https://github.com/jesusjbriceno/invisible-engine/pull/2). | Especificar el manifiesto v1 con ejemplos válidos e inválidos y pruebas de compatibilidad. Decidir por separado altura e inclinación. |
| 05 · Renderizado y transiciones | Precarga, caché limitada, animación y vistas intermedias en el visor. Las [pruebas de navegador](tests/navegador) comprueban que un fallo conserva posición, rumbo y minimapa y permite reintentar. | Medir giros y pasos en móvil. |
| 06 · Desarrollo del motor | TypeScript con JavaScript generado, [pruebas](tests) y [CI](.github/workflows/ci.yml). SDK pendiente. | Probar una API mínima desde una página externa que cargue un escenario, envíe acciones y lea la pose. |
| 07 · Generación de recursos | Fotos horizontales y [preparación de pilotos](scripts/preparar-pilotos.mjs). | Documentar captura, ángulos muertos y oclusiones. Generar un recorrido a partir de un archivo de Blender, sin IA, y comprobarlo en el visor. Detalle en [Captura desde Blender](#captura-desde-blender). |
| 08 · Invisible Engine Studio | [Editor](visor/studio/index.html), borradores, diagnóstico y [exportación v1](visor/studio/exportar.js) con imágenes incluidas. | Permitir ajustar distancias. Ofrecer dos [modalidades de exportación](#modalidades-de-exportación): portable y producción. Recorrer escenas de Blender y elegir capturas. |
| 09 · Integraciones y publicación | README bilingüe, contribución y registro de cambios. [Licencia](README.md#licencia) Apache 2.0. Primera versión, [0.1.0](CHANGELOG.md), solo como código fuente. | Distribuir una [aplicación de escritorio](#aplicación-de-escritorio) con instalador. Validar un consumidor independiente, completar seguridad y conducta. |

## Orden recomendado

1. Verificar la navegación con los dos escenarios completos y un ejemplo parcial. Mantener el requisito de cuatro vistas por defecto. Con vistas parciales, bloquear pasos sin foto de destino para el rumbo actual.
2. Fijar el contrato v1 y probar la recuperación ante fallos antes de exponer el SDK. Distinguir el borrador editable de Studio del escenario que consume el visor.
3. Validar la integración en un centro educativo y la navegación libre por cruces en un entorno urbano como pilotos independientes. Mantener sus recursos privados fuera del repositorio.

Las próximas entregas, cada una con su propia PR a `develop`:

1. Captura automática desde Blender por línea de comandos. Hecha.
2. Controlador del visor sin DOM, caché de imágenes limitada y pruebas de navegador. Hecha.
3. [Aplicación de escritorio](#aplicación-de-escritorio): prueba de viabilidad hecha. La aplicación con instalador espera a resolver la firma.
4. Recorrido manual de escenas de Blender en Studio, sobre la aplicación de escritorio o, si se descarta, sobre el servidor actual.

La exportación de producción se entregará por separado, todavía sin orden fijado.

## Modalidades de exportación

- **Portable**, disponible: un único JSON con las imágenes incluidas en Base64. Es fácil de compartir, pero ocupa más y se descarga entero.
- **Producción**, pendiente: un JSON ligero con rutas a imágenes externas, que el visor carga según se necesitan.

## Captura desde Blender

Un navegador no puede leer archivos `.blend`, por lo que Blender debe estar instalado en el equipo y se ejecuta sin interfaz. La detección de posiciones usa solo la geometría de la escena, sin IA.

1. **Captura automática.** Un comando recibe el `.blend`, el punto inicial, la distancia entre posiciones, la altura de cámara, el campo de visión y la resolución. Detecta las posiciones transitables y sus conexiones, y genera las imágenes y un manifiesto v1 con rutas externas.
2. **Recorrido manual en Studio.** Avanzar y girar con una vista rápida, elegir qué capturar y lanzar la captura final. Requiere la aplicación de escritorio o, si se descarta, el servidor local.
3. **Ayuda opcional con IA**, sin fecha. Una API compatible con OpenAI podría proponer nombres, cartelas o rutas. No será necesaria para capturar.

Límites iniciales: una sola planta, movimientos en los cuatro rumbos cardinales, sin escaleras ni rampas, y scripts incluidos en el `.blend` desactivados.

## Aplicación de escritorio

Hoy hacen falta Node y la línea de comandos para usar Studio con el servidor local y para capturar desde Blender. Una aplicación instalable evita ambas cosas. Cada parte usa el lenguaje que le conviene:

| Parte | Lenguaje | Motivo |
| --- | --- | --- |
| Aplicación e instalador | Rust, con [Tauri](https://tauri.app/) como primera opción | Sirve los archivos locales, localiza y lanza Blender y se distribuye sin Node. |
| Visor y Studio | TypeScript | Se ejecutan en el navegador. El visor debe poder publicarse en cualquier web y Studio seguir abriéndose como archivo local. |
| Captura | Python | Es el lenguaje de scripts de Blender. |

1. **Prueba de viabilidad.** Una ventana que abra Studio y el visor sin modificarlos, y que lance una captura simulada de un `.blend` con Blender instalado. Hecha: funciona en la CI con un instalador de 1,6 MB, pero Windows puede bloquearla sin firma. Medidas y recomendación en [su documento](docs/viabilidad-escritorio.md).
2. **Aplicación con instalador.** Requiere elegir la forma de firmar. Empezar por Windows. Conservar las protecciones actuales: acceso solo a las carpetas necesarias, sin shell y con los scripts del `.blend` desactivados.

Por decidir: firma del instalador, actualizaciones y cuándo cubrir macOS y Linux. Blender no se incluye: debe estar instalado. El servidor y el comando actuales se mantienen para desarrollo.

## Coordinación entre desarrollo y pruebas visuales

Gentleman Shell puede trabajar en contratos, lógica, Studio, pruebas y distribución. Para revisar aquí una transición, indicar rama y commit, escenario, nodo y rumbo iniciales, secuencia de acciones, dispositivo y resultado esperado. Adjuntar capturas o un ejemplo mínimo con permiso de uso. Devolver al repositorio la decisión visual y un caso reproducible.

Con Node 24, ejecutar `node visor/compilar.mjs`, revisar `git diff -- visor/motor.js visor/visor.js` y ejecutar `node --test`. El compilador elimina tipos sin comprobarlos. Para la prueba visual, ejecutar `node servir-visor.mjs` en una red de confianza y abrir [visor](http://localhost:8174/) o [Studio](http://localhost:8174/studio/index.html). El servidor escucha en `127.0.0.1` por defecto; para probar desde la red local en una red de confianza, ejecutar `VISOR_HOST=0.0.0.0 node servir-visor.mjs`.
