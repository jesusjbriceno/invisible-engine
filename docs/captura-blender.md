# Captura automática desde Blender

El comando `npm run capturar` recorre un archivo `.blend` y genera un escenario listo para el visor: las imágenes JPEG y un manifiesto `escenario.json` v1 (véase [contrato del manifiesto v1](contrato-v1.md)). Las posiciones y conexiones salen solo de la geometría, sin IA y sin red.

## Requisitos

- Node.js 24 (el mismo del repositorio) y Blender **4.2 o superior** (probado en 5.3). Si Blender no está, el comando falla con un error claro.
- El `.blend` debe abrirse en Blender y renderizar la vista que quieres capturar: el comando mantiene el motor de render, las muestras, las luces y la gestión de color de la escena salvo que indiques `--motor`.

## Ejemplo rápido

```sh
npm run capturar -- ruta/al/escenario.blend --inicio 2,1 --distancia 1 --titulo "Mi sala"
```

Al terminar imprime la URL del visor, por ejemplo `http://localhost:8174/index.html?escenario=escenarios/local/mi-sala/escenario.json`. Ejecuta `node servir-visor.mjs` y ábrela. Sin `--salida`, el resultado queda en `visor/escenarios/local/<título>/` (carpeta ignorada por Git).

Con `--simular` no renderiza nada: detecta las posiciones, cuenta las imágenes y muestra la extensión del recorrido. Sirve para probar `--inicio`, `--distancia` y `--zona` antes de invertir tiempo en el render.

```sh
npm run capturar -- ruta/al/escenario.blend --simular --distancia 1.5
```

## Opciones

| Opción | Por defecto | Descripción |
|---|---|---|
| `--inicio x,y[,z]` | cámara activa | Punto inicial en metros, en coordenadas de la escena. `z` es la altura desde la que se busca el suelo hacia abajo. Sin `z` se usa la altura de la cámara activa y, si no hay cámara, la superficie más baja con altura libre. |
| `--zona x1,y1,x2,y2` | todo el escenario | Acota el recorrido, en metros y en coordenadas de la escena, igual que `--inicio`; esquinas en cualquier orden, inclusive. El inicio debe quedar dentro. |
| `--rumbo R` | `0` | Rumbo inicial: `0` norte (+Y de Blender), `90` este, `180` sur, `270` oeste. |
| `--distancia D` | `1` | Distancia entre posiciones en metros. |
| `--altura A` | `1.6` | Altura de la cámara sobre el suelo, en metros. |
| `--radio R` | `0.35` | Radio del cuerpo que debe pasar entre posiciones, en metros. |
| `--fov G` | `100` | Campo de visión horizontal en grados. |
| `--resolucion WxH` | `1280x720` | Resolución de las imágenes. |
| `--intermedias` | desactivado | Captura además las vistas intermedias 45/135/225/315. |
| `--motor M` | el de la escena | Motor de render de Blender, p. ej. `BLENDER_WORKBENCH`. |
| `--max-posiciones N` | `200` | Límite de posiciones del recorrido. |
| `--titulo T` | nombre del archivo | Título de la visita. |
| `--salida RUTA` | `visor/escenarios/local/<título>/` | Carpeta de salida; debe estar vacía o no existir (nunca se borran archivos). |
| `--simular` | desactivado | Detecta posiciones y cuenta imágenes sin renderizar ni escribir nada. |
| `--blender RUTA` | ver abajo | Ruta del ejecutable de Blender. |
| `--ayuda` | | Muestra la ayuda. |

Blender se localiza por `--blender`, después la variable de entorno `BLENDER`, después el `PATH` y al final las instalaciones habituales (Linux, macOS, Windows y WSL con Blender de Windows, convirtiendo las rutas con `wslpath`). Entre las instalaciones habituales se elige la versión más reciente; para usar otra, indícala con `--blender` o `BLENDER`.

## Cómo se detectan las posiciones

El recorrido en anchura parte del punto inicial y avanza por una cuadrícula cardinal (`0`, `90`, `180`, `270`) con la distancia indicada. La geometría se sondea con un árbol BVH construido una vez a partir del *depsgraph* evaluado, usando únicamente lo que se renderiza (lo oculto para el render queda fuera). Un vecino es válido si:

- hay suelo bajo su punto, a la altura del suelo inicial con una tolerancia de **5 cm** (una sola planta: los desniveles mayores y las escaleras quedan fuera), y
- el trayecto está libre para un cuerpo de radio `--radio`: rayos horizontales a varias alturas (desde 15 cm hasta la altura de cámara) en la línea central y en desvíos laterales de ±radio, rayos verticales cada 10 cm del trayecto (detectan tableros finos y techos bajos) y espacio libre de ese radio alrededor del destino. No se comprueba que haya suelo entre dos posiciones: un hueco sin barandilla no corta el paso.

Las conexiones son dirigidas: cada rumbo se comprueba por separado y la vuelta exige su propia salida. El manifiesto usa metros relativos al inicio (`0,0`), con el norte hacia +Y de Blender, y las imágenes se llaman `vistas/<nodo>-<rumbo>.jpg`. El manifiesto se escribe al final, de modo que una ejecución interrumpida no parece completa.

## Seguridad

- El `.blend` nunca se guarda ni se modifica: Blender se lanza con `--factory-startup` y los scripts incluidos en el archivo quedan desactivados (`--disable-autoexec` antes de abrir el `.blend`; se comprueba en las pruebas que ni un texto registrado ni un driver de Python llegan a ejecutarse).
- Los nodos *File Output* del compositor se silencian al vuelo, incluidos los de grupos anidados (API de Blender 4.x y 5.x), para impedir que escriban archivos.
- Blender se lanza sin shell; los parámetros viajan en JSON tras `--`.
- La salida se valida con el motor del visor (`preparar`) sobre una copia y se comprueba que exista cada imagen referenciada.

## Límites y consejos

- **Una sola planta.** Sin escaleras ni rampas; el suelo debe estar a la altura inicial (±5 cm).
- **Las puertas cerradas bloquean.** Solo pasa por huecos realmente abiertos en la geometría.
- **La alineación de la cuadrícula decide qué puertas se cruzan.** Con el mismo inicio, una distancia de 1,5 m puede alcanzar el patio y no cierta habitación, y una de 2 m al contrario. No es un fallo que se arregle solo: varía `--distancia`, `--inicio` o `--radio` y comprueba con `--simular` hasta que el recorrido entre por donde quieres.
- **Escenas abiertas inundan.** Desde un pasillo con salida al patio el recorrido puede llegar a cientos de posiciones: usa `--zona` para acotarlo o `--distancia` mayor, y vigila `--simular` (el aviso indica si la captura se negaría con el límite actual).
- **Las texturas externas deben ser alcanzables** desde el `.blend` (rutas relativas al archivo o embebidas); si no, las imágenes salen sin ellas.
- **Muchas imágenes llevan tiempo.** Con EEVEE o Cycles cuenta con varios segundos por imagen; con `--intermedias` el total se duplica. Workbench es mucho más rápido para pruebas.
- Los archivos generados (imágenes y manifiesto) no se versionan: la salida por defecto está ignorada por Git.

## Pruebas

`npm run check` no necesita Blender. La prueba real construye una sala, la captura y comprueba que sus scripts no se ejecutan; actívala con `CAPTURA_BLENDER_REAL=1 node --test tests/blender-real.test.mjs` (añade `BLENDER=/ruta/a/blender` si no se localiza solo).
