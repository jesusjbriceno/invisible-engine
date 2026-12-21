const base = document.querySelector('#base')                    ;
const overlay = document.querySelector('#overlay')                    ;
const back = document.querySelector('#back')                     ;
const next = document.querySelector('#next')                     ;
const mode = document.querySelector('#modo')                     ;
const duration = document.querySelector('#dur')                    ;
const ms = document.querySelector('#ms')                     ;
const statusLabel = document.querySelector('#estado')               ;
const positionLabel = document.querySelector('#pos')               ;
const frames = ['entrada','medio','centro'].map(name => {
  const img = new Image();
  img.src = 'vistas/' + name + '.svg';
  return img;
});
let position = 0;
let busy = true;
function controls() {
  back.disabled = busy || position === 0;
  next.disabled = busy || position === 2;
}
async function move(forward         ) {
  const target = forward ? 2 : 0;
  if (busy || position === target) return;
  busy = true;
  controls();
  const time = Number(duration.value);
  const variant = mode.value;
  try {
    if (variant === 'frame') {
      await new Promise(resolve => setTimeout(resolve, time / 4));
      base.src = frames[1].src;
      await new Promise(resolve => setTimeout(resolve, time / 2));
      base.src = frames[target].src;
      await new Promise(resolve => setTimeout(resolve, time / 4));
    } else if (variant !== 'cut') {
      overlay.src = frames[target].src;
      overlay.hidden = false;
      const zoom = variant === 'zoom';
      const opts = {duration: time, easing: 'ease-in-out', fill: 'both'}                            ;
      const fade = overlay.animate([
        {opacity:0,transform: zoom && !forward ? 'scale(1.09)' : 'none'},
        {opacity:1,transform:'none'}
      ],opts);
      const push = base.animate([{transform:'none'}, {transform:zoom && forward ? 'scale(1.09)' : 'none'}],opts);
      await Promise.all([fade.finished,push.finished]);
      base.src = frames[target].src;
      overlay.hidden = true;
      fade.cancel();
      push.cancel();
    }
    base.src = frames[target].src;
    position = target;
    statusLabel.textContent = forward ? 'Centro' : 'Entrada';
    positionLabel.textContent = (forward ? '1,00' : '0,00') + ' m · Norte';
  } finally {
    busy = false;
    controls();
  }
}
duration.oninput = () => { ms.value = duration.value + ' ms'; };
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) mode.value = 'zoom';
back.onclick = () => move(false);
next.onclick = () => move(true);
document.addEventListener('keydown', event => {
  if ((event.target           ).matches('input,select') || !['ArrowUp','ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  if (!event.repeat) void move(event.key === 'ArrowUp');
});
Promise.all(frames.map(frame => frame.decode())).then(() => {
  busy = false;
  controls();
}).catch(() => { statusLabel.textContent = 'Error al cargar las vistas. Recarga la página para reintentar.'; });
