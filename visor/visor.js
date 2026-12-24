import { crearCache } from "./cache.js";
import { crearControlador } from "./controlador.js";
                                             
import { iniciarIdioma, t } from "./idioma.js";
import { imagenDe, preparar, rutaEscenarioPermitida } from "./motor.js";
                                                          
                                               
import { validarEscenarioV2 } from "./contrato-v2.js";
                                             
import "./idioma-visor.js";

const $ = (id        ) => document.getElementById(id) ;
const acciones                         = {
  ArrowLeft: "girarIzq", ArrowRight: "girarDer", ArrowUp: "avanzar",
  ArrowDown: "retroceder", q: "pasoIzq", e: "pasoDer"
};
const DURACION_3D = 350;
const headings = ["Norte","Este","Sur","Oeste"];
const base = $("base")                    ;
const overlay = $("overlay")                    ;
const canvas = $("escena3d")                     ;
const contenedor = document.querySelector             (".visor") ;
let limpiarEscena                          ;
const mode = $("modo")                     ;
const duration = $("dur")                    ;
const buttons = Array.from(document.querySelectorAll                   ("button[data-key]"));
const card = $("cartela")                     ;
const pause = (ms        ) => new Promise(resolve => setTimeout(resolve, ms));
                                                                   

// Textos que dependen del estado: se guardan como función para repintarlos en otro idioma.
const textos = new Map                      ();
function escribir(id        , texto              ) {
  textos.set(id, texto);
  $(id).textContent = texto();
}
let refrescar = () => {};
iniciarIdioma($("idioma"), () => {
  refrescar();
  for (const [id, texto] of textos) $(id).textContent = texto();
});

// Los que vienen con el visor. Se traducen; en los demás, los textos son de quien los escribió.
const EJEMPLOS = ["escenarios/sala/escenario.json", "escenarios/galeria/escenario.json"];

async function iniciar(escenario                         , propio = true) {
  limpiarEscena?.();
  limpiarEscena = undefined;
  const es3d = escenario.version === 2;
  document.body.classList.toggle("escena-3d", es3d);
  base.hidden = es3d;
  overlay.hidden = true;
  canvas.hidden = !es3d;
  const texto = (original        ) => propio ? original : t(original);
  function titular() {
    document.title = texto(escenario.titulo) + " · Invisible Engine";
    document.querySelector("h1") .textContent = texto(escenario.titulo);
  }
  titular();
  let testing = false;
  const cache = es3d ? undefined : crearCache(async src => {
    const image = new Image();
    image.src = src;
    await image.decode();
    return image;
  });
  let visor3d                            ;
  if (es3d) {
    // Aquí el movimiento es continuo: 150 ms, pensados para fotos, resultan bruscos.
    duration.value = String(DURACION_3D);
    $("ms").textContent = DURACION_3D + " ms";
    escribir("estado", () => t("Cargando escena 3D…"));
    $("estado").classList.add("cargando");
    const modulo = await import("./escena3d.js");
    visor3d = await modulo.crearVisor3D({
      escenario: escenario                          ,
      contenedor,
      canvas,
      alProgreso: porcentaje => {
        const estado = $("estado");
        const pintar = () => porcentaje === null
          ? t("Cargando escena 3D…")
          : t("Cargando escena 3D… {porcentaje}%", { porcentaje });
        estado.classList.add("cargando");
        estado.classList.remove("error");
        estado.textContent = pintar();
        textos.set("estado", pintar);
      },
      alPerderContexto: () => {
        const estado = $("estado");
        const pintar = () => t("Se ha perdido el contexto de WebGL. Esperando a que se recupere…");
        estado.classList.remove("cargando");
        estado.classList.add("error");
        estado.textContent = pintar();
        textos.set("estado", pintar);
      },
      alRecuperarContexto: () => {
        textos.delete("estado");
        refresh();
      }
    });
    if (!visor3d) return;
    limpiarEscena = () => {
      visor3d?.destruir();
      visor3d = undefined;
    };
  }
  const controlador = crearControlador             (escenario, {
    cargar: src => es3d ? Promise.resolve() : cache .obtener(src),
    mostrar: (src, pose) => {
      if (es3d) {
        visor3d .irAPose(pose ?? escenario.inicio);
        return Promise.resolve();
      }
      for (const imagen of [base,overlay]) for (const anim of imagen.getAnimations()) anim.cancel();
      overlay.hidden = true;
      base.src = src;
      return base.decode();
    },
    animar,
    alCambiar: refresh,
    intermedias: () => es3d ? false : mode.value === "mid"
  });
  const nodos = Object.entries(escenario.nodos);
  const xs = nodos.map(([,n]) => n.xy[0]), ys = nodos.map(([,n]) => n.xy[1]);
  const xmin = Math.min(...xs), xmax = Math.max(...xs), ymin = Math.min(...ys), ymax = Math.max(...ys);
  const escala = Math.min(98 / (xmax-xmin || 1), 92 / (ymax-ymin || 1));
  const planoCompacto = nodos.length > 40;
  const radioNodo = planoCompacto ? Math.max(0.5, Math.min(1.8, escala * 0.2)) : 5;
  const grosorNodo = planoCompacto ? Math.max(0.15, Math.min(0.9, escala * 0.08)) : 2;
  const grosorCamino = planoCompacto ? Math.max(0.4, Math.min(0.9, escala * 0.25)) : 3;
  function punto(id        ) {
    const [x,y] = escenario.nodos[id].xy;
    return [80+(x-(xmin+xmax)/2)*escala, 67-(y-(ymin+ymax)/2)*escala];
  }
  function svg(grupo        , tag        , attrs                              ) {
    const el = document.createElementNS("http://www.w3.org/2000/svg",tag);
    for (const [k,v] of Object.entries(attrs)) el.setAttribute(k,String(v));
    $(grupo).append(el);
    return el;
  }
  const rotulos = nodos.map(([id,n]) => {
    const [x,y] = punto(id);
    for (const vecino of Object.values(n.salidas)) {
      if (id > vecino && Object.values(escenario.nodos[vecino].salidas).includes(id)) continue;
      const [x2,y2] = punto(vecino);
      const linea = svg("paths","line",{x1:x,y1:y,x2,y2,class:"camino"});
      if (planoCompacto) linea.style.strokeWidth = String(grosorCamino);
    }
    const circulo = svg("nodes","circle",{cx:x,cy:y,r:radioNodo,class:"nodo"});
    if (planoCompacto) circulo.style.strokeWidth = String(grosorNodo);
    const rotulo = svg("nodes","text",{x,y:y+18,"text-anchor":"middle","font-size":10,class:"rotulo"});
    if (planoCompacto) rotulo.style.display = "none";
    return rotulo;
  });
  const hotspots = (escenario.cartelas ?? []).map(c => {
    const boton = document.createElement("button");
    boton.className = "obra";
    boton.hidden = true;
    boton.setAttribute("aria-haspopup","dialog");
    const [left,top,width,height] = c.rect.map(v => v*100+"%");
    Object.assign(boton.style,{left,top,width,height});
    function abrir() {
      if (boton.hidden || card.open) return;
      $("obraTitulo").textContent = texto(c.titulo);
      $("textoCartela").textContent = texto(c.texto);
      card.showModal();
    }
    boton.onclick = e => { if (!e.detail || (e                ).pointerType !== "touch") abrir(); };
    $("cartelas").append(boton);
    return { boton, abrir, vista:c.vista, titulo:c.titulo };
  });
  function refresh() {
    titular();
    rotulos.forEach((rotulo, i) => { rotulo.textContent = texto(nodos[i][1].nombre); });
    for (const h of hotspots) h.boton.setAttribute("aria-label", texto(h.titulo));
    const { pose, ocupado: busy, error } = controlador.estado;
    const nodo = escenario.nodos[pose.nodo];
    const medir = $("run")                     ;
    const vistas = es3d ? 0 : Object.keys((nodo                                      ).vistas).length;
    medir.disabled = busy || testing || es3d || vistas !== 4;
    medir.title = !es3d && vistas === 4 ? "" : t("La prueba necesita cuatro vistas");
    const rumbo = headings[pose.rumbo/90];
    const etiqueta = texto(nodo.nombre)+" · "+t(rumbo);
    const estado = $("estado");
    estado.classList.remove("cargando");
    estado.classList.toggle("error", Boolean(error));
    estado.textContent = error ? t("{lugar} · Error de carga. Puedes reintentar el paso.", {lugar:etiqueta}) : etiqueta;
    $("pos").textContent = "X "+nodo.xy[0]+" m · Y "+nodo.xy[1]+" m · "+pose.rumbo+"°";
    $("marker").setAttribute("transform","translate("+punto(pose.nodo).join(" ")+") rotate("+pose.rumbo+")");
    $("map").setAttribute("aria-label",etiqueta);
    const vista = t("Vista desde {nombre} hacia el {rumbo}", {nombre:texto(nodo.nombre),rumbo:rumbo.toLowerCase()});
    if (es3d) canvas.setAttribute("aria-label", vista);
    else base.alt = vista;
    for (const b of buttons) b.disabled = busy || testing || !controlador.destino(acciones[b.dataset.key ]);
    for (const h of hotspots) h.boton.hidden = busy || testing || h.vista.nodo !== pose.nodo || h.vista.rumbo !== pose.rumbo;
    $("pista").hidden = !hotspots.some(h => !h.boton.hidden);
    $("pista").textContent = $("pista").hidden ? "" : t("Toca la obra para leer su cartela.");
  }
  textos.delete("estado");
  refrescar = refresh;
  $('toggle').onclick=()=>{
    const map=$('map');
    map.hidden=!map.hidden;
    $('toggle').setAttribute('aria-expanded',String(!map.hidden));
    escribir('toggle',()=>t(map.hidden?'Mostrar minimapa':'Ocultar minimapa'));
  };
  async function animar(paso      , touchStart              ) {
    if (es3d) {
      const total = paso.giro ? Number(duration.value) : DURACION_3D;
      await visor3d .animarPaso(paso.desde, paso.hasta, total);
      return;
    }
    const { accion, giro, vista, intermedia } = paso;
    const total = giro ? Number(duration.value) : 150;
    if (intermedia) {
      await pause(total/4);
      base.src = intermedia;
      captureMotion(touchStart);
      await pause(total/2);
      base.src = vista;
      await pause(total/4);
      return;
    }
    overlay.src = vista;
    overlay.hidden = false;
    const sign = accion === "girarDer" || accion === "pasoDer" ? 1 : -1;
    const lateral = accion === "pasoIzq" || accion === "pasoDer";
    const shift = giro ? 100 : lateral ? 2 : 0;
    const scale = lateral ? 1.045 : 1;
    const transform = (x       ,s       ) => 'translateX('+x+'%) scale('+s+')';
    const opts = {duration:total,easing:'ease-in-out',fill:'both'}                            ;
    const outgoing=base.animate([{transform:'none'},{transform:transform(-sign*shift,accion==='avanzar'?1.09:scale)}],opts);
    const incoming=overlay.animate([{opacity:giro?1:0,transform:transform(sign*shift,accion==='retroceder'?1.09:scale)},{opacity:1,transform:'none'}],opts);
    if(touchStart!==undefined) void outgoing.ready.then(()=>captureMotion(touchStart));
    await Promise.all([outgoing.finished,incoming.finished]);
    base.src = vista;
    overlay.hidden = true;
    outgoing.cancel();
    incoming.cancel();
  }
  const act = (key        , touchStart              ) => controlador.actuar(acciones[key], touchStart);
  for(const button of buttons){
    let down                 ;
    let released                      ;
    button.onpointerdown=e=>{released=undefined;down=e.pointerType==='touch'?e.timeStamp:undefined;};
    button.onpointerup=e=>{if(down!==undefined)released={down,up:e.timeStamp,source:'botón'};};
    button.onpointercancel=()=>{down=undefined;};
    button.onclick=e=>{
      const key=button.dataset.key ;
      if(!testing)void act(key,e.detail && (key==='ArrowLeft'||key==='ArrowRight')?released:undefined);
      down=undefined;
    };
  }
  const scene=document.querySelector             ('.visor') ;
  let drag                                                                                                        ;
  scene.onpointerdown=e=>{
    if(e.pointerType!=='touch' || !e.isPrimary || testing || controlador.estado.ocupado){drag=undefined;return;}
    drag={art:hotspots.find(h=>h.boton===e.target),moved:false,id:e.pointerId,x:e.clientX,y:e.clientY,time:e.timeStamp};
    scene.setPointerCapture(e.pointerId);
  };
  scene.onpointermove=e=>{
    if(drag && e.pointerId===drag.id && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>10)drag.moved=true;
  };
  scene.onpointercancel=scene.onlostpointercapture=()=>{drag=undefined;};
  scene.onpointerup=e=>{
    const start=drag;
    drag=undefined;
    if(!start || start.id!==e.pointerId || testing || controlador.estado.ocupado)return;
    const dx=e.clientX-start.x,dy=e.clientY-start.y;
    if(start.art && !start.moved && Math.hypot(dx,dy)<=10 && document.elementFromPoint(e.clientX,e.clientY)===start.art.boton){
      start.art.abrir();
      return;
    }
    const horizontal=Math.abs(dx)>Math.abs(dy);
    const distance=horizontal?Math.abs(dx):Math.abs(dy);
    if(distance<24 || distance<1.3*(horizontal?Math.abs(dy):Math.abs(dx)))return;
    const key=horizontal?(dx>0?'ArrowRight':'ArrowLeft'):(dy<0?'ArrowUp':'ArrowDown');
    void act(key,horizontal?{down:start.time,up:e.timeStamp,source:'escena'}:undefined);
  };
  document.addEventListener('keydown',event=>{
    if(testing || card.open)return;
    if((event.target           ).matches('input,select') || event.ctrlKey || event.altKey || event.metaKey)return;
    const key=event.key.length===1 ? event.key.toLowerCase() : event.key;
    if(!buttons.some(button=>button.dataset.key===key))return;
    event.preventDefault();
    if(!event.repeat)void act(key);
  });
  duration.oninput=()=>{$('ms').textContent=duration.value+' ms';};
  mode.onchange = controlador.precargar;
  await controlador.iniciar();
  const first = {ms:null               , method:'pendiente'};
  function firstView(ms       , method       ){
    first.ms=Math.round(ms);
    first.method=method;
    escribir('first',()=>t('Primera vista · {ms} ms desde el inicio de navegación ({motivo})',{ms:first.ms ,motivo:method}));
  }
  if (!es3d) {
    const initialSrc = imagenDe(escenario             , escenario.inicio);
    if(typeof PerformanceObserver!=='undefined' && PerformanceObserver.supportedEntryTypes.includes('element')){
      const observer=new PerformanceObserver(list=>{
        const entry=(list.getEntries()                                                                           ).find(e=>e.identifier==='vista-inicial' && e.url===initialSrc && e.renderTime>0);
        if(entry){firstView(entry.renderTime,'pintado de la imagen');observer.disconnect();}
      });
      observer.observe({type:'element',buffered:true});
    }
    base.decode().then(()=>requestAnimationFrame(()=>requestAnimationFrame(cuadro=>{
      if(first.ms===null)firstView(cuadro,'estimación tras decodificar y dar tiempo a pintar');
    }))).catch(()=>{});
  }
  const touches                                                                                                 =[];
  function captureMotion(start             ){
    if(start===undefined)return;
    const variant=mode.value, length=Number(duration.value);
    requestAnimationFrame(cuadro=>{
      const ms=Math.round(cuadro-start.down);
      const gestureMs=Math.round(start.up-start.down);
      const releaseToFrameMs=Math.round(cuadro-start.up);
      touches.push({ms,gestureMs,releaseToFrameMs,source:start.source,mode:variant,duration:length});
      escribir('latency',()=>t('{motivo} · Gesto {gesto} ms · Desde soltar hasta el primer fotograma estimado {ms} ms',{motivo:start.source,gesto:gestureMs,ms:releaseToFrameMs}));
    });
  }
  const laps                                                  =[];
  const runButton=$('run')                     ;
  let interrupted=false;
  document.addEventListener('visibilitychange',()=>{if(testing && document.hidden)interrupted=true;});
  let vuelta=()=>'';
  function sample(lap       ){
    const heapBytes=(performance                                                   ).memory?.usedJSHeapSize??null;
    const views=cache?.tamano ?? 0;
    laps.push({lap,views,heapBytes});
    vuelta=()=>t('Vuelta {n}/20 · {vistas} vistas en caché · {motivo}',{n:lap,vistas:views,
      motivo:heapBytes===null?'heap JS no disponible':t('{mib} MiB de heap JS',{mib:(heapBytes/1048576).toFixed(1)})});
    escribir('memory',vuelta);
  }
  runButton.onclick=async()=>{
    if(es3d || !cache || testing || controlador.estado.ocupado)return;
    testing=true;interrupted=false;runButton.disabled=true;mode.disabled=true;duration.disabled=true;
    laps.length=0;
    refresh();
    try{
      await cache.completar();
      sample(0);
      for(let lap=1;lap<=20;lap++){
        for(let step=1;step<=4;step++){
          if(interrupted)throw Error();
          if(await act('ArrowRight')!=='completada')throw Error();
        }
        await cache.completar();
        await pause(100);
        if(interrupted)throw Error();
        sample(lap);
      }
      const warm=laps.slice(1);
      const counts=warm.map(s=>s.views);
      const heap=warm.flatMap(s=>s.heapBytes===null?[]:[s.heapBytes/1048576]);
      const minimo=Math.min(...counts), maximo=Math.max(...counts);
      escribir('memory',()=>vuelta()+' · '+t('Vueltas 1–20: caché {minimo}–{maximo} vistas',{minimo,maximo})+
        (heap.length?', '+t('heap JS {minimo}–{maximo} MiB',{minimo:Math.min(...heap).toFixed(1),maximo:Math.max(...heap).toFixed(1)}):'')+'.');
    }catch{escribir('memory',()=>vuelta()+' · '+t('Prueba interrumpida.'));}
    finally{testing=false;runButton.disabled=false;mode.disabled=false;duration.disabled=false;refresh();}
  };
  $('save').onclick=()=>{
    const report={date:new Date().toISOString(),userAgent:navigator.userAgent,viewport:[innerWidth,innerHeight],
      firstView:first,touchToFrameEstimates:touches,memoryByLap:laps};
    const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
    const link=document.createElement('a');link.href=url;link.download='medicion-android.json';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  };
}

async function cargar() {
  const ruta = new URLSearchParams(location.search).get("escenario") ?? "escenarios/sala/escenario.json";
  if (!rutaEscenarioPermitida(ruta, location.href)) {
    throw new Error("Escenario fuera del mismo origen");
  }
  const response = await fetch(ruta);
  if (!response.ok) throw new Error("Manifiesto HTTP " + response.status);
  if (!rutaEscenarioPermitida(response.url, location.href)) {
    throw new Error("Escenario fuera del mismo origen");
  }
  const ejemplo = EJEMPLOS.some(e => new URL(e, location.href).href === response.url);
  const datos          = await response.json();
  if (esEscenarioV2(datos)) {
    await iniciar(validarEscenarioV2(datos, response.url)               , !ejemplo);
  } else {
    await iniciar(preparar(datos             , response.url), !ejemplo);
  }
}

function esEscenarioV2(valor         )          {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor) &&
    (valor                           ).version === 2;
}

function mostrarError(error       ) {
  limpiarEscena?.();
  limpiarEscena = undefined;
  canvas.hidden = true;
  const estado = $("estado");
  estado.classList.remove("cargando");
  estado.classList.add("error");
  escribir("estado", () => t("Error al cargar el escenario: {motivo}", {motivo:error.message}));
}

// Quien recibe un escenario compartido viene a recorrerlo: Studio se ofrece solo en la portada.
$("studio").hidden = new URLSearchParams(location.search).has("escenario");
// Si el navegador guarda la página para volver con «Atrás», la escena debe seguir viva.
window.addEventListener("pagehide", evento => { if (!evento.persisted) limpiarEscena?.(); });

if (new URLSearchParams(location.search).has("abrir")) {
  const archivo = $("archivo")                    ;
  $("selector").hidden = false;
  $("estado").classList.remove("cargando");
  escribir("estado", () => t("Selecciona el escenario exportado desde Studio."));
  archivo.onchange = async () => {
    const fichero = archivo.files?.[0];
    if (!fichero) return;
    try {
      const datos          = JSON.parse(await fichero.text());
      if (esEscenarioV2(datos)) {
        const { modelo } = datos                        ;
        const escena = validarEscenarioV2(datos, location.href)               ;
        if (!/^https?:/i.test(String(modelo))) {
          throw new Error("Una escena 3D no se puede abrir solo con el JSON: necesita también su modelo.");
        }
        await iniciar(escena);
        $("selector").hidden = true;
      } else {
        const escenario = preparar(datos             , location.href);
        const inicial = new Image();
        inicial.src = imagenDe(escenario, escenario.inicio);
        await inicial.decode();
        $("selector").hidden = true;
        await iniciar(escenario);
      }
    } catch (error) {
      mostrarError(error         );
    }
  };
} else {
  cargar().catch(mostrarError);
}
