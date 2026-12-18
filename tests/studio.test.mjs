import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { preparar, resolver } from "../visor/motor.js";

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
