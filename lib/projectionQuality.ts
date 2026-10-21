import type { Frame } from "./types";
import { bodyReference } from "./bodyReference";

// Model depth is a pose-quality signal, not a calibrated tape measurement.
// Reject foreshortening instead of multiplying lengths by a guessed factor.
export function projectionRatio(frame: Frame, a: number, b: number): number | null {
  const world = frame.worldLandmarks;
  const p = world?.[a], q = world?.[b];
  if (!p || !q || Math.min(frame.landmarks[a]?.visibility ?? 0, frame.landmarks[b]?.visibility ?? 0) < 0.55 ||
      ![p.x,p.y,p.z,q.x,q.y,q.z].every(v => typeof v === "number" && Number.isFinite(v))) return null;
  const flat = Math.hypot(p.x-q.x,p.y-q.y), depth = p.z! - q.z!;
  const full = Math.hypot(flat,depth);
  return full > 0.005 ? flat/full : null;
}

export function sleeveIndices(frame: Frame) {
  return frame.landmarks[11].x < frame.landmarks[12].x ? [11,13,15] : [12,14,16];
}

export function projectionDiagnostics(frame: Frame) {
  const [s,e,w] = sleeveIndices(frame);
  return { shoulder: projectionRatio(frame,11,12), upperArm: projectionRatio(frame,s,e), forearm: projectionRatio(frame,e,w) };
}

export function armLengthRatioToFront(front: Frame, arm: Frame): number | null {
  if(front.landmarks.length<33||arm.landmarks.length<33)return null;
  const [s,e,w]=sleeveIndices(arm);
  const normalized=(frame:Frame)=>{
    const {crown,heel}=bodyReference(frame);
    if(crown===null||heel===null||[s,e,w].some(i=>frame.landmarks[i].visibility<0.65))return null;
    const l=frame.landmarks,aspect=frame.width/frame.height;
    return (Math.hypot((l[s].x-l[e].x)*aspect,l[s].y-l[e].y)+Math.hypot((l[e].x-l[w].x)*aspect,l[e].y-l[w].y))/(heel-crown);
  };
  const baseline=normalized(front),current=normalized(arm);
  return baseline&&current?current/baseline:null;
}
