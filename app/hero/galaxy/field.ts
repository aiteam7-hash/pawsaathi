// Deterministic star field for the PawSaathi hero: five closed loops (one main
// pad + four toes) that the stars flow around and fill, plus a bright core
// cluster in the main pad that drives the primary lens flare. Generated once on
// the CPU with seeded randomness, then uploaded as storage buffers.
//
// Adapted from the vgpu Spiral Galaxy example (vercel-labs/vgpu, MIT); the
// stroke paths there drew a "6", here they draw a paw print.

export const PATH_SAMPLES = 512;
/** Floats per `Star` in simulate.wgsl (96 bytes). */
export const STAR_FLOATS = 24;
/** Floats per `Layer` in simulate.wgsl (32 bytes). */
export const LAYER_FLOATS = 8;
/** Floats per `Projected` in stars.wgsl (48 bytes). */
export const PROJECTED_FLOATS = 12;
/** Flare source slots: one per pad layer plus the core. */
export const MAX_FLARE_SOURCES = 8;

/** One pad of the paw: an oval (optionally narrowed at the top) in world units, y up. */
interface PadSpec {
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
  /** Rotation in radians (toes lean outward). */
  readonly tilt: number;
  /** 0..1: how much narrower the top of the oval is (the main pad is a soft triangle). */
  readonly taper: number;
  readonly strong: boolean;
  /** Loops per second, before `flowSpeed`; alternating sign so neighbouring pads swirl opposite ways. */
  readonly speed: number;
  readonly depth: number;
}

// Paw centred on the origin, ~4.9 world units tall (the view is 10.9 units high, so ~45%).
const S = 1.17;
const DY = -0.18;
export const PADS: readonly PadSpec[] = [
  { cx: 0, cy: (-0.85 + DY) * S, rx: 1.38 * S, ry: 1.06 * S, tilt: 0, taper: 0.2, strong: true, speed: 0.012, depth: 0.25 },
  { cx: -1.62 * S, cy: (0.72 + DY) * S, rx: 0.47 * S, ry: 0.63 * S, tilt: 0.42, taper: 0, strong: false, speed: -0.02, depth: 0.2 },
  { cx: -0.58 * S, cy: (1.55 + DY) * S, rx: 0.5 * S, ry: 0.67 * S, tilt: 0.12, taper: 0, strong: true, speed: 0.018, depth: 0.2 },
  { cx: 0.58 * S, cy: (1.55 + DY) * S, rx: 0.5 * S, ry: 0.67 * S, tilt: -0.12, taper: 0, strong: true, speed: -0.018, depth: 0.2 },
  { cx: 1.62 * S, cy: (0.72 + DY) * S, rx: 0.47 * S, ry: 0.63 * S, tilt: -0.42, taper: 0, strong: false, speed: 0.02, depth: 0.2 },
];

/** Point on a pad outline at angle t (counter-clockwise, so the left normal points inward). */
export function padPoint(pad: PadSpec, t: number): [number, number] {
  const s = Math.sin(t);
  const x = pad.rx * Math.cos(t) * (1 - pad.taper * Math.max(s, 0));
  const y = pad.ry * s;
  const c = Math.cos(pad.tilt);
  const r = Math.sin(pad.tilt);
  return [pad.cx + x * c - y * r, pad.cy + x * r + y * c];
}

/** Cool ice/white field with a warm amber minority and a few teal accents. */
export const PALETTE = ['#CFE3FF', '#9EC5FF', '#FFB547', '#34D3B7', '#F5F7FF'] as const;
/** Palette seed of each pad's hero star: main pad amber, toes alternate. */
const HERO_COLOR_SEEDS = [0.55, 0.2, 0.9, 0.68, 0.55];

export interface FieldOptions {
  /** Stars per pad = (strong ? 220 : 170) × density × size factor. */
  readonly density?: number;
  readonly starSize?: number;
  readonly backgroundStars?: boolean;
}

export interface LayerInfo {
  readonly index: number;
  readonly isCore: boolean;
  readonly strong: boolean;
  /** Loops per second; 0 for the core cluster. */
  readonly speed: number;
  readonly lag: number;
  /** Offset into `paths`, in vec4 samples. */
  readonly sampleBase: number;
  readonly heroIndex: number;
  readonly starCount: number;
}

export interface StarField {
  readonly count: number;
  readonly stars: Float32Array<ArrayBuffer>;
  readonly paths: Float32Array<ArrayBuffer>;
  readonly layers: readonly LayerInfo[];
  /** Layer index of the core cluster. */
  readonly coreLayer: number;
}

/** Mulberry32: tiny seeded generator, stable across reloads and platforms. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    let t = (state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function smoothstep(x: number, edge0: number, edge1: number) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Classic sine hash, evaluated in double precision so seeds are portable. */
export function hash2(a: number, b: number, x: number, y: number): number {
  const v = 43758.5453 * Math.sin(a * x + b * y);
  return v - Math.floor(v);
}

function srgbToLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function parseColor(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.replace('#', ''), 16);
  return [
    srgbToLinear(((value >> 16) & 255) / 255),
    srgbToLinear(((value >> 8) & 255) / 255),
    srgbToLinear((value & 255) / 255),
  ];
}

/** Bands: ice 34%, blue 12%, amber 20%, teal 6%, white 28%. */
export function paletteColor(seed: number): [number, number, number] {
  const index = seed < 0.34 ? 0 : seed < 0.46 ? 1 : seed < 0.66 ? 2 : seed < 0.72 ? 3 : 4;
  return parseColor(PALETTE[index]);
}

/** Heavier stars resist the pointer more; matches the star size range 1–14 px. */
export function repelMass(size: number): number {
  return lerp(0.65, 2.4, smoothstep(size, 1, 14));
}

/** Samples a closed pad outline into `PATH_SAMPLES` xyz points (first == last). */
export function buildPath(pad: PadSpec, layerIndex: number): Float32Array<ArrayBuffer> {
  const samples = new Float32Array(PATH_SAMPLES * 4);
  for (let k = 0; k < PATH_SAMPLES; k += 1) {
    const u = k / (PATH_SAMPLES - 1);
    const [x, y] = padPoint(pad, u * Math.PI * 2 - Math.PI / 2);
    samples[4 * k] = x;
    samples[4 * k + 1] = y;
    samples[4 * k + 2] = Math.sin(u * Math.PI * 2 + 0.82 * layerIndex) * pad.depth;
    samples[4 * k + 3] = 1;
  }
  return samples;
}

interface StarWriter {
  readonly data: Float32Array<ArrayBuffer>;
  index: number;
}

function writeStar(
  writer: StarWriter,
  values: {
    position: readonly [number, number, number];
    layer: number;
    progress: number;
    across: number;
    depth: number;
    brightness: number;
    scale: number;
    opacity: number;
    twinklePhase: number;
    twinkleRate: number;
    color: readonly [number, number, number];
    hero: number;
    background: number;
  },
): number {
  const o = writer.index * STAR_FLOATS;
  const d = writer.data;
  d[o] = values.position[0];
  d[o + 1] = values.position[1];
  d[o + 2] = values.position[2];
  d[o + 3] = values.layer;
  d[o + 4] = values.progress;
  d[o + 5] = values.across;
  d[o + 6] = values.depth;
  d[o + 7] = values.brightness;
  d[o + 8] = values.scale;
  d[o + 9] = values.opacity;
  d[o + 10] = values.twinklePhase;
  d[o + 11] = values.twinkleRate;
  d[o + 12] = values.color[0];
  d[o + 13] = values.color[1];
  d[o + 14] = values.color[2];
  d[o + 15] = values.hero;
  d[o + 16] = values.background;
  d[o + 17] = repelMass(0.35 + 3.8 * values.scale);
  // Scatter seeds: where the star sits in the sky before the intro pulls it in.
  d[o + 18] = hash2(values.progress, values.twinklePhase, 127.1, 311.7);
  d[o + 19] = hash2(values.twinklePhase, values.scale, 269.5, 183.3);
  d[o + 20] = hash2(values.progress, values.brightness, 419.2, 371.9);
  d[o + 21] = hash2(values.opacity, values.twinkleRate, 157.3, 283.9);
  return writer.index++;
}

export function starCountFor(pad: PadSpec, density: number): number {
  // The main pad holds about as many stars as two toes.
  const area = (pad.rx * pad.ry) / (0.5 * 0.67 * 1.17 * 1.17);
  return Math.max(8, Math.round((pad.strong ? 220 : 170) * density * Math.sqrt(area) * 0.8));
}

export function backgroundCountFor(starCount: number, enabled: boolean): number {
  return enabled ? Math.ceil((0.12 * starCount) / 0.88) : 0;
}

/** Builds the star layers around and inside the pads, plus the core cluster. */
export function generateField(options: FieldOptions = {}): StarField {
  const density = clamp(options.density ?? 4, 0.25, 6);
  const starSize = clamp(options.starSize ?? 1.85, 0.25, 3);
  const backgroundStars = options.backgroundStars ?? true;

  const counts = PADS.map((pad) => starCountFor(pad, density));
  const backgrounds = counts.map((count) => backgroundCountFor(count, backgroundStars));
  const clusterCount = Math.max(18, Math.round(24 * density));
  const total = counts.reduce((a, b) => a + b, 0) + backgrounds.reduce((a, b) => a + b, 0) + clusterCount;

  const writer: StarWriter = { data: new Float32Array(total * STAR_FLOATS), index: 0 };
  const paths = new Float32Array(PADS.length * PATH_SAMPLES * 4);
  const layers: LayerInfo[] = [];

  PADS.forEach((pad, layerIndex) => {
    const sampleBase = layerIndex * PATH_SAMPLES;
    paths.set(buildPath(pad, layerIndex), sampleBase * 4);
    const rand = mulberry32(0x243f6a88 ^ ((layerIndex + 1) * 0x9e3779b9));
    const colorRand = mulberry32(0xa4093822 ^ ((layerIndex + 1) * 0x299f31d0));
    const starCount = counts[layerIndex]!;
    const count = starCount + backgrounds[layerIndex]!;
    const first = writer.index;
    let heroIndex = first;
    let bestScale = -Infinity;
    const inner = Math.min(pad.rx, pad.ry);

    for (let i = 0; i < count; i += 1) {
      const progress = rand();
      const [px, py] = padPoint(pad, progress * Math.PI * 2 - Math.PI / 2);
      // Half the stars trace the rim, half fill the pad (positive `across` points inward).
      const rim = rand() < 0.5;
      const across = rim ? (rand() + rand() - 1) * 0.07 * S : inner * (1 - Math.sqrt(rand())) * 0.92;
      const depthOffset = (rand() + rand() - 1) * 0.12;
      const bright = rand() < (pad.strong ? 0.07 : 0.05) * (rim ? 1.3 : 0.6);
      const scale = (bright ? 0.85 + 1.2 * rand() : 0.12 + rand() ** 2.4 * 0.68) * starSize;
      const brightness = (bright ? 2 + 1.4 * rand() : 0.56 + 0.78 * rand()) * (rim ? 1 : 0.8);
      const index = writeStar(writer, {
        position: [px, py, depthOffset],
        layer: layerIndex,
        progress,
        across,
        depth: depthOffset,
        brightness,
        scale,
        opacity: 0.8 + 0.18 * rand(),
        twinklePhase: rand() * Math.PI * 2,
        twinkleRate: 0.65 + 0.7 * rand(),
        color: paletteColor(colorRand()),
        hero: 0,
        background: i < starCount ? 0 : 1,
      });
      if (i < starCount && rim && scale > bestScale) {
        bestScale = scale;
        heroIndex = index;
      }
    }

    // The brightest rim star of each pad is the tracked hero that drives a flare.
    const h = heroIndex * STAR_FLOATS;
    writer.data[h + 8] = Math.max(writer.data[h + 8]!, (pad.strong ? 2.1 : 1.95) * starSize);
    writer.data[h + 7] = Math.max(writer.data[h + 7]!, pad.strong ? 3.2 : 2.7);
    writer.data[h + 15] = 1;
    writer.data[h + 17] = repelMass(0.35 + 3.8 * writer.data[h + 8]!);
    const heroColor = paletteColor(HERO_COLOR_SEEDS[layerIndex] ?? 0.9);
    writer.data[h + 12] = heroColor[0];
    writer.data[h + 13] = heroColor[1];
    writer.data[h + 14] = heroColor[2];

    layers.push({
      index: layerIndex,
      isCore: false,
      strong: pad.strong,
      speed: pad.speed,
      lag: 0.18 + 0.17 * layerIndex,
      sampleBase,
      heroIndex,
      starCount: count,
    });
  });

  // Core cluster: a warm knot of light in the middle of the main pad.
  const coreLayer = layers.length;
  const rand = mulberry32(0xb7e15162);
  const colorRand = mulberry32(0xc0ac29b7);
  const main = PADS[0]!;
  let heroIndex = writer.index;
  let best = -Infinity;
  for (let i = 0; i < clusterCount; i += 1) {
    const radius = rand() ** 2.4 * 0.42;
    const angle = rand() * Math.PI * 2;
    const z = (rand() - 0.5) * 0.16;
    const centrality = 1 - radius / 0.42;
    const brightness = 1.2 + 2.6 * centrality + 0.6 * rand();
    const colorSeed = centrality > 0.74 ? 0.55 : colorRand();
    const scale = (0.28 + 1.4 * centrality + 0.45 * rand()) * starSize * 0.8;
    const index = writeStar(writer, {
      position: [main.cx + Math.cos(angle) * radius, main.cy + 0.1 + Math.sin(angle) * radius * 0.72, z],
      layer: coreLayer,
      progress: 0,
      across: 0,
      depth: 0,
      brightness,
      scale,
      opacity: 0.62 + 0.38 * centrality,
      twinklePhase: rand() * Math.PI * 2,
      twinkleRate: 0.55 + 0.45 * rand(),
      color: paletteColor(colorSeed),
      hero: 0,
      background: 0,
    });
    if (brightness * scale > best) {
      best = brightness * scale;
      heroIndex = index;
    }
  }
  writer.data[heroIndex * STAR_FLOATS + 15] = 1;
  layers.push({ index: coreLayer, isCore: true, strong: true, speed: 0, lag: 0, sampleBase: 0, heroIndex, starCount: clusterCount });

  return { count: total, stars: writer.data, paths, layers, coreLayer };
}
