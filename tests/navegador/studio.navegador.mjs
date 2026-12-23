// Pruebas del guardado automático de Studio en Chromium.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { crearServidor } from "../../servir-visor.mjs";

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVR4nGP4z8DA8J8BAAf/Af8Bf4mnAAAAAElFTkSuQmCC";
const ESTADO_GUARDADO = "Borrador guardado automáticamente";
const ESTADO_RESTAURADO = "Borrador restaurado";

let navegador;
let servidor;
let origen;

before(async () => {
  servidor = crearServidor({ env: {} });
  await new Promise(resolve => servidor.listen(0, "127.0.0.1", resolve));
  origen = "http://127.0.0.1:" + servidor.address().port;
  navegador = await chromium.launch();
});

after(async () => {
  await navegador?.close();
  servidor?.closeAllConnections();
  servidor?.close();
});

async function abrirStudio(t, contexto) {
  const pagina = await contexto.newPage();
  pagina.setDefaultTimeout(10_000);
  t.after(() => pagina.close().catch(() => {}));
  const errores = [];
  pagina.on("pageerror", error => errores.push(error.message));
  pagina.on("console", mensaje => {
    if (mensaje.type() === "error" && !mensaje.location().url.endsWith("/favicon.ico")) {
      errores.push(mensaje.text());
    }
  });
  await pagina.goto(origen + "/studio/index.html");
  return { pagina, errores };
}

async function nuevoContexto(t) {
  const contexto = await navegador.newContext({ locale: "es-ES" });
  t.after(() => contexto.close());
  return contexto;
}

const esperarEstado = (pagina, texto) =>
  pagina.waitForFunction(esperado => document.getElementById("status").textContent.includes(esperado), texto);

async function cambiarTitulo(pagina, texto) {
  await pagina.locator("#title").fill(texto);
  await pagina.locator("#title").press("Tab");
}

const avisaAlCerrar = pagina =>
  pagina.evaluate(() => {
    const evento = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(evento);
    return evento.defaultPrevented;
  });

async function subirFoto(pagina) {
  const [selector] = await Promise.all([
    pagina.waitForEvent("filechooser"),
    pagina.click("#upload")
  ]);
  await selector.setFiles({ name: "foto.png", mimeType: "image/png", buffer: Buffer.from(PNG, "base64") });
}

const leerGuardado = (pagina, clave = "borrador") =>
  pagina.evaluate(
    clave =>
      new Promise((resolve, reject) => {
        const solicitud = indexedDB.open("invisible-engine-studio", 1);
        solicitud.onerror = () => reject(solicitud.error);
        solicitud.onsuccess = () => {
          const db = solicitud.result;
          const transaccion = db.transaction("borradores", "readonly");
          const peticion = transaccion.objectStore("borradores").get(clave);
          peticion.onerror = () => reject(peticion.error);
          peticion.onsuccess = () => {
            db.close();
            resolve(peticion.result ?? null);
          };
        };
      }),
    clave
  );

test("Guardado automático: editar, deshacer, subir foto, recargar y restaurar", async t => {
  const contexto = await nuevoContexto(t);
  const { pagina, errores } = await abrirStudio(t, contexto);

  await cambiarTitulo(pagina, "Mapa guardado");
  assert.equal(await avisaAlCerrar(pagina), true, "avisa mientras el guardado está pendiente");
  await esperarEstado(pagina, ESTADO_GUARDADO);
  assert.equal(await avisaAlCerrar(pagina), false);

  await pagina.click("#undo");
  await pagina.waitForFunction(() => document.getElementById("title").value === "Mi primer mapa");
  await esperarEstado(pagina, ESTADO_GUARDADO);
  await pagina.reload();
  await esperarEstado(pagina, ESTADO_RESTAURADO);
  assert.equal(await pagina.inputValue("#title"), "Mi primer mapa");
  assert.equal(await pagina.evaluate(() => dirty), true);
  assert.equal(await avisaAlCerrar(pagina), false);

  await cambiarTitulo(pagina, "Mapa final");
  await esperarEstado(pagina, ESTADO_GUARDADO);
  await subirFoto(pagina);
  await pagina.waitForFunction(() => !document.getElementById("photo").hidden);
  await pagina.waitForFunction(() => !autoguardado.debeAvisarAlCerrar());
  assert.match(await pagina.textContent("#status"), /Vista añadida/, "guardar no tapa otros mensajes");

  await pagina.reload();
  await esperarEstado(pagina, ESTADO_RESTAURADO);
  assert.equal(await pagina.inputValue("#title"), "Mapa final");
  assert.equal(await pagina.getAttribute("#photo", "hidden"), null);
  assert.match(await pagina.getAttribute("#photo", "src"), /^data:image\/png;base64,/);
  assert.equal(await pagina.evaluate(() => dirty), true);
  assert.equal(await avisaAlCerrar(pagina), false);
  assert.deepEqual(errores, []);
});

test("Studio no admite ediciones hasta recuperar el borrador", async t => {
  const contexto = await nuevoContexto(t);
  const primera = await abrirStudio(t, contexto);
  await cambiarTitulo(primera.pagina, "Con muchas fotos");
  await esperarEstado(primera.pagina, ESTADO_GUARDADO);
  await primera.pagina.close();

  await contexto.addInitScript(() => {
    const original = IDBFactory.prototype.open;
    window.soltar = [];
    IDBFactory.prototype.open = function (...args) {
      const solicitud = original.apply(this, args);
      let manejador;
      Object.defineProperty(solicitud, "onsuccess", { set: f => { manejador = f; } });
      solicitud.addEventListener("success", e => window.soltar.push(() => manejador.call(solicitud, e)));
      return solicitud;
    };
  });
  const { pagina, errores } = await abrirStudio(t, contexto);
  await pagina.waitForFunction(() => window.soltar.length > 0);
  assert.equal(await pagina.evaluate(() => document.body.inert), true);
  await pagina.evaluate(() => window.soltar.forEach(f => f()));
  await esperarEstado(pagina, ESTADO_RESTAURADO);
  assert.equal(await pagina.evaluate(() => document.body.inert), false);
  assert.equal(await pagina.inputValue("#title"), "Con muchas fotos");
  assert.deepEqual(errores, []);
});

test("Nuevo: cancelar no toca el borrador y aceptar lo sustituye", async t => {
  const contexto = await nuevoContexto(t);
  const { pagina, errores } = await abrirStudio(t, contexto);
  await cambiarTitulo(pagina, "Antes de reiniciar");
  await esperarEstado(pagina, ESTADO_GUARDADO);

  let mensaje = "";
  pagina.once("dialog", dialogo => {
    mensaje = dialogo.message();
    dialogo.dismiss();
  });
  await pagina.click("#reset");
  await pagina.waitForTimeout(200);
  assert.match(mensaje, /Descartar/);
  assert.equal(await pagina.inputValue("#title"), "Antes de reiniciar");

  await pagina.reload();
  await esperarEstado(pagina, ESTADO_RESTAURADO);
  assert.equal(await pagina.inputValue("#title"), "Antes de reiniciar");

  pagina.once("dialog", dialogo => dialogo.accept());
  const alSustituir = await pagina.evaluate(() => {
    document.getElementById("reset").click();
    const evento = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(evento);
    return evento.defaultPrevented;
  });
  assert.equal(alSustituir, true, "avisa si se cierra antes de sustituir el borrador");
  await pagina.waitForFunction(() => document.getElementById("title").value === "Mi primer mapa");
  await esperarEstado(pagina, ESTADO_GUARDADO);

  await pagina.reload();
  await esperarEstado(pagina, ESTADO_RESTAURADO);
  assert.equal(await pagina.inputValue("#title"), "Mi primer mapa");
  assert.equal(await pagina.evaluate(() => dirty), true);
  assert.deepEqual(errores, []);
});

test("Sin IndexedDB Studio funciona y avisa una vez de que no puede guardar", async t => {
  const contexto = await nuevoContexto(t);
  await contexto.addInitScript(() => {
    Object.defineProperty(window, "indexedDB", { configurable: true, value: undefined });
  });
  const { pagina, errores } = await abrirStudio(t, contexto);
  await esperarEstado(pagina, "No se puede guardar automáticamente");
  assert.equal(await pagina.getAttribute("#status", "class"), "warning");
  assert.equal(await pagina.inputValue("#title"), "Mi primer mapa");

  await cambiarTitulo(pagina, "Sin almacén");
  assert.equal(await pagina.inputValue("#title"), "Sin almacén");
  await pagina.waitForTimeout(1200);
  assert.equal(await avisaAlCerrar(pagina), true);

  await Promise.all([pagina.waitForEvent("download"), pagina.click("#save")]);
  assert.equal(await avisaAlCerrar(pagina), false, "ya descargado, no hay nada que perder");
  assert.deepEqual(errores, []);
});

test("Con dos pestañas solo guarda la primera y la otra avisa sin sobrescribir", async t => {
  const contexto = await nuevoContexto(t);
  const primera = await abrirStudio(t, contexto);
  await cambiarTitulo(primera.pagina, "Pestaña uno");
  await esperarEstado(primera.pagina, ESTADO_GUARDADO);

  const segunda = await abrirStudio(t, contexto);
  await esperarEstado(segunda.pagina, "Otra pestaña");
  assert.equal(await segunda.pagina.getAttribute("#status", "class"), "warning");

  await cambiarTitulo(segunda.pagina, "Pestaña dos");
  await segunda.pagina.waitForTimeout(1300);
  assert.equal(await segunda.pagina.inputValue("#title"), "Pestaña dos");

  await primera.pagina.reload();
  await esperarEstado(primera.pagina, ESTADO_RESTAURADO);
  assert.equal(await primera.pagina.inputValue("#title"), "Pestaña uno");
  assert.deepEqual(primera.errores, []);
  assert.deepEqual(segunda.errores, []);
});

test("Un borrador guardado dañado no impide arrancar ni se borra sin avisar", async t => {
  const contexto = await nuevoContexto(t);
  const semilla = await contexto.newPage();
  await semilla.goto(origen + "/index.html");
  await semilla.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const solicitud = indexedDB.open("invisible-engine-studio", 1);
        solicitud.onupgradeneeded = () => {
          if (!solicitud.result.objectStoreNames.contains("borradores")) {
            solicitud.result.createObjectStore("borradores");
          }
        };
        solicitud.onerror = () => reject(solicitud.error);
        solicitud.onsuccess = () => {
          const db = solicitud.result;
          const transaccion = db.transaction("borradores", "readwrite");
          transaccion.objectStore("borradores").put("{borrador roto", "borrador");
          transaccion.oncomplete = () => {
            db.close();
            resolve();
          };
          transaccion.onerror = () => reject(transaccion.error);
        };
      })
  );
  await semilla.close();

  const { pagina, errores } = await abrirStudio(t, contexto);
  await esperarEstado(pagina, "dañado");
  assert.equal(await pagina.getAttribute("#status", "class"), "warning");
  assert.equal(await pagina.inputValue("#title"), "Mi primer mapa");
  await pagina.waitForTimeout(1300);
  assert.equal(await leerGuardado(pagina), "{borrador roto");
  assert.equal(await leerGuardado(pagina, "borrador-apartado"), "{borrador roto");

  await cambiarTitulo(pagina, "Después del daño");
  await esperarEstado(pagina, ESTADO_GUARDADO);
  assert.equal(JSON.parse(await leerGuardado(pagina)).title, "Después del daño");
  assert.equal(await leerGuardado(pagina, "borrador-apartado"), "{borrador roto");
  assert.deepEqual(errores, []);
});

const PNG_VERTICAL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAACCAIAAAAW4yFwAAAADklEQVR4nGNQ0XZjAGIABGwBK6yBzWsAAAAASUVORK5CYII=";
const IMAGEN_HORIZONTAL = "data:image/png;base64," + PNG;
const IMAGEN_VERTICAL = "data:image/png;base64," + PNG_VERTICAL;

async function subirImagen(pagina, base64, nombre = "foto.png") {
  const [selector] = await Promise.all([
    pagina.waitForEvent("filechooser"),
    pagina.click("#upload")
  ]);
  await selector.setFiles({ name: nombre, mimeType: "image/png", buffer: Buffer.from(base64, "base64") });
}

function borradorCompleto(links = [[1, 2]]) {
  const imagenes = { 0: IMAGEN_HORIZONTAL, 1: IMAGEN_HORIZONTAL, 2: IMAGEN_HORIZONTAL, 3: IMAGEN_HORIZONTAL };
  return {
    format: "invisible-studio/0.1",
    title: "Galería de prueba",
    start: { id: 1, d: 0 },
    nodes: [
      { id: 1, name: "Umbral", x: 0, y: 0, images: { ...imagenes } },
      { id: 2, name: "Esquina", x: 1, y: 0, images: { ...imagenes } }
    ],
    links
  };
}

async function cargarBorrador(pagina, borrador) {
  await pagina.setInputFiles("#json", {
    name: "borrador.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(borrador))
  });
  await pagina.waitForFunction(titulo => document.getElementById("title").value === titulo, borrador.title);
}

test("Studio: pestañas accesibles, roving tabindex y flechas sin atajos de recorrido", async t => {
  const contexto = await nuevoContexto(t);
  const { pagina, errores } = await abrirStudio(t, contexto);
  const pestañas = pagina.locator('[role="tab"]');
  await pestañas.first().waitFor();
  assert.equal(await pestañas.count(), 3);
  assert.deepEqual(
    (await pestañas.allTextContents()).map(texto => texto.replace(/\d+/g, "").trim()),
    ["Posición", "Imágenes", "Pendientes"]
  );
  const estado = await pagina.evaluate(() =>
    [...document.querySelectorAll('[role="tab"]')].map(tab => ({
      seleccionada: tab.getAttribute("aria-selected"),
      tabindex: tab.getAttribute("tabindex"),
      controls: tab.getAttribute("aria-controls"),
      panel: document.getElementById(tab.getAttribute("aria-controls"))?.getAttribute("role"),
      oculto: document.getElementById(tab.getAttribute("aria-controls"))?.hidden
    }))
  );
  assert.deepEqual(estado.map(e => e.seleccionada), ["true", "false", "false"]);
  assert.deepEqual(estado.map(e => e.tabindex), ["0", "-1", "-1"]);
  for (const e of estado) {
    assert.ok(e.controls, "cada pestaña declara aria-controls");
    assert.equal(e.panel, "tabpanel");
    assert.equal(e.oculto, e.seleccionada !== "true");
  }
  const activa = () => pagina.evaluate(() => document.activeElement?.id);
  await pestañas.first().focus();
  await pagina.keyboard.press("ArrowRight");
  assert.equal(await activa(), "tab-imagenes");
  assert.equal(await pestañas.nth(1).getAttribute("aria-selected"), "true");
  assert.equal(await pestañas.nth(1).getAttribute("tabindex"), "0");
  assert.equal(await pestañas.nth(0).getAttribute("tabindex"), "-1");
  assert.equal(await pagina.isVisible("#panel-imagenes"), true);
  assert.equal(await pagina.isVisible("#panel-posicion"), false);
  await pagina.keyboard.press("End");
  assert.equal(await activa(), "tab-pendientes");
  await pagina.keyboard.press("Home");
  assert.equal(await activa(), "tab-posicion");
  await pagina.keyboard.press("ArrowLeft");
  assert.equal(await activa(), "tab-pendientes");
  assert.equal(await pagina.isVisible("#balance"), true);

  await pagina.getByRole("tab", { name: /Posición/ }).click();
  await subirImagen(pagina, PNG, "horizontal.png");
  await pagina.waitForFunction(() => !document.getElementById("photo").hidden);
  await pagina.click("#preview");
  assert.equal(await pagina.evaluate(() => document.body.classList.contains("tour")), true);
  const donde = await pagina.textContent("#where");
  await pagina.evaluate(() => {
    const tab = document.querySelector('[role="tab"]');
    tab.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
  });
  await pagina.waitForTimeout(100);
  assert.equal(await pagina.textContent("#where"), donde, "las flechas en las pestañas no mueven el recorrido");
  assert.deepEqual(errores, []);
});

test("Studio: el aviso de orientación abre la pestaña Imágenes con la guía", async t => {
  const contexto = await nuevoContexto(t);
  const { pagina, errores } = await abrirStudio(t, contexto);
  await subirImagen(pagina, PNG_VERTICAL, "vertical.png");
  await esperarEstado(pagina, "Foto vertical");
  assert.equal(await pagina.getAttribute("#status", "class"), "warning");
  assert.match(await pagina.textContent("#status"), /Consulta la guía de captura/);
  const imagenes = pagina.getByRole("tab", { name: /Imágenes/ });
  assert.equal(await imagenes.getAttribute("aria-selected"), "true");
  assert.equal(await pagina.isVisible("#panel-imagenes"), true);
  assert.equal(await pagina.$eval("#guide", guia => guia.open), true);
  assert.equal(await pagina.isVisible("#guide"), true);
  assert.deepEqual(errores, []);
});

test("Studio: Pendientes muestra el estado vacío y el error de revisión en su pestaña", async t => {
  const contexto = await nuevoContexto(t);
  const { pagina, errores } = await abrirStudio(t, contexto);
  await cargarBorrador(pagina, borradorCompleto());
  await pagina.getByRole("tab", { name: /Pendientes/ }).click();
  await pagina.waitForFunction(() =>
    document.getElementById("balance").textContent === "Listo para exportar · Comprueba el solape y los caminos");
  assert.equal(await pagina.isVisible("#balance"), true);
  assert.equal(await pagina.locator("#pendientes button").count(), 0);

  const pagina2 = await contexto.newPage();
  t.after(() => pagina2.close().catch(() => {}));
  const errores2 = [];
  pagina2.on("pageerror", error => errores2.push(error.message));
  await pagina2.goto(origen + "/studio/index.html");
  await pagina2.waitForFunction(() => !document.body.inert);
  await cargarBorrador(pagina2, borradorCompleto([[1, 2], [2, 1]]));
  await pagina2.getByRole("tab", { name: /Pendientes/ }).click();
  assert.match(await pagina2.textContent("#balance"), /Enlace duplicado/);
  assert.equal(await pagina2.isVisible("#balance"), true);
  assert.deepEqual(errores, []);
  assert.deepEqual(errores2, []);
});

test("Studio: espacio visible entre título y banco, ayuda y pendientes, y encabezado y botones", async t => {
  const contexto = await nuevoContexto(t);
  const { pagina, errores } = await abrirStudio(t, contexto);
  await pagina.getByRole("tab", { name: /Imágenes/ }).click();
  const tituloBanco = await pagina.evaluate(() => {
    const titulo = document.getElementById("title").getBoundingClientRect();
    const banco = [...document.querySelectorAll("#panel-imagenes h2")]
      .find(h => h.textContent.includes("Banco de imágenes"))?.getBoundingClientRect();
    return banco ? banco.top - titulo.bottom : NaN;
  });
  assert.ok(tituloBanco >= 8, "espacio entre el título y el banco: " + tituloBanco);
  await pagina.getByRole("tab", { name: /Pendientes/ }).click();
  const huecos = await pagina.evaluate(() => {
    const balance = document.getElementById("balance").getBoundingClientRect();
    const ayuda = document.getElementById("parcialesAyuda").getBoundingClientRect();
    const boton = document.querySelector("#pendientes button")?.getBoundingClientRect();
    return {
      ayudaBalance: balance.top - ayuda.bottom,
      balanceBoton: boton ? boton.top - balance.bottom : NaN
    };
  });
  assert.ok(huecos.ayudaBalance >= 8, "espacio entre la ayuda y Pendientes: " + huecos.ayudaBalance);
  assert.ok(huecos.balanceBoton >= 8, "espacio entre Pendientes y sus botones: " + huecos.balanceBoton);
  assert.deepEqual(errores, []);
});

for (const ancho of [320, 390, 850]) {
  test("Studio: sin desbordamiento horizontal a " + ancho + " px", async t => {
    const contexto = await navegador.newContext({ locale: "es-ES", viewport: { width: ancho, height: 844 } });
    t.after(() => contexto.close());
    const { pagina, errores } = await abrirStudio(t, contexto);
    await pagina.waitForFunction(() => !document.body.inert);
    const sinDesborde = async donde => {
      const medida = await pagina.evaluate(() => ({
        documento: document.documentElement.scrollWidth,
        cuerpo: document.body.scrollWidth,
        ventana: innerWidth
      }));
      assert.ok(
        medida.documento <= medida.ventana && medida.cuerpo <= medida.ventana,
        donde + ": " + JSON.stringify(medida)
      );
    };
    await sinDesborde("inicio");
    for (const nombre of [/Posición/, /Imágenes/, /Pendientes/]) {
      await pagina.getByRole("tab", { name: nombre }).click();
      await sinDesborde("pestaña " + nombre.source);
    }
    if (ancho <= 850 && await pagina.locator(".menu > summary").isVisible()) {
      await pagina.locator(".menu > summary").click();
      await sinDesborde("menú Proyecto");
    }
    assert.deepEqual(errores, []);
  });
}

test("Studio: campo de posición con estilo, foto completa y puntos conectados destacados", async t => {
  const contexto = await navegador.newContext({ locale: "es-ES", viewport: { width: 1440, height: 1000 } });
  t.after(() => contexto.close());
  const { pagina, errores } = await abrirStudio(t, contexto);
  await pagina.waitForFunction(() => !document.body.inert);
  const campo = await pagina.evaluate(() => {
    const estilo = getComputedStyle(document.getElementById("name"));
    return { alto: document.getElementById("name").offsetHeight, borde: estilo.borderTopStyle };
  });
  assert.ok(campo.alto >= 44 && campo.borde === "solid", JSON.stringify(campo));
  // Recortar la foto escondería los bordes que hay que comparar.
  assert.equal(await pagina.evaluate(() => getComputedStyle(document.getElementById("photo")).objectFit), "contain");
  // Amarillo significa «hay camino», no «hacia aquí miras».
  assert.equal(await pagina.locator("#directions .si").count(), 0);
  // El texto de ayuda nombra el color real de los bordes que se comparan.
  await pagina.click("#check");
  assert.match(await pagina.locator("#review > p").textContent(), /bordes amarillos/);
  const bordes = await pagina.evaluate(() => {
    const [a, b] = document.querySelectorAll("#pair > div");
    return [getComputedStyle(a).borderRightColor, getComputedStyle(b).borderLeftColor];
  });
  assert.deepEqual(bordes, ["rgb(245, 211, 78)", "rgb(245, 211, 78)"]);
  assert.deepEqual(errores, []);
});

test("Studio: el recorrido en móvil ocupa el ancho y separa los botones", async t => {
  const contexto = await navegador.newContext({ locale: "es-ES", viewport: { width: 390, height: 844 } });
  t.after(() => contexto.close());
  const { pagina, errores } = await abrirStudio(t, contexto);
  await pagina.waitForFunction(() => !document.body.inert);
  await subirFoto(pagina);
  await pagina.click("#preview");
  await pagina.locator("#walk button").first().waitFor();
  const medida = await pagina.evaluate(() => {
    const escena = document.getElementById("stage").getBoundingClientRect();
    const [a, b] = [...document.querySelectorAll("#walk button")].map(x => x.getBoundingClientRect());
    return { izquierda: escena.left, derecha: innerWidth - escena.right, hueco: b.left - a.right };
  });
  assert.equal(medida.izquierda, medida.derecha, JSON.stringify(medida));
  assert.ok(medida.hueco >= 8, JSON.stringify(medida));
  assert.deepEqual(errores, []);
});

// Palabras que solo salen en los textos en español de la interfaz.
const ESPANOL = /[áéíóúñ¿¡]|\b(vista|vistas|foto|fotos|posición|posiciones|imagen|abrir|guardar|falta|girar|norte|oeste|sur|este|entrada|mapa|para|desde)\b/i;

const textosVisibles = pagina => pagina.evaluate(() => {
  const textos = [];
  const recorrido = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (recorrido.nextNode()) {
    const padre = recorrido.currentNode.parentElement;
    if (!padre.closest("script,style,#idioma")) textos.push(recorrido.currentNode.data.trim());
  }
  for (const elemento of document.querySelectorAll("[aria-label],[placeholder],[title],[alt]")) {
    if (elemento.id === "idioma") continue;
    for (const a of ["aria-label", "placeholder", "title", "alt"]) textos.push(elemento.getAttribute(a) ?? "");
  }
  for (const id of ["title", "name"]) textos.push(document.getElementById(id).value);
  return textos.filter(Boolean);
});

test("Studio: un navegador en inglés lo abre todo en inglés, también lo que se crea", async t => {
  const contexto = await navegador.newContext({ locale: "en-GB" });
  t.after(() => contexto.close());
  const { pagina, errores } = await abrirStudio(t, contexto);
  await pagina.waitForFunction(() => !document.body.inert);
  const revisar = async momento => {
    const enEspanol = (await textosVisibles(pagina)).filter(texto => ESPANOL.test(texto));
    assert.deepEqual(enEspanol, [], momento);
  };
  assert.equal(await pagina.evaluate(() => document.documentElement.lang), "en");
  assert.equal(await pagina.locator("#title").inputValue(), "My first map");
  await revisar("al abrir");
  await subirFoto(pagina);
  await esperarEstado(pagina, "View added");
  const [selector] = await Promise.all([
    pagina.waitForEvent("filechooser"),
    pagina.click("#directions button >> nth=0").then(() => pagina.click("#go"))
  ]);
  await selector.setFiles({ name: "foto.png", mimeType: "image/png", buffer: Buffer.from(PNG, "base64") });
  await pagina.waitForFunction(() => document.getElementById("name").value === "Position 2");
  await pagina.click("#check");
  await revisar("al comparar bordes");
  await pagina.click("#closeReview");
  await pagina.click("#preview");
  await pagina.locator("#walk button").first().click();
  await esperarEstado(pagina, "is missing");
  await revisar("al recorrer");
  assert.deepEqual(errores, []);
});

test("Studio: cambiar de idioma conserva el trabajo, el aviso y la elección", async t => {
  const contexto = await nuevoContexto(t);
  const { pagina, errores } = await abrirStudio(t, contexto);
  await pagina.waitForFunction(() => !document.body.inert);
  await cambiarTitulo(pagina, "Casa Norte");
  await esperarEstado(pagina, ESTADO_GUARDADO);
  await pagina.click("#idioma");
  await esperarEstado(pagina, "Draft saved automatically");
  assert.equal(await pagina.locator("#idioma").getAttribute("aria-label"), "ES · Español");
  assert.equal(await pagina.locator("#title").inputValue(), "Casa Norte");
  assert.equal(await pagina.locator("#name").inputValue(), "Entrada", "un nombre ya creado es del usuario");
  assert.equal(await pagina.locator("#undo").isEnabled(), true);
  await pagina.reload();
  await esperarEstado(pagina, "Draft restored");
  // La dirección manda en esa visita, pero el botón vuelve a decidir.
  await pagina.goto(origen + "/studio/index.html?idioma=es");
  await esperarEstado(pagina, ESTADO_RESTAURADO);
  assert.equal(await pagina.evaluate(() => document.documentElement.lang), "es");
  assert.equal(await pagina.locator("#reset").textContent(), "Nuevo");
  await pagina.click("#idioma");
  assert.equal(new URL(pagina.url()).search, "");
  assert.equal(await pagina.locator("#reset").textContent(), "New");
  assert.deepEqual(errores, []);
});

test("Studio: el idioma y el visor quedan a la derecha, separados de las acciones del proyecto", async t => {
  const contexto = await nuevoContexto(t);
  const { pagina } = await abrirStudio(t, contexto);
  await pagina.waitForFunction(() => !document.body.inert);
  const caja = id => pagina.locator(id).boundingBox();
  for (const locale of ["es", "en"]) {
    for (const ancho of [1440, 1212, 1181, 1180, 900, 851, 390, 320]) {
      await pagina.setViewportSize({ width: ancho, height: 844 });
      const movil = ancho <= 850;
      if (movil) await pagina.locator(".menu > summary").click();
      const [exportar, visor, idioma, recorrer] = [await caja("#exportar"), await caja("#visor"), await caja("#idioma"), await caja("#preview")];
      const donde = locale + " " + ancho;
      if (movil) {
        assert.ok(visor.y - (exportar.y + exportar.height) > 12, donde + ": separados en el menú");
        await pagina.locator(".menu > summary").click();
      } else {
        assert.ok(visor.x - (exportar.x + exportar.width) >= 32, donde + ": separados de exportar");
        assert.ok(idioma.x > visor.x && recorrer.x > idioma.x && recorrer.x - (idioma.x + idioma.width) <= 24, donde + ": junto a Recorrer");
        const nuevo = await caja("#reset");
        for (const otra of [nuevo, exportar, idioma]) assert.ok(Math.abs(otra.y - recorrer.y) < 2, donde + ": en la misma fila");
      }
      for (const { height } of [visor, idioma]) assert.ok(height > 43.9, donde + ": alto " + height);
      const apretadas = await pagina.locator("[role=tab]").evaluateAll(pestanas => pestanas.filter(p => {
        const texto = document.createRange();
        texto.selectNodeContents(p);
        const dentro = texto.getBoundingClientRect(), fuera = p.getBoundingClientRect();
        return dentro.left < fuera.left + 2 || dentro.right > fuera.right - 2;
      }).map(p => p.textContent));
      assert.deepEqual(apretadas, [], donde + ": pestañas");
      assert.equal(await pagina.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, donde + ": desborda");
    }
    await pagina.setViewportSize({ width: 1440, height: 844 });
    if (locale === "es") await pagina.click("#idioma");
  }
});

test("Studio: se vuelve al visor y el borrador sigue ahí al regresar", async t => {
  const contexto = await nuevoContexto(t);
  const { pagina } = await abrirStudio(t, contexto);
  await pagina.waitForFunction(() => !document.body.inert);
  await cambiarTitulo(pagina, "Casa Norte");
  await esperarEstado(pagina, ESTADO_GUARDADO);
  await pagina.getByRole("link", { name: "Ir al visor" }).click();
  await pagina.waitForURL("**/index.html");
  await pagina.getByRole("link", { name: "Crear con Studio" }).click();
  await esperarEstado(pagina, ESTADO_RESTAURADO);
  assert.equal(await pagina.locator("#title").inputValue(), "Casa Norte");
});
