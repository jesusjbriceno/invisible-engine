const points = [[0,0],[0,1],[1,1]];
const names = ['Entrada','Centro','Ala este'];
const headings = ['Norte','Este','Sur','Oeste'];
const vectors = [[0,1],[1,0],[0,-1],[-1,0]];
const $ = (id: string) => document.getElementById(id)!;
const base = $('base') as HTMLImageElement;
const overlay = $('overlay') as HTMLImageElement;
const mode = $('modo') as HTMLSelectElement;
const duration = $('dur') as HTMLInputElement;
const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-key]'));
let node = 0, heading = 0, busy = true;
function destination(key: string) {
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    if (node !== 1) return;
    return [node,(heading + (key === 'ArrowRight' ? 1 : 3)) % 4];
  }
  const offsets: Record<string,number> = {ArrowUp:0,e:1,ArrowDown:2,q:3};
  if (!(key in offsets)) return;
  const [dx,dy] = vectors[(heading+offsets[key])%4];
  const [x,y] = points[node];
  const next = points.findIndex(([a,b]) => a===x+dx && b===y+dy);
  if (next>=0) return [next,heading];
}
function refresh() {
  $('estado').textContent = names[node]+' · '+headings[heading];
  $('pos').textContent = 'X '+points[node][0]+' m · Y '+points[node][1]+' m · '+heading*90+'°';
  base.alt = 'Vista desde '+names[node]+' hacia el '+headings[heading].toLowerCase();
  for (const button of buttons) button.disabled = busy || !destination(button.dataset.key!);
}
const pause = (ms: number) => new Promise(resolve=>setTimeout(resolve,ms));
async function act(key: string) {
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
    if (turn && mode.value==='mid') {
      await pause(total/4);
      base.src = views[names[node]+((heading*90+sign*45+360)%360)];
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
      await Promise.all([outgoing.finished,incoming.finished]);
      base.src=src;
      overlay.hidden=true;
      outgoing.cancel();
      incoming.cancel();
    }
    node=next;
    heading=look;
  } finally {busy=false;refresh();}
}
for(const button of buttons) button.onclick=()=>act(button.dataset.key!);
document.addEventListener('keydown',event=>{
  if((event.target as Element).matches('input,select') || event.ctrlKey || event.altKey || event.metaKey)return;
  const key=event.key.length===1 ? event.key.toLowerCase() : event.key;
  if(!buttons.some(button=>button.dataset.key===key))return;
  event.preventDefault();
  if(!event.repeat)void act(key);
});
duration.oninput=()=>{$('ms').textContent=duration.value+' ms';};
refresh();
const images=Object.values(views as Record<string,string>).map(src=>{const img=new Image();img.src=src;return img;});
Promise.all(images.map(img=>img.decode())).then(()=>{busy=false;refresh();}).catch(()=>{$('estado').textContent='Error al cargar la sala';});
