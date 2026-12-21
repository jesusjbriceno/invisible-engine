import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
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
