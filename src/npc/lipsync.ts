/**
 * Lightweight English text-to-viseme lip-sync generator.
 * Pattern inspired by met4citizen/TalkingHead (MIT) Oculus viseme mapping,
 * simplified to drive a low-poly articulated jaw and mouth mesh on Quest 2.
 */

export interface VisemeFrame {
  /** Seconds from speech start */
  time: number;
  /** 0..1 jaw openness */
  open: number;
  /** 0.6..1.25 horizontal mouth stretch */
  width: number;
}

const CHAR_VISEME: Record<string, { open: number; width: number; dur: number }> = {
  a: { open: 0.95, width: 1.08, dur: 0.085 },
  e: { open: 0.65, width: 1.22, dur: 0.075 },
  i: { open: 0.45, width: 1.24, dur: 0.07 },
  o: { open: 0.85, width: 0.72, dur: 0.085 },
  u: { open: 0.55, width: 0.66, dur: 0.08 },
  y: { open: 0.42, width: 1.15, dur: 0.065 },
  b: { open: 0.04, width: 0.95, dur: 0.055 },
  p: { open: 0.04, width: 0.92, dur: 0.055 },
  m: { open: 0.05, width: 0.95, dur: 0.06 },
  f: { open: 0.22, width: 1.05, dur: 0.06 },
  v: { open: 0.24, width: 1.05, dur: 0.06 },
  s: { open: 0.25, width: 1.15, dur: 0.06 },
  z: { open: 0.28, width: 1.12, dur: 0.06 },
  t: { open: 0.3, width: 1.02, dur: 0.05 },
  d: { open: 0.32, width: 1.02, dur: 0.05 },
  n: { open: 0.35, width: 1.0, dur: 0.055 },
  l: { open: 0.45, width: 1.0, dur: 0.06 },
  r: { open: 0.4, width: 0.88, dur: 0.06 },
  k: { open: 0.42, width: 0.95, dur: 0.055 },
  g: { open: 0.42, width: 0.95, dur: 0.055 },
  w: { open: 0.32, width: 0.68, dur: 0.06 },
};

export function buildVisemeTimeline(text: string, rate = 1.0): { frames: VisemeFrame[]; duration: number } {
  const frames: VisemeFrame[] = [{ time: 0, open: 0.1, width: 1.0 }];
  const clean = text.toLowerCase();
  const speed = Math.max(0.7, Math.min(1.4, rate));
  let t = 0.04;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === ' ') {
      frames.push({ time: t, open: 0.06, width: 1.0 });
      t += 0.055 / speed;
    } else if (ch === ',' || ch === ';' || ch === '—') {
      frames.push({ time: t, open: 0.02, width: 1.0 });
      t += 0.14 / speed;
    } else if (ch === '.' || ch === '!' || ch === '?') {
      frames.push({ time: t, open: 0.0, width: 1.0 });
      t += 0.22 / speed;
    } else {
      const v = CHAR_VISEME[ch] ?? { open: 0.3, width: 1.0, dur: 0.055 };
      frames.push({ time: t, open: v.open, width: v.width });
      t += v.dur / speed;
    }
  }

  frames.push({ time: t + 0.06, open: 0, width: 1.0 });
  return { frames, duration: Math.max(1.1, t + 0.1) };
}

export function sampleViseme(frames: VisemeFrame[], elapsed: number): { open: number; width: number } {
  if (frames.length === 0) return { open: 0, width: 1 };
  if (elapsed <= frames[0].time) return { open: frames[0].open, width: frames[0].width };
  const last = frames[frames.length - 1];
  if (elapsed >= last.time) return { open: 0, width: 1 };

  // Binary search for surrounding keyframes
  let lo = 0;
  let hi = frames.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].time <= elapsed) lo = mid;
    else hi = mid;
  }
  const a = frames[lo];
  const b = frames[hi];
  const span = Math.max(1e-4, b.time - a.time);
  const u = Math.max(0, Math.min(1, (elapsed - a.time) / span));
  return {
    open: a.open + (b.open - a.open) * u,
    width: a.width + (b.width - a.width) * u,
  };
}
