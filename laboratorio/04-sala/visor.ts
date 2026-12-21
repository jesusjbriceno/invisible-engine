const points = [[0,0],[0,1],[1,1],[0,2],[-1,1]];
const names = ['Entrada','Centro','Ala este','Cuadro','Ala oeste'];
const headings = ['Norte','Este','Sur','Oeste'];
const vectors = [[0,1],[1,0],[0,-1],[-1,0]];
const $ = (id: string) => document.getElementById(id)!;
const base = $('base') as HTMLImageElement;
const overlay = $('overlay') as HTMLImageElement;
const mode = $('modo') as HTMLSelectElement;
const duration = $('dur') as HTMLInputElement;
const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-key]'));
let testing=false;
let node = 0, heading = 0, busy = true;
const links = [[1],[0,2,3,4],[1],[1],[1]];
const mapPoint = ([x,y]:number[]) => [80+x*52,115-y*46];
const locations = points.map(mapPoint);
$('paths').innerHTML = links.flatMap((neighbors,i)=>neighbors.filter(j=>i<j).map(j=>
  '<line x1="'+locations[i][0]+'" y1="'+locations[i][1]+'" x2="'+locations[j][0]+'" y2="'+locations[j][1]+'" stroke="#8c8d80" stroke-width="3"/>')).join('');
$('nodes').innerHTML = locations.map(([x,y],i)=>
  '<circle cx="'+x+'" cy="'+y+'" r="5" fill="#56655a"/><text x="'+x+'" y="'+(y+18)+'" text-anchor="middle" font-size="10">'+names[i]+'</text>').join('');
$('toggle').onclick=()=>{
  const map=$('map');
  map.hidden=!map.hidden;
  $('toggle').setAttribute('aria-expanded',String(!map.hidden));
  $('toggle').textContent=map.hidden?'Mostrar minimapa':'Ocultar minimapa';
};
function destination(key: string) {
  if (key === 'ArrowLeft' || key === 'ArrowRight') {

    return [node,(heading + (key === 'ArrowRight' ? 1 : 3)) % 4];
  }
  const offsets: Record<string,number> = {ArrowUp:0,e:1,ArrowDown:2,q:3};
  if (!(key in offsets)) return;
  const [dx,dy] = vectors[(heading+offsets[key])%4];
  const [x,y] = points[node];
  const next = points.findIndex(([a,b]) => a===x+dx && b===y+dy);
  if (links[node].includes(next)) return [next,heading];
}
const artwork=$('obra') as HTMLButtonElement;
const card=$('cartela') as HTMLDialogElement;
function refresh() {
  artwork.hidden=busy || testing || names[node]!=='Cuadro' || heading!==0;
  $('pista').hidden=artwork.hidden;
  $('estado').textContent = names[node]+' · '+headings[heading];
  $('pos').textContent = 'X '+points[node][0]+' m · Y '+points[node][1]+' m · '+heading*90+'°';
  $('marker').setAttribute('transform','translate('+locations[node].join(' ')+') rotate('+heading*90+')');
  $('map').setAttribute('aria-label',names[node]+' · '+headings[heading]);
  base.alt = 'Vista desde '+names[node]+' hacia el '+headings[heading].toLowerCase();
  for (const button of buttons) button.disabled = testing || busy || !destination(button.dataset.key!);
}
const pause = (ms: number) => new Promise(resolve=>setTimeout(resolve,ms));
type TouchSample = {down:number,up:number,source:'botón'|'escena'};
async function act(key: string, touchStart?:TouchSample) {
  const target = destination(key);
  if (busy || !target) return;
  const [next,look] = target;
  const turn = look!==heading;
  const total = turn ? Number(duration.value) : 150;
  const sign = key==='ArrowRight' || key==='e' ? 1 : -1;
  const src = views[names[next]+look*90];
  busy=true;
  refresh();
  try {
    await ready(src);
    if (turn && mode.value==='mid') {
      await ready(views[names[node]+((heading*90+sign*45+360)%360)]);
      await pause(total/4);
      base.src = views[names[node]+((heading*90+sign*45+360)%360)];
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
      const transform = (x:number,s:number) => 'translateX('+x+'%) scale('+s+')';
      const opts = {duration:total,easing:'ease-in-out',fill:'both'} as KeyframeAnimationOptions;
      const outgoing=base.animate([{transform:'none'},{transform:transform(-sign*shift,key==='ArrowUp'?1.09:scale)}],opts);
      const incoming=overlay.animate([{opacity:turn?1:0,transform:transform(sign*shift,key==='ArrowDown'?1.09:scale)},{opacity:1,transform:'none'}],opts);
      if(touchStart!==undefined) void outgoing.ready.then(()=>captureMotion(touchStart));
      await Promise.all([outgoing.finished,incoming.finished]);
      base.src=src;
      overlay.hidden=true;
      outgoing.cancel();
      incoming.cancel();
    }
    node=next;
    heading=look;
  } catch {
    base.src=views[names[node]+heading*90];
    overlay.hidden=true;
  } finally {busy=false;refresh();preload();}

}
for(const button of buttons){
  let down:number|undefined;
  let released:TouchSample|undefined;
  button.onpointerdown=e=>{released=undefined;down=e.pointerType==='touch'?e.timeStamp:undefined;};
  button.onpointerup=e=>{if(down!==undefined)released={down,up:e.timeStamp,source:'botón'};};
  button.onpointercancel=()=>{down=undefined;};
  button.onclick=e=>{
    const key=button.dataset.key!;
    if(!testing)void act(key,e.detail && (key==='ArrowLeft'||key==='ArrowRight')?released:undefined);
    down=undefined;
  };
}
const scene=document.querySelector<HTMLElement>('.visor')!;
artwork.onclick=e=>{if(!artwork.hidden && (!e.detail || (e as PointerEvent).pointerType!=='touch'))card.showModal();};
let drag:{onArt:boolean,moved:boolean,id:number,x:number,y:number,time:number}|undefined;
scene.onpointerdown=e=>{
  if(e.pointerType!=='touch' || !e.isPrimary || testing || busy){drag=undefined;return;}
  drag={onArt:e.target===artwork,moved:false,id:e.pointerId,x:e.clientX,y:e.clientY,time:e.timeStamp};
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
  if(start.onArt && !start.moved && Math.hypot(dx,dy)<=10 && document.elementFromPoint(e.clientX,e.clientY)===artwork){
    card.showModal();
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
  if((event.target as Element).matches('input,select') || event.ctrlKey || event.altKey || event.metaKey)return;
  const key=event.key.length===1 ? event.key.toLowerCase() : event.key;
  if(!buttons.some(button=>button.dataset.key===key))return;
  event.preventDefault();
  if(!event.repeat)void act(key);
});
duration.oninput=()=>{$('ms').textContent=duration.value+' ms';};
refresh();
const cache = new Map<string,Promise<HTMLImageElement>>();
function ready(src:string) {
  let pending=cache.get(src);
  if(!pending){
    const image=new Image();
    image.src=src;
    pending=image.decode().then(()=>image).catch(error=>{cache.delete(src);throw error;});
    cache.set(src,pending);
  }
  return pending;
}
function preload(){
  for(const button of buttons){
    const target=destination(button.dataset.key!);
    if(!target) continue;
    const [next,look]=target;
    void ready(views[names[next]+look*90]).catch(()=>{});
    if(next===node && mode.value==='mid'){
      const delta=button.dataset.key==='ArrowRight'?45:-45;
      void ready(views[names[node]+((heading*90+delta+360)%360)]).catch(()=>{});
    }
  }
}
mode.onchange=preload;
base.decode().then(()=>{busy=false;refresh();preload();}).catch(()=>{$('estado').textContent='Error al cargar la sala';});

const first = {ms:null as number|null, method:'pendiente'};
function firstView(ms:number, method:string){
  first.ms=Math.round(ms);
  first.method=method;
  $('first').textContent='Primera vista · '+first.ms+' ms desde el inicio de navegación ('+method+')';
}
if(typeof PerformanceObserver!=='undefined' && PerformanceObserver.supportedEntryTypes.includes('element')){
  const observer=new PerformanceObserver(list=>{
    const entry=list.getEntries().find(e=>e.identifier==='entrada' && e.url===views.Entrada0 && e.renderTime>0);
    if(entry){firstView(entry.renderTime,'pintado de la imagen');observer.disconnect();}
  });
  observer.observe({type:'element',buffered:true});
}
base.decode().then(()=>requestAnimationFrame(()=>requestAnimationFrame(t=>{
  if(first.ms===null)firstView(t,'estimación tras decodificar y dar tiempo a pintar');
}))).catch(()=>{});
const touches:{ms:number,gestureMs:number,releaseToFrameMs:number,source:string,mode:string,duration:number}[]=[];
function captureMotion(start?:TouchSample){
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
const laps:{lap:number,views:number,heapBytes:number|null}[]=[];
const runButton=$('run') as HTMLButtonElement;
let interrupted=false;
document.addEventListener('visibilitychange',()=>{if(testing && document.hidden)interrupted=true;});
function sample(lap:number){
  const heapBytes=performance.memory?.usedJSHeapSize??null;
  laps.push({lap,views:cache.size,heapBytes});
  $('memory').textContent='Vuelta '+lap+'/20 · '+cache.size+' vistas en caché · '+
    (heapBytes===null?'heap JS no disponible':(heapBytes/1048576).toFixed(1)+' MiB de heap JS');
}
runButton.onclick=async()=>{
  if(testing || busy)return;
  testing=true;interrupted=false;runButton.disabled=true;mode.disabled=true;duration.disabled=true;
  const startHeading=heading;
  laps.length=0;
  refresh();
  try{
    await Promise.all(cache.values());
    sample(0);
    for(let lap=1;lap<=20;lap++){
      for(let step=1;step<=4;step++){
        if(interrupted)throw Error();
        await act('ArrowRight');
        if(heading!==(startHeading+step)%4)throw Error();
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
