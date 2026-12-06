import {makeCanvas,PAGE} from './segmentation.js';
import { boundarySegments, simplify, stitch } from './contour-engine.js';
import {curve} from './academic-geometry.js';

export const PENCILS=['2H','H','HB','2B','4B','6B'];
export const DEFAULT_CUTS=[0.14,0.28,0.43,0.60,0.79];
export const SWATCHES=[249,229,202,167,124,79];

export function drawValueMap(tone,portrait,cuts=DEFAULT_CUTS){
  const {width:w,height:h}=PAGE;
  const c=makeCanvas(),ctx=c.getContext('2d');
  const d=ctx.createImageData(w,h);
  const labels=new Uint8Array(w*h);
  for(let i=0;i<labels.length;i++){
    const alpha=portrait.data[4*i+3]/255, pencil=cuts.filter(t=>tone[i]>=t).length;
    labels[i]=alpha>0.7?pencil+1:0;
    const v=Math.round(255+(SWATCHES[pencil]-255)*alpha);
    d.data.set([v,v,v,255],i*4);
  }
  ctx.putImageData(d,0,0);
  ctx.strokeStyle='rgba(52,48,46,.45)';ctx.lineWidth=0.9;
  for(const threshold of cuts){
    const field=Float32Array.from(labels,(label,i)=>label?tone[i]:0);
    for(const p of stitch(boundarySegments(field,w,h,threshold,4))){
      if(p.length>=11)ctx.stroke(curve(simplify(p,1.85)));
    }
  }
  const grid=8,cols=Math.floor(w/grid),rows=Math.floor(h/grid);
  const sampled=Uint8Array.from({length:cols*rows},(_,i)=>labels[(Math.floor(i/cols)*grid+4)*w+(i%cols)*grid+4]);
  ctx.font='bold 12px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  const marked=[];
  for(let i=0;i<sampled.length;i++){
    const value=sampled[i];
    if(!value)continue;
    const queue=[i];sampled[i]=0;
    for(let j=0;j<queue.length;j++){
      const q=queue[j],x=q%cols;
      const neighbors=[...(x?[q-1]:[]),...(x<cols-1?[q+1]:[]),q-cols,q+cols];
      for(const n of neighbors)if(sampled[n]===value){sampled[n]=0;queue.push(n);}
    }
    if(queue.length<27)continue;
    const x0=queue.reduce((a,q)=>a+q%cols,0)/queue.length,y0=queue.reduce((a,q)=>a+Math.floor(q/cols),0)/queue.length;
    const chosen=queue.reduce((a,q)=>Math.hypot(q%cols-x0,Math.floor(q/cols)-y0)<Math.hypot(a%cols-x0,Math.floor(a/cols)-y0)?q:a);
    const x=chosen%cols*grid+4,y=Math.floor(chosen/cols)*grid+4;
    if(marked.some(q=>Math.hypot(q.x-x,q.y-y)<32))continue;
    marked.push({x,y});ctx.fillStyle='rgba(255,255,255,.90)';ctx.fillRect(x-13,y-7,26,14);
    ctx.fillStyle='#2e2928';ctx.fillText(PENCILS[value-1],x,y);
  }
  ctx.font='bold 13px system-ui,sans-serif';
  for(let i=0;i<6;i++){
    const x=168+i*51;ctx.fillStyle='rgb('+[SWATCHES[i],SWATCHES[i],SWATCHES[i]].join(',')+')';
    ctx.fillRect(x-17,748,34,12);ctx.strokeRect(x-17,748,34,12);
    ctx.fillStyle='#292322';ctx.fillText(PENCILS[i],x,775);
  }
  return c;
}
