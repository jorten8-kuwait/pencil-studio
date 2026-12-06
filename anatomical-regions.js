import {rightEye,outerLips} from './face-analysis.js';
import {makeCanvas,PAGE} from './segmentation.js';

export const REGION=Object.freeze({skin:1,hair:2,beard:3,eye:4,lip:5,cloth:6});
const {width:W,height:H}=PAGE;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

export function classifyRegions(face,portrait){
  const p=face.p.map(portrait.transform);
  const layer=makeCanvas(),ctx=layer.getContext('2d',{willReadFrequently:true});
  const fill=(ids,code)=>{
    ctx.fillStyle='rgb('+code+',0,0)';ctx.beginPath();
    ids.forEach((id,i)=>{const q=p[id];if(i)ctx.lineTo(q.x,q.y);else ctx.moveTo(q.x,q.y);});
    ctx.closePath();ctx.fill();
  };
  fill([33,246,161,160,159,158,157,173,133,155,154,153,145,144,163,7],REGION.eye);
  fill(rightEye,REGION.eye);
  fill(outerLips,REGION.lip);
  const zones=ctx.getImageData(0,0,W,H).data;
  ctx.clearRect(0,0,W,H);
  fill([172,136,150,149,176,148,152,377,400,378,379,365,397,425,427,287,291,327,2,98,61,57,207,205],255);
  const jaw=ctx.getImageData(0,0,W,H).data;
  const {classes,data}=portrait;
  const lum=i=>(data[i*4]*0.2126+data[i*4+1]*0.7152+data[i*4+2]*0.0722)/255;
  const chroma=i=>Math.max(data[i*4],data[i*4+1],data[i*4+2])-Math.min(data[i*4],data[i*4+1],data[i*4+2]);
  function read(indices){
    let value=0,texture=0,color=0,count=0;
    for(const i of indices){
      if(classes[i]!==3||classes[i-2]!==3||classes[i+2]!==3||zones[i*4+3]>160)continue;
      value+=lum(i);texture+=Math.abs(lum(i)-(lum(i-2)+lum(i+2))/2);color+=chroma(i);count++;
    }
    const safe=Math.max(1,count);
    return {value:value/safe,texture:texture/safe,color:color/safe,count};
  }
  const lower=[];
  for(let i=2;i<classes.length-2;i+=5)if(jaw[i*4+3]>200)lower.push(i);
  const jawStats=read(lower);
  const cheekSize=Math.max(5,Math.round(face.width*portrait.scale*0.052));
  const samples=[];
  for(const id of [117,346]) {
    const x0=Math.round(p[id].x),y0=Math.round(p[id].y);
    for(let y=y0-cheekSize;y<=y0+cheekSize;y+=2)for(let x=x0-cheekSize;x<=x0+cheekSize;x+=2)
      if(x>2&&x<W-2&&y>1&&y<H-2)samples.push(y*W+x);
  }
  const cheek=read(samples);
  const desaturated=cheek.color<12||jawStats.color<cheek.color*0.94;
  const textureRatio=jawStats.texture/Math.max(0.004,cheek.texture);
  const strongHair=textureRatio>1.64&&(desaturated||textureRatio>2.4);
  const strongMono=cheek.color<7&&textureRatio>1.12&&jawStats.value<cheek.value*0.60;
  const beard=jawStats.count>180&&cheek.count>25&&jawStats.value<cheek.value*0.89
    &&jawStats.texture>0.009&&(strongHair||strongMono);
  const field=Uint8Array.from(classes,(kind,i)=>{
    if(!kind)return 0;
    if(kind===1)return REGION.hair;
    if(kind===4)return REGION.cloth;
    if(zones[i*4+3]>170)return zones[i*4];
    if(beard&&kind===3&&jaw[i*4+3]>170)return REGION.beard;
    return REGION.skin;
  });
  const beardWeight=beard?softMembership(field):null;
  return {field,beardWeight,hasBeard:beard,eyeWidths:[distance(p[33],p[133]),distance(p[362],p[263])]};
}

function softMembership(field){
  const radius=13,width=2*radius+1;
  const across=new Float32Array(field.length),result=new Float32Array(field.length);
  for(let y=0;y<H;y++){
    let sum=0;
    for(let x=-radius;x<W+radius;x++){
      if(x+radius>=0&&x+radius<W)sum+=Number(field[y*W+x+radius]===REGION.beard);
      if(x-radius-1>=0&&x-radius-1<W)sum-=Number(field[y*W+x-radius-1]===REGION.beard);
      if(x>=0&&x<W)across[y*W+x]=sum/width;
    }
  }
  for(let x=0;x<W;x++){
    let sum=0;
    for(let y=-radius;y<H+radius;y++){
      if(y+radius>=0&&y+radius<H)sum+=across[(y+radius)*W+x];
      if(y-radius-1>=0&&y-radius-1<H)sum-=across[(y-radius-1)*W+x];
      if(y>=0&&y<H)result[y*W+x]=sum/width;
    }
  }
  return result;
}
