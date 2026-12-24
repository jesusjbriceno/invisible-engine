# Convertir un escenario de Blender en escena 3D

El comando `npm run convertir` toma un archivo `.blend`, detecta sus posiciones y genera una escena 3D en datos: un modelo GLB optimizado y un manifiesto `escenario.json` v2 (véase [contrato del escenario v2](contrato-v2.md)). Todo ocurre en tu ordenador; el archivo no sale de tu equipo.

El visor abre escenas v2 con three.js; Studio todavía no las abre. El contrato v1 de recorridos con fotos sigue funcionando igual y no descarga el código 3D.

## Requisitos

- Node.js 24 con las dependencias de desarrollo instaladas (`npm ci`) y Blender **4.2 o superior** (probado en 5.3). Si Blender no está, el comando falla con un error claro.
- El `.blend` debe abrirse en Blender: el comando usa su cámara activa como punto inicial si no indicas `--inicio` y sondea la geometría que se renderiza.

## Ejemplo rápido

```sh
npm run convertir -- ruta/al/escenario.blend --inicio 0,0 --titulo "Instituto"
```

Sin `--salida`, el resultado queda en `visor/escenarios/local/<título>/` (carpeta ignorada por Git) con `escena.glb` y `escenario.json`. La carpeta debe estar vacía o no existir; el comando nunca borra archivos ajenos.

Con `--simular` no exporta nada: detecta las posiciones, las cuenta y muestra la extensión del recorrido. Sirve para probar `--inicio`, `--distancia` y `--zona` antes de esperar a Blender.

```sh
npm run convertir -- ruta/al/escenario.blend --simular --distancia 1.5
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
| `--max-posiciones N` | `2000` | Límite de posiciones del recorrido; no puede superar 2000. `capturar` mantiene 200; aquí las posiciones ocupan pocos bytes de JSON. |
| `--titulo T` | nombre del archivo | Título de la escena. |
| `--salida RUTA` | `visor/escenarios/local/<título>/` | Carpeta de salida; debe estar vacía o no existir. |
| `--simular` | desactivado | Detecta posiciones y las cuenta sin exportar ni escribir nada. |
| `--blender RUTA` | ver abajo | Ruta del ejecutable de Blender. |
| `--ayuda` | | Muestra la ayuda. |

Blender se localiza por `--blender`, después la variable de entorno `BLENDER`, después el `PATH` y al final las instalaciones habituales (Linux, macOS, Windows y WSL con Blender de Windows, convirtiendo las rutas con `wslpath`). Entre las instalaciones habituales se elige la versión más reciente.

## Qué se conserva

- **Posiciones y caminos**: se detectan con el mismo núcleo que `npm run capturar` (cuadrícula cardinal, tolerancia de suelo de 5 cm, paso libre para un cuerpo de radio `--radio` y enlaces dirigidos). Los nodos v2 guardan `xy` en metros relativos al inicio, sin vistas.
- **Geometría renderizable**: el GLB aplica los modificadores y excluye lo oculto para el render. Los objetos solo visibles en el viewport sí se exportan, como en la captura. Se incluyen las instancias directas y anidadas de Geometry Nodes, las instancias clásicas por vértices o caras y los objetos de sistemas de partículas que ve el sondeo, con sus materiales; si alguna geometría no se puede exportar se muestra un `Aviso:` con los nombres.
- **Marco y unidades**: el origen del modelo queda en el suelo del punto inicial y todo se pasa a metros reales respetando `unit_settings.scale_length`. La escena de Blender no se mueve: la escala y el desplazamiento al origen viajan en los datos temporales y se aplican en Node como transformación padre del GLB antes de unir y comprimir; las luces se convierten numéricamente con la misma matriz. Las luces y los `xy` usan el mismo marco.
- **Materiales PBR**: Blender exporta al GLB los materiales que entiende glTF (Principled BSDF, factores y texturas accesibles o embebidas).
- **Luces**: se convierten las luces renderables de tipo sol, área, punto y foco con sus colores lineales e intensidades radiométricas listas para three.js. Se sigue la salida activa de la luz y su nodo Emission: el color y la fuerza multiplican el color y la energía de la luz. Si una entrada está conectada a una textura, IES u otro nodo, se usa su valor sin conectar y se muestra un `Aviso:` con el nombre de la luz. Las ocultas para el render no se exportan; las ocultas solo en el viewport sí, igual que la geometría. El fondo da el color y la intensidad de `ambiente`, siguiendo la salida activa del mundo y su nodo Background con el mismo criterio de aviso, y la exposición de la vista se guarda en `ambiente.exposicion`. Las luces de área van en el JSON porque glTF no las tiene; con `normalize` desactivado la potencia efectiva es la energía por el área de la forma, y los discos y elipses se representan como rectángulos de igual potencia.
- **Cámara**: `camara.altura` y `camara.fov` salen de las opciones y la escena.

## Qué no se conserva

- **Materiales procedurales**: los nodos y mezclas que no son PBR estándar no se traducen a three.js. Hay que hornearlos a texturas o a factores PBR antes de convertir; lo que Blender no pueda exportar a glTF se pierde.
- **Fondos y luces procedurales**: del mundo solo se toman el color y la intensidad del nodo Background conectado a la salida activa; si están conectados a texturas o redes procedurales se usan sus valores sin conectar y se avisa. Las texturas de entorno no se exportan.
- **Diferencias de luz**: el resultado no es una copia exacta de Cycles o EEVEE. No hay rebote indirecto ni iluminación global, las sombras y su calidad dependen del visor, las luces de área no tienen sombras en three.js y la iluminancia percibida cambia con el tone mapping. La gestión de color de Blender (por ejemplo AgX) no se codifica en el archivo; solo se guarda la exposición.
- **Cámaras, animaciones y luces glTF**: no se exportan. Las cámaras de la escena solo sirven para calcular el punto inicial; las luces van en `luces` del JSON. Los objetos de sistemas de partículas sí se incluyen si el sondeo los ve; los sistemas que no produzcan instancias renderizables no se exportan.
- **Luces con enlaces, visibilidad por objeto o volumen** y otros detalles propios de Cycles no se recogen.

## Compresión y optimización

El GLB bruto se comprime en Node, no en Blender, porque en Windows una directiva de control de aplicaciones puede bloquear los compresores que trae Blender. El comando:

1. Valida los datos v2 antes de comprimir.
2. Compone el GLB con Meshopt (`EXT_meshopt_compression`) y cuantización (`KHR_mesh_quantization`), y une las mallas estáticas por material para reducir llamadas de dibujo. El visor lo decodifica con la implementación de referencia en JavaScript de `meshoptimizer`, sin WebAssembly; no usa Draco y no hace falta `'wasm-unsafe-eval'` en la política de seguridad.
3. Escribe `escenario.json` al final y borra el GLB bruto y el JSON temporal. Si la ejecución se interrumpe antes, la carpeta no parece completa.

`escenario.json` se valida antes de escribirse con las reglas de [contrato v2](contrato-v2.md): versión, números finitos, salidas existentes y dirigidas, tipos de luz conocidos y ruta de modelo segura.

## Seguridad

- El `.blend` nunca se guarda ni se modifica: Blender se lanza con `--factory-startup` y los scripts incluidos en el archivo quedan desactivados (`--disable-autoexec` antes de abrir el `.blend`).
- Los nodos *File Output* del compositor se silencian al vuelo, incluidos los de grupos anidados.
- Blender se lanza sin shell; los parámetros viajan en JSON tras `--`.

## Límites y consejos

- **Una sola planta.** Sin escaleras ni rampas; el suelo debe estar a la altura inicial (±5 cm). Escenas abiertas pueden generar cientos de posiciones: usa `--zona`, `--distancia` mayor o ajusta `--max-posiciones` sin superar el máximo de 2000.
- **Las puertas cerradas bloquean** y la alineación de la cuadrícula decide qué huecos se cruzan. Prueba con `--simular`.
- **Texturas accesibles.** Si el `.blend` apunta a texturas externas que no están a su alcance, el GLB saldrá sin ellas.
- **Modelos grandes tardan.** La exportación de Blender puede llevar decenas de segundos o minutos en escenas con miles de objetos; la compresión en Node es posterior.
- El visor abre escenas v2; Studio todavía no. Los archivos generados también se pueden inspeccionar con otras herramientas de glTF/three.js.

## Pruebas

`npm run check` no necesita Blender: incluye pruebas del núcleo Python, del validador v2 y del comando con un Blender falso. La conversión real con Blender y el archivo de muestra se prueba a mano.
