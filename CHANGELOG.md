# Registro de cambios

## Sin publicar

- Servidor del visor enlazado a 127.0.0.1 por defecto (VISOR_HOST opcional), contención de symlinks con realpath y cabeceras de seguridad (nosniff, Referrer-Policy, X-Frame-Options, COOP, Permissions-Policy y CSP). La CSP solo admite manifiestos e imágenes del mismo origen o incrustados (`data:`, `blob:`).

- Vistas parciales opcionales en Studio y visor, con giros entre fotos disponibles y validación del rumbo compartido.

- Exportación de Studio a v1, diagnóstico de vistas y apertura local desde el visor.

- Visor estático compartido, dos escenarios, control táctil y minimapa.
- Studio con edición de conexiones, revisión de capturas y selección múltiple de imágenes.
- Pruebas del grafo y verificación de los módulos distribuidos.
