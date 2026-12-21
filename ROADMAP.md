# Invisible Engine

Revisión del 21 de diciembre de 2026. Los números identifican áreas de trabajo que pueden avanzar en paralelo. La [memoria del laboratorio](docs/laboratorio.md) recoge las decisiones originales. El [README](README.md) explica cómo ejecutar el visor.

| Área | Estado y evidencia | Próximo resultado verificable |
| --- | --- | --- |
| 00 · Origen y concepción | Documentado en la memoria. Recorrer fotografías o renders desde posiciones conocidas. | Conservar la motivación al revisar el diseño. |
| 01 · Visión y definición del producto | Definida la visita web ligera con teclado, ratón y táctil. | Acordar límites de descarga, memoria y latencia para móvil. |
| 02 · Laboratorio y PoC | Dos escenarios en [visor/escenarios](visor/escenarios) comparten reproductor. | Repetir avance, giro, bloqueo y retorno en ambos escenarios y registrar resultados. |
| 03 · Arquitectura del motor | [Motor](visor/motor.ts) para validar y resolver acciones, [visor](visor/visor.ts) para entrada, recursos, animación y minimapa. | Documentar el ciclo de una acción y cómo se recupera ante una imagen fallida. |
| 04 · Modelo espacial | Grafo dirigido, coordenadas en metros, rumbo cardinal y salidas explícitas. Vistas parciales integradas en la [PR 2](https://github.com/jesusjbriceno/invisible-engine/pull/2). | Especificar el manifiesto v1 con ejemplos válidos e inválidos y pruebas de compatibilidad. Decidir por separado altura e inclinación. |
| 05 · Renderizado y transiciones | Precarga, animación y vistas intermedias en el visor. | Medir giros y pasos en móvil. Comprobar que un fallo conserva posición, rumbo y minimapa y permite reintentar. |
| 06 · Desarrollo del motor | TypeScript con JavaScript generado, [pruebas](tests) y [CI](.github/workflows/ci.yml). SDK pendiente. | Probar una API mínima desde una página externa que cargue un escenario, envíe acciones y lea la pose. |
| 07 · Generación de recursos | Fotos horizontales y [preparación de pilotos](scripts/preparar-pilotos.mjs). | Documentar captura, ángulos muertos y oclusiones. Generar con Blender un conjunto reproducible y comprobarlo en el visor. |
| 08 · Invisible Engine Studio | [Editor](visor/studio/index.html), borradores, diagnóstico y [exportación v1](visor/studio/exportar.js) con imágenes incluidas. | Permitir ajustar distancias y exportar recursos externos. Verificar el recorrido tras guardar y reabrir. |
| 09 · Integraciones y publicación | README bilingüe, contribución y registro de cambios. Licencia pendiente. | Validar un consumidor independiente, acordar licencia, completar seguridad y conducta y preparar la primera release SemVer. |

## Orden recomendado

1. Verificar la navegación con los dos escenarios completos y un ejemplo parcial. Mantener el requisito de cuatro vistas por defecto. Con vistas parciales, bloquear pasos sin foto de destino para el rumbo actual.
2. Fijar el contrato v1 y probar la recuperación ante fallos antes de exponer el SDK. Distinguir el borrador editable de Studio del escenario que consume el visor.
3. Validar la integración en un centro educativo y la navegación libre por cruces en un entorno urbano como pilotos independientes. Mantener sus recursos privados fuera del repositorio.

## Coordinación entre desarrollo y pruebas visuales

Gentleman Shell puede trabajar en contratos, lógica, Studio, pruebas y distribución. Para revisar aquí una transición, indicar rama y commit, escenario, nodo y rumbo iniciales, secuencia de acciones, dispositivo y resultado esperado. Adjuntar capturas o un ejemplo mínimo con permiso de uso. Devolver al repositorio la decisión visual y un caso reproducible.

Con Node 24, ejecutar `node visor/compilar.mjs`, revisar `git diff -- visor/motor.js visor/visor.js` y ejecutar `node --test`. El compilador elimina tipos sin comprobarlos. Para la prueba visual, ejecutar `node servir-visor.mjs` en una red de confianza y abrir [visor](http://localhost:8174/) o [Studio](http://localhost:8174/studio/index.html). El servidor escucha en `127.0.0.1` por defecto; para probar desde la red local en una red de confianza, ejecutar `VISOR_HOST=0.0.0.0 node servir-visor.mjs`.
