// Streams: 1 Waves, 2 Run seeds, 3 Drafts. Diffuse the seed before drawing the first spawn.
export function seeder(seed: number, stream: 1 | 2 | 3) {
  const state = { a: seed >>> 0, b: Number(stream), c: 0, d: 1 };
  for (let i = 0; i < 20; i++) next(state);
  return state;
}

// sfc32
export function next(s: ReturnType<typeof seeder>): number {
  const t = (s.a + s.b + s.d) | 0;
  s.d = (s.d + 1) | 0;
  s.a = s.b ^ (s.b >>> 9);
  s.b = (s.c + (s.c << 3)) | 0;
  s.c = (((s.c << 21) | (s.c >>> 11)) + t) | 0;
  return (t >>> 0) / 4294967296;
}
