import {featureEvidence} from './feature-visibility.js';
import {curve} from './academic-geometry.js';
import {leftEye,rightEye,outerLips} from './face-analysis.js';
import {makeCanvas,PAGE} from './segmentation.js';

const stages=['خطوط البناء','الخطوط الأساسية','تفاصيل الملمح','الظل الخفيف','الدراسة النهائية'];
export {stages as detailStages};

function area(points,extraX,extraY){
  const x=Math.max(0,Math.floor(Math.min(...points.map(p=>p.x))-extraX));
  const y=Math.max(0,Math.floor(Math.min(...points.map(p=>p.y))-extraY));
  return {
    x,y,width:Math.min(PAGE.width-x,Math.ceil(Math.max(...points.map(p=>p.x))+extraX-x)),
    height:Math.min(PAGE.height-y,Math.ceil(Math.max(...points.map(p=>p.y))+extraY-y))
  };
}

function beardEvidence(p,portrait) {
  const cheek=area([p[117],p[346]],0,6), jaw=area([p[172],p[152],p[397],p[17]],0,0);
  const {classes,data}=portrait;
  function stats(region){
    let total=0,edges=0,count=0;
    for(let y=region.y;y<region.y+region.height;y+=2) for(let x=region.x+2;x<region.x+region.width-2;x+=2){
      const i=y*PAGE.width+x;
      if(classes[i]!==3||data[i*4+3]<235)continue;
      total+=data[i*4];
      edges+=Math.abs(data[(i+2)*4]-data[(i-2)*4]);
      count++;
    }
    return {value:total/(count||1),texture:edges/(count||1),count};
  }
  const a=stats(cheek),b=stats(jaw);
  return b.count>40&&a.count>20&&b.texture>8.4&&(b.value<a.value*0.86||b.texture>a.texture*1.45);
}

export function createFeatureLessons(face,portrait,drawing) {
  const p=face.p.map(portrait.transform);
  const unit=face.width*portrait.scale;
  const faceOrigin=portrait.transform(face.origin);
  const hair=[];
  for(let y=1;y<PAGE.height;y+=5)for(let x=1;x<PAGE.width;x+=5){
    if(portrait.classes[y*PAGE.width+x]===1)hair.push({x,y});
  }
  const earLeft=face.yaw<0;
  const specs=[
    ['right-eye','العين اليمنى',leftEye,[33,160,133,145],0.12,0.09],
    ['left-eye','العين اليسرى',rightEye,[362,386,263,374],0.12,0.09],
    ['nose','الأنف',[168,49,98,2,327,279],[168,49,2,279],0.065,0.07],
    ['mouth','الشفاه',outerLips,[61,0,291,17],0.09,0.065],
    ['ear','الأذن',earLeft?[127,234,93,132]:[356,454,323,361],earLeft?[127,234,132]:[356,454,361],0.105,0.065],
    ['hair','الشعر',[10,127,356],[10,127,356],0.07,0.065],
  ];
  if(beardEvidence(p,portrait)||portrait.classes[Math.round(p[152].y)*PAGE.width+Math.round(p[152].x)]===1)specs.push(
    ['beard','اللحية',[172,61,2,291,397,152],[172,61,2,291,397,152],0.06,0.06]);
  const result=specs.map(([id,label,ids,hull,padX,padY])=>{
    const points=ids.map(i=>p[i]);
    const box=area(id==='hair'&&hair.length?hair:points,unit*padX,unit*padY);
    const hairEnvelope=hair.length&&id==='hair'
      ? [hair.reduce((a,b)=>a.y<b.y?a:b),hair.reduce((a,b)=>a.x>b.x?a:b),hair.reduce((a,b)=>a.y>b.y?a:b),hair.reduce((a,b)=>a.x<b.x?a:b)] : null;
    return {id,label,box,points,observedHair:hair.length,hull:hairEnvelope||hull.map(i=>p[i]),marker:(hairEnvelope?[hairEnvelope[0]]:points).reduce((sum,q)=>({x:sum.x+q.x/(hairEnvelope?1:points.length),y:sum.y+q.y/(hairEnvelope?1:points.length)}),{x:0,y:0})};
  });
  const unavailable=[];
  const parts=result.filter(part=>{
    const evidence=featureEvidence(face,portrait,drawing,part);
    if(typeof evidence==='string'){unavailable.push({id:part.id,label:part.label,reason:evidence});return false;}
    if(evidence?.box){
      part.box=evidence.box;
      part.marker={x:part.box.x+part.box.width/2,y:part.box.y+part.box.height/2};
    }
    return true;
  });
  const size=465;
  function crop(canvas,part){
    const result=makeCanvas(size,290);
    const ctx=result.getContext('2d'),{x,y,width,height}=part.box;
    const s=Math.min((size-26)/width,264/height);
    const left=(size-width*s)/2,top=(290-height*s)/2;
    ctx.fillStyle='white';ctx.fillRect(0,0,size,290);
    if(canvas)ctx.drawImage(canvas,x,y,width,height,left,top,width*s,height*s);
    return {result,ctx,map:q=>({x:left+(q.x-x)*s,y:top+(q.y-y)*s})};
  }
  function render(part,stage) {
    if(stage===0)return crop(portrait.original,part).result;
    if(stage>=4)return crop(drawing.draw(stage===4?9:12),part).result;
    const {result,ctx,map}=crop(null,part);
    const points=part.hull.map(map);
    ctx.strokeStyle='#554c4b';ctx.lineWidth=1.35;
    if(stage===1){
      ctx.setLineDash([5,4]);
      const path=ids=>ctx.stroke(curve(ids.map(id=>map(p[id]))));
      if(part.id.endsWith('eye')){
        const indices=part.id==='right-eye'?[33,133,159,145,468]:[362,263,386,374,473];
        const [a,b,up,down,iris]=indices.map(id=>map(p[id]));
        const center={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
        const width=Math.hypot(b.x-a.x,b.y-a.y);
        ctx.beginPath();
        ctx.ellipse(center.x,center.y,width*0.54,width*0.46,Math.atan2(b.y-a.y,b.x-a.x),0,Math.PI*2);
        ctx.stroke();ctx.setLineDash([]);
        ctx.stroke(curve([a,up,b]));ctx.stroke(curve([a,down,b]));
        ctx.beginPath();ctx.arc(iris.x,iris.y,width*0.17,0,Math.PI*2);ctx.stroke();
      }else if(part.id==='nose'){
        path([168,6,1,2]);path([168,193,49,98,2]);path([168,417,279,327,2]);path([49,98,2,327,279]);
      }else if(part.id==='mouth'){
        path([61,81,13,311,291]);path([61,37,0,267,291]);path([61,84,17,314,291]);
      }else{
        if(part.id==='ear'){
          const b=part.box,center=map({x:b.x+b.width/2,y:b.y+b.height/2});
          ctx.beginPath();ctx.ellipse(center.x,center.y,b.width*0.24,b.height*0.39,0,0,Math.PI*2);ctx.stroke();
        }else ctx.stroke(curve(points,{closed:points.length>3,tension:0.25}));
        if(part.id==='hair')ctx.stroke(curve([map(faceOrigin),map(p[10])]));
      }
    }else{
      if(stage===3)return crop(drawing.draw(7),part).result;
      if(['hair','ear','beard'].includes(part.id)){
        const sheet=makeCanvas();
        const ink=sheet.getContext('2d');
        ink.fillStyle='white';ink.fillRect(0,0,PAGE.width,PAGE.height);
        ink.strokeStyle='#746968';ink.lineWidth=1.4;
        const {x,y,width,height}=part.box;
        if(part.id==='hair')for(const path of drawing.contours.hair)ink.stroke(path);
        else if(part.id==='ear')for(const path of drawing.contours.silhouette)ink.stroke(path);
        for(const entry of drawing.contours.details){
          const q=entry.center;
          if(entry.strength>46&&q.x>=x&&q.x<x+width&&q.y>=y&&q.y<y+height)ink.stroke(entry.path);
        }
        if(part.id==='beard')ink.stroke(curve(part.hull.slice(3),{tension:0.25}));
        return crop(sheet,part).result;
      }
      if(part.id==='nose') {
        for(const ids of [[49,98,97],[279,327,326],[98,2,327]])ctx.stroke(curve(ids.map(id=>map(p[id]))));
      }else if(part.id==='mouth'){
        for(const ids of [[61,81,13,311,291],[37,0,267],[84,17,314]])ctx.stroke(curve(ids.map(id=>map(p[id]))));
      }else{
        ctx.stroke(curve(part.points.map(map),{closed:true}));
        const index=part.id==='right-eye'?0:1;
        const pupil=drawing.contours.pupils[index], point=map(pupil), edge=map({x:pupil.x+pupil.radius,y:pupil.y});
        const radius=Math.max(1,edge.x-point.x);
        ctx.save();ctx.clip(curve(part.points.map(map),{closed:true}));
        ctx.beginPath();ctx.arc(point.x,point.y,radius/0.42,0,Math.PI*2);ctx.stroke();
        ctx.strokeStyle='#4a4141';ctx.beginPath();ctx.arc(point.x,point.y,radius,0,Math.PI*2);ctx.stroke();
        ctx.strokeStyle='#a29188';ctx.beginPath();ctx.arc(point.x-radius*0.4,point.y-radius*0.5,radius*0.29,0,Math.PI*2);ctx.stroke();
        ctx.restore();
      }
    }
    return result;
  }
  return {parts,unavailable,render};
}
