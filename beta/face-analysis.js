import { FaceLandmarker, FilesetResolver } from './vendor/vision_bundle.mjs';

const wasm = new URL('./vendor/wasm/', import.meta.url).href.replace(/\/$/, '');
export const fileset = () => runtime ??= FilesetResolver.forVisionTasks(wasm);
let runtime, detector;

const mean = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const dot = (a, b) => a.x * b.x + a.y * b.y;
const delta = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const degrees = r => r * 180 / Math.PI;

export const oval = [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109];
export const leftEye = [33,246,161,160,159,158,157,173,133,155,154,153,145,144,163,7];
export const rightEye = [362,398,384,385,386,387,388,466,263,249,390,373,374,380,381,382];
export const outerLips = [61,185,40,39,37,0,267,269,270,409,291,375,321,405,314,17,84,181,91,146];
export const lipSeam = [78,191,80,81,82,13,312,311,310,415,308,324,318,402,317,14,87,178,88,95];

export async function analyzeFace(image) {
  if (!detector) {
    detector = await FaceLandmarker.createFromOptions(await fileset(), {
      baseOptions: { modelAssetPath: new URL('./models/face_landmarker.task', import.meta.url).href, delegate: 'CPU' },
      runningMode: 'IMAGE', numFaces: 2, outputFacialTransformationMatrixes: true,
      minFaceDetectionConfidence: 0.55, minFacePresenceConfidence: 0.55,
    });
  }
  let faces = detect(image,0,0);
  if (!faces.length && Math.max(image.width,image.height)>=500) {
    const width=Math.min(image.width,Math.max(320,Math.round(image.width*0.62)));
    const height=Math.min(image.height,Math.max(320,Math.round(image.height*0.62)));
    const tile=document.createElement('canvas');
    tile.width=width;tile.height=height;
    const ctx=tile.getContext('2d');
    for (const y of new Set([0,image.height-height])) for (const x of new Set([0,image.width-width])) {
      ctx.drawImage(image,x,y,width,height,0,0,width,height);
      for (const candidate of detect(tile,x,y)) {
        const p=candidate.points;
        const center=p[1];
        const radius=Math.hypot(p[33].x-p[263].x,p[33].y-p[263].y)*0.43;
        if (!faces.some(({points:q})=>Math.hypot(q[1].x-center.x,q[1].y-center.y)<radius)) faces.push(candidate);
      }
    }
  }
  if (!faces.length) throw new Error('لم أتمكن من تحديد وجه واضح. اختر صورة أوضح يظهر فيها الوجه والعينان.');
  if (faces.length !== 1) throw new Error('ظهرت عدة وجوه. اختر صورة لشخص واحد أو قص الصورة على وجه واحد.');
  const {points,matrix}=faces[0];
  if (points.length !== 478 || points.some(p => !Number.isFinite(p.x + p.y + p.z))) throw new Error('تعذّر قراءة تفاصيل الوجه. جرّب صورة أخرى.');
  return { points, matrix, ...measure(points, matrix) };
}

function detect(image,x,y) {
  const result=detector.detect(image);
  return result.faceLandmarks.map((landmarks,i)=>({
    points:landmarks.map(p=>({x:x+p.x*image.width,y:y+p.y*image.height,z:p.z*image.width})),
    matrix:Array.from(result.facialTransformationMatrixes[i]?.data??[]),
  }));
}

export function measure(p, matrix) {
  const eyes = [mean(p[33], p[133]), mean(p[362], p[263])];
  const origin = mean(...eyes);
  const roll = Math.atan2(eyes[1].y - eyes[0].y, eyes[1].x - eyes[0].x);
  const across = { x: Math.cos(roll), y: Math.sin(roll) };
  const down = { x: -across.y, y: across.x };
  const coord = q => { const rel = delta(q, origin); return { u: dot(rel, across), v: dot(rel, down) }; };
  const project = (u, v) => ({ x: origin.x + u * across.x + v * down.x, y: origin.y + u * across.y + v * down.y });
  const xScale = Math.hypot(matrix[0], matrix[4], matrix[8]);
  const matrixYaw = Math.atan2(matrix[2], matrix[10]);
  const matrixPitch = Math.atan2(-matrix[6], Math.hypot(matrix[4], matrix[5]));
  const width = Math.abs(coord(p[454]).u - coord(p[234]).u);
  const axisYaw = Math.atan2(coord(p[1]).u, width * 0.5);
  const yaw = xScale > 0 && Number.isFinite(matrixYaw) ? matrixYaw : axisYaw;
  const pitch = xScale > 0 && Number.isFinite(matrixPitch) ? matrixPitch : null;
  const height = coord(p[152]).v - coord(p[10]).v;
  const ratios = {
    eyeToNose: coord(p[2]).v / height, noseToChin: (coord(p[152]).v - coord(p[2]).v) / height,
    noseToMouth: (coord(p[13]).v - coord(p[2]).v) / height,
    eyeWidths: [[33,133],[362,263]].map(([a,b]) => Math.abs(coord(p[a]).u - coord(p[b]).u) / width),
    cheekBalance: [234,454].map(i => Math.abs(coord(p[i]).u - coord(p[1]).u) / width),
    eyeOpening: [[159,145],[386,374]].map(([a,b]) => Math.abs(coord(p[a]).v - coord(p[b]).v) / height),
  };
  return { p, eyes, origin, across, down, coord, project, yaw, pitch, roll, width, height, ratios,
    orientation: { yaw: degrees(yaw), pitch: pitch === null ? null : degrees(pitch), roll: degrees(roll) } };
}
