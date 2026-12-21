import {writeFileSync,readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
process.chdir(new URL('.',import.meta.url).pathname.replace(/^\/(?=[A-Z]:)/i,''));
const W=1440,H=810,focal=W/(2*Math.tan(50*Math.PI/180));
function render(east,north,heading){
  const angle=heading*Math.PI/180, sin=Math.sin(angle), cos=Math.cos(angle);
  const parts=[];
  function face(corners,color,stroke='none'){
    const camera=corners.map(([x,y,z])=>[(x-east)*cos-(y-north)*sin,z-1.6,(x-east)*sin+(y-north)*cos]);
    const clipped=[];
    for(let i=0;i<camera.length;i++){
      const a=camera[i], b=camera[(i+1)%camera.length], near=.05;
      if(a[2]>=near) clipped.push(a);
      if((a[2]>=near)!==(b[2]>=near)){
        const t=(near-a[2])/(b[2]-a[2]);
        clipped.push(a.map((v,j)=>v+t*(b[j]-v)));
      }
    }
    if(clipped.length<3)return;
    const points=clipped.map(([u,v,d])=>[(W/2+u*focal/d).toFixed(2),(H/2-v*focal/d).toFixed(2)].join(',')).join(' ');
    parts.push('<polygon points="'+points+'" fill="'+color+'" stroke="'+stroke+'"/>');
  }
  const back=(a,b,c,d,y,color)=>face([[a,y,b],[c,y,b],[c,y,d],[a,y,d]],color);
  const defs='<defs><linearGradient id="stone" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#dfd5c4"/><stop offset="1" stop-color="#b9ac9a"/></linearGradient><linearGradient id="wall" x2="1" y2=".5"><stop stop-color="#ad9e89"/><stop offset=".48" stop-color="#f6ecda"/><stop offset="1" stop-color="#d8cbb8"/></linearGradient><filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".7" numOctaves="2" stitchTiles="stitch"/></filter></defs>';
  let near=-2.8,far=5.6,L=-3.6,R=3.6,top=3.7;
  face([[L,near,0],[R,near,0],[R,far,0],[L,far,0]],'url(#stone)');
  face([[L,near,top],[R,near,top],[R,far,top],[L,far,top]],'#eae2d4');
  for(const x of [L,R])face([[x,near,0],[x,far,0],[x,far,top],[x,near,top]],x===L?'#c2b6a5':'#e2d7c6');
  back(L,0,R,top,near,'#cec3b1');
  back(L,0,R,top,far,'url(#wall)');
  for(let y=-2.25;y<far;y+=.75){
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
  const door=(x,a,b,c,d,fill)=>face([[x,a,b],[x,c,b],[x,c,d],[x,a,d]],fill);
  door(R-.015,.32,0,1.68,2.52,'#4e6469');
  door(R-.025,.39,0,1.61,2.44,'#336e87');
  door(R-.035,.48,.18,1.52,2.32,'#397e99');
  door(R-.05,.56,1,.75,1.05,'#e3cda6');
  face([[-.62,2.3,0],[-.11,2.3,0],[.27,3.55,0],[-.35,3.55,0]],'#ae9f8c');
  face([[-.62,2.3,0],[-.11,2.3,0],[-.11,2.3,top],[-.62,2.3,top]],'url(#wall)');
  face([[-.11,2.3,0],[-.11,2.85,0],[-.11,2.85,top],[-.11,2.3,top]],'#a99780');
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 810">'+defs+parts.join('')+'</svg>';
}
const views={};
for(const [node,x,y] of [['Entrada',0,0],['Centro',0,1],['Ala este',1,1]]){
  for(let heading=0;heading<360;heading+=node==='Centro'?45:90){
    views[node+heading]='data:image/svg+xml;base64,'+Buffer.from(render(x,y,heading)).toString('base64');
  }
}
const read=name=>readFileSync(name,'utf8');
const js=stripTypeScriptTypes(read('visor.ts'));
writeFileSync('giros.html',read('plantilla.html').replace('IMAGEN_INICIAL',views.Entrada0)
.replace('ESTILOS',()=>read('../01-sala/sala.css')).replace('PROGRAMA',()=>'const views='+JSON.stringify(views)+';\n'+js));
