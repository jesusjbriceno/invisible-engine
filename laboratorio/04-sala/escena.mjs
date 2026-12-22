import {writeFileSync,readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
process.chdir(new URL('.',import.meta.url).pathname.replace(/^\/(?=[A-Z]:)/i,''));
import {render} from "./render.mjs";
const views={};
const sala=JSON.parse(readFileSync(new URL("../../visor/escenarios/sala/escenario.json",import.meta.url),"utf8"));
for(const {nombre:node,xy:[x,y]} of Object.values(sala.nodos)){
  for(let heading=0;heading<360;heading+=45){
    views[node+heading]='data:image/svg+xml;base64,'+Buffer.from(render(x,y,heading)).toString('base64');
  }
}
const read=name=>readFileSync(name,'utf8');
const js=stripTypeScriptTypes(read('visor.ts'));
writeFileSync('recorrido.html',read('plantilla.html').replace('IMAGEN_INICIAL',views.Entrada0)
.replace('ESTILOS',()=>read('../01-sala/sala.css')).replace('PROGRAMA',()=>'const views='+JSON.stringify(views)+';\n'+js));
