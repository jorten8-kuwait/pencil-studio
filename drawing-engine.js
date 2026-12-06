import {classifyRegions} from './anatomical-regions.js';
import {drawValueMap} from './value-map.js';
import { buildGeometry } from './academic-geometry.js';
import { buildContours } from './contour-engine.js';
import { createGraphite } from './graphite-renderer.js';
import { makeCanvas,PAGE } from './segmentation.js';

export function createDrawing(face, portrait, {style='hybrid'}={}) {
  const geometry=buildGeometry(face,portrait);
  const contours=buildContours(face,portrait);
  const anatomy=classifyRegions(face,portrait);
  const graphite=createGraphite(portrait,geometry,style,anatomy);
  const frames=new Map();
  function draw(stage,{guides=true,additions=false,only=false,arrows=false,erasures=false,level='beginner'}={}) {
    const key=[stage,guides,additions,only,arrows,erasures,level].join('/');
    if(frames.has(key)) return frames.get(key);
    const canvas=makeCanvas();
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,PAGE.width,PAGE.height);
    ctx.lineCap='round';ctx.lineJoin='round';
    const drawPaths=(paths,{color='#50494a',width=1.15,added=false,dash=[]}={})=>{
      if(only&&!added)return;
      ctx.strokeStyle=additions&&added?'#9d3b24':color;
      ctx.lineWidth=width+(additions&&added?0.48:0);
      ctx.setLineDash(dash);
      paths.forEach(path=>ctx.stroke(path));
      ctx.setLineDash([]);
    };
    graphite.render(ctx,stage,{only,arrows});
    if(stage<=6&&(guides||stage===1)) drawPaths([geometry.skull],{color:stage===1?'#625b59':'#aea29a',width:stage===1?1.6:0.95,added:stage===1});
    if(stage>=2&&stage<=6&&guides) drawPaths(geometry.direction,{color:'#918378',width:1.06,added:stage===2});
    if(stage>=3&&stage<=6) drawPaths(geometry.masses,{color:'#514947',width:1.55,added:stage===3});
    if(stage>=4&&stage<=6&&guides) drawPaths(geometry.proportion,{color:'#a69a8c',dash:[5,5],added:stage===4});
    if(stage===5&&guides) drawPaths(level==='beginner'?geometry.anatomy.slice(0,4):geometry.anatomy,{color:'#79665d',added:true});
    if(stage===6) drawPaths(contours.block,{width:1.45,added:true});
    if(stage>=7) {
      for(const entry of contours.details){
        if(stage<11&&(entry.kind!==1||entry.strength<48))continue;
        const opacity=Math.min(stage<=8?0.33:0.28,entry.strength/165);
        drawPaths([entry.path],{color:'rgba(53,48,47,'+opacity+')',width:entry.kind===1?0.83:0.7,added:stage===7||(stage===11&&(entry.kind!==1||entry.strength<48))});
      }
      drawPaths(contours.silhouette,{color:stage>8?'rgba(83,74,72,.32)':'#5d5453',width:stage>8?1.05:1.65,added:stage===7});
      if(stage<=8) drawPaths(contours.hair,{color:'#9f9090',width:0.84,added:stage===7});
      drawPaths(contours.features,{color:stage>8?'rgba(66,54,56,.39)':'#635459',width:stage>8?0.95:1.35,added:stage===7});
      drawPaths(contours.softFeatures,{color:stage>8?'rgba(66,54,56,.22)':'#a29188',width:stage>8?0.65:0.84,added:stage===7});
      contours.irises.forEach(({outline,clip,visible})=>{
        if(!visible||(only&&stage!==7))return;
        ctx.save();ctx.clip(clip);
        drawPaths([outline],{color:stage>8?'rgba(59,49,51,.46)':'#837479',width:1,added:stage===7});
        ctx.restore();
      });
    }
    if(stage===8) drawPaths(graphite.map,{color:'#857568',width:1.05,added:true,dash:[4,3]});
    if(stage>=11) {
      drawPaths(contours.accents,{color:'rgba(51,42,44,.52)',width:1.22,added:stage===11});
      contours.pupils.forEach(({x,y,radius},i)=>{
        if(!contours.irises[i].visible||(only&&stage!==11))return;
        ctx.save();ctx.clip(contours.irises[i].clip);
        ctx.fillStyle='rgba(47,37,40,.57)';ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.fill();ctx.restore();
      });
    }
    if(erasures&&(stage===7||stage===9)){
      ctx.save();ctx.globalAlpha=0.65;
      drawPaths(stage===7?[geometry.skull,...geometry.direction,...geometry.proportion,...geometry.anatomy]:graphite.map,
        {color:'#576ba3',width:1,dash:[5,4],added:true});
      ctx.restore();
    }
    // Show the new graphite pass as a value-difference overlay instead of recoloring all shading.
    if(additions&&!only&&stage>=9){
      const now=ctx.getImageData(0,0,PAGE.width,PAGE.height);
      const prior=draw(stage-1,{guides,level}).getContext('2d').getImageData(0,0,PAGE.width,PAGE.height);
      for(let i=0;i<now.data.length;i+=4){
        const change=prior.data[i]-now.data[i];
        if(change<10)continue;
        const a=Math.min(0.71,change/100);
        now.data[i]=now.data[i]*(1-a)+171*a;
        now.data[i+1]=now.data[i+1]*(1-a)+65*a;
        now.data[i+2]=now.data[i+2]*(1-a)+42*a;
      }
      ctx.putImageData(now,0,0);
    }
    frames.set(key,canvas);
    if(frames.size>7) frames.delete(frames.keys().next().value);
    return canvas;
  }
  return {draw,geometry,contours,anatomy,reference:portrait.original,valueMap:(cuts)=>drawValueMap(graphite.values,portrait,cuts),baseline(){
    const canvas=makeCanvas(),ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,PAGE.width,PAGE.height);
    graphite.renderBaseline(ctx);
    return canvas;
  }};
}
