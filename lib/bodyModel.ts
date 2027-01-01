import model from "./bodyModel.json";
import type { Gender } from "./types";

// Body sizes move together: a wider chest usually comes with a thicker arm. The
// model holds the averages and covariances of hand-measured people (ANSUR II,
// see scripts/build-body-model.py). Camera readings are treated as noisy
// evidence, so a weak reading is pulled towards what fits the rest of the body
// and a part the camera cannot see still gets an estimate with an honest range.
export type BodyKey = (typeof model.keys)[number];
/** `noise` is the expected relative error, e.g. 0.05 for 5%. */
export type Reading = { key: string; value: number; noise: number; source: "profile" | "camera" | "tape" };
export type Estimate = { value: number; spread: number };
export type BodyEstimate = { values: Record<string, Estimate>; rejected: string[] };

function solve(a: number[][], b: number[][]) {
  const n = a.length, m = a.map((row, i) => [...row, ...b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r][c] / m[c][c];
      if (f) for (let k = c; k < m[r].length; k++) m[r][k] -= f * m[c][k];
    }
  }
  return m.map((row, i) => row.slice(n).map((v) => v / row[i]));
}

function condition(gender: Gender, readings: Reading[]) {
  const { mean, cov } = model.groups[gender];
  const c = (i: number, j: number) => (i >= j ? cov[i][j] : cov[j][i]);
  const at = readings.map((r) => model.keys.indexOf(r.key));
  if (!readings.length) return mean.map((m, i) => ({ log: m, sd: Math.sqrt(c(i, i)) }));
  const seen = at.map((i, a) => at.map((j, b) => c(i, j) + (a === b ? readings[a].noise ** 2 : 0)));
  // Columns: the residual, then the covariance with every body size.
  const right = at.map((i, a) => [Math.log(readings[a].value) - mean[i], ...mean.map((_, j) => c(i, j))]);
  const x = solve(seen, right);
  return mean.map((m, j) => ({
    log: m + at.reduce((sum, i, a) => sum + c(i, j) * x[a][0], 0),
    sd: Math.sqrt(Math.max(1e-8, c(j, j) - at.reduce((sum, i, a) => sum + c(i, j) * x[a][j + 1], 0))),
  }));
}

/** Combine readings, dropping camera readings that the rest of the body contradicts. */
export function estimateBody(gender: Gender, input: Reading[]): BodyEstimate {
  let readings = input.filter((r) => model.keys.includes(r.key) && Number.isFinite(r.value) && r.value > 0);
  const rejected: string[] = [];
  for (;;) {
    let worst = -1, size = 3;
    readings.forEach((r, i) => {
      if (r.source !== "camera") return;
      const p = condition(gender, readings.filter((_, j) => j !== i))[model.keys.indexOf(r.key)];
      const z = Math.abs(Math.log(r.value) - p.log) / Math.hypot(p.sd, r.noise);
      if (z > size) { size = z; worst = i; }
    });
    if (worst < 0) break;
    rejected.push(readings[worst].key);
    readings = readings.filter((_, i) => i !== worst);
  }
  const values = Object.fromEntries(
    condition(gender, readings).map((p, i) => [model.keys[i], { value: Math.exp(p.log), spread: Math.exp(p.log) * p.sd }]),
  );
  return { values, rejected };
}
