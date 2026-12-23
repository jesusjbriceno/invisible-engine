# Invisible Engine

## Visión y alcance acordado

Invisible Engine permite recorrer un espacio desde imágenes tomadas o renderizadas en posiciones conocidas. Retoma la idea original de asociar coordenadas a las fotografías y animar el paso entre ellas. La referencia a Doom está en el control inmediato y la orientación espacial. Myst y Riven aportan la exploración desde puntos de vista escogidos.

La posición, la dirección de la mirada y los caminos transitables pertenecen al escenario lógico. Una fotografía, una panorámica o un render representan una vista de ese escenario. Dos puntos cercanos pueden estar separados por una pared. Las coordenadas sirven para calcular la dirección de un enlace y el grafo determina si se puede atravesar.

El producto tendrá identidad y formato propios. Una galería, una visita de EdificIA y una aventura podrán aportar escenarios al mismo reproductor. La entrega web deberá funcionar desde alojamiento estático, con teclado, ratón y pantalla táctil, sin exigir un framework ni WebGL. TypeScript es la preferencia de desarrollo.

La primera PoC tendrá cinco posiciones, cuatro orientaciones por posición, movimiento relativo a la mirada, transiciones configurables, precarga adyacente, minimapa y diagnóstico. Studio, SDK público, rutas automáticas, persistencia de sesiones e integraciones de producto quedan para etapas posteriores.

## Propuesta de escenario

Una sala de exposición con una columna cercana, un cuadro rojo al norte y una puerta azul al este. La columna ofrece una prueba exigente de movimiento lateral al ocultar y descubrir partes del cuadro. Usar una única escena prerenderizada o una sala fotografiada con exposición, altura y focal fijas. El visitante recibe imágenes estáticas.

| Posición | Coordenadas propuestas en metros (este, norte, altura de cámara) | Enlaces bidireccionales |
|---|---|---|
| Entrada | (0, 0, 1.6) | Centro |
| Centro | (0, 1, 1.6) | Entrada, cuadro, ala este, ala oeste |
| Cuadro | (0, 2, 1.6) | Centro |
| Ala este | (1, 1, 1.6) | Centro |
| Ala oeste | (−1, 1, 1.6) | Centro |

Cada punto tendrá vistas N/E/S/O con rumbo 0/90/180/270° y el mismo campo horizontal, inicialmente 100° para que las vistas consecutivas se solapen. Conservar el encuadre en móvil y comprobar que el recorte mantiene visibles los hitos. Antes de producir las veinte vistas, capturar entrada y centro mirando al norte, más un fotograma a mitad del paso. Validar escala, horizonte, oclusiones y continuidad con estas tres imágenes.

## Contrato de trabajo propuesto

Un manifiesto JSON con versión declarará unidades, ejes, posición y rumbo iniciales, nodos con coordenadas, vistas con rumbo, campo de visión y recurso, y aristas dirigidas. La vuelta requiere su propia arista. Cada arista puede referenciar fotogramas intermedios por orientación. Un hotspot de prueba se ancla mediante coordenadas normalizadas a la imagen y abre la cartela del cuadro.

El núcleo resolverá una intención a una posición y un rumbo de destino, o indicará movimiento bloqueado. El visor elegirá la imagen. El cargador priorizará la vista solicitada, los giros vecinos y los destinos accesibles en el rumbo actual, con concurrencia y caché acotadas. El renderizador recibirá origen, destino y transición. Confirmará el nuevo estado al terminar. Si falla la descarga conservará el origen y permitirá reintentar. El minimapa y el diagnóstico observarán ese mismo estado.

Flechas arriba/abajo para avanzar y retroceder, izquierda/derecha para girar, Q/E para desplazarse lateralmente. Seis botones equivalentes servirán para ratón y táctil. Un giro conserva el nodo. Un desplazamiento conserva el rumbo. Si falta una arista, el control indica el bloqueo. Durante una transición se ignoran pulsaciones repetidas. La preferencia de movimiento reducido permitirá usar corte directo.

## Experimentos visuales

| Variante | Qué se compara | Señal que observar |
|---|---|---|
| A · Corte | Cambio inmediato entre las dos vistas | Referencia de orientación y coste mínimo |
| B · Fundido | Dos imágenes superpuestas con opacidad CSS | Doble contorno en columna o marco |
| C · Transformación CSS y fundido | Escala al avanzar o retroceder, traslación al moverse lateralmente, barrido al girar | Si la sala parece deslizarse o ampliarse como una lámina |
| D · Fotogramas intermedios reales | Misma duración que B/C, con imágenes capturadas a lo largo del paso o giro | Si la columna revela el fondo en el orden esperado y cuánto cuesta entregarlo |

Probar primero un paso frontal, después uno lateral y un giro. Mantener idénticos activos extremos, recorrido, resolución y duración en B/C/D, inicialmente 300 ms. La interpolación sintetizada se compararía con D si producir imágenes adicionales resulta caro. Un vídeo corto merece prueba si D exige muchos fotogramas. Canvas 2D se evaluará con los mismos activos si necesitamos composición por capas o control por fotograma. CSS y Canvas son formas de presentar la transición, independientes de cómo se obtiene el movimiento.

Una panorámica permite girar continuamente desde una posición. Para estudiar traslación seguirían haciendo falta capturas desde posiciones distintas. Pannellum aporta una referencia reproducible de visita con hotspots y fundido configurable. Marzipano permite evaluar panorámicas y exportación estática desde su herramienta. Considerar su reutilización en un visor panorámico opcional. Fuentes: [Pannellum Tour](https://pannellum.org/documentation/examples/tour/) y [Marzipano](https://www.marzipano.net/).

Si C pierde profundidad y D supera el presupuesto, ensayar parallax con dos capas y después un mapa de profundidad, inspeccionando los huecos que se descubren detrás de la columna. Para elementos dinámicos, empezar con la cartela anclada a una vista. Evaluar proyección desde coordenadas del mundo cuando un mismo objeto deba permanecer alineado durante el movimiento. Blender podría producir las veinte vistas, trayectorias intermedias y parámetros de cámara desde el mismo manifiesto, como herramienta de autoría externa.

## Protocolo de decisión propuesto

1. Recorrer entrada → centro → ala este manteniendo la mirada al norte. Desde el ala este, intentar avanzar hacia el norte y verificar el bloqueo. Volver de lado al centro, girar al este, identificar la puerta, girar al norte y retroceder hasta la entrada. Repetir con cada control. Comprobar nodo, rumbo, restricciones, minimapa y apertura de la cartela.
2. Con cinco visitantes, alternar el orden de A/B/C/D y ocultar variante, minimapa y diagnóstico durante la prueba perceptiva. Tras cada tramo preguntar «¿Qué movimiento has hecho?» y «¿Dónde ha quedado la puerta?». Registrar respuestas, continuidad de 1 a 5 y molestias por movimiento. Cinco participantes dan una señal exploratoria.
3. En escritorio y móvil físico de gama modesta, registrar modelo, navegador, resolución y red. Hacer cinco arranques en frío por variante y veinte vueltas con caché caliente. Comparar por separado con precarga activa e inactiva. Anotar bytes descargados, tiempo hasta la primera vista interactiva, entrada a primer cambio visible y percentil 95 del intervalo entre fotogramas durante movimiento.
4. Registrar cantidad y dimensiones de imágenes retenidas y estimación RGBA de ancho × alto × 4 bytes por imagen. Medir memoria del navegador antes y después de veinte vueltas cuando haya instrumentación disponible. Anotar método y recursos liberados. La estimación de píxeles cubre solo imágenes. La API de memoria tiene disponibilidad y requisitos de aislamiento específicos. [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Performance/measureUserAgentSpecificMemory)
5. Umbrales iniciales para revisión previa: al menos 4 de 5 distinguen avance, lateral y giro, y sitúan la puerta correctamente. La técnica elegida mejora en al menos un punto la mediana de continuidad frente al corte. En móvil se busca p95 de intervalo ≤33 ms, respuesta precargada ≤100 ms y primera vista ≤2 s en red controlada de 10 Mbit/s y 80 ms de latencia. La caché debe estabilizarse durante las vueltas. Registrar cualquier malestar y comprobar la alternativa de movimiento reducido.

El panel mostrará nodo, XYZ, rumbo, vista, aristas habilitadas, transición, cola de descargas, aciertos de caché y últimas latencias. Para cada ejecución guardar versión del manifiesto, dispositivo, variante, duración, estado de caché, resultados y observaciones. Si ninguna variante supera el corte, revisar primero distancia de captura y coherencia de las imágenes antes de ampliar el motor.

## Decisiones, versiones y entregas

Los requisitos de la primera sección proceden del encargo. Escenario, ejes, tecnología de visualización, controles concretos, umbrales y contrato JSON son propuestas pendientes de revisión.

**Primera prueba visual · 10 de diciembre de 2026.** En el tramo frontal entrada ↔ centro (1 m, mirando al norte), Jesús prefirió el zoom con fundido a 150 ms. Esta configuración queda como referencia perceptiva para el movimiento frontal. Para el ensayo lateral se propone conservar los 150 ms y comparar una traslación con fundido con una captura intermedia, observando qué parte del cuadro aparece detrás de la columna. La elección para los giros y la evaluación de rendimiento siguen abiertas.

**Revisión del paso lateral · 10 de diciembre de 2026.** Jesús da por bueno el desplazamiento lateral («modo cangrejo»). Para explorar, el gesto principal será girar en el sitio y después avanzar en el nuevo rumbo. El paso lateral seguirá disponible para moverse mirando al mismo punto cardinal.

**Siguiente ensayo en el laboratorio.** Desde el centro mirando al norte, comparar dos recorridos hasta el ala este. Con un paso lateral se llega mirando al norte. Con un giro de 90° a la derecha y un avance se llega mirando al este. El giro debe poder hacerse incluso si luego una pared impide avanzar. Probar también el giro inverso. La duración del giro queda pendiente de probar.

**Prueba funcional en Android · 10 de diciembre de 2026.** Jesús confirma que la demo de la sala funciona en su dispositivo Android. Quedan pendientes las mediciones de carga, fluidez y memoria en ese dispositivo.

| Hito | Evidencia para cerrarlo |
|---|---|
| Definición | Revisión del recorrido, presupuesto y protocolo |
| Muestra visual | Comparación frontal con tres capturas coherentes |
| PoC estática | Veinte vistas, recorrido completo, controles, minimapa y diagnóstico |
| Evaluación | Resultados por dispositivo y decisión de continuar, ajustar o descartar cada técnica |
| Primera distribución | Si se valida, demo estática reproducible y núcleo TypeScript importable desde JS, Astro, Vue o React |

Mantener identificadores estables para nodos y recursos, unidades explícitas y rutas relativas. Versionar por separado manifiesto y reproductor. Probar los contratos con movimientos legales, bloqueados y cargas fallidas. Cada decisión arquitectónica llevará estado, contexto, alternativas, evidencia y consecuencias. La licencia, publicación en npm, compatibilidad entre versiones y alcance del SDK se decidirán tras la PoC.

## Visor reutilizable

Sirve la carpeta `visor/` desde un alojamiento HTTP estático. El HTML, el CSS y los módulos JavaScript son comunes a las dos visitas.

- Sala original: `visor/index.html`
- Galería verde: `visor/index.html?escenario=escenarios/galeria/escenario.json`

El parámetro se resuelve respecto a la página. Las rutas de las imágenes se resuelven respecto al manifiesto. Para añadir un escenario, copia un manifiesto, define su inicio, nodos y salidas cardinales dirigidas, y proporciona cuatro vistas por nodo. Las coordenadas están en metros (este, norte). Los giros intermedios a 45° y las cartelas son opcionales. Un giro sin captura intermedia usa el barrido. Comprueba en autoría que tanto las posiciones como los tramos entre ellas dejan libre la columna u otros obstáculos.

Las fuentes del visor son `visor/motor.ts`, `visor/cache.ts`, `visor/controlador.ts`, `visor/idioma.ts` y `visor/visor.ts`. Tras editarlas ejecuta `node visor/compilar.mjs` (Node 24) y distribuye también los módulos JS resultantes. Los textos se escriben en español y su traducción se añade en `visor/idioma.ts`; `tests/idioma.test.mjs` falla si falta alguna. Para regenerar los SVG de la sala desde sus coordenadas ejecuta `node laboratorio/04-sala/exportar-vistas.mjs`.
