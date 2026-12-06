import {portraitQuality} from './feature-visibility.js';
import {DEFAULT_CUTS,PENCILS} from './value-map.js';
import { analyzeFace } from './face-analysis.js';
import { isolatePortrait,makeCanvas } from './segmentation.js';
import { createDrawing } from './drawing-engine.js';
import { createFeatureLessons, detailStages } from './feature-lessons.js';
import { lessons, coaching } from './lessons.js';
import { printStages,savePNG } from './export.js';

const el=id=>document.getElementById(id);
const ui=Object.fromEntries([...document.querySelectorAll('[id]')].map(e=>[e.id,e]));
let stage=1,selected,drawing,face,features,part,busy=false;
const waitForPaint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
const options=()=>({level:ui.level.value,guides:ui.guides.checked,additions:ui.additions.checked,only:el('only-new').checked,arrows:el('stroke-direction').checked,erasures:el('erasures').checked});
const buttonState=()=>{ui.generate.disabled=busy||!selected;ui.photo.disabled=busy;};
const status=(text,error=false)=>{
  ui.status.hidden=!text;
  ui.status.textContent=text;
  ui.status.dataset.error=String(error);
};

ui.photo.addEventListener('change',()=>{
  selected=ui.photo.files[0];
  ui['file-name'].hidden=!selected;
  ui['file-name'].textContent=selected?.name??'';
  ui.lesson.hidden=true;
  drawing=null;
  ui.isolated.getContext('2d').clearRect(0,0,ui.isolated.width,ui.isolated.height);
  status('');
  buttonState();
});

async function decode(file) {
  const href=URL.createObjectURL(file);
  try {
    const image=new Image();
    await new Promise((resolve,reject)=>{
      image.onload=resolve;image.onerror=()=>reject(new Error('تعذّر فتح الصورة. جرّب ملف JPEG أو PNG واضحًا.'));
      image.src=href;
    });
    if(image.naturalWidth<96||image.naturalHeight<96) throw new Error('الصورة صغيرة جدًا للتحليل. جرّب صورة أوضح.');
    const scale=Math.min(1,1000/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=makeCanvas(Math.round(image.naturalWidth*scale),Math.round(image.naturalHeight*scale));
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    return canvas;
  } finally {URL.revokeObjectURL(href);}
}

async function progress(value,message){
  ui.progress.hidden=false;ui.progress.value=value;status(message);
  await waitForPaint();
}

ui.generate.addEventListener('click',async()=>{
  if(!selected||busy) return;
  busy=true;buttonState();ui.lesson.hidden=true;
  try {
    await progress(0,'قراءة الصورة من جهازك…');
    const image=await decode(selected);
    await progress(2,'تحليل اتجاه الرأس ونسب الملامح…');
    face=await analyzeFace(image);
    portraitQuality(face,image);
    await progress(4,'عزل الرأس والشعر والرقبة…');
    const portrait=await isolatePortrait(image,face);
    await progress(7,'بناء المحاور والكتل التشريحية…');
    drawing=createDrawing(face,portrait);
    await progress(9,'تحضير المراحل وخريطة القيم…');
    features=createFeatureLessons(face,portrait,drawing);
    setupFeatures();
    valuePanel.open=false;
    resetValues();
    ui.isolated.getContext('2d').drawImage(portrait.subject,0,0);
    stage=1;ui.additions.checked=false;ui.compare.checked=false;el('compare-original').checked=false;
    await progress(12,'');
    ui.lesson.hidden=false;
    render();
  } catch(error) {
    drawing=null;
    status(error.message.startsWith('لم ')||error.message.startsWith('تعذّر')||error.message.startsWith('ظهرت')||error.message.startsWith('الصورة')
      ?error.message:'تعذّر تشغيل التحليل المحلي. حدّث المتصفح أو جرّب صورة أخرى.',true);
    if(error.message.includes('activeTexture')||error.message.includes('WebGL')) {
      status('التحليل المحلي يتطلب WebGL لنقل الصورة داخل المتصفح. جرّب Chrome أو Safari بإعداداته المعتادة.',true);
    } else if (!/^[\u0600-\u06ff]/u.test(error.message)) {
      console.warn(error);
    }
  } finally {
    busy=false;ui.progress.hidden=true;buttonState();
  }
});

lessons.forEach(([name],i)=>ui['stage-select'].add(new Option((i+1)+' — '+name,String(i+1))));
function render(){
  if(!drawing)return;
  const [title,pencil,text,extra]=lessons[stage-1],settings=options();
  const current=drawing.draw(stage,settings);
  ui.drawing.getContext('2d').drawImage(current,0,0);
  el('stage-number').textContent='المرحلة '+stage+' من 12';
  el('stage-title').textContent=title;
  el('stage-text').textContent=text+(settings.level==='beginner'?'':' '+extra);
  ui.pencil.textContent=pencil;
  el('coaching').replaceChildren(...['الضغط','الاتجاه','أضف','امسح','تجنّب'].flatMap((label,i)=>{
    const name=document.createElement('dt'),value=document.createElement('dd');
    name.textContent=label; value.textContent=coaching[stage-1][i];
    return [name,value];
  }));
  el('stroke-direction').disabled=stage<9;
  ui['current-caption'].textContent=stage+' — '+title;
  ui.previous.disabled=stage===1;ui.next.disabled=stage===12;ui.compare.disabled=stage===1;
  ui['stage-select'].value=String(stage);
  const original=el('compare-original').checked;
  const compare=original||(ui.compare.checked&&stage>1);
  ui['compare-sheet'].hidden=!compare;
  if(compare){
    const ref=ui['compare-drawing'].getContext('2d');
    ref.fillStyle='white';ref.fillRect(0,0,640,800);
    ref.drawImage(original?drawing.reference:drawing.draw(stage-1,{...settings,additions:false,only:false,arrows:false,erasures:false}),0,0);
    ui['previous-caption'].textContent=original?'الصورة الأصلية · بمحاذاة الرسم':(stage-1)+' — '+lessons[stage-2][0];
  }
  ui.measurements.hidden=settings.level!=='advanced';
  const pct=n=>Math.round(n*100)+'٪';
  const deg=n=>n===null?'غير متاح':Math.round(n)+'°';
  const {orientation,ratios}=face;
  ui['measurement-text'].textContent=
    'الميل الجانبي '+deg(orientation.roll)+'، الدوران '+deg(orientation.yaw)+'، رفع الرأس '+deg(orientation.pitch)+
    '. من العين إلى قاعدة الأنف '+pct(ratios.eyeToNose)+' من ارتفاع الوجه المرصود. عرض العينين '+ratios.eyeWidths.map(pct).join(' و')+' من عرض الوجه.';
}
ui.previous.onclick=()=>{stage=Math.max(1,stage-1);render();};
ui.next.onclick=()=>{stage=Math.min(12,stage+1);render();};
ui['stage-select'].onchange=e=>{stage=Number(e.target.value);render();};
[ui.additions,ui.guides,ui.level,el('only-new'),el('stroke-direction'),el('erasures')].forEach(e=>{e.onchange=render;});
ui.compare.onchange=()=>{if(ui.compare.checked)el('compare-original').checked=false;render();};
el('compare-original').onchange=()=>{if(el('compare-original').checked)ui.compare.checked=false;render();};
let exporting=false;
async function exportJob(job){
  if(exporting)return;
  exporting=true;
  try {await job();} catch(error) {status(error.message,true);}
  finally {exporting=false;}
}
ui.save.onclick=()=>exportJob(()=>savePNG(drawing.draw(stage,options()),stage));
ui['print-one'].onclick=()=>exportJob(()=>printStages(ui['print-pages'],[stage],drawing,lessons,{...options(),additions:false,arrows:false,erasures:false}));
ui['print-all'].onclick=()=>exportJob(()=>printStages(ui['print-pages'],lessons.map((_,i)=>i+1),drawing,lessons,{...options(),additions:false,only:false,arrows:false,erasures:false}));

const featureSelect=el('feature-stage');
detailStages.forEach((name,i)=>featureSelect.add(new Option(name,String(i+1))));
featureSelect.onchange=paintFeature;
function setupFeatures(){
  el('feature-buttons').replaceChildren(...features.parts.map(candidate=>{
    const button=document.createElement('button');
    button.type='button';
    button.textContent=candidate.label;
    button.dataset.part=candidate.id;
    button.onclick=()=>chooseFeature(candidate);
    return button;
  }));
  el('feature-unavailable').replaceChildren(...features.unavailable.map(item=>{
    const li=document.createElement('li');li.textContent=item.label+' · '+item.reason;return li;
  }));
  el('feature-unavailable').hidden=!features.unavailable.length;
  el('feature-detail').hidden=!features.parts.length;
  if(features.parts.length)chooseFeature(features.parts[0]);
  else el('feature-map').getContext('2d').drawImage(drawing.draw(7),0,0);
}
function chooseFeature(candidate){
  part=candidate;
  featureSelect.value='1';
  paintFeature();
}
function paintFeature(){
  const map=el('feature-map').getContext('2d');
  map.drawImage(drawing.draw(7),0,0);
  for(const candidate of features.parts) {
    const at=candidate.marker;
    map.strokeStyle=candidate===part?'#98432e':'#7c6d63';
    map.lineWidth=candidate===part?4:2;
    map.beginPath();map.arc(at.x,at.y,11,0,Math.PI*2);map.stroke();
  }
  for(const button of el('feature-buttons').children)button.setAttribute('aria-pressed',String(button.dataset.part===part.id));
  const n=Number(featureSelect.value);
  el('feature-name').textContent=part.label;
  el('feature-caption').textContent=detailStages[n-1];
  el('feature-reference').getContext('2d').drawImage(features.render(part,0),0,0);
  el('feature-result').getContext('2d').drawImage(features.render(part,n),0,0);
}
el('feature-map').addEventListener('click',event=>{
  if(!features?.parts.length)return;
  const box=event.currentTarget.getBoundingClientRect();
  const x=(event.clientX-box.left)*640/box.width,y=(event.clientY-box.top)*800/box.height;
  const closest=features.parts.reduce((a,b)=>Math.hypot(a.marker.x-x,a.marker.y-y)<Math.hypot(b.marker.x-x,b.marker.y-y)?a:b);
  if(Math.hypot(closest.marker.x-x,closest.marker.y-y)<34)chooseFeature(closest);
});

const valuePanel=el('value-panel');
let cuts=[...DEFAULT_CUTS],valueImage;
const valueInputs=DEFAULT_CUTS.map((cut,i)=>{
  const label=document.createElement('label');
  const input=document.createElement('input');
  input.type='range';input.step='0.01';input.dataset.cut=String(i);
  label.textContent=PENCILS[i]+' / '+PENCILS[i+1];
  input.oninput=()=>{
    cuts[i]=Number(input.value);valueImage=null;
    updateValueBounds();paintValues();
  };
  label.append(input);
  el('value-controls').append(label);
  return input;
});
function updateValueBounds(){
  valueInputs.forEach((input,i)=>{
    input.min=String(((cuts[i-1]??0)+0.02).toFixed(2));
    input.max=String(((cuts[i+1]??1)-0.02).toFixed(2));
    input.value=String(cuts[i]);
  });
}
function resetValues(){cuts=[...DEFAULT_CUTS];valueImage=null;updateValueBounds();if(valuePanel.open)paintValues();}
function pencilMap(){return valueImage??=drawing.valueMap(cuts);}
function paintValues(){if(drawing)el('value-map').getContext('2d').drawImage(pencilMap(),0,0);}
valuePanel.addEventListener('toggle',()=>{if(valuePanel.open)paintValues();});
el('value-reset').onclick=resetValues;
el('value-save').onclick=()=>exportJob(()=>savePNG(pencilMap(),'value-map'));
el('value-print').onclick=()=>exportJob(()=>printStages(ui['print-pages'],[1],{draw:pencilMap},
  [['خريطة درجات الرصاص','2H · H · HB · 2B · 4B · 6B','القيم إرشادية وتتأثر بضغط اليد والورق.']],{}));
