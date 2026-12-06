export const between = (a,b,t=0.5) => ({ x:a.x+(b.x-a.x)*t, y:a.y+(b.y-a.y)*t });
const ellipse = (center, rx, ry, angle) => {
  const path = new Path2D();
  path.ellipse(center.x,center.y,Math.max(1,rx),Math.max(1,ry),angle,0,Math.PI*2);
  return path;
};

export function curve(points, {closed=false, tension=0.57}={}) {
  const path = new Path2D();
  if (!points.length) return path;
  path.moveTo(points[0].x,points[0].y);
  const point = i => closed ? points[(i+points.length)%points.length] : points[Math.max(0,Math.min(points.length-1,i))];
  for (let i=0; i<points.length-(closed?0:1); i++) {
    const a=point(i-1), b=point(i), c=point(i+1), d=point(i+2);
    const k=tension/6;
    path.bezierCurveTo(b.x+(c.x-a.x)*k,b.y+(c.y-a.y)*k,c.x-(d.x-b.x)*k,c.y-(d.y-b.y)*k,c.x,c.y);
  }
  if (closed) path.closePath();
  return path;
}

export function buildGeometry(face, portrait) {
  const { p, coord, project, width, height, roll, yaw, ratios } = face;
  const { transform:t, scale } = portrait;
  const at = (u,v) => t(project(u,v));
  const line = ids => curve(ids.map(i=>t(p[i])));
  const f = height;
  const top = coord(p[10]), chin=coord(p[152]), brow=coord(p[9]);
  const left=coord(p[127]), right=coord(p[356]);
  const visibleSpan=right.u-left.u;
  const skullCenter=(left.u+right.u)*0.5-Math.sin(yaw)*visibleSpan*0.19;
  let silhouetteTop=Infinity;
  const zero=t({x:0,y:0});
  const {classes}=portrait;
  // Locate the central crown only. Long side hair must not enlarge the cranium.
  for(let y=1;y<800;y+=3) for(let x=1;x<640;x+=3) {
    if(![1,3].includes(classes[y*640+x]))continue;
    const q=coord({x:(x-zero.x)/scale,y:(y-zero.y)/scale});
    if(Math.abs(q.u-skullCenter)<visibleSpan*0.27) silhouetteTop=Math.min(silhouetteTop,q.v);
  }
  const upper=Math.max(top.v-f*0.48,Math.min(top.v-f*0.05,silhouetteTop+f*0.045));
  const bottom=(coord(p[234]).v+coord(p[454]).v)/2+f*0.15;
  const ry=(bottom-upper)/2;
  const radius=visibleSpan*(0.54+0.09*Math.abs(Math.sin(yaw)));
  const skull = ellipse(at(skullCenter,upper+ry),radius*scale,ry*scale,roll);
  const turn=coord(p[1]).u-skullCenter;
  const side=turn>0?left:right;
  const sideX=side.u+(skullCenter-side.u)*0.27;
  const sidePlane = ellipse(at(sideX,(upper+bottom)*0.5),
    width*scale*(0.055+0.21*Math.min(0.8,Math.abs(Math.sin(yaw)))),ry*scale*0.64,roll);
  const transverse=(center,a,b)=>curve([t(p[a]),at(center.u,center.v),t(p[b])]);
  const axis=(point,extent=0.48)=>{
    const tilt=(right.v-left.v)*0.18;
    const sideDip=Math.min(f*0.075,Math.abs(turn)*0.24);
    return curve([at(skullCenter-width*extent,point.v-tilt+sideDip),at(point.u,point.v),at(skullCenter+width*extent,point.v+tilt+sideDip)]);
  };
  const jaw = curve([127,234,172,136,150,152,379,365,397,454,356].map(i=>t(p[i])),{tension:0.28});
  const visibleNeck=portrait.neck;
  const neck=visibleNeck?[[172,visibleNeck.left],[397,visibleNeck.right]].map(([i,u])=>{
    const origin=coord(p[i]);
    return curve([t(p[i]),at(origin.u*0.38+u*0.62,chin.v+f*0.035),at(u,visibleNeck.depth)]);
  }):[];
  const hairline = portrait.hairline ?? { u:top.u,v:top.v-f*0.045 };
  return {
    skull, skullCenter:at(skullCenter,upper+ry), ratios,
    direction:[sidePlane,line([10,168,6,2,13,152]),transverse(brow,70,300)],
    masses:[jaw,...neck],
    proportion:[axis(hairline,0.49),transverse({u:0,v:0},33,263),axis(coord(p[2])),axis(coord(p[13])),axis(chin,0.52)],
    anatomy:[[70,46,33,117,50,205],[300,276,263,346,280,425],
      [105,159,133,122,168,351,362,386,334],[168,193,48,98,2,327,278,417,168],
      [205,187,57,61,0,291,287,411,425],[50,101,36,205],[280,330,266,425]].map(line),
  };
}
