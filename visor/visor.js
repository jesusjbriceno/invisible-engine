import { imagenDe, preparar, resolver, rutaEscenarioPermitida, seleccionar } from "./motor.js";
                                                          

const $ = (id        ) => document.getElementById(id) ;
const acciones                         = {
  ArrowLeft: "girarIzq", ArrowRight: "girarDer", ArrowUp: "avanzar",
  ArrowDown: "retroceder", q: "pasoIzq", e: "pasoDer"
};
const headings = ["Norte","Este","Sur","Oeste"];
const base = $("base")                    ;
const overlay = $("overlay")                    ;
const mode = $("modo")                     ;
const duration = $("dur")                    ;
const buttons = Array.from(document.querySelectorAll                   ("button[data-key]"));
const card = $("cartela")                     ;
const pause = (ms        ) => new Promise(resolve => setTimeout(resolve, ms));
                                                                   

async function iniciar(escenario           ) {
  document.title = escenario.titulo + " · Invisible Engine";
  document.querySelector("h1") .textContent = escenario.titulo;
  let pose = escenario.inicio;
  let busy = true, testing = false;
  function destination(key        ) {
    const resultado = resolver(escenario, pose, acciones[key]);
    return resultado.tipo === "permitido" ? resultado.destino : undefined;
  }
  const nodos = Object.entries(escenario.nodos);
  const xs = nodos.map(([,n]) => n.xy[0]), ys = nodos.map(([,n]) => n.xy[1]);
  const xmin = Math.min(...xs), xmax = Math.max(...xs), ymin = Math.min(...ys), ymax = Math.max(...ys);
  const escala = Math.min(98 / (xmax-xmin || 1), 92 / (ymax-ymin || 1));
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
  for (const [id,n] of nodos) {
    const [x,y] = punto(id);
    for (const vecino of Object.values(n.salidas)) {
      if (id > vecino && Object.values(escenario.nodos[vecino].salidas).includes(id)) continue;
      const [x2,y2] = punto(vecino);
      svg("paths","line",{x1:x,y1:y,x2,y2,stroke:"#8c8d80","stroke-width":3});
    }
    svg("nodes","circle",{cx:x,cy:y,r:5,fill:"#56655a"});
    svg("nodes","text",{x,y:y+18,"text-anchor":"middle","font-size":10}).textContent = n.nombre;
  }
  const hotspots = (escenario.cartelas ?? []).map(c => {
    const boton = document.createElement("button");
    boton.className = "obra";
    boton.hidden = true;
    boton.setAttribute("aria-label", c.titulo);
    boton.setAttribute("aria-haspopup","dialog");
    const [left,top,width,height] = c.rect.map(v => v*100+"%");
    Object.assign(boton.style,{left,top,width,height});
    function abrir() {
      if (boton.hidden || card.open) return;
      $("obraTitulo").textContent = c.titulo;
      $("textoCartela").textContent = c.texto;
      card.showModal();
    }
    boton.onclick = e => { if (!e.detail || (e                ).pointerType !== "touch") abrir(); };
    $("cartelas").append(boton);
    return { boton, abrir, vista:c.vista };
  });
  function refresh() {
    const nodo = escenario.nodos[pose.nodo];
    const medir = $("run")                     ;
    medir.disabled = busy || testing || Object.keys(nodo.vistas).length !== 4;
    medir.title = Object.keys(nodo.vistas).length === 4 ? "" : "La prueba necesita cuatro vistas";
    const rumbo = headings[pose.rumbo/90];
    const etiqueta = nodo.nombre+" · "+rumbo;
    $("estado").textContent = etiqueta;
    $("pos").textContent = "X "+nodo.xy[0]+" m · Y "+nodo.xy[1]+" m · "+pose.rumbo+"°";
    $("marker").setAttribute("transform","translate("+punto(pose.nodo).join(" ")+") rotate("+pose.rumbo+")");
    $("map").setAttribute("aria-label",etiqueta);
    base.alt = "Vista desde "+nodo.nombre+" hacia el "+rumbo.toLowerCase();
    for (const b of buttons) b.disabled = busy || testing || !destination(b.dataset.key );
    for (const h of hotspots) h.boton.hidden = busy || testing || h.vista.nodo !== pose.nodo || h.vista.rumbo !== pose.rumbo;
    $("pista").hidden = !hotspots.some(h => !h.boton.hidden);
    $("pista").textContent = $("pista").hidden ? "" : "Toca la obra para leer su cartela.";
  }
  $('toggle').onclick=()=>{
    const map=$('map');
    map.hidden=!map.hidden;
    $('toggle').setAttribute('aria-expanded',String(!map.hidden));
    $('toggle').textContent=map.hidden?'Mostrar minimapa':'Ocultar minimapa';
  };
  const cache = new Map                                  ();
  function ready(src       ) {
    let pending=cache.get(src);
    if(!pending){
      const image=new Image();
      image.src=src;
      pending=image.decode().then(()=>image).catch(error=>{cache.delete(src);throw error;});
      cache.set(src,pending);
    }
    return pending;
  }

  function preload() {
    for (const b of buttons) {
      const target = destination(b.dataset.key );
      if (!target) continue;
      const plan = seleccionar(escenario,pose,target);
      void ready(plan.destino).catch(()=>{});
      if (mode.value === "mid" && plan.intermedia) void ready(plan.intermedia).catch(()=>{});
    }
  }
  async function reproducir(destino      , key        , touchStart              ) {
    const turn = destino.rumbo !== pose.rumbo;
    const total = turn ? Number(duration.value) : 150;
    const sign = key==='ArrowRight' || key==='e' ? 1 : -1;
    const plan = seleccionar(escenario, pose, destino);
    const src = plan.destino;

    await ready(src);
    if (turn && mode.value==='mid' && plan.intermedia) {
      await ready(plan.intermedia);
      await pause(total/4);
      base.src = plan.intermedia;
      captureMotion(touchStart);
      await pause(total/2);
      base.src = src;
      await pause(total/4);
    } else {
      overlay.src=src;
      overlay.hidden=false;
      const lateral = key==='q' || key==='e';
      const shift = turn ? 100 : lateral ? 2 : 0;
      const scale = lateral ? 1.045 : 1;
      const transform = (x       ,s       ) => 'translateX('+x+'%) scale('+s+')';
      const opts = {duration:total,easing:'ease-in-out',fill:'both'}                            ;
      const outgoing=base.animate([{transform:'none'},{transform:transform(-sign*shift,key==='ArrowUp'?1.09:scale)}],opts);
      const incoming=overlay.animate([{opacity:turn?1:0,transform:transform(sign*shift,key==='ArrowDown'?1.09:scale)},{opacity:1,transform:'none'}],opts);
      if(touchStart!==undefined) void outgoing.ready.then(()=>captureMotion(touchStart));
      await Promise.all([outgoing.finished,incoming.finished]);
      base.src=src;
      overlay.hidden=true;
      outgoing.cancel();
      incoming.cancel();
    }

  }
  async function act(key        , touchStart              ) {
    const target = destination(key);
    if (busy || !target) return;
    busy = true;
    refresh();
    let fallo = false;
    try {
      await reproducir(target,key,touchStart);
      pose = target;
    } catch {
      fallo = true;
      for (const imagen of [base,overlay]) for (const anim of imagen.getAnimations()) anim.cancel();
      base.src = imagenDe(escenario, pose);
      overlay.hidden = true;
    } finally {
      busy = false;
      refresh();
      if (fallo) $("estado").append(" · Error de carga. Puedes reintentar el paso.");
      preload();
    }
  }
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
    if(e.pointerType!=='touch' || !e.isPrimary || testing || busy){drag=undefined;return;}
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
    if(!start || start.id!==e.pointerId || testing || busy)return;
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
  refresh();

  mode.onchange = preload;
  const initialSrc = imagenDe(escenario, pose);
  base.src = initialSrc;
  await base.decode();
  busy = false;
  refresh();
  preload();
  const first = {ms:null               , method:'pendiente'};
  function firstView(ms       , method       ){
    first.ms=Math.round(ms);
    first.method=method;
    $('first').textContent='Primera vista · '+first.ms+' ms desde el inicio de navegación ('+method+')';
  }
  if(typeof PerformanceObserver!=='undefined' && PerformanceObserver.supportedEntryTypes.includes('element')){
    const observer=new PerformanceObserver(list=>{
      const entry=(list.getEntries()                                                                           ).find(e=>e.identifier==='vista-inicial' && e.url===initialSrc && e.renderTime>0);
      if(entry){firstView(entry.renderTime,'pintado de la imagen');observer.disconnect();}
    });
    observer.observe({type:'element',buffered:true});
  }
  base.decode().then(()=>requestAnimationFrame(()=>requestAnimationFrame(t=>{
    if(first.ms===null)firstView(t,'estimación tras decodificar y dar tiempo a pintar');
  }))).catch(()=>{});
  const touches                                                                                                 =[];
  function captureMotion(start             ){
    if(start===undefined)return;
    const variant=mode.value, length=Number(duration.value);
    requestAnimationFrame(t=>{
      const ms=Math.round(t-start.down);
      const gestureMs=Math.round(start.up-start.down);
      const releaseToFrameMs=Math.round(t-start.up);
      touches.push({ms,gestureMs,releaseToFrameMs,source:start.source,mode:variant,duration:length});
      $('latency').textContent=start.source+' · Gesto '+gestureMs+' ms · Desde soltar hasta el primer fotograma estimado '+releaseToFrameMs+' ms';
    });
  }
  const laps                                                  =[];
  const runButton=$('run')                     ;
  let interrupted=false;
  document.addEventListener('visibilitychange',()=>{if(testing && document.hidden)interrupted=true;});
  function sample(lap       ){
    const heapBytes=(performance                                                   ).memory?.usedJSHeapSize??null;
    laps.push({lap,views:cache.size,heapBytes});
    $('memory').textContent='Vuelta '+lap+'/20 · '+cache.size+' vistas en caché · '+
      (heapBytes===null?'heap JS no disponible':(heapBytes/1048576).toFixed(1)+' MiB de heap JS');
  }
  runButton.onclick=async()=>{
    if(testing || busy)return;
    testing=true;interrupted=false;runButton.disabled=true;mode.disabled=true;duration.disabled=true;
    const startHeading=pose.rumbo;
    laps.length=0;
    refresh();
    try{
      await Promise.all(cache.values());
      sample(0);
      for(let lap=1;lap<=20;lap++){
        for(let step=1;step<=4;step++){
          if(interrupted)throw Error();
          await act('ArrowRight');
          if(pose.rumbo!==(startHeading+step*90)%360)throw Error();
        }
        await Promise.all(cache.values());
        await pause(100);
        if(interrupted)throw Error();
        sample(lap);
      }
      const warm=laps.slice(1);
      const counts=warm.map(s=>s.views);
      const heap=warm.flatMap(s=>s.heapBytes===null?[]:[s.heapBytes/1048576]);
      $('memory').textContent+=' · Vueltas 1–20: caché '+Math.min(...counts)+'–'+Math.max(...counts)+' vistas'+
        (heap.length?', heap JS '+Math.min(...heap).toFixed(1)+'–'+Math.max(...heap).toFixed(1)+' MiB.':'.');
    }catch{$('memory').textContent+=' · Prueba interrumpida.';}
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
  await iniciar(preparar(await response.json(), response.url));
}

function mostrarError(error       ) {
  $("estado").textContent = "Error al cargar el escenario: " + error.message;
}

if (new URLSearchParams(location.search).has("abrir")) {
  const archivo = $("archivo")                    ;
  $("selector").hidden = false;
  $("estado").textContent = "Selecciona el escenario exportado desde Studio.";
  archivo.onchange = async () => {
    const fichero = archivo.files?.[0];
    if (!fichero) return;
    try {
      const escenario = preparar(JSON.parse(await fichero.text()), location.href);
      const inicial = new Image();
      inicial.src = imagenDe(escenario, escenario.inicio);
      await inicial.decode();
      $("selector").hidden = true;
      await iniciar(escenario);
    } catch (error) {
      mostrarError(error         );
    }
  };
} else {
  cargar().catch(mostrarError);
}
