import { describe, it, expect } from "vitest";
import { syntheticCapture } from "../lib/demo";
import { calculateMeasurements, calibrate, ellipsePerimeter, armObscuresSlice, createResult } from "../lib/measurementCalculations";
import { defaultPoints } from "../lib/measurementCatalog";
import { defaultLevels } from "../lib/captureQuality";
import { projectionRatio, armLengthRatioToFront } from "../lib/projectionQuality";
import { validateView } from "../lib/poseValidation";
import { shoulderTip, limbSlice } from "../lib/silhouette";
import type { Capture, CaptureSet } from "../lib/types";

const profile={heightCm:165,unit:"cm" as const,gender:"Men" as const};
const set=():CaptureSet=>({front:syntheticCapture(),side:syntheticCapture(true),back:syntheticCapture(),arm:syntheticCapture()});
function world(c:Capture) { c.worldLandmarks=c.landmarks.map(p=>({...p,x:p.x*c.width/c.height,y:p.y,z:0})); return c; }
function capsule(c:Capture,a:number,b:number,r:number) {
  const mask=c.mask!,p=c.landmarks[a],q=c.landmarks[b];
  const ax=p.x*mask.width,ay=p.y*mask.height,bx=q.x*mask.width,by=q.y*mask.height;
  const dx=bx-ax,dy=by-ay;
  for(let y=0;y<mask.height;y++)for(let x=0;x<mask.width;x++){
    const t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy)));
    if(Math.hypot(x-ax-t*dx,y-ay-t*dy)<=r)mask.data[y*mask.width+x]=1;
  }
}

describe("Projection, outline and paired-contour improvements",()=>{
  it("detects depth foreshortening without using model meters as tape lengths",()=>{
    const c=world(syntheticCapture());
    expect(projectionRatio(c,13,15)).toBeCloseTo(1);
    c.worldLandmarks![15].z=0.2;
    expect(projectionRatio(c,13,15)).toBeLessThan(0.8);
    c.landmarks[15]={x:0.22,y:0.56,visibility:1};
    expect(validateView(c,"arm").checks.find(v=>v.label==="Arm in the camera plane")?.valid).toBe(false);
  });
  it("rejects a sleeve pose substantially shorter than its front-view reference",()=>{
    const front=syntheticCapture(),arm=syntheticCapture();
    arm.landmarks[13]={x:0.34,y:0.32,visibility:1};
    arm.landmarks[15]={x:0.30,y:0.36,visibility:1};
    expect(armLengthRatioToFront(front,arm)).toBeLessThan(0.85);
    expect(validateView(arm,"arm",undefined,front).checks.find(c=>c.label==="Sleeve length consistent with front")?.valid).toBe(false);
    expect(calculateMeasurements({...set(),front,arm},profile).find(r=>r.key==="sleeve")?.valueCm).toBeNull();
  });
  it("rejects a rotated back rather than returning a foreshortened shoulder",()=>{
    const c=set();world(c.back);c.back.worldLandmarks![12].z=0.2;
    expect(calculateMeasurements(c,profile).find(r=>r.key==="shoulder")?.valueCm).toBeNull();
  });
  it("proposes shoulder-outline endpoints only within a bounded local neighborhood",()=>{
    const c=syntheticCapture(),p=c.landmarks[11];
    const tip=shoulderTip(c,11);
    expect(tip.x).toBeLessThan(p.x);
    expect(p.x-tip.x).toBeLessThan(0.06);
    expect(defaultPoints(c,"back").shoulderA).toEqual(tip);
    // An unbounded connected background does not produce an expanded shoulder.
    c.mask!.data.fill(1);
    expect(shoulderTip(c,11)).toEqual({x:p.x,y:p.y});
  });
  it("flags a front torso run that has merged with an arm",()=>{
    const c=syntheticCapture();
    c.landmarks[13].x=0.4;c.landmarks[15].x=0.4;
    expect(armObscuresSlice(c,0.45,{left:0.3,right:0.7},false)).toBe(true);
  });
  it("measures an independently resolved neck ellipse instead of a hard-coded null",()=>{
    const c=set();
    for(const [capture,half] of [[c.front,20],[c.side,16]] as const){
      for(let y=118;y<139;y++)for(let x=0;x<400;x++)capture.mask!.data[y*400+x]=Math.abs(x-200)<=half?1:0;
      capture.levels={...defaultLevels,neck:-0.12};
    }
    const value=calculateMeasurements(c,profile).find(r=>r.key==="neck")!.valueCm;
    expect(value).not.toBeNull();
    // |x-200|<=20 fills 41 pixels, and <=16 fills 33.
    const expected=ellipsePerimeter(41*calibrate(c.front,165).scale,33*calibrate(c.side,165,true).scale);
    expect(value).toBeCloseTo(expected,3);
    c.side.mask!.data.fill(0,118*400,139*400);
    expect(calculateMeasurements(c,profile).find(r=>r.key==="neck")!.valueCm).toBeNull();
  });
  it("measures isolated paired arm and thigh contours, not the union of limbs",()=>{
    const c=set();
    for(const [capture,side] of [[c.front,false],[c.side,true]] as const){
      const l=capture.landmarks;
      l[11]={x:side?0.50:0.32,y:0.25,visibility:1};
      l[13]={x:side?0.72:0.20,y:0.40,visibility:1};
      l[15]={x:side?0.80:0.12,y:0.57,visibility:1};
      l[23]={x:0.30,y:0.52,visibility:1};l[25]={x:0.27,y:0.72,visibility:1};
      l[24]={x:0.70,y:0.52,visibility:0.9};l[26]={x:0.73,y:0.72,visibility:0.9};
      // Retain the head and feet for scale, isolate the known geometric shapes.
      capture.mask!.data.fill(0,135*400,445*400);
      capsule(capture,11,13,side?10:12);capsule(capture,13,15,6);
      capsule(capture,23,25,side?16:20);capsule(capture,24,26,16);
    }
    const rows=calculateMeasurements(c,profile);
    for(const key of ["bicep","wrist","thigh"]){ expect(rows.find(r=>r.key===key)?.valueCm,key).not.toBeNull(); expect(rows.find(r=>r.key===key)?.valueCm, key).toBeGreaterThan(0); }
    c.side.landmarks[24].visibility=0.1;
    expect(calculateMeasurements(c,profile).find(r=>r.key==="thigh")?.valueCm).toBeNull();
  });
  it("withholds sub-resolution wrists rather than inventing precision",()=>{
    const c=syntheticCapture();c.mask!.data.fill(0);
    capsule(c,13,15,2);
    expect(limbSlice(c,13,15,0.94,false)).toBeNull();
  });
  it("exports scale and projection diagnostics for all four views",()=>{
    const c=set();world(c.arm);
    const result=createResult(c,profile);
    expect(result.calibration?.views?.arm?.frameSize).toEqual({width:400,height:600});
    expect(result.calibration?.views?.arm?.projection?.forearm).toBeCloseTo(1);
    expect(result.calibration?.views?.front?.calibrationSpan?.cmPerPixel).toBeGreaterThan(0);
    expect(JSON.stringify(result)).not.toContain('"image"');
  });
});
