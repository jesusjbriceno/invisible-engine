const base = document.querySelector('#base') as HTMLImageElement;
const overlay = document.querySelector('#overlay') as HTMLImageElement;
const back = document.querySelector('#back') as HTMLButtonElement;
const next = document.querySelector('#next') as HTMLButtonElement;
const mode = document.querySelector('#modo') as HTMLSelectElement;
const duration = document.querySelector('#dur') as HTMLInputElement;
const ms = document.querySelector('#ms') as HTMLOutputElement;
const statusLabel = document.querySelector('#estado') as HTMLElement;
const positionLabel = document.querySelector('#pos') as HTMLElement;
const frames = ['centro','medio','este'].map(name => {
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
async function move(forward: boolean) {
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
      const offset = forward ? -2 : 2;
      const opts = {duration: time, easing: 'ease-in-out', fill: 'both'} as KeyframeAnimationOptions;
      const fade = overlay.animate([
        {opacity:0,transform: 'translateX(' + (-offset) + '%) scale(1.045)'},
        {opacity:1,transform:'none'}
      ],opts);
      const push = base.animate([{transform:'none'}, {transform:'translateX(' + offset + '%) scale(1.045)'}],opts);
      await Promise.all([fade.finished,push.finished]);
      base.src = frames[target].src;
      overlay.hidden = true;
      fade.cancel();
      push.cancel();
    }
    base.src = frames[target].src;
    position = target;
    statusLabel.textContent = forward ? 'Ala este' : 'Centro';
    positionLabel.textContent = (forward ? '1,00' : '0,00') + ' m · Norte';
  } finally {
    busy = false;
    controls();
  }
}
duration.oninput = () => { ms.value = duration.value + ' ms'; };
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) mode.value = 'fade';
back.onclick = () => move(false);
next.onclick = () => move(true);
document.addEventListener('keydown', event => {
  if ((event.target as Element).matches('input,select') || !['ArrowRight','ArrowLeft'].includes(event.key)) return;
  event.preventDefault();
  if (!event.repeat) void move(event.key === 'ArrowRight');
});
Promise.all(frames.map(frame => frame.decode())).then(() => {
  busy = false;
  controls();
}).catch(() => { statusLabel.textContent = 'Error al cargar las vistas. Recarga la página para reintentar.'; });
