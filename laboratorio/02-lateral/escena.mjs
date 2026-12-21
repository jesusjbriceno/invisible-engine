import {writeFileSync} from 'node:fs';
const W=1440,H=810, focal=W/(2*Math.tan(50*Math.PI/180));
const north=1;
for(const [name,east] of [['centro',0],['medio',0.5],['este',1]]){
  const project=([x,y,z])=>[(W/2+(x-east)*focal/(y-north)).toFixed(2),(H/2-(z-1.6)*focal/(y-north)).toFixed(2)].join(',');
  const parts=[];
  const face=(corners,color,stroke='none')=>parts.push('<polygon points="'+corners.map(project).join(' ')+'" fill="'+color+'" stroke="'+stroke+'" stroke-width="1"/>');
  const back=(a,b,c,d,y,color)=>face([[a,y,b],[c,y,b],[c,y,d],[a,y,d]],color);
  const defs='<defs><linearGradient id="stone" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#dfd5c4"/><stop offset="1" stop-color="#b9ac9a"/></linearGradient><linearGradient id="wall" x2="1" y2=".5"><stop stop-color="#ad9e89"/><stop offset=".48" stop-color="#f6ecda"/><stop offset="1" stop-color="#d8cbb8"/></linearGradient><filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".7" numOctaves="2" stitchTiles="stitch"/></filter></defs>';
  let near=north+.02,far=5.6,L=-3.6,R=3.6,top=3.7;
  face([[L,near,0],[R,near,0],[R,far,0],[L,far,0]],'url(#stone)');
  face([[L,near,top],[R,near,top],[R,far,top],[L,far,top]],'#eae2d4');
  for(const x of [L,R])face([[x,near,0],[x,far,0],[x,far,top],[x,near,top]],x===L?'#c2b6a5':'#e2d7c6');
  back(L,0,R,top,far,'url(#wall)');
  for(let y=1.5;y<far;y+=.75){
    face([[L,y,0],[R,y,0],[R,y+.009,0],[L,y+.009,0]],'#aa9d8b');
  }
  for(let x=-3;x<=3;x+=1.2)face([[x,near,0],[x+.009,near,0],[x+.009,far,0],[x,far,0]],'#ad9e8e');
  for(const x of [-1.4,1.4])face([[x,near,top],[x+.035,near,top],[x+.035,far-.4,top],[x,far-.4,top]],'#fff9e8');
  back(L,0,R,.08,far-.01,'#8e8272');
  back(-1.04,.96,1.12,2.52,5.55,'#ac9b86');
  back(-1.07,1,1.07,2.56,5.50,'#48382e');
  back(-1.03,1.04,1.03,2.52,5.49,'#bb382d');
  back(-.91,1.16,.62,2.38,5.48,'#d64835');
  back(.23,1.16,.88,2.14,5.47,'#992e29');
  back(1.19,1.29,1.46,1.4,5.51,'#fff9ec');
  face([[-.62,2.3,0],[-.11,2.3,0],[.27,3.55,0],[-.35,3.55,0]],'#ae9f8c');
  face([[-.62,2.3,0],[-.11,2.3,0],[-.11,2.3,top],[-.62,2.3,top]],'url(#wall)');
  face([[-.11,2.3,0],[-.11,2.85,0],[-.11,2.85,top],[-.11,2.3,top]],'#a99780');
  writeFileSync(new URL('./vistas/'+name+'.svg',import.meta.url),'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 810">'+defs+parts.join('')+'<rect width="100%" height="100%" filter="url(#grain)" opacity=".035"/></svg>');
}
