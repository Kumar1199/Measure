import type { Capture, Frame, Point } from "./types";
import { bodyReference } from "./bodyReference";
import { median } from "./captureQuality";

export function shoulderTip(c: Frame, index: number): Point {
  const p = c.landmarks[index], other = c.landmarks[index === 11 ? 12 : 11];
  const mask = c.mask;
  if (!mask || !p || p.visibility < 0.65) return { x:p.x,y:p.y };
  const { crown, heel } = bodyReference(c);
  const span = heel !== null && crown !== null ? heel-crown : 0;
  const direction = p.x < other.x ? -1 : 1;
  const max = span * 0.04 * c.height/c.width * mask.width;
  const tips: Point[] = [];
  for (const offset of [-2,-1,0,1,2]) {
    const y = Math.round(p.y*mask.height) + offset;
    let x = Math.round(p.x*mask.width), count = 0;
    if (y < 0 || y >= mask.height || mask.data[y*mask.width+x] < 0.8) continue;
    while(x>1 && x<mask.width-2 && mask.data[y*mask.width+x]>=0.65 && count<=max) { x+=direction; count++; }
    if(count>1 && count<=max && x>1 && x<mask.width-2) tips.push({x:(x-direction)/mask.width,y:y/mask.height});
  }
  // A local contour proposal, not an anatomical acromion detector. User review
  // remains necessary, especially under sleeves/padded clothing.
  return tips.length>=3 ? {x:median(tips.map(t=>t.x)),y:p.y} : {x:p.x,y:p.y};
}

export type LimbSlice = { widthPixels: number; left: Point; right: Point; resolvedPixels: number };

export function limbSlice(c: Capture, a: number, b: number, t: number, side: boolean): LimbSlice | null {
  const mask = c.mask, p = c.landmarks[a], q = c.landmarks[b];
  if (!mask || Math.min(p.visibility,q.visibility)<0.7) return null;
  const {crown,heel} = bodyReference(c,side);
  if(crown === null || heel === null) return null;
  const bodyPixels = (heel-crown)*c.height;
  const dx=(q.x-p.x)*c.width,dy=(q.y-p.y)*c.height, length=Math.hypot(dx,dy);
  if(length<bodyPixels*0.04) return null;
  const nx=dy/length,ny=-dx/length;
  const widths: number[]=[]; const slices:LimbSlice[]=[];
  for(const shift of [-0.015,0,0.015]) {
    const x=(p.x+(q.x-p.x)*(t+shift))*c.width,y=(p.y+(q.y-p.y)*(t+shift))*c.height;
    // Pixel resolution is determined by the mask, not the high-res photo.
    const step=1/Math.hypot(nx*mask.width/c.width,ny*mask.height/c.height);
    const inside=(d:number,threshold:number)=>{
      // Blend the four nearest pixels, so slanted limbs are not measured in steps.
      const fx=(x+nx*d)/c.width*mask.width-0.5,fy=(y+ny*d)/c.height*mask.height-0.5;
      const xx=Math.floor(fx),yy=Math.floor(fy),tx=fx-xx,ty=fy-yy;
      if(xx<=1||xx>=mask.width-3||yy<=1||yy>=mask.height-3)return false;
      const i=yy*mask.width+xx,d0=mask.data;
      return (d0[i]*(1-tx)+d0[i+1]*tx)*(1-ty)+(d0[i+mask.width]*(1-tx)+d0[i+mask.width+1]*tx)*ty>=threshold;
    };
    if(!inside(0,0.8)) continue;
    const limit=bodyPixels*(a===23||a===24?0.12:0.075);
    const extent=(sign:number,threshold:number)=>{let d=0;while(d<limit&&inside(sign*d,threshold))d+=step/4;return Math.max(0,d-step/8);};
    const left=extent(-1,0.5),right=extent(1,0.5);
    if(left>=limit||right>=limit)continue;
    const width=left+right;
    if(width/step<8)continue; // Never invent precision from a few mask pixels.
    const loose=extent(-1,0.4)+extent(1,0.4),strict=extent(-1,0.8)+extent(1,0.8);
    if(loose-strict>width*0.15)continue;
    const l={x:(x-nx*left)/c.width,y:(y-ny*left)/c.height};
    const r={x:(x+nx*right)/c.width,y:(y+ny*right)/c.height};
    widths.push(width);slices.push({widthPixels:width,left:l,right:r,resolvedPixels:width/step});
  }
  if(slices.length<3)return null;
  const center=median(widths);
  const pixelStep=median(slices.map(s=>s.widthPixels/s.resolvedPixels));
  if(Math.max(...widths)-Math.min(...widths)>Math.max(center*0.15,2*pixelStep))return null;
  return slices.sort((a,b)=>Math.abs(a.widthPixels-center)-Math.abs(b.widthPixels-center))[0];
}

export function limbIsIsolated(c: Capture, a: number, b: number, t: number, widthPixels: number): boolean {
  const l=c.landmarks,p=l[a],q=l[b];
  const center={x:p.x+(q.x-p.x)*t,y:p.y+(q.y-p.y)*t};
  const radius=widthPixels/2;
  if(a===23||a===24) {
    const otherA=a===23?24:23,otherB=b===25?26:25;
    // Hidden legs cannot establish separation; abstain instead of measuring
    // the union of two thighs as one.
    if(Math.min(l[otherA].visibility,l[otherB].visibility)<0.6)return false;
    const other={x:l[otherA].x+(l[otherB].x-l[otherA].x)*t,y:l[otherA].y+(l[otherB].y-l[otherA].y)*t};
    return Math.hypot((center.x-other.x)*c.width,(center.y-other.y)*c.height)>widthPixels*1.15;
  }
  const shoulder={x:(l[11].x+l[12].x)/2,y:(l[11].y+l[12].y)/2},hip={x:(l[23].x+l[24].x)/2,y:(l[23].y+l[24].y)/2};
  if(center.y<shoulder.y||center.y>hip.y+0.04)return true;
  const f=(center.y-shoulder.y)/(hip.y-shoulder.y);
  const torsoX=shoulder.x+(hip.x-shoulder.x)*f;
  // Require clear lateral displacement; a centerline through the torso is not
  // a limb diameter even if the segmentation mask is confident.
  return Math.abs(center.x-torsoX)*c.width>radius*2;
}
