import {PAGE} from './segmentation.js';

const {width:W,height:H}=PAGE;
const inside=(x,y)=>x>=0&&x<W&&y>=0&&y<H;
const span=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const clamp=(v,low,high)=>Math.max(low,Math.min(high,v));

export function portraitQuality(face,source) {
  const measured=Math.min(face.width,face.height);
  if(measured<86||measured/Math.max(source.width,source.height)<0.09)
    throw new Error('الصورة بعيدة أو تفاصيل الوجه صغيرة للتحليل الموثوق. قرّب القص حول الرأس والرقبة واختر صورة واضحة.');
}

// Read actual source-mask coverage. Landmarks alone are unreliable for occluded features.
export function featureEvidence(face,portrait,drawing,part){
  const p=face.p.map(portrait.transform),{box,id}=part;
  const pixel=(x,y)=>{
    const a=Math.round(x),b=Math.round(y);
    return inside(a,b)?portrait.classes[b*W+a]:0;
  };
  const visible=part.points.filter(q=>pixel(q.x,q.y)>0).length/part.points.length;
  if(id==='ear')return earEvidence(p,portrait,face);
  if(id==='hair')return part.observedHair>=85?null:'الشعر غير ظاهر بما يكفي لتحديد كتله.';
  if(id==='beard')return drawing.anatomy.hasBeard?null:'شعر اللحية غير واضح بما يكفي.';
  if(visible<0.85||box.width<24||box.height<15)return 'الملمح محجوب أو قريب من حافة الصورة.';
  if(id.endsWith('eye')){
    const i=id==='right-eye'?0:1;
    const outer=i===0?33:263, inner=i===0?133:362;
    const upper=i===0?159:386,lower=i===0?145:374;
    const width=span(p[outer],p[inner]), aperture=span(p[upper],p[lower])/width;
    const sourceWidth=width/portrait.scale;
    if(!drawing.contours.irises[i].visible||sourceWidth<12||aperture<0.125)
      return 'العين محجوبة أو مغلقة أو تفاصيل الجفن غير كافية.';
    const pupil=drawing.contours.pupils[i],r=Math.max(2,pupil.radius*1.2);
    const hairCoverage=part.points.filter(q=>pixel(q.x,q.y)===1).length/part.points.length;
    const core=[pupil,p[upper],p[lower]];
    if(hairCoverage>0.24||core.filter(q=>pixel(q.x,q.y)===1).length>=2||pixel(pupil.x,pupil.y)===1)
      return 'الشعر يغطي القزحية أو جزءًا مهمًا من الجفن.';
    const {data}=portrait;
    let bright=0,ink=0;
    for(let dy=-r;dy<=r;dy+=1)for(let dx=-r;dx<=r;dx+=1){
      const x=Math.round(pupil.x+dx),y=Math.round(pupil.y+dy);
      if(!inside(x,y)||Math.hypot(dx,dy)>r)continue;
      const j=(y*W+x)*4;
      bright+=Number(Math.min(data[j],data[j+1],data[j+2])>227);
      ink++;
    }
    if(ink&&bright/ink>0.59)return 'الانعكاس يغطي القزحية، لذلك لا توجد دراسة موثوقة لهذه العين.';
  }
  return null;
}

function earEvidence(p,portrait,face){
  if(Math.abs(face.yaw)>0.9)return 'زاوية الرأس لا تُظهر الأذن كاملة.';
  const {classes,data}=portrait;
  const unit=face.width*portrait.scale;
  const sides=[[234,127,132,-1],[454,356,361,1]];
  const boxes=[];
  for(const [center,top,bottom,sign] of sides){
    const q=p[center], y0=Math.min(p[top].y,p[bottom].y),y1=Math.max(p[top].y,p[bottom].y);
    const x0=clamp(Math.round(q.x+Math.min(sign*unit*0.19,sign*unit*0.04)),1,W-2);
    const x1=clamp(Math.round(q.x+Math.max(sign*unit*0.19,sign*unit*0.04)),1,W-2);
    const start=clamp(Math.round(y0),1,H-2),stop=clamp(Math.round(y1),1,H-2);
    const hits=[];
    for(let y=start;y<=stop;y+=2)for(let x=x0;x<=x1;x+=2){
      const i=y*W+x;
      if(classes[i]===2&&data[4*i+3]>=230)hits.push({x,y});
    }
    const extentY=hits.length?Math.max(...hits.map(q=>q.y))-Math.min(...hits.map(q=>q.y)):0;
    const h=stop-start,w=x1-x0;
    const coverage=hits.length*4/Math.max(1,w*h);
    const full=extentY>=h*0.76&&coverage>0.57&&w/portrait.scale>=13&&h/portrait.scale>=23
      &&hits.some(q=>!classes[q.y*W+q.x+sign*4]);
    if(full)boxes.push({hits,score:coverage,width:w});
  }
  if(!boxes.length)return 'الأذن الكاملة غير مؤكدة، وقد يغطيها الشعر أو إطار الصورة.';
  const {hits,width}=boxes.sort((a,b)=>b.score-a.score)[0];
  const padding=Math.round(width*0.37);
  const left=clamp(Math.min(...hits.map(q=>q.x))-padding,0,W-1);
  const right=clamp(Math.max(...hits.map(q=>q.x))+padding,1,W);
  const top=clamp(Math.min(...hits.map(q=>q.y))-padding,0,H-1);
  const bottom=clamp(Math.max(...hits.map(q=>q.y))+padding,1,H);
  return {box:{x:left,y:top,width:right-left,height:bottom-top}};
}
