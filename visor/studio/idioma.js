var Idioma = (() => {
"use strict";
// Textos en español e inglés para el visor y Studio.
//
// El texto en español es la clave: las páginas y los módulos siguen escritos en
// español y aquí está su traducción. `t` traduce una plantilla y le pone los
// valores; `traducir` recibe un mensaje ya compuesto, como los del motor. Los
// valores {rumbo}, {motivo} y {forma} se traducen; los demás son datos del usuario.



const INGLES                         = {
  // Rumbos
  "Norte": "North", "Este": "East", "Sur": "South", "Oeste": "West",
  "norte": "north", "este": "east", "sur": "south", "oeste": "west",
  "N": "N", "E": "E", "S": "S", "O": "W",

  // Studio: cabecera y mesa
  "Proyecto": "Project",
  "Nuevo": "New",
  "Abrir": "Open",
  "Guardar proyecto": "Save project",
  "Exportar escenario": "Export scenario",
  "▶ Recorrer": "▶ Preview",
  "Volver al editor": "Back to editor",
  "Título del mapa": "Map title",
  "{n} posiciones · {vistas} vistas": "Positions: {n} · Views: {vistas}",
  "Mesa de trabajo": "Workspace",
  "+ Añadir imagen": "+ Add image",
  "Usa una foto horizontal. Arrástrala aquí o selecciónala en tu dispositivo.":
    "Use a landscape photo. Drag it here or choose it from your device.",
  "Cambiar imagen": "Change image",
  "Pulsa un punto cardinal sobre la foto para añadir un lugar vecino. Para mirar en otra dirección desde aquí, selecciona una vista en el panel.":
    "Press a compass point on the photo to add a neighbouring place. To look in another direction from here, select a view in the panel.",
  "Vista {rumbo} · {nombre}": "View facing {rumbo} · {nombre}",

  // Studio: panel
  "Panel de edición": "Editing panel",
  "Posición": "Position",
  "Imágenes": "Images",
  "Pendientes": "Pending",
  "Mapa": "Map",
  "↑ Norte": "↑ North",
  "Deshacer": "Undo",
  "Posición seleccionada": "Selected position",
  "Vistas desde esta posición": "Views from this position",
  "Revisar ángulos muertos": "Check blind spots",
  "Fijar inicio aquí": "Set start here",
  "Eliminar posición": "Delete position",
  "Inicio · {nombre} / {rumbo}": "Start · {nombre} / {rumbo}",
  "Sin foto · ": "No photo · ",
  "Pendientes · ": "Pending · ",
  "4 vistas cargadas · Comprueba el solape entre ellas.": "4 views loaded · Check the overlap between them.",
  "Repetir en horizontal": "Retake in landscape",
  "Foto ilegible": "Unreadable photo",
  "Banco de imágenes": "Image bank",
  "Selecciona varias imágenes. Pulsa una miniatura para asignarla a la vista activa. Solo se guardan las imágenes asignadas.":
    "Select several images. Press a thumbnail to assign it to the active view. Only assigned images are saved.",
  "Elegir imágenes": "Choose images",
  "Filtrar por nombre": "Filter by name",
  "{visibles} de {total}": "{visibles} of {total}",
  "Guía de captura · Cómo evitar ángulos muertos": "Capture guide · How to avoid blind spots",
  "Marca el centro del cruce.": "Mark the centre of the junction.",
  "Elige el norte de tu mapa. Mantén el móvil horizontal, nivelado y a la misma altura. Activa la cuadrícula para alinear el horizonte.":
    "Choose the north of your map. Keep the phone in landscape, level and at the same height. Turn on the grid to align the horizon.",
  "Haz cuatro fotos desde la misma posición.": "Take four photos from the same position.",
  "Gira alrededor del objetivo sin dar pasos. Sigue el orden norte → este → sur → oeste. Mantén la misma lente y el mismo zoom. Usa las cuatro vistas del panel para guardarlas en este punto.":
    "Turn around the lens without taking steps. Follow the order north → east → south → west. Keep the same lens and zoom. Use the four views in the panel to save them at this point.",
  "Busca una referencia común.": "Look for a shared reference.",
  "Antes de girar, fíjate en algo fijo cerca del borde derecho, como una ventana. Tras girar 90° a la derecha, búscala en el borde izquierdo. Comprueba también el último giro de oeste a norte.":
    "Before turning, notice something fixed near the right edge, such as a window. After turning 90° to the right, find it at the left edge. Also check the last turn, from west to north.",
  "Si falta una esquina": "If a corner is missing",
  ", prueba el gran angular y repite la serie. Para cuatro tomas idénticas separadas 90°, un campo horizontal de 100° da 10° de solape teórico. La proporción de la foto por sí sola no indica el campo de visión.":
    ", try the wide-angle lens and repeat the series. For four identical shots 90° apart, a 100° horizontal field gives 10° of theoretical overlap. The photo's aspect ratio alone does not tell you the field of view.",
  "Avanza al siguiente punto": "Move on to the next point",
  "cuando hayas comprobado los cuatro giros. Usa los botones sobre la foto para conectar posiciones.":
    "once you have checked the four turns. Use the buttons on the photo to connect positions.",
  "Permitir vistas parciales": "Allow partial views",
  "Con esta opción, cada giro busca la siguiente foto disponible. Para desplazarte, necesitas la misma orientación en ambos extremos.":
    "With this option, each turn looks for the next available photo. To move, both ends need the same heading.",
  "Pendientes para exportar · {n}": "Pending before export · {n}",
  "Listo para exportar · Comprueba el solape y los caminos": "Ready to export · Check the overlap and the paths",

  // Studio: diálogos
  "Cerrar": "Close",
  "Compara los dos bordes amarillos. Busca el mismo objeto en ambas fotos. Si falta en una, revisa la esquina desde el punto de captura.":
    "Compare the two yellow edges. Look for the same object in both photos. If one is missing it, check that corner from the capture point.",
  "← Anterior": "← Previous",
  "Siguiente →": "Next →",
  "Falta la foto": "Photo missing",
  "Cancelar": "Cancel",
  "Nueva posición": "New position",
  "Puedes editar esta posición o cambiar el paso entre ambas.": "You can edit this position or change the path between the two.",
  "Se creará un camino de ida y vuelta. La primera vista mirará hacia el {rumbo}.":
    "A two-way path will be created. The first view will face {rumbo}.",
  "Ir a la posición": "Go to position",
  "Crear y elegir foto": "Create and choose photo",
  "Desconectar camino": "Disconnect path",
  "Conectar camino": "Connect path",
  "¿Eliminar esta posición, sus fotos y sus caminos?": "Delete this position, its photos and its paths?",
  "¿Descartar los cambios sin guardar?": "Discard unsaved changes?",
  "¿Sustituir la vista actual?": "Replace the current view?",

  // Studio: recorrido
  "↶ Girar": "↶ Turn",
  "↑ Avanzar": "↑ Forward",
  "↓ Volver": "↓ Back",
  "Girar ↷": "Turn ↷",
  "Q · Lateral izq.": "Q · Step left",
  "E · Lateral dcha.": "E · Step right",
  "Camino cerrado.": "Path closed.",
  "Posición no encontrada.": "Position not found.",
  "Esta posición tiene una sola vista.": "This position has a single view.",
  "Falta la vista {rumbo} de {nombre}.": "The {rumbo} view of {nombre} is missing.",

  // Studio: contenido inicial y avisos
  "Ir al visor": "Go to viewer",
  "Mi primer mapa": "My first map",
  "Entrada": "Entrance",
  "Posición {n}": "Position {n}",
  "Vista añadida. Guarda el proyecto para conservar los cambios.": "View added. Save the project to keep your changes.",
  "Foto {forma} ({ancho} × {alto}). Repite la toma con el móvil en horizontal. Consulta la guía de captura.":
    "{forma} photo ({ancho} × {alto}). Retake it with the phone in landscape. See the capture guide.",
  "vertical": "Portrait",
  "cuadrada": "Square",
  "Elige una imagen JPG, PNG, WebP o AVIF válida.": "Choose a valid JPG, PNG, WebP or AVIF image.",
  "Añade la vista inicial o fija otra vista como inicio.": "Add the starting view or set another view as the start.",
  "Descarga solicitada · JSON con imágenes incluidas.": "Download requested · JSON with images included.",
  "El proyecto excede la memoria disponible. Reduce el tamaño de las imágenes.":
    "The project exceeds the available memory. Reduce the size of the images.",
  "Sustituye esta vista por una imagen horizontal válida.": "Replace this view with a valid landscape image.",
  "El mapa ha cambiado. Vuelve a exportar.": "The map has changed. Export again.",
  "No se pudo validar el escenario.": "The scenario could not be validated.",
  "Exportación solicitada. Abre escenario.json en el visor. Guarda también el proyecto para seguir editando.":
    "Export requested. Open escenario.json in the viewer. Save the project too if you want to keep editing.",
  "No se pudo leer el archivo. Elige un borrador de Studio (.json).": "The file could not be read. Choose a Studio draft (.json).",
  "El archivo no es un borrador válido de Studio 0.1.": "The file is not a valid Studio 0.1 draft.",

  // Studio: guardado automático
  "Borrador restaurado del dispositivo. Descarga el proyecto para conservar una copia.":
    "Draft restored from this device. Download the project to keep a copy.",
  "Borrador guardado automáticamente en este dispositivo.": "Draft saved automatically on this device.",
  "No se puede guardar automáticamente en este dispositivo. Usa «Guardar proyecto» para descargar tu borrador.":
    "Automatic saving is not available on this device. Use “Save project” to download your draft.",
  "Otra pestaña de Studio está guardando el borrador. Esta pestaña no lo sobrescribirá; usa «Guardar proyecto» para descargar tus cambios.":
    "Another Studio tab is saving the draft. This tab will not overwrite it; use “Save project” to download your changes.",
  "El borrador guardado está dañado y no se ha podido restaurar. Se conserva una copia en este dispositivo.":
    "The saved draft is damaged and could not be restored. A copy is kept on this device.",
  "El borrador guardado está dañado y no se ha borrado. Studio no guardará automáticamente; usa «Guardar proyecto» para descargar tus cambios.":
    "The saved draft is damaged and has not been deleted. Studio will not save automatically; use “Save project” to download your changes.",
  "No se pudo guardar automáticamente el borrador. Usa «Guardar proyecto» para descargar tus cambios.":
    "The draft could not be saved automatically. Use “Save project” to download your changes.",

  // Studio: pendientes de exportar
  "{nombre} · {motivo}": "{nombre} · {motivo}",
  "Falta {rumbo}": "{rumbo} is missing",
  "Añade al menos una vista": "Add at least one view",
  "Falta la vista inicial": "The starting view is missing",
  "Falta una orientación común con {nombre}": "No heading in common with {nombre}",
  "Sin camino desde el inicio": "No path from the start",
  "Enlace a una posición inexistente": "Link to a position that does not exist",
  "Enlace fuera de la cuadrícula": "Link outside the grid",
  "Enlace duplicado": "Duplicate link",
  "El motor no está disponible para validar el escenario.": "The engine is not available to validate the scenario.",

  // Studio: lectura de borradores
  "El archivo no contiene JSON válido. Elige un borrador de Studio (.json) o expórtalo de nuevo desde Studio.":
    "The file does not contain valid JSON. Choose a Studio draft (.json) or export it again from Studio.",
  "Este archivo es un escenario v1 del visor, no un borrador editable de Studio. Ábrelo en el visor para recorrerlo; para editarlo necesitas el borrador de Studio.":
    "This file is a v1 viewer scenario, not an editable Studio draft. Open it in the viewer to walk through it; to edit it you need the Studio draft.",
  "El archivo no es un borrador válido de Studio 0.1: {motivo}. Corrige el archivo o expórtalo de nuevo desde Studio.":
    "The file is not a valid Studio 0.1 draft: {motivo}. Fix the file or export it again from Studio.",
  "el contenido debe ser un objeto JSON": "the content must be a JSON object",
  "vistasParciales debe ser true o false": "vistasParciales must be true or false",
  "versión de borrador no compatible; este Studio abre {formato}": "unsupported draft version; this Studio opens {formato}",
  "formato desconocido; se esperaba {formato}": "unknown format; expected {formato}",
  "el título debe ser texto": "the title must be text",
  "faltan las posiciones": "the positions are missing",
  "el proyecto necesita al menos una posición": "the project needs at least one position",
  "los caminos deben ser una lista": "the paths must be a list",
  "cada posición debe ser un objeto": "each position must be an object",
  "los identificadores de posición deben ser enteros positivos únicos": "position identifiers must be unique positive integers",
  "cada posición necesita coordenadas enteras x e y": "each position needs integer x and y coordinates",
  "hay dos posiciones en la misma casilla": "two positions share the same grid cell",
  "cada posición necesita un nombre de texto": "each position needs a text name",
  "las imágenes de cada posición deben ser un objeto": "the images of each position must be an object",
  "las vistas deben usar las claves 0, 1, 2 y 3 con imágenes JPG, PNG, WebP o AVIF incrustadas":
    "views must use the keys 0, 1, 2 and 3 with embedded JPG, PNG, WebP or AVIF images",
  "el inicio debe ser una posición existente y un rumbo entre 0 y 3": "the start must be an existing position and a heading from 0 to 3",
  "cada camino debe unir dos posiciones vecinas existentes": "each path must join two existing neighbouring positions",

  // Visor: escenarios de ejemplo. Solo se traducen los que vienen con el visor.
  "Recorrido por la sala": "Room tour",
  "Centro": "Hall",
  "Ala este": "East wing",
  "Cuadro": "Painting",
  "Ala oeste": "West wing",
  "Estudio en rojo": "Study in red",
  "Dos planos de color se superponen sobre un fondo rojo. La pieza marca la pared norte de la sala.":
    "Two planes of colour overlap on a red background. The piece marks the north wall of the room.",
  "Galería verde": "Green gallery",
  "Umbral": "Threshold",
  "Esquina": "Corner",
  "Mirador": "Viewpoint",

  // Visor
  "Abrir escenario": "Open scenario",
  "Crear con Studio": "Create with Studio",
  "Vista del escenario": "Scenario view",
  "Plano del escenario": "Scenario map",
  "Cargando…": "Loading…",
  "Q · Paso izq.": "Q · Step left",
  "E · Paso der.": "E · Step right",
  "← Girar": "← Turn",
  "Girar →": "Turn →",
  "↓ Retroceder": "↓ Back",
  "Abrir escenario de Studio": "Open Studio scenario",
  "Desliza sobre la imagen: izquierda o derecha para girar, arriba o abajo para avanzar o retroceder.":
    "Swipe on the image: left or right to turn, up or down to move forward or back.",
  "Ajustes": "Settings",
  "Ocultar minimapa": "Hide minimap",
  "Mostrar minimapa": "Show minimap",
  "Transición de giro": "Turn transition",
  "Barrido horizontal": "Horizontal sweep",
  "Vista intermedia a 45°": "Intermediate view at 45°",
  "Duración del giro ·": "Turn duration ·",
  "Mediciones en este dispositivo": "Measurements on this device",
  "Primera vista · pendiente": "First view · pending",
  "Gira con un botón o deslizando sobre la escena para medir la respuesta.":
    "Turn with a button or by swiping on the scene to measure the response.",
  "La prueba repite cuatro giros desde la misma posición. Mantén la pestaña visible.":
    "The test repeats four turns from the same position. Keep the tab visible.",
  "Medir 20 vueltas": "Measure 20 laps",
  "Guardar informe JSON": "Save JSON report",
  "Cerrar cartela": "Close label",
  "La prueba necesita cuatro vistas": "The test needs four views",
  "{lugar} · Error de carga. Puedes reintentar el paso.": "{lugar} · Loading error. You can try the step again.",
  "Vista desde {nombre} hacia el {rumbo}": "View from {nombre} facing {rumbo}",
  "Toca la obra para leer su cartela.": "Tap the artwork to read its label.",
  "Primera vista · {ms} ms desde el inicio de navegación ({motivo})": "First view · {ms} ms since navigation start ({motivo})",
  "pintado de la imagen": "image paint",
  "estimación tras decodificar y dar tiempo a pintar": "estimate after decoding and allowing time to paint",
  "{motivo} · Gesto {gesto} ms · Desde soltar hasta el primer fotograma estimado {ms} ms":
    "{motivo} · Gesture {gesto} ms · From release to first frame, estimated {ms} ms",
  "botón": "button",
  "escena": "scene",
  "Vuelta {n}/20 · {vistas} vistas en caché · {motivo}": "Lap {n}/20 · {vistas} cached views · {motivo}",
  "heap JS no disponible": "JS heap not available",
  "{mib} MiB de heap JS": "{mib} MiB of JS heap",
  "Vueltas 1–20: caché {minimo}–{maximo} vistas": "Laps 1–20: cache {minimo}–{maximo} views",
  "heap JS {minimo}–{maximo} MiB": "JS heap {minimo}–{maximo} MiB",
  "Prueba interrumpida.": "Test interrupted.",
  "Selecciona el escenario exportado desde Studio.": "Select the scenario exported from Studio.",
  "Error al cargar el escenario: {motivo}": "Error loading the scenario: {motivo}",
  "Escenario fuera del mismo origen": "Scenario outside the same origin",
  "Manifiesto HTTP {n}": "Manifest HTTP {n}",

  // Motor: validación de escenarios
  "Manifiesto inválido: debe ser un objeto": "Invalid manifest: it must be an object",
  "Es un borrador de Studio: ábrelo en Studio y pulsa Exportar escenario": "This is a Studio draft: open it in Studio and press Export scenario",
  "Demasiadas cartelas: máximo {n}": "Too many labels: maximum {n}",
  "Demasiados nodos: máximo {n}": "Too many nodes: maximum {n}",
  "Base inválida": "Invalid base",
  "Campo {campo} inválido": "Invalid field {campo}",
  "Campo {campo} inválido: {id}": "Invalid field {campo}: {id}",
  "Identificador de nodo reservado: {id}": "Reserved node identifier: {id}",
  "Nodo inválido: {id}": "Invalid node: {id}",
  "Vista inválida en {campo}: {id}": "Invalid view in {campo}: {id}",
  "URL no permitida en {campo}: {id}": "URL not allowed in {campo}: {id}",
  "URL data: demasiado larga en {campo}: {id}": "data: URL too long in {campo}: {id}",
  "Falta la vista {id}": "Missing view {id}",
  "Salida desconocida en salidas: {id}": "Unknown exit in salidas: {id}",
  "Sin vista común: {id} → {destino}": "No view in common: {id} → {destino}",
  "Dirección inválida: {id}": "Invalid direction: {id}",
  "Cartela inválida: debe ser un objeto": "Invalid label: it must be an object",
  "Cartela inválida: campo {campo}": "Invalid label: field {campo}"
};

const TRADUCIBLES = new Set(["rumbo", "motivo", "forma"]);
// Lenguas de España: quien las usa entiende mejor el español que el inglés.
const PREFIEREN_ESPANOL = new Set(["es", "ca", "gl", "eu"]);
const CLAVE = "invisible-engine-idioma";

let actual         = "es";

const esCodigo = (valor         )                  => valor === "es" || valor === "en";
const compactar = (texto        ) => texto.replace(/\s+/g, " ").trim();

const PATRONES = Object.keys(INGLES)
  // Las que empiezan por un dato solo se usan con `t`: aquí aceptarían casi cualquier mensaje.
  .filter(clave => /^[^{]+\{/.test(clave))
  .map(clave => {
    const campos           = [];
    const fuente = clave.split(/(\{\w+\})/).map(parte => {
      const campo = /^\{(\w+)\}$/.exec(parte)?.[1];
      if (!campo) return parte.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      campos.push(campo);
      if (campo === "rumbo") return "([Nn]orte|[Ee]ste|[Ss]ur|[Oo]este)";
      if (campo === "campo") return "(\\w+)";
      return campo === "n" ? "(\\d+)" : "([\\s\\S]+?)";
    }).join("");
    return { clave, campos, expresion: new RegExp("^" + fuente + "$"), fijo: clave.replace(/\{\w+\}/g, "").length };
  })
  // Primero la más concreta: «Falta la vista {rumbo} de {nombre}.» antes que «Falta la vista {id}».
  .sort((a, b) => b.fijo - a.fijo);

function idiomaActual()         {
  return actual;
}

/** Traduce una plantilla y le pone los valores. */
function t(plantilla        , valores                                  = {})         {
  const texto = actual === "en" ? INGLES[plantilla] ?? plantilla : plantilla;
  return texto.replace(/\{(\w+)\}/g, (hueco, campo        ) => {
    if (!(campo in valores)) return hueco;
    const valor = String(valores[campo]);
    return TRADUCIBLES.has(campo) ? traducir(valor) : valor;
  });
}

/** Traduce un mensaje ya compuesto. Si no lo conoce, lo devuelve igual. */
function traducir(mensaje        )         {
  if (actual === "es") return mensaje;
  if (Object.hasOwn(INGLES, mensaje)) return INGLES[mensaje];
  for (const { clave, campos, expresion } of PATRONES) {
    const partes = expresion.exec(mensaje);
    if (partes) return t(clave, Object.fromEntries(campos.map((campo, i) => [campo, partes[i + 1]])));
  }
  return mensaje;
}

// En la primera visita, un dominio .es se abre en español y uno .com, en inglés.
const IDIOMA_DEL_DOMINIO                     = [[".es", "es"], [".com", "en"]];

/** `?idioma=` manda en esa visita; después, la última elección, el dominio y, si no decide, el navegador. */
function elegirIdioma(busqueda        , guardado               , dominio        , navegador                    )         {
  const pedido = new URLSearchParams(busqueda).get("idioma");
  if (esCodigo(pedido)) return pedido;
  if (esCodigo(guardado)) return guardado;
  const delDominio = IDIOMA_DEL_DOMINIO.find(([final]) => dominio.endsWith(final));
  if (delDominio) return delDominio[1];
  if (!navegador) return "es";
  return PREFIEREN_ESPANOL.has(navegador.toLowerCase().split("-")[0]) ? "es" : "en";
}

function leerGuardado()                {
  try { return localStorage.getItem(CLAVE); } catch { return null; }
}

const ATRIBUTOS = ["aria-label", "placeholder", "title"];

/**
 * Traduce los textos fijos de la página y conecta el botón que cambia de idioma.
 * Se llama una vez, antes de pintar. `alCambiar` repinta lo que depende del estado.
 */
function iniciarIdioma(boton             , alCambiar            )       {
  const textos                   = [];
  const atributos                              = [];
  const recorrido = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (recorrido.nextNode()) {
    const nodo = recorrido.currentNode        ;
    if (Object.hasOwn(INGLES, compactar(nodo.data)) && !nodo.parentElement?.closest("script,style")) textos.push([nodo, nodo.data]);
  }
  for (const elemento of document.body.querySelectorAll(ATRIBUTOS.map(a => "[" + a + "]").join())) {
    for (const atributo of ATRIBUTOS) {
      const valor = elemento.getAttribute(atributo);
      if (valor && Object.hasOwn(INGLES, valor)) atributos.push([elemento, atributo, valor]);
    }
  }
  function aplicar(codigo        ) {
    actual = codigo;
    document.documentElement.lang = codigo;
    for (const [nodo, original] of textos) {
      const [, antes, , despues] = /^(\s*)([\s\S]*?)(\s*)$/.exec(original) ;
      nodo.data = codigo === "es" ? original : antes + t(compactar(original)) + despues;
    }
    for (const [elemento, atributo, original] of atributos) elemento.setAttribute(atributo, t(original));
    // El botón ofrece el otro idioma, escrito en ese idioma.
    const [sigla, nombre] = codigo === "es" ? ["EN", "English"] : ["ES", "Español"];
    boton.textContent = sigla;
    boton.lang = sigla.toLowerCase();
    boton.title = nombre;
    boton.setAttribute("aria-label", sigla + " · " + nombre);
  }
  boton.onclick = () => {
    const nuevo         = actual === "es" ? "en" : "es";
    try { localStorage.setItem(CLAVE, nuevo); } catch { /* Sin almacenamiento, vale para esta visita. */ }
    try {
      const url = new URL(location.href);
      if (url.searchParams.has("idioma")) {
        url.searchParams.delete("idioma");
        history.replaceState(history.state, "", url);
      }
    } catch { /* Con file:// puede no estar permitido. */ }
    aplicar(nuevo);
    alCambiar();
  };
  aplicar(elegirIdioma(location.search, leerGuardado(), location.hostname, navigator.language));
}

return { INGLES, idiomaActual, t, traducir, elegirIdioma, iniciarIdioma };
})();
