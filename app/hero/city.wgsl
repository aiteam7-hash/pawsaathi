// Landing hero: a tilted night map of a city. Incidents pulse, rescue groups glow,
// and light travels along the route from each group to the case it accepted.
struct Params { time: f32, texel: vec2f, mouse: vec2f }
@group(0) @binding(0) var<uniform> params: Params;

// xy = ground position, z = urgency (0 critical, 1 high, 2 medium), w = pulse phase
const PINS = array<vec4f, 9>(
  vec4f(0.10, 0.35, 0.0, 0.00), vec4f(-0.55, 0.80, 1.0, 0.30), vec4f(0.70, 0.95, 2.0, 0.55),
  vec4f(-0.25, -0.20, 1.0, 0.15), vec4f(0.55, 0.10, 0.0, 0.70), vec4f(-0.80, 0.15, 2.0, 0.45),
  vec4f(0.25, 1.40, 1.0, 0.85), vec4f(-0.10, 0.95, 2.0, 0.65), vec4f(0.95, 0.55, 1.0, 0.25)
);
const ORGS = array<vec2f, 4>(vec2f(-0.35, 0.40), vec2f(0.45, 0.65), vec2f(0.20, -0.35), vec2f(-0.70, 1.15));
// org index -> pin index: the "accepted" routes
const LINKS = array<vec2u, 5>(vec2u(0u, 0u), vec2u(2u, 4u), vec2u(1u, 2u), vec2u(3u, 1u), vec2u(0u, 3u));

const FOCAL: f32 = 1.5;
const FOCAL_Y: f32 = 0.5;

fn rot(q: vec2f, a: f32) -> vec2f {
  return vec2f(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a));
}

fn hash2(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
}

fn urgency_color(kind: f32) -> vec3f {
  if (kind < 0.5) { return vec3f(1.0, 0.25, 0.22); }
  if (kind < 1.5) { return vec3f(1.0, 0.58, 0.18); }
  return vec3f(1.0, 0.82, 0.30);
}

fn seg_dist(p: vec2f, a: vec2f, b: vec2f) -> vec2f {
  let ab = b - a;
  let h = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
  return vec2f(length(p - a - ab * h), h); // distance, position along the route
}

fn city(g: vec2f, t: f32, aa: f32) -> vec3f {
  var col = vec3f(0.015, 0.05, 0.06);

  // blocks: some lit, most dark
  let cell = floor(g * 9.0);
  let lit = step(0.82, hash2(cell));
  col += vec3f(0.03, 0.10, 0.10) * lit * (0.6 + 0.4 * sin(t * 0.7 + hash2(cell + 3.1) * 6.28));

  // streets (anti-aliased with screen-space derivatives) and a few arterial roads
  let f = fract(g * 9.0);
  let d = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
  col += vec3f(0.03, 0.12, 0.13) * (1.0 - smoothstep(0.0, 0.04 + aa * 9.0, d));
  let f2 = fract(g * 1.5);
  let d2 = min(min(f2.x, 1.0 - f2.x), min(f2.y, 1.0 - f2.y));
  col += vec3f(0.08, 0.30, 0.30) * (1.0 - smoothstep(0.0, 0.010 + aa * 1.5, d2));

  // a lake
  let lake = length((g - vec2f(-0.15, 0.62)) * vec2f(1.0, 1.6));
  col = mix(col, vec3f(0.01, 0.06, 0.10), 1.0 - smoothstep(0.16, 0.17, lake));

  // routes: rescue group -> accepted case, with light travelling along them
  var links = LINKS;
  var orgs = ORGS;
  var pins = PINS;
  for (var i = 0u; i < 5u; i++) {
    let a = orgs[links[i].x];
    let b = pins[links[i].y].xy;
    let s = seg_dist(g, a, b);
    let glow = exp(-s.x * s.x * 9000.0);
    let pulse = smoothstep(0.75, 1.0, fract(s.y * 3.0 - t * 0.9));
    col += vec3f(0.20, 0.95, 0.85) * glow * (0.35 + 1.2 * pulse);
  }

  // rescue groups: steady teal beacons
  for (var i = 0u; i < 4u; i++) {
    let dd = length(g - orgs[i]);
    col += vec3f(0.25, 1.0, 0.9) * (exp(-dd * dd * 2500.0) * 1.6 + exp(-dd * dd * 120.0) * 0.12);
  }

  // incidents: hot core plus expanding rings, faster when more urgent
  for (var i = 0u; i < 9u; i++) {
    let p = pins[i];
    let dd = length(g - p.xy);
    let c = urgency_color(p.z);
    let speed = 0.55 - p.z * 0.12;
    let ph = fract(t * speed + p.w);
    let ring = exp(-pow((dd - ph * 0.32) * 70.0, 2.0)) * (1.0 - ph);
    col += c * (exp(-dd * dd * 3000.0) * 2.2 + ring * 0.9 + exp(-dd * dd * 60.0) * 0.08);
  }
  return col;
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let size = 1.0 / params.texel;
  let aspect = size.x / size.y;
  let t = params.time;
  // screen point, y up
  let p = vec2f((uv.x - 0.5) * aspect, 0.5 - uv.y) * 2.0;

  // camera above the city, tilted down, drifting with time and the pointer
  let ro = vec3f(params.mouse.x * 0.2, 0.9 + params.mouse.y * 0.08, -1.05);
  let rd = normalize(vec3f(p.x, p.y - FOCAL_Y, FOCAL));
  let ground = -ro.y / min(rd.y, -1e-4);
  var g = ro.xz + rd.xz * ground;

  // slow orbit around the city centre
  let ang = t * 0.035;
  let ctr = vec2f(0.05, 0.55);
  g = ctr + rot(g - ctr, ang);

  let aa = length(fwidth(g)); // computed in uniform control flow, used for line AA
  var col = city(g, t, aa);

  // distance fog that meets the sky colour, so the horizon has no hard band
  let horizon = vec3f(0.02, 0.075, 0.085);
  let fog = smoothstep(1.2, 9.0, ground);
  let sky = mix(horizon, vec3f(0.0, 0.012, 0.025), smoothstep(FOCAL_Y, FOCAL_Y + 0.9, p.y));
  col = mix(col, horizon, fog);
  col = select(col, sky, rd.y >= -0.002);

  // light pillars rising from each incident (projected back into screen space)
  var pins = PINS;
  for (var i = 0u; i < 9u; i++) {
    let pin = pins[i];
    let w = ctr + rot(pin.xy - ctr, -ang);           // undo the orbit
    let v = vec3f(w.x, 0.0, w.y) - ro;
    if (v.z < 0.05) { continue; }
    let base = vec2f(v.x / v.z * FOCAL, v.y / v.z * FOCAL + FOCAL_Y);
    let h = (0.75 - pin.z * 0.2) / v.z * FOCAL;      // more urgent = taller
    let up = (p.y - base.y) / h;
    let core = exp(-pow((p.x - base.x) * v.z * 90.0, 2.0));
    let halo = exp(-pow((p.x - base.x) * v.z * 22.0, 2.0)) * 0.25;
    let flicker = 0.75 + 0.25 * sin(t * 3.0 + pin.w * 20.0);
    let beam = (core + halo) * step(0.0, up) * pow(max(1.0 - up, 0.0), 1.6) * flicker;
    col += urgency_color(pin.z) * beam * 0.9;
  }

  // vignette + gentle tone map
  let v = 1.0 - 0.35 * dot(p / vec2f(aspect, 1.0), p / vec2f(aspect, 1.0)) * 0.5;
  col = col * v;
  col = col / (1.0 + col);
  return vec4f(pow(col, vec3f(0.85)), 1.0);
}
