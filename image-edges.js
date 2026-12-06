import {curve} from './academic-geometry.js';
import {PAGE} from './segmentation.js';

const {width:W,height:H}=PAGE;
export function imageEdges(portrait) {
  const {data,classes}=portrait;
  const values=Float32Array.from(classes,(_,i)=>0.2126*data[4*i]+0.7152*data[4*i+1]+0.0722*data[4*i+2]);
  const gradient=new Float32Array(values.length),axis=new Uint8Array(values.length);
  for(let y=3;y<H-3;y++) for(let x=3;x<W-3;x++){
    const i=y*W+x;
    if(!classes[i]||[i-2,i+2,i+2*W,i-2*W].some(j=>data[j*4+3]<216)) continue;
    const dx=values[i+2]-values[i-2],dy=values[i+2*W]-values[i-2*W];
    gradient[i]=Math.hypot(dx,dy);
    axis[i]=(Math.round(4*Math.atan2(dy,dx)/Math.PI)+4)%4;
  }
  const steps=[1,W+1,W,W-1];
  const ridge=new Uint8Array(values.length);
  for(let i=0;i<ridge.length;i++) {
    const d=steps[axis[i]], g=gradient[i];
    if(g>=19&&g>=gradient[i-d]&&g>gradient[i+d]) ridge[i]=1;
  }
  const neighbors=[1,-1,W,-W,W+1,W-1,-W+1,-W-1];
  function follow(seed) {
    const points=[];
    let i=seed;
    while(ridge[i]&&points.length<165) {
      ridge[i]=0;points.push(i);
      let next=-1, score=0;
      for(const step of neighbors){
        const j=i+step;
        if(ridge[j]&&gradient[j]>score){score=gradient[j];next=j;}
      }
      if(next<0)break;
      i=next;
    }
    return points;
  }
  const paths=[];
  for(let i=0;i<ridge.length;i++){
    if(!ridge[i])continue;
    const points=follow(i);
    if(points.length<9)continue;
    const average=points.reduce((a,j)=>a+gradient[j],0)/points.length;
    if(average<24)continue;
    const poly=points.filter((_,j)=>j%3===0||j===points.length-1).map(j=>({x:j%W,y:Math.floor(j/W)}));
    paths.push({path:curve(poly,{tension:0.57}),center:poly[Math.floor(poly.length/2)],kind:classes[points[Math.floor(points.length/2)]],strength:average,length:points.length,span:Math.hypot(poly[0].x-poly.at(-1).x,poly[0].y-poly.at(-1).y)});
  }
  return {paths,gradient};
}

export function tunePath(points,gradient,range) {
  return points.map((p,i)=>{
    if(i===0||i===points.length-1)return p;
    const a=points[i-1],b=points[i+1],len=Math.hypot(b.x-a.x,b.y-a.y)||1;
    const nx=(a.y-b.y)/len,ny=(b.x-a.x)/len;
    let best=p, bestScore=12;
    for(let d=-range;d<=range;d++){
      const x=p.x+nx*d,y=p.y+ny*d;
      const score=(gradient[Math.round(y)*W+Math.round(x)]||0)-7*Math.abs(d);
      if(score>bestScore){best={x,y};bestScore=score;}
    }
    return best;
  });
}
