import {REGION} from './anatomical-regions.js';
import { boundarySegments, simplify, stitch } from './contour-engine.js';
import { curve } from './academic-geometry.js';
import { makeCanvas,PAGE } from './segmentation.js';

const {width:W,height:H}=PAGE;
const cap=(x,low=0,high=1)=>Math.max(low,Math.min(high,x));
const index=(x,y)=>Math.round(y)*W+Math.round(x);
function noise(x,y,seed=19) {
  let h=Math.imul(x+seed,0x1f123bb5)^Math.imul(y-seed,0x6c8e9cf5);
  h=Math.imul(h^(h>>>15),0x2c1b3c6d);
  return ((h^(h>>>16))>>>0)/4294967296;
}

function valueFields(portrait) {
  const {data,classes}=portrait;
  const original=new Float32Array(W*H);
  const histogram=new Uint32Array(256);
  let count=0;
  for(let i=0;i<original.length;i++) {
    const at=i*4;
    original[i]=(data[at]*0.2126+data[at+1]*0.7152+data[at+2]*0.0722)/255;
    if(classes[i]===3&&data[at+3]>242) {histogram[Math.round(original[i]*255)]++;count++;}
  }
  const percentile=fraction=>{
    let total=0;
    for(let i=0;i<256;i++) {total+=histogram[i];if(total>=count*fraction) return i/255;}
    return 1;
  };
  const black=cap(percentile(0.03)-0.13,0,0.48);
  const white=cap(percentile(0.95)+0.06,black+0.29,1);
  const smooth=original.slice(), fine=original.slice();
  for(let y=4;y<H-4;y++) for(let x=4;x<W-4;x++) {
    const i=y*W+x;
    if(!classes[i]) continue;
    let total=0,weight=0;
    for(let dy=-4;dy<=4;dy+=2) for(let dx=-4;dx<=4;dx+=2){
      const j=i+dy*W+dx;
      if(!classes[j]) continue;
      const range=original[j]-original[i];
      const k=1/(1+(dx*dx+dy*dy)*0.054+range*range*75);
      total+=original[j]*k;weight+=k;
    }
    smooth[i]=total/weight;
  }
  const tone=new Float32Array(W*H);
  const family=new Float32Array(W*H);
  const shadeCut=cap(percentile(0.38),0.19,0.72);
  for(let y=4;y<H-4;y++) for(let x=4;x<W-4;x++) {
    const i=y*W+x;
    if(!classes[i]) continue;
    const local=(original[i]-smooth[i]);
    fine[i]=cap(smooth[i]+local*0.49);
    const relative=cap((white-fine[i])/(white-black));
    tone[i]=Math.pow(relative,classes[i]===3?0.93:1.20);
    if(data[i*4+3]>220){
      family[i]=cap((shadeCut-smooth[i])*5+0.5);
    }
  }
  return {smooth,fine,tone,family};
}

function structureField(values,classes) {
  const angles=new Float32Array(W*H),confidence=new Float32Array(W*H);
  for(let y=6;y<H-6;y+=3) for(let x=6;x<W-6;x+=3) {
    const i=y*W+x;
    if(!classes[i]) continue;
    let xx=0,yy=0,xy=0;
    for(let dy=-4;dy<=4;dy+=2) for(let dx=-4;dx<=4;dx+=2) {
      const j=i+dy*W+dx;
      if(!classes[j-2]||!classes[j+2]||!classes[j-2*W]||!classes[j+2*W]) continue;
      const gx=values[j+2]-values[j-2],gy=values[j+2*W]-values[j-2*W];
      xx+=gx*gx; yy+=gy*gy; xy+=gx*gy;
    }
    angles[i]=0.5*Math.atan2(2*xy,xx-yy)+Math.PI/2;
    confidence[i]=cap(Math.hypot(xx-yy,2*xy)/(xx+yy+0.018));
  }
  return {angles,confidence};
}

export function graphiteDirection(field,portrait,center,x,y) {
  const i=index(x,y),j=index(Math.round(x/3)*3,Math.round(y/3)*3);
  const hair=portrait.classes[i]===1;
  const fallback=hair
    ? Math.atan2(1,(x-center.x)/125)
    : -0.46+(x-center.x)/320+(y-center.y)/780+(portrait.classes[i]===2?0.7:0);
  const turn=field.angles[j]-fallback;
  const steer=field.confidence[j]*(hair?0.95:0.76);
  return fallback+Math.atan2(Math.sin(turn*2),Math.cos(turn*2))*0.5*steer;
}

function strokes(context,fields,portrait,center,pass,style) {
  const params=[
    {seed:13,spacing:6,cut:0.47,opacity:0.27,length:12},
    {seed:37,spacing:4,cut:0.23,opacity:0.29,length:16},
    {seed:57,spacing:4,cut:0.48,opacity:0.39,length:18},
    {seed:79,spacing:3,cut:0.12,opacity:0.33,length:18},
  ][pass];
  const {spacing}=params;
  context.lineCap='round';
  for(let y=9;y<H-9;y+=spacing) for(let x=9;x<W-9;x+=spacing){
    const a=x+noise(x,y,params.seed)*spacing,b=y+noise(y,x,params.seed)*spacing;
    const i=index(a,b),tone=fields.tone[i],kind=portrait.classes[i];
    if(!kind||tone<params.cut||noise(x,y,params.seed+5)>0.22+tone*0.86) continue;
    const region=fields.regions?.[i];
    const hybrid=style==='hybrid';
    const beardDensity=fields.beardWeight?.[i]??0;
    const beard=hybrid&&beardDensity>0.11&&region!==REGION.lip&&region!==REGION.eye;
    if(hybrid&&!beard&&(region===REGION.skin||region===REGION.lip||region===REGION.eye))continue;
    const hair=kind===1;
    const drift=(noise(x,y,params.seed+8)-0.5)*0.34;
    const rotation=drift+(pass===2&&!hair&&style==='cross' ? 0.82 : 0);
    const initial=graphiteDirection(fields.flow,portrait,center,a,b)+rotation;
    const length=(4+tone*params.length)*(0.59+noise(x,y,params.seed+10)*0.84)*(hair?1.42:beard?0.46:1);
    const pressure=(0.21+tone*0.79)*(0.67+noise(x,y,params.seed+13)*0.50);
    const samples=[{x:a,y:b}];
    let angle=initial;
    for(let d=2;d<=length;d+=2){
      const prior=samples.at(-1);
      const next={x:prior.x+Math.cos(angle)*2,y:prior.y+Math.sin(angle)*2};
      if(next.x<6||next.x>=W-6||next.y<6||next.y>=H-6) break;
      const j=index(next.x,next.y);
      if(portrait.classes[j]!==kind||(hybrid&&!beard&&fields.regions[j]!==region)||(beard&&(fields.beardWeight[j]<0.08||fields.regions[j]===REGION.lip))||fields.tone[j]<Math.max(0.09,tone-0.25)) break;
      const desired=graphiteDirection(fields.flow,portrait,center,next.x,next.y)+rotation;
      const adjustment=Math.atan2(Math.sin((desired-angle)*2),Math.cos((desired-angle)*2))/2;
      angle+=cap(adjustment,-0.31,0.31)*0.48;
      samples.push(next);
    }
    if(samples.length<2) continue;
    if(hybrid){
      context.lineWidth=(hair?0.58:0.51)+pressure*(beard?0.38:0.72);
      context.strokeStyle='rgba(36,32,32,'+(params.opacity*pressure*(beard?0.56*beardDensity:hair?0.57:0.48))+')';
      context.stroke(curve(samples,{tension:0.49}));
      continue;
    }
    for(let j=1;j<samples.length;j++){
      const t=j/samples.length;
      const taper=0.35+0.65*Math.sin(Math.PI*t);
      const grain=0.62+0.38*noise(x+j,y,params.seed+29);
      context.lineWidth=(hair?0.64:0.54)+pressure*taper*(hair?0.83:0.65);
      const weight=hybrid?(hair?0.63:beard?0.59:0.57):kind===3&&pass>0?1.18:1;
      context.strokeStyle='rgba(36,32,32,'+(params.opacity*pressure*taper*grain*weight)+')';
      context.beginPath();
      context.moveTo(samples[j-1].x,samples[j-1].y);
      context.lineTo(samples[j].x,samples[j].y);
      context.stroke();
    }
  }
}

function rubbedGraphite(fields,portrait,strength) {
  const layer=makeCanvas();
  const c=layer.getContext('2d');
  const paper=c.createImageData(W,H);
  for(let i=0;i<fields.tone.length;i++) {
    const offset=i*4;
    const value=fields.tone[i];
    if(value<0.035||!portrait.classes[i]) continue;
    const grain=noise(i%W,Math.floor(i/W),29);
    const graphite=Math.pow(value,1.09)*(0.86+grain*0.22);
    paper.data[offset]=46;
    paper.data[offset+1]=43;
    paper.data[offset+2]=45;
    paper.data[offset+3]=Math.round(255*cap(graphite*strength,0,0.86)*portrait.data[offset+3]/255);
  }
  c.putImageData(paper,0,0);
  return layer;
}

export function createGraphite(portrait,geometry,style='hybrid', anatomy) {
  const fields=valueFields(portrait);
  fields.regions=anatomy?.field;
  fields.beardWeight=anatomy?.beardWeight;
  fields.flow=structureField(fields.smooth,portrait.classes);
  const map=stitch(boundarySegments(fields.family,W,H,0.5,4))
    .filter(points=>points.length>17).map(points=>curve(simplify(points,2.6)));
  const hatch=[];

  function layer(i) {
    if(!hatch[i]) {
      const c=makeCanvas();
      const brush=c.getContext('2d');
      const tonal=style==='hybrid'||style==='soft';
      if(tonal) brush.putImageData(blendedGraphite(brush,fields,portrait,i,style),0,0);
      if(style!=='soft'){
        const hatchCanvas=makeCanvas(),hatchContext=hatchCanvas.getContext('2d');
        strokes(hatchContext,fields,portrait,geometry.skullCenter,i,style);
        hatchContext.globalCompositeOperation='destination-in';
        hatchContext.drawImage(portrait.subject,0,0);
        brush.drawImage(hatchCanvas,0,0);
      }
      hatch[i]=c;
    }
    return hatch[i];
  }
  function render(ctx,stage,{only=false,arrows=false}={}) {
    if(stage<9) return;
    const last=stage-9;
    for(let i=only?last:0;i<=last;i++) ctx.drawImage(layer(i),0,0);
    if(arrows) directionArrows(ctx,portrait,geometry,fields,last);
  }
  function renderBaseline(context) {
    context.drawImage(rubbedGraphite(fields,portrait,0.77),0,0);
    const d=context.getImageData(0,0,W,H);
    for(let y=4;y<H-4;y++) for(let x=4;x<W-4;x++) {
      const i=y*W+x;
      if(!portrait.classes[i]) continue;
      const f=fields.fine;
      const edge=(Math.abs(f[i+1]-f[i-1])+Math.abs(f[i+W]-f[i-W]));
      for(let k=0;k<3;k++) d.data[i*4+k]*=1-cap(edge*0.74,0,0.29);
    }
    context.putImageData(d,0,0);
  }
  return {map,render,renderBaseline,values:fields.tone};
}

// Each pass contributes optical density. Compositing keeps the prior graphite on the page.
function blendedGraphite(ctx,fields,portrait,pass,style){
  const image=ctx.createImageData(W,H);
  const base=[0.14,0.24,0.20,0.20][pass];
  for(let i=0;i<fields.tone.length;i++){
    const region=fields.regions?.[i],offset=i*4;
    if(!portrait.classes[i])continue;
    const tone=fields.tone[i];
    const skin=region===REGION.skin||region===REGION.lip||region===REGION.beard;
    const weight=style==='soft'?1.01:skin?1.08-0.17*(fields.beardWeight?.[i]??0):region===REGION.eye?1.20:0.59;
    const local=fields.smooth[i]-fields.fine[i];
    const clean=cap(tone+local*(skin?-0.26:0.13));
    const floor=[0.36,0.14,0.38,0.055][pass];
    const deposit=Math.pow(cap((clean-floor)/(1-floor)),pass===0?0.85:0.77);
    const paper=0.93+0.14*noise(i%W,Math.floor(i/W),41);
    const highlight=fields.fine[i]>0.91?cap((0.992-fields.fine[i])/0.082):1;
    image.data[offset]=42;image.data[offset+1]=40;image.data[offset+2]=40;
    image.data[offset+3]=Math.round(255*cap(base*weight*paper*deposit*highlight)*portrait.data[offset+3]/255);
  }
  return image;
}

function directionArrows(ctx,portrait,geometry,fields,pass) {
  ctx.save();
  ctx.strokeStyle='#9b4933';ctx.lineWidth=1.4;
  for(let y=34;y<H-16;y+=44) for(let x=32;x<W-16;x+=44) {
    const kind=portrait.classes[index(x,y)];
    if(!kind||fields.tone[index(x,y)]<(pass===0?0.47:0.24)) continue;
    const angle=graphiteDirection(fields.flow,portrait,geometry.skullCenter,x,y);
    const dx=Math.cos(angle),dy=Math.sin(angle);
    ctx.beginPath();ctx.moveTo(x-dx*8,y-dy*8);ctx.lineTo(x+dx*8,y+dy*8);
    ctx.lineTo(x+dx*3-dy*4,y+dy*3+dx*4);
    ctx.moveTo(x+dx*8,y+dy*8);ctx.lineTo(x+dx*3+dy*4,y+dy*3-dx*4);ctx.stroke();
  }
  ctx.restore();
}
