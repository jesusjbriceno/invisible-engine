# Registro de cambios

## Sin publicar

- `servir-visor.mjs` sirve también imágenes JPEG, PNG y WebP, de modo que los escenarios con imágenes externas funcionan en local.

- Studio separa la edición, el historial y la navegación en `visor/studio/edicion.ts` (script clásico `edicion.js`) y la exportación en `visor/studio/exportar.ts` (`exportar.js`). La navegación reutiliza `resolver` del motor mediante un adaptador clásico generado desde `visor/motor.ts` para `file://`. La exportación valida el escenario final con el motor canónico sobre una copia separada y devuelve otra copia independiente con las referencias originales, de modo que las intermedias relativas bajo `file:///` no se convierten en rutas locales absolutas en la descarga. Conserva cartelas e intermedias cuando están presentes y no modifica el borrador. Eliminar una posición quita solo sus cartelas asociadas en la misma operación deshacible, evitando reasignarlas al reutilizar el identificador. La navegación usa una proyección ligera y permisiva que omite cartelas e intermedias y no las serializa en cada pulsación. Se conservan las vistas parciales, los borradores incompletos y `revisarEscenario`.

- Studio separa la lógica de proyecto en `visor/studio/proyecto.ts` (script clásico `visor/studio/proyecto.js`): proyecto inicial, validación de borradores incompletos, lectura y serialización conservan todos los datos admitidos y los campos adicionales. Abrir un escenario v1 o un archivo mal formado muestra una indicación en español sin reemplazar el proyecto activo, y reemplazar un borrador con cambios sin guardar mantiene la confirmación.

- Contrato del manifiesto v1 documentado y reforzado: validación en español sin excepciones nativas y con mensajes específicos por campo, identificadores reservados, política de URL con orígenes ampliables (`opciones.origenes` en código), límites exportados, carga del visor restringida al mismo origen y ejemplos versionados con pruebas tabulares. Los manifiestos v1 que antes se aceptaban ahora se rechazan si usan URLs de otros orígenes o `data:` que no sean de imagen, o si tienen `titulo`, `nombre` o títulos de cartela en blanco.

- Servidor del visor enlazado a 127.0.0.1 por defecto (VISOR_HOST opcional), contención de symlinks con realpath y cabeceras de seguridad (nosniff, Referrer-Policy, X-Frame-Options, COOP, Permissions-Policy y CSP). La CSP solo admite manifiestos e imágenes del mismo origen o incrustados (`data:`, `blob:`).

- Vistas parciales opcionales en Studio y visor, con giros entre fotos disponibles y validación del rumbo compartido.

- Exportación de Studio a v1, diagnóstico de vistas y apertura local desde el visor.

- Visor estático compartido, dos escenarios, control táctil y minimapa.
- Studio con edición de conexiones, revisión de capturas y selección múltiple de imágenes.
- Pruebas del grafo y verificación de los módulos distribuidos.
