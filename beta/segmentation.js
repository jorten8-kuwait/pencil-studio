import { ImageSegmenter } from './vendor/vision_bundle.mjs';
import { fileset, oval } from './face-analysis.js';

export const PAGE = { width: 640, height: 800 };
let segmenter;

export function makeCanvas(width = PAGE.width, height = PAGE.height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export async function isolatePortrait(source, face, refinement = 'guided') {
  if (!segmenter) {
    segmenter = await ImageSegmenter.createFromOptions(await fileset(), {
      baseOptions: { modelAssetPath: new URL('./models/selfie_multiclass.tflite', import.meta.url).href, delegate: 'CPU' },
      runningMode: 'IMAGE', outputCategoryMask: true, outputConfidenceMasks: false,
    });
  }
  let portrait;
  segmenter.segment(source, ({ categoryMask }) => {
    if (!categoryMask) throw new Error('تعذّر فصل البورتريه عن الخلفية. جرّب صورة أقرب للوجه.');
    portrait = compose(source, face, categoryMask.getAsUint8Array(), categoryMask.width, categoryMask.height, refinement);
  });
  return portrait;
}

function compose(source, face, labels, w, h, refinement) {
  const { width, height } = source;
  const { p, coord, width: faceWidth, height: faceHeight, project } = face;
  const chin = coord(p[152]);
  const edgeU = oval.map(i => coord(p[i]).u);
  const leftU = Math.min(...edgeU);
  const rightU = Math.max(...edgeU);
  const headCenter = (leftU + rightU) / 2;
  const profile = Math.abs(Math.sin(face.yaw));
  const backOfNeck = (headCenter-chin.u)*(0.55+0.55*profile);
  const shoulders = chin.v + faceHeight * 0.63;
  const neckBoundary = chin.v + faceHeight * 0.56;
  const crownV=coord(p[10]).v;
  const smallSubject=Math.min(faceWidth,faceHeight)/Math.max(width,height)<0.19;
  const eyesV = face.eyes.map(point => coord(point).v);
  const browV = Math.min(coord(p[70]).v, coord(p[300]).v);
  const collarCenter = chin.u + backOfNeck;
  const frame = makeCanvas(w,h);
  const frameContext = frame.getContext('2d');
  frameContext.drawImage(source,0,0,w,h);
  const colors = frameContext.getImageData(0,0,w,h).data;
  const faceInterior=new Path2D();
  oval.forEach((id,i)=>{
    const q=p[id], nose=p[1];
    const x=(q.x*0.90+nose.x*0.10)*w/width;
    const y=(q.y*0.90+nose.y*0.10)*h/height;
    if(i)faceInterior.lineTo(x,y);else faceInterior.moveTo(x,y);
  });
  faceInterior.closePath();
  const near = new Uint8Array(w * h);
  const allowed = new Uint8Array(near.length);
  const grid = new Int32Array(near.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const kind = labels[i];
    const { u, v } = coord({ x: (x + 0.5) * width / w, y: (y + 0.5) * height / h });
    const side = Math.abs(u - collarCenter);
    const nearHead = u > leftU - faceWidth * 0.23 && u < rightU + faceWidth * 0.23;
    const closeEnough=!smallSubject||Math.abs(u-headCenter)<=faceWidth*0.86;
    const hairInFrame=v>=crownV-faceHeight*0.8&&closeEnough;
    if(kind===1&&hairInFrame)allowed[i]=1;
    if (kind === 3 && nearHead && v < chin.v + faceHeight * 0.21) allowed[i] = 3;
    if (kind === 2 && v < neckBoundary && (v < chin.v ? nearHead : side < faceWidth * (0.43 + 0.31*profile))) allowed[i] = 2;
    // Keep source glasses and earpieces only where the model finds accessory pixels close to the eyes.
    const eyeBand=v>browV-faceHeight*0.07&&v<Math.max(...eyesV)+faceHeight*0.14;
    if(kind===5&&nearHead&&eyeBand) allowed[i]=5;
    if(!kind&&nearHead&&eyeBand&&frameContext.isPointInPath(faceInterior,x+0.5,y+0.5)) allowed[i]=5;
    const collarSide = Math.abs(u-collarCenter)/(faceWidth*(0.63+profile*0.20));
    if (kind === 4 && v > chin.v-faceHeight*0.08 && collarSide < 1
      && v < shoulders-faceHeight*0.23*collarSide**2) allowed[i] = 4;
  }

  // Start at the nearest face pixel so background people cannot seed a second portrait.
  let best = Infinity, seed = -1;
  for (let i = 0; i < allowed.length; i++) {
    if (allowed[i] !== 3) continue;
    const d = Math.hypot(i % w - p[1].x * w / width, Math.floor(i / w) - p[1].y * h / height);
    if (d < best) { best = d; seed = i; }
  }
  if (seed < 0 || best > faceWidth * w / width * 0.4) throw new Error('تعذّر عزل الوجه بثقة. اختر صورة بخلفية أوضح.');
  let tail = 0;
  const enqueue = i => { if (allowed[i] && !near[i]) { near[i] = allowed[i]; grid[tail++] = i; } };
  enqueue(seed);
  for (let j = 0; j < tail; j++) {
    const i = grid[j];
    if (i % w) enqueue(i - 1);
    if (i % w < w - 1) enqueue(i + 1);
    if (i >= w) enqueue(i - w);
    if (i < w * (h - 1)) enqueue(i + w);
    if(i%w && i>=w) enqueue(i-w-1);
    if(i%w<w-1 && i>=w) enqueue(i-w+1);
    if(i%w && i<w*(h-1)) enqueue(i+w-1);
    if(i%w<w-1 && i<w*(h-1)) enqueue(i+w+1);
  }

  // Close single-cell holes inside the selected person, never across background gaps.
  const closed = near.slice();
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (!near[i] && near[i-1] && near[i+1] && near[i-w] && near[i+w]) {
      closed[i] = allowed[i] || near[i-w];
    }
  }
  const mask = makeCanvas(w, h);
  const m = mask.getContext('2d');
  const pixels = m.createImageData(w,h);
  let minX = width, minY = height, maxX = 0, maxY = 0;
  let neckLeft = Infinity, neckRight = -Infinity, neckDepth = -Infinity;
  for (let i = 0; i < closed.length; i++) if (closed[i]) {
    const x = (i % w) * width / w, y = Math.floor(i / w) * height / h;
    minX = Math.min(x,minX); minY = Math.min(y,minY);
    maxX = Math.max(x + width/w,maxX); maxY = Math.max(y + height/h,maxY);
    const { u,v } = coord({x:x+width/w*0.5,y:y+height/h*0.5});
    if (closed[i]===2 && v>chin.v+faceHeight*0.08 && v<neckBoundary) {
      neckLeft=Math.min(neckLeft,u);
      neckRight=Math.max(neckRight,u);
      neckDepth=Math.max(neckDepth,v);
    }
    pixels.data[i*4 + 3] = 255;
  }
  if(refinement==='guided') refineBoundary(closed,colors,pixels.data,w,h);
  m.putImageData(pixels,0,0);
  const crown = project(0,coord(p[10]).v - faceHeight * 0.25);
  minY = Math.min(minY,crown.y);
  const scale = Math.min(PAGE.width * 0.82 / (maxX-minX), PAGE.height * 0.84 / (maxY-minY));
  const tx = (PAGE.width - scale * (minX + maxX)) / 2;
  const ty = (PAGE.height - scale * (minY + maxY)) / 2;
  const transform = q => ({ x: q.x * scale + tx, y: q.y * scale + ty });
  const subject = makeCanvas();
  const original = makeCanvas();
  original.getContext('2d').drawImage(source,tx,ty,width*scale,height*scale);
  const ctx = subject.getContext('2d', {willReadFrequently:true});
  ctx.drawImage(source,tx,ty,width*scale,height*scale);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(mask,tx,ty,width*scale,height*scale);
  ctx.globalCompositeOperation = 'source-over';
  const data = ctx.getImageData(0,0,PAGE.width,PAGE.height).data;
  const classes = new Uint8Array(PAGE.width*PAGE.height);
  for (let y = 0; y < PAGE.height; y++) for (let x = 0; x < PAGE.width; x++) {
    const a = Math.floor((x-tx)/scale*w/width), b = Math.floor((y-ty)/scale*h/height);
    const j=y*PAGE.width+x;
    if(a>=0&&a<w&&b>=0&&b<h&&data[j*4+3]>18) {
      classes[j]=closed[b*w+a]||nearestClass(closed,a,b,w,h);
    }
  }
  const forehead=coord(p[10]);
  const centerX=forehead.u;
  let hairline=null;
  for(let v=forehead.v-faceHeight*0.24;v<forehead.v+faceHeight*0.17;v+=faceHeight*0.014){
    const original=project(centerX,v);
    const sample=transform(original);
    const x=Math.round(sample.x),y=Math.round(sample.y);
    if(x<0||x>=PAGE.width||y<0||y+7>=PAGE.height) continue;
    const next=transform(project(centerX,v+faceHeight*0.03));
    const nx=Math.round(next.x),ny=Math.round(next.y);
    if(nx<0||nx>=PAGE.width||ny<0||ny>=PAGE.height) continue;
    if(classes[y*PAGE.width+x]===1&&classes[ny*PAGE.width+nx]===3){
      hairline={u:centerX,v:v+faceHeight*0.015};
      break;
    }
  }
  const neck=neckDepth>chin.v+faceHeight*0.13
    ? { left:neckLeft,right:neckRight,depth:neckDepth } : null;
  return { subject, original, data, classes, transform, scale, neck, hairline, bounds: { minX,minY,maxX,maxY } };
}

function nearestClass(mask,x,y,w,h) {
  for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++) {
    if(x+dx<0||x+dx>=w||y+dy<0||y+dy>=h) continue;
    if(mask[(y+dy)*w+x+dx]) return mask[(y+dy)*w+x+dx];
  }
  return 0;
}

function refineBoundary(mask,rgb,alpha,w,h) {
  for(let y=2;y<h-2;y++) for(let x=2;x<w-2;x++) {
    const i=y*w+x, p=i*4;
    const inside=Boolean(mask[i]);
    if([i-2,i+2,i-2*w,i+2*w,i-w-1,i+w+1].every(j=>Boolean(mask[j])===inside)) continue;
    let foreground=0,total=0;
    for(let dy=-2;dy<=2;dy++) for(let dx=-2;dx<=2;dx++) {
      const j=i+dy*w+dx, q=j*4;
      const colorDistance=(rgb[p]-rgb[q])**2+(rgb[p+1]-rgb[q+1])**2+(rgb[p+2]-rgb[q+2])**2;
      const weight=Math.exp(-(dx*dx+dy*dy)/4-colorDistance/1250);
      total+=weight;
      if(mask[j]) foreground+=weight;
    }
    const estimate=foreground/total;
    alpha[p+3]=Math.round(255*Math.max(0,Math.min(1,(estimate-0.14)/0.72)));
  }
}
