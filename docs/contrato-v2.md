# Contrato de escenario v2

Este documento describe el formato JSON `escenario.json` versión 2 y el modelo GLB que lo acompaña: los datos de una escena 3D convertida desde un archivo `.blend` para un visor con three.js. El visor abre escenas v2; Studio todavía no. El contrato v1 sigue vigente y sin cambios.

## Estructura

Un escenario v2 es un objeto JSON con estos campos:

```json
{
  "version": 2,
  "titulo": "Instituto",
  "inicio": { "nodo": "p0", "rumbo": 0 },
  "modelo": "escena.glb",
  "camara": { "altura": 1.6, "fov": 100 },
  "ambiente": { "color": [0.42, 0.66, 1], "intensidad": 1, "exposicion": 0 },
  "luces": [
    { "tipo": "sol", "direccion": [0, -1, 0], "color": [1, 1, 1], "intensidad": 3 },
    { "tipo": "area", "posicion": [0, 3, 0], "orientacion": [0, 0, 0, 1], "ancho": 1, "alto": 0.5, "color": [1, 1, 1], "intensidad": 10 },
    { "tipo": "punto", "posicion": [0, 3, 0], "color": [1, 1, 1], "intensidad": 10 },
    { "tipo": "foco", "posicion": [0, 3, 0], "direccion": [0, -1, 0], "angulo": 0.8, "penumbra": 0.2, "color": [1, 1, 1], "intensidad": 10 }
  ],
  "nodos": { "p0": { "nombre": "Entrada", "xy": [0, 0], "salidas": { "0": "p1" } } },
  "cartelas": [
    { "vista": { "nodo": "p0", "rumbo": 0 }, "rect": [0.05, 0.05, 0.25, 0.25], "titulo": "Cartela", "texto": "Texto" }
  ]
}
```

| Campo | Tipo | Obligatorio | Descripción |
|---|---|---|---|
| `version` | número | sí | Debe ser exactamente `2`. Una versión ausente o distinta se rechaza. |
| `titulo` | texto | sí | Título no vacío de la escena. |
| `inicio` | objeto | sí | Pose inicial `{ "nodo": "<id>", "rumbo": 0 \| 90 \| 180 \| 270 }`. El nodo debe existir. |
| `modelo` | texto | sí | Ruta del modelo GLB, relativa o del mismo origen que el manifiesto. |
| `camara` | objeto | sí | `{ "altura": número, "fov": número }`: altura en metros sobre el suelo y campo de visión horizontal en grados (entre 1 y 179). |
| `ambiente` | objeto | sí | `{ "color": [r, g, b], "intensidad": número, "exposicion": número }` con color lineal y valores finitos. |
| `luces` | array | sí | Lista de luces descritas más abajo. Puede estar vacía. |
| `nodos` | objeto | sí | Mapa de identificadores de nodo a nodos. No puede ser un array ni estar ausente. |
| `cartelas` | array | no | Lista opcional de cartelas interactivas asociadas a una pose `{ nodo, rumbo }`, con la misma forma y reglas que en v1. |

## Coordenadas y origen

- `xy` es un par `[x, y]` de números finitos en **metros**: `x` crece hacia el **este** e `y` crece hacia el **norte**, relativos al punto inicial, igual que en v1.
- El modelo se guarda con el **origen en el suelo del punto inicial**: el suelo queda en `y = 0` y el eje vertical de three.js es `Y`. Respecto a three.js, `xy = (x, -z)`.
- Las luces, los `xy` de los nodos y el modelo comparten ese mismo marco en metros. El convertidor respeta `unit_settings.scale_length` de Blender: todo se exporta en metros reales.
- Los rumbos cardinales son `0` (norte), `90` (este), `180` (sur) y `270` (oeste).

## Modelo GLB

El modelo es un archivo glTF binario (`.glb`) con la geometría renderizable, los modificadores aplicados y los materiales PBR que exporta Blender. No incluye cámaras, animaciones ni luces glTF: las luces viajan en el JSON.

El comando de conversión comprime el GLB en Node con `@gltf-transform`:

- **Meshopt con cuantización**: `EXT_meshopt_compression` y `KHR_mesh_quantization` para reducir el tamaño de descarga y de memoria. El visor lo decodifica con la implementación de referencia en JavaScript de `meshoptimizer`, sin WebAssembly, así que no hace falta `'wasm-unsafe-eval'` en la política de seguridad.
- Unión de mallas estáticas por material para reducir llamadas de dibujo.
- No se usa Draco, porque su decodificador WebAssembly pediría `'wasm-unsafe-eval'`.

Los materiales procedurales de Blender no se traducen nodo a nodo: hay que hornearlos a texturas o a factores PBR antes de convertir. Las texturas que use el material deben estar accesibles desde el `.blend` o embebidas.

## Luces

Cada luz es un objeto con `tipo` igual a `"sol"`, `"area"`, `"punto"` o `"foco"`. Los colores son lineales y las intensidades están listas para three.js:

| Tipo | Campos | Intensidad |
|---|---|---|
| `sol` | `direccion`, `color`, `intensidad` | Irradiancia (energía del sol en Blender). `direccion` es la dirección de emisión, normalizada. |
| `area` | `posicion`, `orientacion`, `ancho`, `alto`, `color`, `intensidad` | Radiancia: potencia efectiva / (π · `ancho` · `alto`). `ancho` y `alto` van en metros. En Blender con `normalize` activado la potencia es la energía; desactivado es energía × área de la forma original. Discos y elipses se exportan como rectángulos de igual potencia. |
| `punto` | `posicion`, `color`, `intensidad` | Energía / (4π). |
| `foco` | `posicion`, `direccion`, `angulo`, `penumbra`, `color`, `intensidad` | Energía / (4π). `angulo` es el semángulo del cono en radianes, entre 0 y π/2; `penumbra` está entre 0 y 1. |

- `posicion` y `direccion` son vectores de 3 números finitos; `direccion` no puede ser nula.
- `orientacion` es un cuaternión `[x, y, z, w]` finito y no nulo, en el marco de three.js.
- `color` es un vector de 3 números finitos y `intensidad` un número finito no negativo.
- Un `tipo` desconocido se rechaza.

## Nodos y salidas

Cada nodo v2 tiene:

| Campo | Tipo | Obligatorio | Descripción |
|---|---|---|---|
| `nombre` | texto | sí | Nombre visible no vacío. |
| `xy` | array de 2 números | sí | Posición en metros (este, norte) relativa al inicio; ambos valores finitos. |
| `salidas` | objeto | sí | Mapa de rumbo cardinal a identificador de nodo destino. Puede estar vacío. |

- Los nodos **no llevan `vistas`** en v2: la escena es un modelo 3D continuo, no una secuencia de fotografías.
- Los identificadores `__proto__`, `constructor` y `prototype` están reservados.
- Cada salida es dirigida: la vuelta necesita su propia salida. El destino debe existir.
- La dirección se deduce de la geometría en metros: `dx` y `dy` no pueden ser ambos cero ni ambos distintos de cero. `+y` corresponde a `0`, `+x` a `90`, `-y` a `180` y `-x` a `270`. La clave de la salida debe coincidir con ese rumbo.
- Los límites exportados por el validador son `LIMITE_NODOS = 2000`, `LIMITE_LUCES = 1000` y `LIMITE_CARTELAS = 1000`.

## Cartelas opcionales

Un escenario v2 puede incluir `cartelas`, una lista opcional con la misma forma que en el contrato v1: `vista` es una pose `{ nodo, rumbo }` con un nodo existente y un rumbo cardinal, `rect` es `[x, y, ancho, alto]` normalizado dentro de la imagen, `titulo` es texto no vacío y `texto` es texto. En el visor se muestran cuando la pose actual coincide con `vista`.

## Rutas y política de URL

La ruta de `modelo` se resuelve contra la URL base del manifiesto:

- Se permite el mismo origen que la base cuando esta usa `http:`, `https:` o `file:`. Para `file:` se considera el mismo origen mientras el protocolo sea `file:`.
- Se rechaza `data:` para el modelo, aunque sea una imagen o un glTF embebido.
- Se rechazan `javascript:`, `blob:`, `ftp:`, otros esquemas, orígenes externos, URL con protocolo relativo (`//…` o `\\…`, también con barras mixtas, aunque apunten al mismo origen), URL mal formadas y rutas con caracteres de control.
- La opción `origenes` del validador permite añadir orígenes externos permitidos, con la misma forma que en v1.

El validador de v2 vive en `visor/contrato-v2.ts` y se compila a `visor/contrato-v2.js`; `scripts/lib/contrato-v2.mjs` lo reexporta para que el comando local compruebe el resultado antes de escribir `escenario.json`. El visor y la conversión usan así una sola copia de las reglas.

## Errores de validación

La validación lanza siempre un `Error` nativo con un mensaje en español que nombra el campo o la regla incumplida. Algunos ejemplos:

- `Escenario inválido: debe ser un objeto`
- `Campo version inválido`
- `Campo titulo inválido`
- `Campo camara inválido`
- `Campo ambiente.color inválido`
- `Campo luces inválido`
- `Luz inválida: debe ser un objeto`
- `Tipo de luz desconocido: disco`
- `Luz inválida: campo direccion`
- `Campo nodos inválido`
- `Demasiados nodos: máximo 2000`
- `Identificador de nodo reservado: __proto__`
- `Campo xy inválido: p0`
- `Campo salidas inválido: p0`
- `Salida desconocida en salidas: zz`
- `Dirección inválida: p0/90`
- `Campo inicio inválido`
- `Campo modelo inválido`
- `URL no permitida en modelo`

## Versionado y compatibilidad

- `version: 2` identifica este contrato. Un cambio incompatible debe declarar una versión nueva y las herramientas deben rechazar versiones que no comprendan (por ejemplo, un manifiesto v1 se rechaza como v2).
- El contrato v1 (`docs/contrato-v1.md`), los manifiestos v1 existentes y su recorrido con fotos siguen funcionando igual. El visor abre escenas v2 con three.js; Studio todavía no abre escenas v2.
- El GLB comprimido con Meshopt necesita `three` con `GLTFLoader`, el soporte nativo de `KHR_mesh_quantization` y la implementación de referencia en JavaScript de `meshoptimizer`; no necesita WebAssembly ni relajar la política de seguridad con `'wasm-unsafe-eval'`.
- El convertidor exporta las instancias de Geometry Nodes, las instancias clásicas por vértices o caras y los objetos de sistemas de partículas que ve el sondeo; si alguna no se puede exportar, muestra un `Aviso:` con sus nombres.
- Los ejemplos y reglas de este contrato se comprueban en `tests/contrato-v2.test.mjs`, `tests/convertir-blender.test.mjs` y las pruebas de navegador de `tests/navegador/escena3d.navegador.mjs`.
