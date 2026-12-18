import {readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync} from "node:fs";
import path from "node:path";

const [mapa, colegio] = process.argv.slice(2);
if (!mapa || !colegio) throw Error("Indica la carpeta assets de Puente y la raíz del instituto");
const destino = ".local/imagenes";
for (const grupo of ["alcolea","instituto"]) mkdirSync(path.join(destino,grupo),{recursive:true});
const fotos = readdirSync(mapa).filter(nombre => /\.jpg$/i.test(nombre));
const escenas = ["pasillo.webp","puerta.webp","aula.webp","estante.webp"];
for (const nombre of fotos) copyFileSync(path.join(mapa,nombre),path.join(destino,"alcolea",nombre));
for (const nombre of [...escenas,"aula-anime.jpg","pasillo-anime.jpg"]) {
  copyFileSync(path.join(colegio,nombre),path.join(destino,"instituto",nombre));
}
function imagen(grupo, nombre) {
  const tipo = nombre.endsWith(".jpg") ? "jpeg" : "webp";
  return "data:image/"+tipo+";base64,"+readFileSync(path.join(destino,grupo,nombre),"base64");
}
function guardar(nombre,title,d,nodes) {
  const links = nodes.slice(1).map((n,i)=>[nodes[i].id,n.id]);
  const proyecto = {format:"invisible-studio/0.1",title,vistasParciales:true,start:{id:1,d},nodes,links};
  writeFileSync(".local/"+nombre+".json",JSON.stringify(proyecto));
}
const calle = ["v01","pu01","pu02","pu03","pu04","db09"];
guardar("alcolea","Calle Puente",3,calle.map((clave,i)=>({
  id:i+1,name:clave,x:-i,y:0,images:{
    1:imagen("alcolea",clave+"_E.jpg"),3:imagen("alcolea",clave+"_O.jpg")
  }
})));
guardar("instituto","Camino de Clase",0,escenas.map((archivo,i)=>({
  id:i+1,name:["Pasillo","Puerta","Aula","Estante"][i],x:0,y:i,
  images:{0:imagen("instituto",archivo)}
})));
console.log(fotos.length+" imágenes de Alcolea y 6 del instituto");
