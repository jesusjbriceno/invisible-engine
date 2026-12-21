import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext, runInNewContext } from "node:vm";
import { preparar, resolver, seleccionar } from "../visor/motor.js";

const script = readFileSync(new URL("../visor/studio/exportar.js",import.meta.url),"utf8");
const revisar = runInNewContext(script + "\nrevisarEscenario");
function proyecto() {
  const images = {0:"n.jpg",1:"e.jpg",2:"s.jpg",3:"o.jpg"};
  return {
    title:"Prueba", start:{id:5,d:3}, links:[[5,2]],
    nodes:[
      {id:5,name:"Inicio",x:1,y:0,images:{...images}},
      {id:2,name:"Fin",x:0,y:0,images:{...images}}
    ]
  };
}

test("Studio convierte orientaciones y conserva el camino de vuelta",()=>{
  const datos = JSON.parse(JSON.stringify(revisar(proyecto()).escenario));
  const e = preparar(datos,"https://example.org/");
  assert.equal(e.inicio.rumbo,270);
  assert.equal(e.nodos.p5.vistas[270],"https://example.org/o.jpg");
  const fin = resolver(e,e.inicio,"avanzar").destino;
  assert.equal(fin.nodo,"p2");
  assert.deepEqual(resolver(e,fin,"retroceder").destino,e.inicio);
});

test("Studio localiza vistas pendientes y posiciones aisladas",()=>{
  const p = proyecto();
  delete p.nodes[0].images[2];
  p.links = [];
  const {errores,escenario} = revisar(p);
  assert.equal(escenario,undefined);
  assert.equal(errores.length,2);
  assert.equal(errores[0].id,5);
  assert.equal(errores[0].d,2);
  assert.equal(errores[1].id,2);
});

test("Studio rechaza enlaces repetidos y diagonales",()=>{
  const p = proyecto();
  p.links.push([2,5]);
  assert.throws(()=>revisar(p),/duplicado/);
  p.nodes[1].y=1;
  assert.throws(()=>revisar(p),/cuadrícula/);
});

test("Vistas opuestas permiten media vuelta sin inventar una intermedia",()=>{
  const p = proyecto();
  p.vistasParciales = true;
  for (const n of p.nodes) n.images = {1:"e.jpg",3:"o.jpg"};
  const e = preparar(revisar(p).escenario,"https://example.org/");
  e.nodos.p5.intermedias = {225:"intermedia.jpg"};
  for (const giro of ["girarIzq","girarDer"]) {
    const destino = resolver(e,e.inicio,giro).destino;
    assert.equal(destino.rumbo,90);
    assert.equal(seleccionar(e,e.inicio,destino).intermedia,undefined);
    assert.equal(resolver(e,destino,giro).destino.rumbo,270);
  }
});

test("Una vista permite avanzar y volver, y bloquea el giro y pasos sin imagen",()=>{
  const p = proyecto();
  p.vistasParciales = true;
  p.nodes[0].images = {3:"o.jpg",0:"n.jpg"};
  p.nodes[1].images = {3:"o.jpg"};
  const e = preparar(revisar(p).escenario,"https://example.org/");
  const fin = resolver(e,e.inicio,"avanzar").destino;
  assert.equal(resolver(e,fin,"girarDer").tipo,"bloqueado");
  assert.equal(resolver(e,fin,"retroceder").destino.nodo,"p5");
  const norte = resolver(e,e.inicio,"girarDer").destino;
  assert.equal(resolver(e,norte,"pasoIzq").tipo,"bloqueado");
  assert.equal(norte.rumbo,0);
});

test("Las vistas parciales exigen inicio visible, una foto por nodo y rumbo compartido",()=>{
  const p = proyecto();
  p.vistasParciales = true;
  p.nodes[0].images = {1:"e.jpg"};
  assert.match(revisar(p).errores[0].motivo,/inicial/);
  p.start.d = 1;
  p.nodes[1].images = {};
  assert.equal(revisar(p).escenario,undefined);
  p.nodes[1].images = {3:"o.jpg"};
  assert.match(revisar(p).errores[0].motivo,/común/);
  p.nodes[1].images[1] = "e.jpg";
  const e = revisar(p).escenario;
  delete e.nodos.p2.vistas[90];
  assert.throws(()=>preparar(e,"https://example.org/"),/Sin vista común/);
});

const imagen = {
  jpeg: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
  png: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==",
  webp: "data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=",
  avif: "data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWY="
};

function borradorExportable() {
  return {
    format: "invisible-studio/0.1",
    title: "Prueba",
    start: { id: 5, d: 3 },
    nodes: [
      { id: 5, name: "Inicio", x: 1, y: 0, images: { 0: imagen.jpeg, 1: imagen.png, 2: imagen.webp, 3: imagen.avif } },
      { id: 2, name: "Fin", x: 0, y: 0, images: { 0: imagen.jpeg, 1: imagen.png, 2: imagen.webp, 3: imagen.avif } }
    ],
    links: [[5, 2]]
  };
}

function cargarClasico(...archivos) {
  const contexto = createContext({ console, URL });
  for (const archivo of archivos) {
    runInContext(readFileSync(new URL(archivo, import.meta.url), "utf8"), contexto);
  }
  return {
    evaluar(codigo) { return runInContext(codigo, contexto); },
    con(locales, codigo) {
      Object.assign(contexto, locales);
      return runInContext(codigo, contexto);
    }
  };
}

test("revisarEscenario conserva cartelas e intermedias sin mutar el borrador", () => {
  const p = borradorExportable();
  p.nodes[0].intermedias = { 45: imagen.webp, 315: imagen.avif };
  p.cartelas = [{ vista: { nodo: "p5", rumbo: 270 }, rect: [0.1, 0.2, 0.3, 0.4], titulo: "Obra", texto: "Detalle" }];
  const antes = JSON.stringify(p);
  const { escenario } = revisar(p);
  assert.equal(JSON.stringify(p), antes);
  assert.deepEqual(JSON.parse(JSON.stringify(escenario.cartelas)), p.cartelas);
  assert.deepEqual(JSON.parse(JSON.stringify(escenario.nodos.p5.intermedias)), p.nodes[0].intermedias);
  escenario.nodos.p5.intermedias[45] = "cambio";
  escenario.cartelas[0].titulo = "Otro";
  assert.equal(JSON.stringify(p), antes);
  assert.equal(escenario.version, 1);
  assert.equal(escenario.titulo, "Prueba");
  assert.equal(escenario.nodos.p5.intermedias[315], imagen.avif);
  assert.equal(escenario.cartelas[0].titulo, "Otro");
  const nuevo = revisar(p).escenario;
  assert.equal(nuevo.nodos.p5.intermedias[45], imagen.webp);
  assert.equal(nuevo.cartelas[0].titulo, "Obra");
});

test("ExportarStudio valida el escenario final con el motor canónico y una copia fresca", () => {
  const p = borradorExportable();
  p.nodes[0].intermedias = { 45: imagen.webp };
  p.cartelas = [{ vista: { nodo: "p5", rumbo: 270 }, rect: [0, 0, 1, 1], titulo: "Cartela", texto: "" }];
  const antes = JSON.stringify(p);
  const { con } = cargarClasico("../visor/studio/motor.js", "../visor/studio/exportar.js");
  const resultado = con({ p }, "ExportarStudio.exportarEscenario(p, 'https://example.org/')");
  assert.equal(JSON.stringify(p), antes);
  assert.deepEqual(JSON.parse(JSON.stringify(resultado.errores)), []);
  const escenario = JSON.parse(JSON.stringify(resultado.escenario));
  assert.equal(preparar(escenario, "https://example.org/").titulo, "Prueba");
  assert.equal(resultado.escenario.nodos.p5.intermedias[45], imagen.webp);
  assert.equal(resultado.escenario.cartelas[0].titulo, "Cartela");

  const relativo = {
    version: 1,
    titulo: "Relativo",
    inicio: { nodo: "a", rumbo: 0 },
    nodos: {
      a: { nombre: "A", xy: [0, 0], salidas: {}, vistas: { 0: "a.jpg", 90: "b.jpg", 180: "c.jpg", 270: "d.jpg" } }
    }
  };
  const antesRelativo = JSON.stringify(relativo);
  const validado = con({ relativo }, "ExportarStudio.validarEscenario(relativo, 'https://example.org/')");
  assert.equal(JSON.stringify(relativo), antesRelativo);
  assert.equal(validado.nodos.a.vistas[0], "a.jpg");
});

test("validarEscenario valida una copia separada y devuelve otra con las referencias originales", () => {
  const relativo = {
    version: 1,
    titulo: "Relativo",
    inicio: { nodo: "a", rumbo: 0 },
    nodos: {
      a: {
        nombre: "A",
        xy: [0, 0],
        salidas: {},
        vistas: { 0: "fotos/a.jpg", 90: "fotos/b.jpg", 180: "fotos/c.jpg", 270: "fotos/d.jpg" },
        intermedias: { 45: "fotos/45.jpg" }
      }
    },
    cartelas: [{ vista: { nodo: "a", rumbo: 0 }, rect: [0, 0, 1, 1], titulo: "Cartela", texto: "" }]
  };
  const antes = JSON.stringify(relativo);
  const { con } = cargarClasico("../visor/studio/motor.js", "../visor/studio/exportar.js");
  const validado = con(
    { relativo },
    "ExportarStudio.validarEscenario(relativo, 'file:///tmp/visor/escenario.json')"
  );
  assert.equal(JSON.stringify(relativo), antes);
  assert.equal(validado.nodos.a.vistas[0], "fotos/a.jpg");
  assert.equal(validado.nodos.a.intermedias[45], "fotos/45.jpg");
  assert.equal(validado.cartelas[0].titulo, "Cartela");
  validado.nodos.a.vistas[0] = "cambio.jpg";
  validado.nodos.a.intermedias[45] = "cambio.jpg";
  validado.cartelas[0].titulo = "Cambio";
  assert.equal(JSON.stringify(relativo), antes);
  const segundo = con(
    { relativo },
    "ExportarStudio.validarEscenario(relativo, 'file:///tmp/visor/escenario.json')"
  );
  assert.equal(segundo.nodos.a.vistas[0], "fotos/a.jpg");
  assert.equal(segundo.nodos.a.intermedias[45], "fotos/45.jpg");
  assert.equal(segundo.cartelas[0].titulo, "Cartela");

  const externo = JSON.parse(antes);
  externo.nodos.a.intermedias[45] = "https://externo.example/45.jpg";
  assert.throws(
    () => con({ externo }, "ExportarStudio.validarEscenario(externo, 'file:///tmp/visor/escenario.json')"),
    /URL no permitida en intermedias: a\/45/
  );
});

test("ExportarStudio no silencia campos inválidos ni muta el borrador al fallar", () => {
  const p = borradorExportable();
  p.cartelas = [{ vista: { nodo: "p5", rumbo: 270 }, rect: [0, 0, 0, 1], titulo: "Mala", texto: "" }];
  const antes = JSON.stringify(p);
  const { con } = cargarClasico("../visor/studio/motor.js", "../visor/studio/exportar.js");
  assert.throws(
    () => con({ p }, "ExportarStudio.exportarEscenario(p, 'https://example.org/')"),
    /Cartela inválida: campo rect/
  );
  assert.equal(JSON.stringify(p), antes);

  const q = borradorExportable();
  q.nodes[0].intermedias = { 90: imagen.png };
  assert.throws(
    () => con({ q }, "ExportarStudio.exportarEscenario(q, 'https://example.org/')"),
    /Vista inválida en intermedias: p5\/90/
  );
  q.nodes[0].intermedias = { 45: "javascript:alert(1)" };
  assert.throws(
    () => con({ q }, "ExportarStudio.exportarEscenario(q, 'https://example.org/')"),
    /URL no permitida en intermedias: p5\/45/
  );
});

test("ExportarStudio devuelve pendientes sin intentar exportar", () => {
  const p = borradorExportable();
  delete p.nodes[1].images[1];
  const { con } = cargarClasico("../visor/studio/motor.js", "../visor/studio/exportar.js");
  const resultado = con({ p }, "ExportarStudio.exportarEscenario(p, 'https://example.org/')");
  assert.equal(resultado.escenario, undefined);
  assert.equal(resultado.errores.length, 1);
  assert.equal(resultado.errores[0].id, 2);
  assert.equal(resultado.errores[0].d, 1);
});

test("El adaptador clásico de motor expone la API tipada y coincide con el motor ESM", () => {
  const fuente = readFileSync(new URL("../visor/studio/motor.js", import.meta.url), "utf8");
  assert.doesNotMatch(fuente, /^\s*(?:export|import)\b/m);
  assert.doesNotMatch(fuente, /\beval\s*\(/);
  const { evaluar, con } = cargarClasico("../visor/studio/motor.js");
  assert.deepEqual(
    JSON.parse(evaluar("JSON.stringify(Object.keys(Motor).sort())")),
    ["LIMITE_CARTELAS", "LIMITE_NODOS", "LIMITE_URL_DATOS", "imagenDe", "preparar", "resolver", "rutaEscenarioPermitida", "seleccionar"]
  );
  const url = new URL("../visor/escenarios/galeria/escenario.json", import.meta.url);
  const datos = JSON.parse(readFileSync(url, "utf8"));
  const esm = preparar(JSON.parse(JSON.stringify(datos)), url.href);
  const clasico = con({ datos, base: url.href }, "Motor.preparar(JSON.parse(JSON.stringify(datos)), base)");
  assert.deepEqual(JSON.parse(JSON.stringify(clasico)), JSON.parse(JSON.stringify(esm)));
  assert.deepEqual(
    JSON.parse(JSON.stringify(con({ e: esm }, "Motor.resolver(e, e.inicio, 'avanzar')"))),
    JSON.parse(JSON.stringify(resolver(esm, esm.inicio, "avanzar")))
  );
});
