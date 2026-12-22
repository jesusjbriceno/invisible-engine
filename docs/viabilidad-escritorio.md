# Viabilidad de la aplicación de escritorio

> **Descartada el 22 de diciembre de 2026.** Studio y el visor se ofrecerán [online](../ROADMAP.md#studio-online), sin instalador ni firma, y Blender se integrará con un complemento propio. Este documento conserva las medidas y la recomendación de entonces. El código está en la [versión 0.1.0](https://github.com/jesusjbriceno/invisible-engine/tree/v0.1.0/escritorio).

Prueba del 22 de diciembre de 2026 con [Tauri](https://tauri.app/) 2 en Windows.

## Recomendación

**Seguir con Tauri, sin publicar el instalador hasta poder firmarlo.** La aplicación abre el visor y Studio sin modificarlos, lanza la captura simulada y ocupa poco. El obstáculo principal es la firma: Windows puede bloquear un ejecutable sin firmar, y así ocurrió en el equipo de prueba.

Mientras tanto, el servidor y el comando actuales siguen siendo la forma de usar el proyecto. Si no se consigue una firma, conviene mantenerlos y descartar el instalador.

## Medidas

Compilación y pruebas en GitHub Actions (`windows-latest`, Blender 5.3.1), [ejecución 51087009230](https://github.com/jesusjbriceno/invisible-engine/actions/runs/51087009230).

| Medida | Resultado |
| --- | ---: |
| Instalador NSIS | 1.608.456 bytes (1,6 MB) |
| Ejecutable | 6.247.936 bytes (6,2 MB) |
| Visor, Studio y scripts de Blender | 304.472 bytes (0,3 MB) |
| Primer arranque | 24,3 s |
| Cuatro arranques siguientes | 0,47-1,10 s |
| Captura simulada desde la aplicación | 0,47 s |
| La misma captura con `npm run capturar` | 0,52 s |

- El arranque se mide desde que se lanza el proceso hasta que carga la página del visor. El primero varía mucho: en dos ejecuciones anteriores tardó 7,8 y 9,0 s. Los siguientes quedaron siempre por debajo de 1,8 s.
- No se ha investigado por qué el primero tarda tanto. Hay que medirlo en un equipo real antes de dar por bueno el arranque.
- Son tiempos de una máquina virtual de la CI. **No hay medidas en un equipo real**, porque Windows bloqueó el ejecutable.
- El instalador no incluye WebView2, el componente de Windows que muestra las páginas. Si falta, lo descarga.
- La captura es una sola medida con una sala de 25 posiciones. Indica que la aplicación no añade una espera apreciable, no cuál es más rápida.

## Qué se ha comprobado

| Comprobación | Resultado |
| --- | --- |
| Visor y Studio cargan sin cambios en sus archivos | Correcto |
| La página solo accede a los archivos permitidos de `visor/`; el resto da 404 | Correcto |
| Studio pregunta antes de descartar cambios y descarga el proyecto | Correcto |
| La página no puede navegar a otro origen ni usar funciones de Tauri | Correcto |
| La captura da el mismo informe que el comando actual, con espacios y eñes en la ruta | Correcto |
| Los scripts del `.blend` no se ejecutan y el archivo no cambia | Correcto |

**Sin comprobar:** el instalador en sí, el menú y los diálogos nativos, arrastrar y soltar imágenes en Studio y el aviso al cerrar la ventana con cambios sin guardar. Tampoco hay forma de cancelar una captura: si Blender se queda bloqueado, no se puede lanzar otra hasta reiniciar la aplicación, y al cerrar la ventana Blender puede seguir abierto.

No se puede usar el complemento de diálogos de Tauri (`tauri-plugin-dialog`): sustituye la función `confirm` de la página y Studio descartaría cambios sin preguntar. La aplicación usa en su lugar la biblioteca `rfd`.

## Firma

El equipo de prueba tiene activo [Control inteligente de aplicaciones](https://learn.microsoft.com/en-us/windows/apps/develop/smart-app-control/overview) de Windows 11. Bloquea las aplicaciones sin firmar que Microsoft no reconoce y [no permite autorizar una sola](https://v2.tauri.app/distribute/sign/windows/): habría que desactivarlo por completo, y no es razonable pedírselo a nadie.

| Opción | Coste | Condición principal |
| --- | --- | --- |
| [SignPath Foundation](https://signpath.org/terms.html) | Gratis | Licencia de código abierto aprobada por la OSI y una versión ya publicada en la forma que se va a firmar |
| [Azure Artifact Signing](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options) | Unos 10 USD al mes | Particulares: solo Estados Unidos y Canadá. Organizaciones: también la UE y Reino Unido |
| [Certificado OV](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options) | 150-300 USD al año | Verificación de identidad y clave en un dispositivo o servicio seguro |

La [tienda de Microsoft](https://v2.tauri.app/distribute/microsoft-store/) no evita el problema: Tauri genera instaladores EXE y MSI, que también deben ir firmados. Con cualquier firma pueden aparecer avisos de SmartScreen hasta que la aplicación gane reputación.

El proyecto ya tiene [licencia de código abierto](../README.md#licencia). La opción gratuita exige haber publicado ya lo que se va a firmar, es decir, el instalador. La versión 0.1.0 contiene solo el código fuente, así que no cumple por sí sola esa condición. Además, SignPath debe aceptar el proyecto y pide una reputación verificable.

## Siguiente paso

1. Elegir la forma de firmar. Antes de publicar el instalador, incluir también los avisos de licencia de las bibliotecas de Rust que contiene.
2. Firmar un ejecutable y abrirlo en un Windows con Control inteligente de aplicaciones activo.
3. En ese equipo, medir el arranque y completar lo que falta por comprobar.
4. Si funciona, desarrollar la aplicación con instalador y permitir cancelar una captura.

## Cómo repetir la prueba

El flujo [`escritorio.yml`](https://github.com/jesusjbriceno/invisible-engine/blob/v0.1.0/.github/workflows/escritorio.yml) compila, mide y comprueba la aplicación, y guarda el instalador y el ejecutable durante 7 días. Se ejecuta en las ramas `feature/escritorio-*` y en las PR a `develop` que cambian la aplicación o los archivos que empaqueta. `npm run check` no necesita Rust, Blender ni navegador.
