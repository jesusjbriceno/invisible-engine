# Contrato del manifiesto v1

Este documento describe el formato JSON que consume el visor de Invisible Engine y las reglas que aplica `preparar` antes de recorrer un escenario. El contrato se versiona mediante el campo `version`.

## Estructura

Un manifiesto v1 es un objeto JSON con estos campos:

| Campo | Tipo | Obligatorio | Descripción |
|---|---|---|---|
| `version` | número | sí | Debe ser exactamente `1`. |
| `titulo` | texto | sí | Título no vacío de la visita. |
| `vistasParciales` | booleano | no | Si es `true`, admite vistas parciales. Si aparece, debe ser booleano; por defecto las cuatro vistas cardinales son obligatorias. |
| `inicio` | objeto | sí | Pose inicial `{ "nodo": "<id>", "rumbo": 0 \| 90 \| 180 \| 270 }`. El nodo debe existir y su vista en ese rumbo debe estar definida. |
| `nodos` | objeto | sí | Mapa de identificadores de nodo a nodos. No puede ser un array ni estar ausente. |
| `cartelas` | array | no | Lista de cartelas interactivas asociadas a vistas. |

Los campos desconocidos se ignoran en v1. Las rutas de recursos se resuelven contra la URL base del manifiesto y `preparar` sustituye cada ruta por su URL absoluta resultante.

## Sistemas de coordenadas y rumbos

- `xy` es un par `[x, y]` de números finitos en **metros**: `x` crece hacia el **este** e `y` crece hacia el **norte**.
- Los rumbos cardinales son `0` (norte), `90` (este), `180` (sur) y `270` (oeste).
- Los rumbos intermedios opcionales son `45`, `135`, `225` y `315` grados.

## Nodos

Cada entrada de `nodos` tiene un identificador que no puede ser `__proto__`, `constructor` ni `prototype`. Un nodo contiene:

| Campo | Tipo | Obligatorio | Descripción |
|---|---|---|---|
| `nombre` | texto | sí | Nombre visible no vacío. |
| `xy` | array de 2 números | sí | Posición en metros (este, norte); ambos valores deben ser finitos. |
| `salidas` | objeto | sí | Mapa de rumbo cardinal a identificador de nodo destino. Debe existir aunque esté vacío. |
| `vistas` | objeto | sí | Mapa de rumbo cardinal (`0`, `90`, `180`, `270`) a URL de imagen. Debe tener al menos una entrada. |
| `intermedias` | objeto | no | Mapa de rumbo intermedio (`45`, `135`, `225`, `315`) a URL de imagen. Si aparece, debe ser un objeto. |

### Reglas de vistas parciales

- Sin `vistasParciales: true`, cada nodo necesita las cuatro vistas `0`, `90`, `180` y `270`.
- Con `vistasParciales: true`, cada nodo necesita al menos una vista y la vista de `inicio` debe existir.
- Dos nodos conectados por una salida necesitan al menos una orientación cardinal con vista definida en ambos.
- Un giro busca la siguiente vista disponible en el sentido elegido; avanzar, retroceder o dar un paso lateral conserva el rumbo y exige esa vista en el destino.

### Reglas de salidas y geometría

- Cada salida es dirigida: la vuelta necesita su propia salida.
- El destino debe ser un identificador de nodo existente.
- La dirección se deduce de la geometría en metros: `dx` y `dy` no pueden ser ambos distintos de cero ni ambos cero. `+y` corresponde a `0`, `+x` a `90`, `-y` a `180` y `-x` a `270`. La clave de la salida debe coincidir con ese rumbo. La cuadrícula de Studio y los ejemplos usan distancias de un metro, pero el contrato admite cualquier distancia entera o decimal en metros mientras el rumbo coincida.

## Cartelas

Cada cartela es un objeto con:

| Campo | Tipo | Descripción |
|---|---|---|
| `vista` | objeto | Pose `{ "nodo", "rumbo" }` que debe existir y tener vista. |
| `rect` | array de 4 números | Rectángulo normalizado `[x, y, ancho, alto]` en fracciones de la imagen (`0` a `1`). Debe cumplir `x >= 0`, `y >= 0`, `ancho > 0`, `alto > 0`, `x + ancho <= 1` e `y + alto <= 1`. |
| `titulo` | texto | Título no vacío. |
| `texto` | texto | Contenido de la cartela; puede estar vacío. |

## Política de URL

Tras resolver cada URL de `vistas` e `intermedias` contra la URL base:

- Se permite el **mismo origen** que la base cuando esta usa `http:`, `https:` o `file:`. Para `file:` se considera el mismo origen mientras el protocolo sea `file:`.
- Se permiten imágenes embebidas con prefijo `data:image/(jpeg|png|webp|avif|svg+xml)`.
- Se rechazan `javascript:`, `blob:`, `ftp:`, otros esquemas, orígenes externos, URLs mal formadas y `data:` que no sean de esos tipos de imagen.
- La opción `origenes` de `preparar(escenario, base, { origenes: [...] })` permite añadir orígenes externos permitidos para el futuro SDK. Su valor por defecto es una lista vacía; cada entrada se normaliza a origen (por ejemplo, `"https://cdn.example"`).

El visor aplica además la política de la página: el parámetro `?escenario=` debe resolverse al mismo origen que la página, y la URL final de la respuesta HTTP (`response.url`, tras redirecciones) debe seguir en ese origen. Si no se cumple, muestra el error de carga existente sin iniciar el escenario.

## Límites

Los límites están exportados como constantes en `visor/motor.ts`:

| Constante | Valor | Qué limita |
|---|---|---|
| `LIMITE_NODOS` | `2000` | Número máximo de entradas en `nodos`. |
| `LIMITE_CARTELAS` | `1000` | Número máximo de entradas en `cartelas`. |
| `LIMITE_URL_DATOS` | `16000000` | Longitud máxima en caracteres de cada URL `data:` ya resuelta. |

Los límites dejan holgura para visitas de cientos de posiciones y para fotos de móvil sin reescalar, que Studio incrusta tal cual (unos 12 MB por imagen); los valores se pueden ajustar en una versión futura del contrato siempre que se documenten.

## Errores

`preparar` lanza siempre un `Error` con un mensaje en español que nombra el campo o la regla incumplida; la interfaz lo traduce al mostrarlo en inglés (`visor/idioma.ts`); nunca debe escapar un `TypeError` ni otra excepción nativa ante un manifiesto mal formado. Algunos ejemplos de mensajes:

- `Manifiesto inválido: debe ser un objeto`
- `Base inválida`
- `Campo origenes inválido`
- `Es un borrador de Studio: ábrelo en Studio y pulsa Exportar escenario` (el fichero tiene `format: "invisible-studio/…"`)
- `Campo nodos inválido`
- `Campo vistas inválido: <nodo>`
- `Campo xy inválido: <nodo>`
- `Campo inicio inválido`
- `Campo vistasParciales inválido`
- `Campo cartelas inválido`
- `Cartela inválida: campo rect`
- `Identificador de nodo reservado: <id>`
- `URL no permitida en vistas: <nodo>/<rumbo>`
- `URL data: demasiado larga en vistas: <nodo>/<rumbo>`
- `Demasiados nodos: máximo <límite>`
- `Demasiadas cartelas: máximo <límite>`

La validación también conserva los mensajes de reglas ya existentes, como `Falta la vista <nodo>/<rumbo>`, `Salida desconocida en salidas: <destino>`, `Sin vista común: <origen> → <destino>` y `Dirección inválida: <nodo>/<rumbo>`.

## Versionado y compatibilidad

- `version: 1` identifica este contrato. Un cambio incompatible debe declarar una versión nueva y el visor/SDK deben rechazar versiones que no comprendan.
- Los manifiestos v1 válidos existentes, los dos escenarios versionados de `visor/escenarios/` y los pilotos privados siguen siendo aceptados por `preparar`.
- La API pública se mantiene compatible: `preparar(escenario, base)` sigue resolviendo las rutas en el propio manifiesto y devuelve el escenario; el tercer argumento `opciones` es opcional y solo amplía los orígenes permitidos.
- `resolver`, `seleccionar` e `imagenDe` conservan su comportamiento y forma de resultado.
- Studio exporta manifiestos v1 con imágenes `data:image/(jpeg|png|webp|avif);base64,...`; esos manifiestos cumplen esta política de URL.
- Los ejemplos versionados de manifiestos válidos e inválidos viven en `tests/fixtures/manifiestos/` y se comprueban con `tests/contrato.test.mjs`.
