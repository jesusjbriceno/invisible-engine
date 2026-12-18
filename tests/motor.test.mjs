import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { preparar, resolver, seleccionar } from "../visor/motor.js";

for (const [nombre, extremo] of [["sala","este"], ["galeria","ventanal"]]) {
  const url = new URL("../visor/escenarios/"+nombre+"/escenario.json",import.meta.url);
  const leer = () => JSON.parse(readFileSync(url,"utf8"));
  test(nombre+" · recorrido relativo y bloqueo", () => {
    const e = preparar(leer(),url.href);
    const centro = resolver(e,e.inicio,"avanzar").destino;
    const giro = resolver(e,centro,"girarDer").destino;
    assert.deepEqual(giro,{nodo:centro.nodo,rumbo:90});
    assert.equal(Boolean(seleccionar(e,centro,giro).intermedia),nombre==="sala");
    const final = resolver(e,giro,"avanzar").destino;
    assert.deepEqual(final,{nodo:extremo,rumbo:90});
    assert.deepEqual(resolver(e,final,"avanzar"),{tipo:"bloqueado"});
    assert.deepEqual(resolver(e,centro,"pasoDer").destino,{nodo:extremo,rumbo:0});
    assert.deepEqual(resolver(e,final,"retroceder").destino,giro);
    for (const n of Object.values(e.nodos)) {
      for (const src of Object.values({...n.vistas,...n.intermedias})) {
        assert.match(readFileSync(new URL(src),"utf8"),/<svg/);
      }
    }
  });
  test(nombre+" · exige cuatro vistas y respeta enlaces dirigidos", () => {
    const e = leer();
    const inicio = e.nodos[e.inicio.nodo];
    delete inicio.salidas[0];
    assert.equal(resolver(preparar(e,url.href),e.inicio,"avanzar").tipo,"bloqueado");
    delete inicio.vistas[270];
    assert.throws(()=>preparar(e,url.href),/Falta la vista/);
  });
}
