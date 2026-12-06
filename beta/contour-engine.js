import {imageEdges,tunePath} from './image-edges.js';
import { curve } from './academic-geometry.js';
import { leftEye, rightEye, outerLips, lipSeam } from './face-analysis.js';
import { PAGE } from './segmentation.js';

export function boundarySegments(field, width, height, level, step=2) {
  const segments = [];
  for (let y=0; y<height-step; y+=step) for (let x=0; x<width-step; x+=step) {
    const v = [field[y*width+x],field[y*width+x+step],field[(y+step)*width+x+step],field[(y+step)*width+x]];
    let code = 0;
    v.forEach((value,j)=> { if (value>=level) code |= 1<<j; });
    if (!code || code===15) continue;
    const q = [[x,y],[x+step,y],[x+step,y+step],[x,y+step]];
    const points=[];
    for(let j=0;j<4;j++) {
      const k=(j+1)%4;
      if ((v[j]>=level)===(v[k]>=level)) continue;
      const mix=(level-v[j])/(v[k]-v[j]);
      points.push({x:q[j][0]+(q[k][0]-q[j][0])*mix,y:q[j][1]+(q[k][1]-q[j][1])*mix});
    }
    segments.push([points[0],points[1]]);
    if(points.length===4) segments.push([points[2],points[3]]);
  }
  return segments;
}

export function stitch(segments) {
  const key = p => Math.round(p.x*64)+','+Math.round(p.y*64);
  const neighbors = new Map();
  segments.forEach((edge,i)=> edge.forEach(p=>{
    const k=key(p);
    if(!neighbors.has(k)) neighbors.set(k,[]);
    neighbors.get(k).push(i);
  }));
  const used=new Uint8Array(segments.length);
  const paths=[];
  const advance=(points,front)=> {
    let k=key(front?points[0]:points.at(-1));
    let i;
    while((i=neighbors.get(k)?.find(j=>!used[j]))!==undefined) {
      used[i]=1;
      const edge=segments[i];
      const next=key(edge[0])===k?edge[1]:edge[0];
      if(front) points.unshift(next); else points.push(next);
      k=key(next);
    }
  };
  segments.forEach((edge,i)=>{
    if(used[i]) return;
    used[i]=1;
    const points=[...edge];
    advance(points,false);
    advance(points,true);
    if(points.length>=6) paths.push(points);
  });
  return paths;
}

export function simplify(points,tolerance=1.3) {
  if(points.length<3) return points;
  const a=points[0], b=points.at(-1);
  const dx=b.x-a.x,dy=b.y-a.y;
  const denominator=dx*dx+dy*dy;
  let split=0,max=tolerance*tolerance;
  for(let i=1;i<points.length-1;i++){
    const p=points[i];
    const t=denominator?Math.min(1,Math.max(0,((p.x-a.x)*dx+(p.y-a.y)*dy)/denominator)):0;
    const d=(p.x-a.x-t*dx)**2+(p.y-a.y-t*dy)**2;
    if(d>max){max=d;split=i;}
  }
  return split ? [...simplify(points.slice(0,split+1),tolerance).slice(0,-1),...simplify(points.slice(split),tolerance)] : [a,b];
}

export function buildContours(face, portrait) {
  const t=portrait.transform;
  const q=face.p.map(t);
  const observed=imageEdges(portrait);
  const path=(ids,closed=false,tension=0.57,refine=0)=>{
    const points=ids.map(i=>q[i]);
    return curve(refine?tunePath(points,observed.gradient,refine):points,{closed,tension});
  };
  const alpha=new Float32Array(PAGE.width*PAGE.height);
  const hairline=new Float32Array(alpha.length);
  for(let i=0;i<alpha.length;i++) {
    alpha[i]=portrait.data[i*4+3]/255;
    // Internal hair boundaries only. Exterior edges are traced by the silhouette.
    hairline[i]=portrait.classes[i]===1?1:0;
  }
  const toPaths=(field,minimum)=>stitch(boundarySegments(field,PAGE.width,PAGE.height,0.5))
    .filter(points=>points.length>=minimum).map(points=>curve(simplify(points,1.55)));
  const brows=[[70,63,105,66,107],[336,296,334,293,300]];
  const eyes=[leftEye,rightEye];
  const iris=[[469,470,471,472],[474,475,476,477]];
  const eyeWidths=eyes.map(ids=>{
    const a=q[ids[0]],b=q[ids[8]];
    return Math.hypot(b.x-a.x,b.y-a.y);
  });
  const visible=eyeWidths.map(width=>Math.abs(face.yaw)<0.65||width>=Math.max(...eyeWidths)*0.67);
  const pupils=iris.map((ids,i)=>{
    const at=q[i?473:468];
    const edge=q[ids[0]];
    return { ...at, radius:Math.max(1,Math.hypot(edge.x-at.x,edge.y-at.y)*0.42) };
  });
  const irises=iris.map((ids,i)=>{
    const result=new Path2D(), center=pupils[i];
    result.arc(center.x,center.y,center.radius/0.42,0,Math.PI*2);
    return { outline:result,clip:path(eyes[i],true),visible:visible[i] };
  });
  return {
    silhouette:toPaths(alpha,26), hair:toPaths(hairline,32),
    block:[...eyes.filter((_,i)=>visible[i]).map(ids=>path(ids.filter((_,i)=>i%3===0),true,0.32)),
      ...brows.map(ids=>path([ids[0],ids[2],ids[4]])),
      path([49,98,2,327,279]),path([61,37,0,267,291]),path([61,84,17,314,291])],
    details:observed.paths.filter(edge=>
      edge.kind===1?edge.length>=32&&edge.span>=19&&edge.strength>=32:
      edge.kind===4||edge.kind===5?edge.length>=21&&edge.span>=13&&edge.strength>=39:false),
    features:[
      ...visible.flatMap((seen,i)=>seen?[
        i===0?path([33,246,161,160,159,158,157,173,133],false,0.67,1)
          :path([362,398,384,385,386,387,388,466,263],false,0.67,1),
      ]:[]),
      path([78,191,80,81,82,13,312,311,310,415,308],false,0.72,1)
    ],
    softFeatures:[
      ...visible.flatMap((seen,i)=>seen?[
        i===0?path([33,7,163,144,145,153,154,155,133],false,0.64,1)
          :path([362,382,381,380,374,373,390,249,263],false,0.64,1),
        path(brows[i],false,0.68,1)
      ]:[]),
      path([49,98,97],false,0.63,1),path([279,327,326],false,0.63,1),
      path([37,0,267,269],false,0.64,1),path([84,17,314],false,0.66,1)
    ],
    accents:[path([33,246,161,160,159,158,157,173,133]),path([362,398,384,385,386,387,388,466,263]),
      path([78,191,80,81,82,13,312,311,310,415,308])],
    irises,pupils
  };
}
