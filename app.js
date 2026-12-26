// ===================== CENTRALIZED LAUNCH CONFIG =====================
// Swap ticker, name, handle, domain and CA, then flip liveMode: true at launch.
const TOKEN_CONFIG = {
  name: "Peak",
  ticker: "$PEAK",
  xHandle: "@usepeakfun",
  xUrl: "https://x.com/usepeakfun",
  domain: "usepeak.fun",
  ca: "7s65WSX2iRToUoocSE6wQM1jELytt8Ui3onA95Hkpump",                 // contract address / mint, empty until launch
  pool: "5eY7yBoUgwd78cvmYQqBRyaFKdGRExWLCTarcT3ehyFU", // GeckoTerminal Solana pool for live trade tape
  liveMode: true,        // false = demo preview + simulator; true = live MC drives the goat
  demoStartMc: 4000,      // hero MC while in demo (pre-launch shows ~$4K)
  demoAmbient: false,      // gentle demo buys/sells so the preview feels alive
  pollIntervalMs: 2000,
  supply: 1e9,            // pump.fun supply, used to turn Jupiter price into MC
};
// =====================================================================

const MIN_MC = 2000;
const MAX_MC = 1000000;
const SOL_MINT = "So11111111111111111111111111111111111111112";

const ZONES = [
  { key: "base",    name: "Basecamp",   mc: 2000,   color: "#E0A93B" },
  { key: "pine",    name: "Pine Ridge", mc: 10000,  color: "#2D6A4F" },
  { key: "cliff",   name: "Cliffside",  mc: 25000,  color: "#A65E46" },
  { key: "snow",    name: "Snowline",   mc: 75000,  color: "#9FC3DC" },
  { key: "cloud",   name: "Cloudline",  mc: 150000, color: "#F4F1EA" },
  { key: "summit",  name: "Summit",     mc: 350000, color: "#F2B632" },
  { key: "space",   name: "Deep Space", mc: 750000, color: "#8E7CF0" },
];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
const LOG_MIN = Math.log(MIN_MC), LOG_MAX = Math.log(MAX_MC);
const mcToT = (mc) => clamp((Math.log(clamp(mc, MIN_MC, MAX_MC)) - LOG_MIN) / (LOG_MAX - LOG_MIN), 0, 1);
const tToMc = (t) => Math.exp(LOG_MIN + clamp(t, 0, 1) * (LOG_MAX - LOG_MIN));

function formatMc(v) {
  if (v >= 1e6 || (v >= 1e3 && Number((v / 1e3).toFixed(1)) >= 1000)) {
    const m = v / 1e6;
    if (m >= 10) return "$" + m.toFixed(0) + "M";
    const two = m.toFixed(2);
    return "$" + (two.endsWith("0") ? m.toFixed(1) : two) + "M";
  }
  if (v >= 1e3) return "$" + (v / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
  return "$" + Math.round(v);
}
function zoneIndexForMc(mc) {
  let idx = 0;
  for (let i = 0; i < ZONES.length; i++) if (mc >= ZONES[i].mc) idx = i;
  return idx;
}
function hash(n) { const x = Math.sin(n * 91.7 + 17.3) * 43758.5453; return x - Math.floor(x); }

const ALT_STOPS = [[2000, 1000], [4000, 1120], [10000, 1840], [25000, 2640], [75000, 3410], [150000, 4790], [350000, 6180], [750000, 26000], [1000000, 98000]];
function altitudeMeters(mc) {
  mc = clamp(mc, MIN_MC, MAX_MC);
  for (let i = 0; i < ALT_STOPS.length - 1; i++) {
    const [m0, a0] = ALT_STOPS[i], [m1, a1] = ALT_STOPS[i + 1];
    if (mc >= m0 && mc <= m1) {
      const k = (Math.log(mc) - Math.log(m0)) / (Math.log(m1) - Math.log(m0));
      return Math.exp(Math.log(a0) + k * (Math.log(a1) - Math.log(a0)));
    }
  }
  return ALT_STOPS[ALT_STOPS.length - 1][1];
}
function altitudeForMc(mc) {
  const m = altitudeMeters(mc);
  if (m < 10000) return Math.round(m / 10) * 10 < 10000 ? (Math.round(m / 10) * 10).toLocaleString("en-US") + " m" : "";
  const km = m / 1000;
  return km.toFixed(km < 100 ? 1 : 0) + " km";
}

// ===================== STATE =====================
const state = {
  mc: TOKEN_CONFIG.demoStartMc,
  targetMc: TOKEN_CONFIG.demoStartMc,
  simOverride: false,
  simOpen: false,
  inspecting: false,
  inspectT: 0,
  camT: mcToT(TOKEN_CONFIG.demoStartMc),
  shake: 0,
  time: 0,
  pops: [],
  parts: [],
  balls: [],
  hop: null,          // { t, dur, amp, hops }
  slip: null,         // { t, dur, dist, dump }
  earWiggle: 0,
  comic: null,        // { text, t, life }
  feed: [],
  zoneIdx: 0,
  lastZoneIdx: -1,
  blink: 0,
  nextBlink: 2.5,
};

const $ = (id) => document.getElementById(id);
const el = {
  stage: $("stage"), cv: $("cv"),
  brand: $("brand-word"), ticker: $("bar-ticker"), altZone: $("alt-zone"), altAlt: $("alt-alt"), altDot: $("alt-dot"),
  caText: $("ca-text"), caPill: $("ca-pill"), xLink: $("x-link"), xHandle: $("x-handle"),
  introMode: $("intro-mode"), introDot: $("intro-dot"),
  feedTitle: $("feed-title"), feedDot: $("feed-dot"), feedList: $("feed-list"),
  mmRail: $("mm-rail"), mmView: $("mm-view"), mmMarks: $("mm-marks"), mmCursor: $("mm-cursor"), mmTop: $("mm-top"),
  dockTag: $("dock-tag"), dockMc: $("dock-mc"), dockAlt: $("dock-alt"), dockZone: $("dock-zone-name"), zoneDot: $("zone-dot"),
  btnSound: $("btn-sound"), icoMuted: $("ico-muted"), icoSound: $("ico-sound"), btnSim: $("btn-sim"),
  sheet: $("sim-sheet"), simTicker: $("sim-ticker"), simVal: $("sim-val"), simZone: $("sim-zone"), simAlt: $("sim-alt"), simNext: $("sim-next"),
  presets: $("sim-presets"), range: $("sim-range"), backLive: $("btn-back-live"), backLiveLabel: $("back-live-label"), closeSim: $("btn-close-sim"),
  toast: $("toast"),
};
const ctx = el.cv.getContext("2d");
let W = 0, H = 0, DPR = 1;

// ===================== SOUND =====================
const sound = { ctx: null, enabled: false, unlocked: false, master: null };
function ensureAudio() {
  if (sound.ctx) return;
  try {
    sound.ctx = new (window.AudioContext || window.webkitAudioContext)();
    sound.master = sound.ctx.createGain();
    sound.master.gain.value = 0.5;
    sound.master.connect(sound.ctx.destination);
  } catch (_) {}
}
function unlockAudio() {
  if (sound.unlocked) return;
  sound.unlocked = true;
  sound.unlockedAt = performance.now();
  ensureAudio();
  if (sound.ctx && sound.ctx.state === "suspended") sound.ctx.resume().catch(() => {});
  sound.enabled = true;
  syncSoundIcon();
}
function syncSoundIcon() {
  el.icoMuted.hidden = sound.enabled;
  el.icoSound.hidden = !sound.enabled;
}
function tone(freq, dur, type = "sine", gain = 0.2, slideTo = null, delay = 0) {
  if (!sound.enabled || !sound.ctx) return;
  const c = sound.ctx, t0 = c.currentTime + delay;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(sound.master);
  o.start(t0); o.stop(t0 + dur + 0.05);
}
function noise(dur, gain = 0.25, freq = 800, type = "lowpass", delay = 0) {
  if (!sound.enabled || !sound.ctx) return;
  const c = sound.ctx, t0 = c.currentTime + delay;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource(); src.buffer = buf;
  const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq;
  const g = c.createGain(); g.gain.value = gain;
  src.connect(f); f.connect(g); g.connect(sound.master);
  src.start(t0);
}
const sfx = {
  hop() { tone(420, 0.16, "triangle", 0.12, 720); },
  land() { tone(120, 0.14, "sine", 0.22, 70); noise(0.08, 0.08, 900); },
  bell() { [1320, 1760, 2640].forEach((f, i) => tone(f, 0.55, "sine", 0.12, null, i * 0.07)); tone(980, 0.4, "triangle", 0.08); },
  slip() { noise(0.5, 0.18, 1800, "bandpass"); tone(520, 0.4, "sawtooth", 0.05, 260); },
  avalanche() { noise(1.6, 0.4, 500, "lowpass"); tone(70, 1.4, "sine", 0.3, 40); },
  baa() { tone(380, 0.35, "sawtooth", 0.07, 300); },
};

// ===================== WORLD =====================
// Trail parameter u: 0 at basecamp, 1 at the summit. Space continues past u = 1.
const U_SUMMIT = mcToT(750000);
const U_LIFT = mcToT(880000);
const RUN = 18000;         // world px from basecamp to summit (horizontal) — long epic climb
const RISE = 0.40;         // slope dy/dx

function uOfT(t) { return t / U_SUMMIT; }
function trailX(u) { return u * RUN; }
function trailYBase(u) {
  // gentle rolling of the slope
  return u * RUN * RISE + Math.sin(u * Math.PI * 2.4) * 34 + Math.sin(u * Math.PI * 5.1 + 1) * 12;
}
// v3: sculpted ridge relief. Each segment climbs a rocky pitch, levels onto a ledge, then steps down a short crag.
const RELIEF_P = 340;
function ridgeRelief(x) {
  const k = x / RELIEF_P;
  const i = Math.floor(k);
  const f = k - i;
  const h = 50 + hash(i * 3.3) * 36;
  const drop = 0.45 + hash(i * 7.1) * 0.25;
  let y;
  if (f < 0.58) y = easeInOut(f / 0.58) * h;                          // rocky pitch up
  else if (f < 0.80) y = h + Math.sin((f - 0.58) / 0.22 * Math.PI) * 3; // ledge
  else y = h - easeInOut((f - 0.80) / 0.20) * h * drop;               // crag step down
  y += Math.sin(x * 0.052 + 1.1) * 4 + Math.sin(x * 0.12) * 2;        // crag teeth
  return y;
}
function trailY(u) {
  const x = u * RUN;
  const fade = clamp((x + 200) / 500, 0, 1) * clamp((SUMMIT_X - 160 - x) / 500, 0, 1);
  return trailYBase(u) + ridgeRelief(x) * fade;
}
function trailSlope(u) {
  const d = 0.002;
  const e = 0.004; // average over a wider span (~72px) so the goat follows the ridge, not every crag tooth
  return Math.atan2(trailY(u + e) - trailY(u - e), trailX(u + e) - trailX(u - e));
}
// goat path: on the trail until the summit, then leaping off into space
function goatPath(t) {
  const u = uOfT(t);
  if (t <= U_SUMMIT) return { x: trailX(u), y: surfaceY(trailX(u)), u, air: 0 };
  const s = { x: trailX(1), y: surfaceY(trailX(1)) };
  if (t <= U_LIFT) {
    const k = (t - U_SUMMIT) / (U_LIFT - U_SUMMIT);
    return { x: s.x + k * 30, y: s.y + k * 6, u: 1, air: 0 };
  }
  const k = (t - U_LIFT) / (1 - U_LIFT);
  return { x: s.x + 30 + k * 260, y: s.y + 6 + Math.pow(k, 0.9) * 250, u: 1, air: k };
}

function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  el.cv.width = Math.round(W * DPR); el.cv.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener("resize", resize);
resize();

// camera: world point at the anchor maps to the anchor on screen
let cam = { x: 0, y: 0 };
function anchor() {
  const open = state.simOpen && W > 1000;
  return { x: W * (open ? 0.72 : 0.62), y: H * (open ? 0.60 : 0.60) };
}
function SX(wx) { return anchor().x + (wx - cam.x); }
function SY(wy) { return anchor().y - (wy - cam.y); }

// ===================== COLOR =====================
function hexToRgb(h) {
  if (h[0] !== "#") return h.match(/\d+/g).slice(0, 3).map(Number);
  const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255];
}
function mixHex(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return "rgb(" + Math.round(lerp(A[0], B[0], t)) + "," + Math.round(lerp(A[1], B[1], t)) + "," + Math.round(lerp(A[2], B[2], t)) + ")";
}
function rgbLum(s) {
  const m = s.match(/\d+/g).map(Number);
  return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255;
}
// sky stops keyed by trail parameter u (u>1 = space)
const SKY = [
  [-0.3, "#F6C89A", "#FCE3C6"],
  [0.05, "#F3BE8C", "#FCE3C6"],
  [0.24, "#E9A874", "#F8CFA0"],
  [0.42, "#8FB0C8", "#F5B97F"],
  [0.60, "#4E7FA8", "#A9C3D4"],
  [0.78, "#2C4A78", "#6E8DB0"],
  [0.95, "#1B2848", "#3B4F7A"],
  [1.15, "#0E1530", "#1B2848"],
  [1.45, "#090E1D", "#0E1530"],
];
function skyAt(u) {
  if (u <= SKY[0][0]) return [SKY[0][1], SKY[0][2]];
  for (let i = 0; i < SKY.length - 1; i++) {
    const a = SKY[i], b = SKY[i + 1];
    if (u >= a[0] && u <= b[0]) {
      const k = (u - a[0]) / (b[0] - a[0]);
      return [mixHex(a[1], b[1], k), mixHex(a[2], b[2], k)];
    }
  }
  const l = SKY[SKY.length - 1];
  return [l[1], l[2]];
}
const STARS = Array.from({ length: 260 }, (_, i) => ({ x: hash(i * 3.1), y: hash(i * 7.7 + 1), r: 0.6 + hash(i * 1.9) * 1.6, p: hash(i * 5.3) * 6.28 }));

// ===================== DRAW HELPERS =====================
function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}


// ===================== SKY & ATMOSPHERE =====================
function rgba(hex, a) {
  const [r, g, b] = hex[0] === "#" ? hexToRgb(hex) : hex.match(/\d+/g).map(Number);
  return "rgba(" + r + "," + g + "," + b + "," + a + ")";
}

// sun screen position (upper right, clear of the headline)
function sunPos(u) { return { x: W * 0.79, y: H * (0.17 + clamp(u, 0, 1) * 0.22) }; }

function drawSky(u) {
  const [top, bot] = skyAt(u);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, top);
  g.addColorStop(0.55, mixHex(top, bot, 0.45));
  g.addColorStop(1, bot);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // deep space nebula
  const nebA = clamp((u - 0.98) / 0.25, 0, 1);
  if (nebA > 0) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const blobs = [
      [0.30, 0.30, 420, "rgba(92,60,160,", 0.30],
      [0.62, 0.55, 520, "rgba(40,110,170,", 0.26],
      [0.80, 0.20, 360, "rgba(190,90,120,", 0.18],
      [0.15, 0.70, 380, "rgba(50,140,150,", 0.16],
    ];
    for (const [bx, by, r, col, a] of blobs) {
      const cx = bx * W + Math.sin(state.time * 0.1 + bx * 9) * 20, cy = by * H;
      const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      rg.addColorStop(0, col + (a * nebA) + ")");
      rg.addColorStop(1, col + "0)");
      ctx.fillStyle = rg;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    ctx.restore();
  }

  // stars
  const starA = clamp((u - 0.58) / 0.32, 0, 1);
  if (starA > 0) {
    for (const s of STARS) {
      const tw = 0.55 + 0.45 * Math.sin(state.time * 1.7 + s.p);
      ctx.globalAlpha = starA * tw;
      ctx.fillStyle = "#FFF8E8";
      ctx.beginPath(); ctx.arc(s.x * W, s.y * H * 0.95, s.r, 0, Math.PI * 2); ctx.fill();
      if (s.r > 1.9) {
        ctx.strokeStyle = "rgba(255,248,232,0.7)"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(s.x * W - 5, s.y * H * 0.95); ctx.lineTo(s.x * W + 5, s.y * H * 0.95);
        ctx.moveTo(s.x * W, s.y * H * 0.95 - 5); ctx.lineTo(s.x * W, s.y * H * 0.95 + 5); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  // aurora: multi-band curtains
  const aurA = clamp((u - 0.66) / 0.16, 0, 1) * clamp(1 - (u - 1.2) / 0.3, 0.25, 1);
  if (aurA > 0) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const bands = [
      { col: "110,235,175", base: 0.10, h: 230, ph: 0 },
      { col: "90,205,225", base: 0.16, h: 200, ph: 1.7 },
      { col: "245,205,110", base: 0.22, h: 150, ph: 3.1 },
      { col: "150,130,230", base: 0.07, h: 170, ph: 4.4 },
    ];
    for (const b of bands) {
      const baseY = H * b.base;
      ctx.beginPath();
      ctx.moveTo(-10, baseY);
      for (let x = -10; x <= W + 10; x += 16) {
        const y = baseY + Math.sin(x * 0.0045 + state.time * 0.3 + b.ph) * 34 + Math.sin(x * 0.012 + b.ph) * 12;
        ctx.lineTo(x, y);
      }
      for (let x = W + 10; x >= -10; x -= 16) {
        const y = baseY + b.h + Math.sin(x * 0.0045 + state.time * 0.3 + b.ph) * 34;
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      const ag = ctx.createLinearGradient(0, baseY - 30, 0, baseY + b.h);
      ag.addColorStop(0, "rgba(" + b.col + "," + 0.42 * aurA + ")");
      ag.addColorStop(0.35, "rgba(" + b.col + "," + 0.22 * aurA + ")");
      ag.addColorStop(1, "rgba(" + b.col + ",0)");
      ctx.fillStyle = ag;
      ctx.fill();
      // vertical curtain striations
      ctx.globalAlpha = 0.10 * aurA;
      ctx.strokeStyle = "rgba(" + b.col + ",1)";
      ctx.lineWidth = 2;
      for (let x = 0; x < W; x += 14) {
        const y0 = baseY + Math.sin(x * 0.0045 + state.time * 0.3 + b.ph) * 34;
        ctx.beginPath(); ctx.moveTo(x, y0 + 6); ctx.lineTo(x + Math.sin(x) * 6, y0 + b.h * 0.7); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  // sun with rays, at lower camps
  const sunA = clamp(1 - (u - 0.5) / 0.3, 0, 1);
  if (sunA > 0) {
    const { x: sx, y: sy } = sunPos(u);
    ctx.save();
    // halo
    const rg = ctx.createRadialGradient(sx, sy, 20, sx, sy, 380);
    rg.addColorStop(0, "rgba(255,240,200," + 0.85 * sunA + ")");
    rg.addColorStop(0.25, "rgba(255,214,150," + 0.35 * sunA + ")");
    rg.addColorStop(1, "rgba(255,200,140,0)");
    ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
    // volumetric light shafts
    ctx.globalCompositeOperation = "lighter";
    const rays = 9;
    for (let i = 0; i < rays; i++) {
      const a0 = Math.PI * 0.55 + i * 0.13 + Math.sin(state.time * 0.2 + i) * 0.01;
      const spread = 0.035 + (i % 3) * 0.012;
      const len = 1500;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(a0 - spread) * len, sy + Math.sin(a0 - spread) * len);
      ctx.lineTo(sx + Math.cos(a0 + spread) * len, sy + Math.sin(a0 + spread) * len);
      ctx.closePath();
      const lg = ctx.createLinearGradient(sx, sy, sx + Math.cos(a0) * len, sy + Math.sin(a0) * len);
      lg.addColorStop(0, "rgba(255,232,180," + 0.20 * sunA + ")");
      lg.addColorStop(0.5, "rgba(255,220,160," + 0.07 * sunA + ")");
      lg.addColorStop(1, "rgba(255,220,160,0)");
      ctx.fillStyle = lg;
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = sunA;
    const sg = ctx.createRadialGradient(sx - 14, sy - 14, 6, sx, sy, 70);
    sg.addColorStop(0, "#FFFBEA");
    sg.addColorStop(1, "#FFE3A6");
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.arc(sx, sy, 66, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }

  // moon: full at summit twilight, crescent in space
  const moonA = clamp((u - 0.62) / 0.18, 0, 1);
  if (moonA > 0) {
    const mx = W * 0.86, my = H * 0.22;
    ctx.save();
    ctx.globalAlpha = moonA;
    const mg = ctx.createRadialGradient(mx, my, 30, mx, my, 170);
    mg.addColorStop(0, "rgba(240,232,205,0.35)");
    mg.addColorStop(1, "rgba(240,232,205,0)");
    ctx.fillStyle = mg; ctx.fillRect(mx - 170, my - 170, 340, 340);
    ctx.fillStyle = "#F4E9CC";
    ctx.beginPath(); ctx.arc(mx, my, 50, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(196,180,146,0.55)";
    [[-16, -10, 9], [14, 10, 12], [-4, 22, 6], [20, -18, 5]].forEach(([dx, dy, r]) => { ctx.beginPath(); ctx.arc(mx + dx, my + dy, r, 0, Math.PI * 2); ctx.fill(); });
    if (nebA > 0) {
      // carve crescent
      ctx.globalAlpha = moonA * nebA;
      ctx.fillStyle = mixHex(top, "#090E1D", 0.6);
      ctx.beginPath(); ctx.arc(mx - 22, my - 10, 46, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // ringed planet in deep space
  if (nebA > 0) {
    ctx.save();
    ctx.globalAlpha = nebA;
    const px = W * 0.60, py = H * 0.17, pr = 40;
    ctx.save();
    ctx.translate(px, py); ctx.rotate(-0.35);
    ctx.strokeStyle = "rgba(236,206,150,0.85)"; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.ellipse(0, 0, pr * 1.9, pr * 0.5, 0, Math.PI, Math.PI * 2); ctx.stroke();
    ctx.restore();
    const pg = ctx.createRadialGradient(px - 16, py - 16, 4, px, py, pr);
    pg.addColorStop(0, "#F2C48A");
    pg.addColorStop(0.7, "#C9855A");
    pg.addColorStop(1, "#7E4E3C");
    ctx.fillStyle = pg;
    ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = "rgba(120,70,50,0.35)";
    ctx.fillRect(px - pr, py - 12, pr * 2, 7);
    ctx.fillRect(px - pr, py + 10, pr * 2, 5);
    ctx.restore();
    ctx.save();
    ctx.translate(px, py); ctx.rotate(-0.35);
    ctx.strokeStyle = "rgba(246,222,170,0.95)"; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.ellipse(0, 0, pr * 1.9, pr * 0.5, 0, 0, Math.PI); ctx.stroke();
    ctx.strokeStyle = "rgba(200,160,110,0.7)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, pr * 2.15, pr * 0.6, 0, 0, Math.PI); ctx.stroke();
    ctx.restore();
    ctx.restore();
  }
  return { top, bot };
}

// drifting pollen / dust motes in warm light
const MOTES = Array.from({ length: 70 }, (_, i) => ({ x: hash(i * 1.3), y: hash(i * 2.7 + 4), r: 1.2 + hash(i * 3.9) * 2.4, s: 0.3 + hash(i * 4.7), p: hash(i * 8.1) * 6.28 }));
function drawMotes(u) {
  const warm = clamp(1 - (u - 0.45) / 0.25, 0, 1);
  if (warm <= 0) return;
  for (const m of MOTES) {
    const x = ((m.x * W + state.time * 14 * m.s) % (W + 20)) - 10;
    const y = m.y * H + Math.sin(state.time * 0.8 + m.p) * 14;
    ctx.globalAlpha = warm * (0.35 + 0.4 * Math.abs(Math.sin(state.time + m.p)));
    ctx.fillStyle = "#FFF1C8";
    ctx.beginPath(); ctx.arc(x, y, m.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ===================== PARALLAX RANGES =====================
// jagged ridge profile in screen space, parallax by camera world x
function ridgeProfile(seed, baseY, amp, step, px, jag) {
  const pts = [];
  for (let x = -120; x <= W + 120; x += step) {
    const wx = x + px;
    const n = Math.sin(wx * 0.0031 + seed) * 0.55 + Math.sin(wx * 0.0079 + seed * 2.3) * 0.28 + Math.sin(wx * 0.019 + seed * 4.1) * 0.12 + Math.sin(wx * 0.041 + seed * 1.7) * 0.05;
    const tri = Math.abs(((wx * 0.0023 + seed) % 2 + 2) % 2 - 1); // triangular peaks
    const h = jag ? (0.35 + 0.65 * tri) * (0.7 + 0.3 * (0.5 + 0.5 * n)) + n * 0.12 : 0.5 + 0.5 * n;
    pts.push([x, baseY - amp * h]);
  }
  return pts;
}
function fillRidge(pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], H + 40);
  pts.forEach((p) => ctx.lineTo(p[0], p[1]));
  ctx.lineTo(pts[pts.length - 1][0], H + 40);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}
// faceted shading: lit faces toward the sun (right), shadow faces left
function facetRidge(pts, lit, shadow, snow, snowShade) {
  // low-poly faces: each prominent peak splits into a shadow face (left) and a lit face (right)
  const ext = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const y = pts[i][1];
    if (y <= pts[i - 1][1] && y < pts[i + 1][1]) ext.push({ i, peak: true });
    else if (y >= pts[i - 1][1] && y > pts[i + 1][1]) ext.push({ i, peak: false });
  }
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pts[0][0], H + 40);
  pts.forEach((p) => ctx.lineTo(p[0], p[1]));
  ctx.lineTo(pts[pts.length - 1][0], H + 40);
  ctx.closePath();
  ctx.clip();
  const B = H + 40;
  for (let e = 0; e < ext.length; e++) {
    if (!ext[e].peak) continue;
    const pi = ext[e].i;
    const li = e > 0 ? ext[e - 1].i : 0;
    const ri = e < ext.length - 1 ? ext[e + 1].i : pts.length - 1;
    const [px, py] = pts[pi];
    const prom = Math.min(pts[li][1], pts[ri][1]) - py;
    if (prom < 6) continue;
    const split = px - (px - pts[li][0]) * 0.12;
    // shadow face
    ctx.fillStyle = shadow;
    ctx.beginPath();
    for (let k = li; k <= pi; k++) ctx.lineTo(pts[k][0], pts[k][1]);
    ctx.lineTo(split - 10, py + prom * 0.9 + 40);
    ctx.lineTo(split - 26, B);
    ctx.lineTo(pts[li][0] - 2, B);
    ctx.closePath(); ctx.fill();
    // lit face
    ctx.fillStyle = lit;
    ctx.beginPath();
    ctx.moveTo(px, py);
    for (let k = pi; k <= ri; k++) ctx.lineTo(pts[k][0], pts[k][1]);
    ctx.lineTo(pts[ri][0] + 2, B);
    ctx.lineTo(split - 26, B);
    ctx.lineTo(split - 10, py + prom * 0.9 + 40);
    ctx.closePath(); ctx.fill();
    if (snow && prom > 22) {
      const depth = Math.min(70, 26 + prom * 0.45);
      const lw = (px - pts[li][0]), rw = (pts[ri][0] - px);
      ctx.fillStyle = snow;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + rw * 0.42, py + depth * 0.95);
      ctx.lineTo(px + rw * 0.26, py + depth * 0.7);
      ctx.lineTo(px + rw * 0.12, py + depth * 1.05);
      ctx.lineTo(px - lw * 0.08, py + depth * 0.62);
      ctx.lineTo(px - lw * 0.22, py + depth * 0.95);
      ctx.lineTo(px - lw * 0.34, py + depth * 0.66);
      ctx.lineTo(px - lw * 0.46, py + depth * 0.9);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = snowShade;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px - lw * 0.08, py + depth * 0.62);
      ctx.lineTo(px - lw * 0.22, py + depth * 0.95);
      ctx.lineTo(px - lw * 0.34, py + depth * 0.66);
      ctx.lineTo(px - lw * 0.46, py + depth * 0.9);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
}
function rimLight(pts, color, width) {
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = "round";
  ctx.beginPath();
  pts.forEach((p, i) => { if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); });
  ctx.stroke();
}
function haze(y, color, strength, height) {
  const g = ctx.createLinearGradient(0, y - height, 0, y + height * 0.6);
  g.addColorStop(0, rgba(color, 0));
  g.addColorStop(0.6, rgba(color, strength));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, y - height, W, height * 1.6);
}

function drawDistant(camU, sky) {
  const fade = clamp(1 - (camU - 1.02) / 0.25, 0, 1);
  if (fade <= 0) return;
  const night = clamp((camU - 0.55) / 0.4, 0, 1);
  const warm = clamp(1 - camU / 0.45, 0, 1);
  const hazeCol = mixHex(mixHex("#F8D3A8", "#C9B8C8", 1 - warm), "#2A3458", night);
  const drop = camU * 150; // ranges sink as we climb
  ctx.save();
  ctx.globalAlpha = fade;

  // layer 1: farthest, pale and hazy
  const l1 = ridgeProfile(1.3, H * 0.40 + drop * 0.25, 250, 14, cam.x * 0.06, true);
  fillRidge(l1, mixHex(mixHex("#C9B4B8", "#A9B4CC", 1 - warm), "#3B466E", night));
  facetRidge(l1, mixHex(mixHex("#D8C0BC", "#B4BED4", 1 - warm), "#46527C", night), mixHex(mixHex(mixHex("#B9A6B2", "#98A4C0", 1 - warm), "#323C62", night), mixHex(mixHex("#D8C0BC", "#B4BED4", 1 - warm), "#46527C", night), 0.55), rgba("#FBF4EE", 0.75), rgba("#D9CFD8", 0.6));
  haze(H * 0.46 + drop * 0.25, hazeCol, 0.55, 120);

  // layer 2
  const l2 = ridgeProfile(4.9, H * 0.50 + drop * 0.4, 240, 12, cam.x * 0.12, true);
  fillRidge(l2, "#8E8FB0");
  facetRidge(l2, mixHex(mixHex("#A79AB0", "#8E9ABB", 1 - warm), "#3A4670", night), mixHex(mixHex(mixHex("#847A9C", "#7482A6", 1 - warm), "#2B355A", night), mixHex(mixHex("#A79AB0", "#8E9ABB", 1 - warm), "#3A4670", night), 0.55), "#F4EEF0", "#CFC8DA");
  rimLight(l2, rgba(night > 0.5 ? "#B9C8F0" : "#FFE2B0", 0.55), 2);
  haze(H * 0.58 + drop * 0.4, hazeCol, 0.5, 130);

  // layer 3: blue-violet mid range
  const l3 = ridgeProfile(8.1, H * 0.62 + drop * 0.55, 220, 12, cam.x * 0.22, true);
  fillRidge(l3, "#5E6E96");
  facetRidge(l3, mixHex(mixHex("#7C86AC", "#6C7CA4", 1 - warm), "#2E3C66", night), mixHex(mixHex(mixHex("#5C6488", "#54648C", 1 - warm), "#222C50", night), mixHex(mixHex("#7C86AC", "#6C7CA4", 1 - warm), "#2E3C66", night), 0.55), "#EEF1F6", "#C6D2E2");
  rimLight(l3, rgba(night > 0.5 ? "#A8BCEC" : "#FFD9A0", 0.6), 2.2);
  haze(H * 0.70 + drop * 0.55, mixHex(hazeCol, "#8FA6B8", 0.3), 0.42, 120);

  // layer 4: nearer forested ridge, deep pine/teal
  const l4 = ridgeProfile(12.7, H * 0.74 + drop * 0.75, 170, 16, cam.x * 0.36, false);
  fillRidge(l4, "#2F5A52");
  facetRidge(l4, mixHex("#3E7264", "#243E4C", night), mixHex(mixHex("#284E48", "#1A2E3C", night), mixHex("#3E7264", "#243E4C", night), 0.55), null);
  // tiny tree silhouettes along the ridge
  ctx.fillStyle = mixHex("#1F443C", "#14283A", night);
  for (let i = 2; i < l4.length - 2; i += 2) {
    const [x, y] = l4[i];
    const h = 16 + hash(i * 3.1 + 12) * 18;
    ctx.beginPath(); ctx.moveTo(x, y - h); ctx.lineTo(x - h * 0.32, y + 4); ctx.lineTo(x + h * 0.32, y + 4); ctx.closePath(); ctx.fill();
  }
  haze(H * 0.80 + drop * 0.75, mixHex(hazeCol, "#6E8E8A", 0.4), 0.3, 90);
  ctx.restore();
}

// ===================== MAIN MOUNTAIN =====================
const SUMMIT_X = trailX(1);
const PLATEAU = 120;
function surfaceY(x) {
  if (x <= SUMMIT_X - PLATEAU) return trailY(x / RUN);
  if (x <= SUMMIT_X + PLATEAU) return trailY((SUMMIT_X - PLATEAU) / RUN);
  const d = x - (SUMMIT_X + PLATEAU);
  // jagged drop on the right face
  return trailY((SUMMIT_X - PLATEAU) / RUN) - d * 1.15 + Math.sin(d * 0.035) * 12;
}
function snowAmount(u) { return clamp((u - 0.40) / 0.16, 0, 1); }

function mountainClip(pts) {
  ctx.beginPath();
  ctx.moveTo(SX(pts[0][0]), H + 20);
  pts.forEach(([x, y]) => ctx.lineTo(SX(x), SY(y)));
  ctx.lineTo(SX(pts[pts.length - 1][0]), H + 20);
  ctx.closePath();
}

function drawMountain() {
  const left = cam.x - anchor().x - 80;
  const right = cam.x + (W - anchor().x) + 80;
  const step = 6;
  const pts = [];
  for (let x = left; x <= right + step; x += step) pts.push([x, surfaceY(x)]);
  const night = clamp((camU_global - 0.55) / 0.4, 0, 1);

  // body: layered greens, warmer near the top where the sun hits
  mountainClip(pts);
  const topScreen = Math.min(...pts.map((p) => SY(p[1])));
  const g = ctx.createLinearGradient(0, topScreen - 40, 0, H);
  g.addColorStop(0, mixHex("#4C8A5E", "#2E5560", night));
  g.addColorStop(0.35, mixHex("#2F6B4E", "#23424A", night));
  g.addColorStop(1, mixHex("#173A2C", "#12242E", night));
  ctx.fillStyle = g;
  ctx.fill();

  ctx.save();
  mountainClip(pts);
  ctx.clip();

  // meadow warmth at the bottom camps
  const meadow = clamp(1 - camU_global / 0.3, 0, 1);
  if (meadow > 0) {
    const mg = ctx.createLinearGradient(0, topScreen, 0, H);
    mg.addColorStop(0, "rgba(150,170,80," + 0.35 * meadow + ")");
    mg.addColorStop(1, "rgba(60,100,50,0)");
    ctx.fillStyle = mg; ctx.fillRect(0, 0, W, H);
  }

  // rock strata: diagonal bands of stone following the slope, with lit tops
  for (let band = 0; band < 7; band++) {
    const off = 60 + band * 78;
    ctx.beginPath();
    pts.forEach(([x, y], i) => {
      const yy = SY(y) + off + Math.sin(x * 0.006 + band * 1.7) * 18 + Math.sin(x * 0.021 + band) * 6;
      if (i === 0) ctx.moveTo(SX(x), yy); else ctx.lineTo(SX(x), yy);
    });
    for (let i = pts.length - 1; i >= 0; i--) {
      const [x, y] = pts[i];
      const yy = SY(y) + off + 26 + band * 4 + Math.sin(x * 0.006 + band * 1.7) * 18 + Math.sin(x * 0.017 + band * 2) * 8;
      ctx.lineTo(SX(x), yy);
    }
    ctx.closePath();
    const u = camU_global;
    const rockMix = clamp((u - 0.2) / 0.25, 0, 1);
    ctx.fillStyle = band % 2 ? rgba(mixHex("#8E5A44", "#6E4A44", night), 0.22 + rockMix * 0.3) : rgba(mixHex("#3A5A44", "#24384A", night), 0.35);
    ctx.fill();
  }

  // cliff faces: angular rock outcrops with lit and shadow facets
  for (let i = 0; i < 70; i++) {
    const wx = left + ((i * 137 + hash(i) * 90) % (right - left + 200));
    const u = wx / RUN;
    const depth = 60 + hash(i * 1.9) * 330;
    const x = SX(wx), y = SY(surfaceY(wx)) + depth;
    const w = 70 + hash(i * 2.7) * 130, h = 26 + hash(i * 3.3) * 40;
    const snowy = snowAmount(u) > 0.5 || wx > SUMMIT_X;
    // shadow facet
    ctx.fillStyle = snowy ? "rgba(150,172,196,0.35)" : rgba(mixHex("#7E4636", "#4A3440", night), 0.55);
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x + w * 0.35, y - h * 0.7); ctx.lineTo(x + w * 0.55, y + h * 0.2); ctx.lineTo(x + w * 0.2, y + h * 0.6);
    ctx.closePath(); ctx.fill();
    // lit facet
    ctx.fillStyle = snowy ? "rgba(226,236,244,0.45)" : rgba(mixHex("#B8704F", "#6E5060", night), 0.6);
    ctx.beginPath();
    ctx.moveTo(x + w * 0.35, y - h * 0.7); ctx.lineTo(x + w, y - h * 0.25); ctx.lineTo(x + w * 0.85, y + h * 0.45); ctx.lineTo(x + w * 0.55, y + h * 0.2);
    ctx.closePath(); ctx.fill();
  }

  // grass texture strokes
  ctx.strokeStyle = rgba(mixHex("#6FA35E", "#3E6070", night), 0.35);
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 160; i++) {
    const wx = left + hash(i * 5.1) * (right - left);
    const depth = 40 + hash(i * 7.7) * 420;
    if (snowAmount(wx / RUN) > 0.6) continue;
    const x = SX(wx), y = SY(surfaceY(wx)) + depth;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 3, y - 8); ctx.moveTo(x, y); ctx.lineTo(x + 3, y - 9); ctx.stroke();
  }

  // snow cover from snowline up, with blue shadow underside and wind-carved edges
  const snowPts = [];
  for (const [x, y] of pts) {
    const s = x > SUMMIT_X + PLATEAU ? 1 : snowAmount(x / RUN);
    snowPts.push([x, y, s]);
  }
  if (snowPts.some((p) => p[2] > 0)) {
    ctx.beginPath();
    let started = false;
    for (const [x, y, s] of snowPts) {
      if (s <= 0) continue;
      if (!started) { ctx.moveTo(SX(x), SY(y) - 2); started = true; } else ctx.lineTo(SX(x), SY(y) - 2);
    }
    for (let i = snowPts.length - 1; i >= 0; i--) {
      const [x, y, s] = snowPts[i];
      if (s <= 0) continue;
      const depth = (120 + Math.sin(x * 0.012) * 30 + Math.sin(x * 0.037) * 12) * s + 40 * s;
      ctx.lineTo(SX(x), SY(y) + depth);
    }
    ctx.closePath();
    const sg = ctx.createLinearGradient(0, topScreen, 0, topScreen + 260);
    sg.addColorStop(0, "#FFFFFF");
    sg.addColorStop(1, "#DCE6F0");
    ctx.fillStyle = sg;
    ctx.fill();
    // blue shadow streaks in the snow
    ctx.fillStyle = "rgba(150,176,206,0.28)";
    for (let i = 0; i < 26; i++) {
      const wx = left + hash(i * 3.7 + 2) * (right - left);
      const s = snowAmount(wx / RUN);
      if (s < 0.3 && wx < SUMMIT_X) continue;
      const x = SX(wx), y = SY(surfaceY(wx));
      ctx.beginPath();
      ctx.moveTo(x, y + 30); ctx.lineTo(x + 60, y + 50); ctx.lineTo(x + 120, y + 44); ctx.lineTo(x + 70, y + 80); ctx.lineTo(x + 10, y + 70);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();

  // rim light along the mountain skyline
  ctx.save();
  ctx.strokeStyle = rgba(night > 0.4 ? "#CFE0FF" : "#FFE3B0", 0.75);
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.beginPath();
  pts.forEach(([x, y], i) => { if (i === 0) ctx.moveTo(SX(x), SY(y) - 1); else ctx.lineTo(SX(x), SY(y) - 1); });
  ctx.stroke();
  ctx.restore();

  drawTrailPath(pts);
}

// ===================== RIDGE CREST (v3) =====================
// The goat walks the mountain's own sculpted skyline: rocky crags, ledges, cliff faces and snow drifts. No painted path.
function drawTrailPath(pts) {
  const night = clamp((camU_global - 0.55) / 0.4, 0, 1);
  const left = cam.x - anchor().x - 80, right = cam.x + (W - anchor().x) + 80;
  const snowAt = (wx) => wx > SUMMIT_X + PLATEAU ? 1 : snowAmount(wx / RUN);
  const rockMix = clamp((camU_global - 0.18) / 0.25, 0, 1);

  ctx.save();
  mountainClip(pts);
  ctx.clip();

  // 1) sunlit rock skin just under the skyline, fading into the mountainside
  {
    const topS = Math.min(...pts.map((p) => SY(p[1])));
    ctx.beginPath();
    pts.forEach(([x, y], i) => { if (i === 0) ctx.moveTo(SX(x), SY(y) - 2); else ctx.lineTo(SX(x), SY(y) - 2); });
    for (let i = pts.length - 1; i >= 0; i--) {
      const [x, y] = pts[i];
      ctx.lineTo(SX(x), SY(y) + 70 + Math.sin(x * 0.012) * 18 + Math.sin(x * 0.037) * 8);
    }
    ctx.closePath();
    const g = ctx.createLinearGradient(0, topS - 10, 0, topS + 110);
    const warm = mixHex(mixHex("#6E8A5A", "#9A7A5E", rockMix), "#5A6A80", night);
    g.addColorStop(0, rgba(warm, 0.55));
    g.addColorStop(1, rgba(warm, 0));
    ctx.fillStyle = g;
    ctx.fill();
  }

  // 2) cliff faces under each crag step: the steep drop after every ledge gets a dark wall with a lit lip
  {
    const p0 = Math.floor((left - RELIEF_P) / RELIEF_P), p1 = Math.ceil(right / RELIEF_P);
    for (let i = p0; i <= p1; i++) {
      const xa = (i + 0.80) * RELIEF_P, xb = (i + 1.0) * RELIEF_P;
      if (xb < 300 || xa > SUMMIT_X - 200) continue;
      const ya = surfaceY(xa), yb = surfaceY(xb);
      const drop = ya - yb;
      if (drop < 12) continue;
      const snowy = snowAt(xa);
      // dark cliff wall
      ctx.fillStyle = snowy > 0.5 ? rgba("#7E94B4", 0.55) : rgba(mixHex("#1E2A22", "#0C1220", night), 0.55);
      ctx.beginPath();
      ctx.moveTo(SX(xa), SY(ya) + 1);
      ctx.lineTo(SX(xb), SY(yb) + 1);
      ctx.lineTo(SX(xb) + 10, SY(yb) + 90 + drop * 0.6);
      ctx.lineTo(SX(xa) - 26, SY(ya) + 120 + drop * 0.6);
      ctx.closePath(); ctx.fill();
      // lit facet on the wall
      ctx.fillStyle = snowy > 0.5 ? rgba("#E4ECF4", 0.45) : rgba(mixHex("#B89A74", "#8A8EA6", night), 0.35);
      ctx.beginPath();
      ctx.moveTo(SX(xa), SY(ya) + 2);
      ctx.lineTo(SX(xa + (xb - xa) * 0.45), SY(ya - drop * 0.45) + 2);
      ctx.lineTo(SX(xa + (xb - xa) * 0.45) - 14, SY(ya - drop * 0.45) + 70);
      ctx.lineTo(SX(xa) - 22, SY(ya) + 80);
      ctx.closePath(); ctx.fill();
    }
  }

  // 3) angular rock slabs and ledges on the face
  const spacing = 64;
  const start = Math.floor(left / spacing) * spacing;
  for (let bandI = 0; bandI < 6; bandI++) {
    const off = 46 + bandI * 66;
    for (let wx = start - 30; wx < right; wx += 128) {
      const k = hash(wx * 0.11 + bandI * 7.3);
      if (k < 0.3) continue;
      const x0 = wx + k * 60;
      const snowy = snowAt(x0);
      const y0 = SY(surfaceY(x0)) + off + Math.sin(x0 * 0.01 + bandI) * 14;
      const w = 70 + k * 110, h = 8 + k * 12;
      ctx.fillStyle = snowy > 0.5 ? rgba("#8EA4C0", 0.30) : rgba(mixHex("#14241C", "#080C16", night), 0.38);
      ctx.beginPath();
      ctx.moveTo(SX(x0), y0); ctx.lineTo(SX(x0) + w * 0.3, y0 - h * 0.5); ctx.lineTo(SX(x0) + w, y0 - h * 0.2); ctx.lineTo(SX(x0) + w * 0.9, y0 + h); ctx.lineTo(SX(x0) + w * 0.2, y0 + h * 1.1);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = snowy > 0.5 ? rgba("#E6EEF6", 0.36) : rgba(mixHex("#C9A77E", "#8A90AA", night), 0.24);
      ctx.beginPath();
      ctx.moveTo(SX(x0), y0); ctx.lineTo(SX(x0) + w * 0.3, y0 - h * 0.5); ctx.lineTo(SX(x0) + w, y0 - h * 0.2); ctx.lineTo(SX(x0) + w * 0.95, y0 + h * 0.1); ctx.lineTo(SX(x0) + w * 0.3, y0 - h * 0.15);
      ctx.closePath(); ctx.fill();
    }
  }

  // 4) snow drifts blanketing the crest from the snowline up
  {
    ctx.beginPath();
    let started = false;
    for (const [x, y] of pts) {
      const s = snowAt(x);
      if (s <= 0.02) { started = false; continue; }
      if (!started) { ctx.moveTo(SX(x), SY(y) - 3 * s); started = true; } else ctx.lineTo(SX(x), SY(y) - 3 * s);
    }
    for (let i = pts.length - 1; i >= 0; i--) {
      const [x, y] = pts[i];
      const s = snowAt(x);
      if (s <= 0.02) continue;
      const d = (22 + Math.sin(x * 0.02) * 7 + Math.sin(x * 0.061) * 4) * s;
      ctx.lineTo(SX(x), SY(y) + d);
    }
    ctx.fillStyle = "#F6F9FC";
    ctx.fill();
    ctx.strokeStyle = "rgba(146,172,208,0.6)"; ctx.lineWidth = 3;
    ctx.beginPath(); started = false;
    for (const [x, y] of pts) {
      const s = snowAt(x);
      if (s <= 0.05) { started = false; continue; }
      const d = (22 + Math.sin(x * 0.02) * 7 + Math.sin(x * 0.061) * 4) * s;
      if (!started) { ctx.moveTo(SX(x), SY(y) + d); started = true; } else ctx.lineTo(SX(x), SY(y) + d);
    }
    ctx.stroke();
  }
  ctx.restore();

  // 5) backlit rim along the skyline
  ctx.save();
  ctx.strokeStyle = rgba(night > 0.4 ? "#CFE0FF" : "#FFE0A8", 0.95);
  ctx.lineWidth = 2.4;
  ctx.lineJoin = "round";
  ctx.beginPath();
  pts.forEach(([x, y], i) => { if (i === 0) ctx.moveTo(SX(x), SY(y) - 1); else ctx.lineTo(SX(x), SY(y) - 1); });
  ctx.stroke();
  ctx.restore();
}

// foreground: dark near ridge silhouette along the bottom for depth
function drawForegroundRidge() {
  const night = clamp((camU_global - 0.55) / 0.4, 0, 1);
  const space = clamp((camU_global - 1.0) / 0.2, 0, 1);
  ctx.save();
  const base = H + 10;
  ctx.beginPath();
  ctx.moveTo(-10, base);
  for (let x = -10; x <= W + 10; x += 8) {
    const wx = x + cam.x * 1.25;
    const y = H - 34 - Math.sin(wx * 0.006) * 22 - Math.sin(wx * 0.017 + 2) * 12 - (hash(Math.floor(wx / 70)) * 10);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W + 10, base);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, H - 80, 0, H);
  g.addColorStop(0, mixHex(mixHex("#1B3328", "#16243A", night), "#0A0F22", space));
  g.addColorStop(1, mixHex(mixHex("#0F2018", "#0C1424", night), "#060914", space));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
}

// jagged faceted alpine summit rising behind the summit shelf
function drawSummitMass() {
  const night = clamp((camU_global - 0.55) / 0.4, 0, 1);
  const shelfY = surfaceY(SUMMIT_X);
  const peaks = [
    { dx: -560, h: 230, wl: 300, wr: 280 },
    { dx: 760, h: 280, wl: 320, wr: 360 },
    { dx: 330, h: 400, wl: 420, wr: 440 },
  ];
  const rock = mixHex("#5A6886", "#384464", night * 0.6);
  const rockLit = mixHex("#7E8CAA", "#4E5C80", night * 0.6);
  const rockDeep = mixHex("#414E6A", "#28324C", night * 0.6);
  for (const p of peaks) {
    const bx = SUMMIT_X + p.dx;
    const x = SX(bx), yb = SY(shelfY) + 90;
    const py = yb - p.h - 90;
    const H0 = yb - py;
    // silhouette: tip, then monotonically widening jagged ridges
    const L = [[x, py], [x - p.wl * 0.16, py + H0 * 0.16], [x - p.wl * 0.24, py + H0 * 0.2], [x - p.wl * 0.36, py + H0 * 0.36],
      [x - p.wl * 0.52, py + H0 * 0.46], [x - p.wl * 0.5, py + H0 * 0.52], [x - p.wl * 0.74, py + H0 * 0.74], [x - p.wl, yb]];
    const R = [[x, py], [x + p.wr * 0.1, py + H0 * 0.12], [x + p.wr * 0.2, py + H0 * 0.17], [x + p.wr * 0.34, py + H0 * 0.34],
      [x + p.wr * 0.5, py + H0 * 0.47], [x + p.wr * 0.47, py + H0 * 0.53], [x + p.wr * 0.72, py + H0 * 0.76], [x + p.wr, yb]];
    const outline = () => {
      ctx.beginPath();
      L.slice().reverse().forEach((q, i) => (i === 0 ? ctx.moveTo(q[0], q[1]) : ctx.lineTo(q[0], q[1])));
      R.forEach((q) => ctx.lineTo(q[0], q[1]));
      ctx.lineTo(x + p.wr, yb + 80); ctx.lineTo(x - p.wl, yb + 80);
      ctx.closePath();
    };
    outline(); ctx.fillStyle = rock; ctx.fill();
    ctx.save();
    outline(); ctx.clip();
    // central ridge line dropping from the tip, slightly kinked
    const ridge = [[x, py], [x - p.wl * 0.06, py + H0 * 0.3], [x + p.wr * 0.02, py + H0 * 0.55], [x - p.wl * 0.08, yb + 80]];
    // left shadow face
    ctx.fillStyle = rockDeep;
    ctx.beginPath(); ridge.forEach((q, i) => (i === 0 ? ctx.moveTo(q[0], q[1]) : ctx.lineTo(q[0], q[1])));
    ctx.lineTo(x - p.wl - 10, yb + 80); ctx.lineTo(x - p.wl - 10, py - 10); ctx.closePath(); ctx.fill();
    // lit face right of ridge, with a secondary facet
    ctx.fillStyle = rockLit;
    ctx.beginPath(); ridge.forEach((q, i) => (i === 0 ? ctx.moveTo(q[0], q[1]) : ctx.lineTo(q[0], q[1])));
    ctx.lineTo(x + p.wr * 0.42, yb + 80); ctx.lineTo(x + p.wr * 0.3, py + H0 * 0.5); ctx.closePath(); ctx.fill();
    // snow field covering the top, jagged snowline
    const snowLine = py + H0 * 0.5;
    ctx.beginPath();
    ctx.moveTo(x - p.wl - 10, py - 10);
    ctx.lineTo(x + p.wr + 10, py - 10);
    ctx.lineTo(x + p.wr + 10, snowLine + H0 * 0.12);
    const teeth = 9;
    for (let i = teeth; i >= 0; i--) {
      const fx = x - p.wl - 10 + (i / teeth) * (p.wl + p.wr + 20);
      const jag = (i % 2 ? H0 * 0.05 : -H0 * 0.03) + Math.sin(i * 2.3 + p.dx) * H0 * 0.02;
      ctx.lineTo(fx, snowLine + jag + (fx - x) * 0.08);
    }
    ctx.closePath();
    ctx.fillStyle = "#F7FAFC"; ctx.fill();
    // blue shadow on snow, left of ridge
    ctx.save(); ctx.clip();
    ctx.fillStyle = "rgba(156,182,216,0.5)";
    ctx.beginPath(); ridge.forEach((q, i) => (i === 0 ? ctx.moveTo(q[0], q[1]) : ctx.lineTo(q[0], q[1])));
    ctx.lineTo(x - p.wl - 10, yb + 80); ctx.lineTo(x - p.wl - 10, py - 10); ctx.closePath(); ctx.fill();
    // wind-carved snow streaks
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.beginPath(); ctx.moveTo(x + p.wr * 0.2, py + H0 * 0.2); ctx.lineTo(x + p.wr * 0.36, py + H0 * 0.36); ctx.lineTo(x + p.wr * 0.26, py + H0 * 0.4); ctx.closePath(); ctx.fill();
    ctx.restore();
    // couloirs in the rock below the snowline
    ctx.strokeStyle = "rgba(30,40,66,0.35)"; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + p.wr * 0.3, snowLine + H0 * 0.12); ctx.lineTo(x + p.wr * 0.5, yb + 20);
    ctx.moveTo(x - p.wl * 0.35, snowLine + H0 * 0.1); ctx.lineTo(x - p.wl * 0.55, yb + 10);
    ctx.moveTo(x + p.wr * 0.12, snowLine + H0 * 0.2); ctx.lineTo(x + p.wr * 0.16, yb + 30);
    ctx.stroke();
    ctx.restore();
    // rim light
    ctx.strokeStyle = "rgba(255,232,184,0.9)"; ctx.lineWidth = 3; ctx.lineJoin = "round";
    ctx.beginPath(); R.forEach((q, i) => (i === 0 ? ctx.moveTo(q[0], q[1]) : ctx.lineTo(q[0], q[1]))); ctx.stroke();
    ctx.strokeStyle = "rgba(206,224,255,0.5)"; ctx.lineWidth = 2;
    ctx.beginPath(); L.forEach((q, i) => (i === 0 ? ctx.moveTo(q[0], q[1]) : ctx.lineTo(q[0], q[1]))); ctx.stroke();
  }
}

function groundAt(u) { const x = trailX(u); return { x, y: surfaceY(x), a: trailSlope(u) }; }
function nightAmt() { return clamp((camU_global - 0.55) / 0.4, 0, 1); }

function drawPine(x, baseY, h, snowy, dark) {
  const w = h * 0.5;
  const night = nightAmt();
  ctx.save();
  ctx.translate(x, baseY);
  ctx.fillStyle = "#4A3020";
  ctx.fillRect(-h * 0.03, -h * 0.14, h * 0.06, h * 0.16);
  const tiers = 4;
  const base = dark ? "#173E30" : "#1F523C";
  const lit = dark ? "#24543F" : "#2F6E4E";
  for (let i = 0; i < tiers; i++) {
    const ty = -h * 0.08 - i * h * 0.2;
    const tw = w * (1 - i * 0.2);
    const top = ty - h * 0.34;
    // shadow half (left)
    ctx.fillStyle = mixHex(base, "#0E2230", night * 0.5);
    ctx.beginPath();
    ctx.moveTo(0, top);
    ctx.lineTo(-tw / 2, ty + h * 0.04);
    ctx.lineTo(-tw * 0.3, ty);
    ctx.lineTo(-tw * 0.38, ty + h * 0.07);
    ctx.lineTo(0, ty + h * 0.05);
    ctx.closePath(); ctx.fill();
    // lit half (right, toward sun)
    ctx.fillStyle = mixHex(lit, "#1E3A48", night * 0.5);
    ctx.beginPath();
    ctx.moveTo(0, top);
    ctx.lineTo(tw / 2, ty + h * 0.04);
    ctx.lineTo(tw * 0.3, ty);
    ctx.lineTo(tw * 0.38, ty + h * 0.07);
    ctx.lineTo(0, ty + h * 0.05);
    ctx.closePath(); ctx.fill();
    if (snowy) {
      ctx.fillStyle = "#F6F8FA";
      ctx.beginPath();
      ctx.moveTo(0, top);
      ctx.lineTo(-tw * 0.28, ty - h * 0.14);
      ctx.lineTo(-tw * 0.12, ty - h * 0.18);
      ctx.lineTo(0, ty - h * 0.12);
      ctx.lineTo(tw * 0.14, ty - h * 0.19);
      ctx.lineTo(tw * 0.28, ty - h * 0.14);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#D5E1EC";
      ctx.beginPath();
      ctx.moveTo(0, top);
      ctx.lineTo(-tw * 0.28, ty - h * 0.14);
      ctx.lineTo(-tw * 0.12, ty - h * 0.18);
      ctx.lineTo(-tw * 0.04, ty - h * 0.1);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
}

function drawPennant(x, baseY, color, s = 1, h = 70) {
  ctx.save();
  ctx.translate(x, baseY);
  ctx.scale(s, s);
  ctx.strokeStyle = "#5A3E2A"; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -h); ctx.stroke();
  const t = state.time;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(2, -h);
  for (let i = 0; i <= 8; i++) {
    const k = i / 8;
    ctx.lineTo(2 + k * 46, -h + Math.sin(t * 7 - k * 4) * 5 * k + k * 12);
  }
  for (let i = 8; i >= 0; i--) {
    const k = i / 8;
    ctx.lineTo(2 + k * 46, -h + 20 + Math.sin(t * 7 - k * 4) * 5 * k - k * 12);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,0.12)";
  ctx.beginPath();
  ctx.moveTo(2, -h + 12);
  ctx.lineTo(48, -h + 12 + Math.sin(t * 7 - 4) * 5);
  ctx.lineTo(48, -h + 8 + Math.sin(t * 7 - 4) * 5);
  ctx.lineTo(2, -h + 6);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawTent(x, baseY, color, s = 1) {
  ctx.save();
  ctx.translate(x, baseY);
  ctx.scale(s, s);
  // guy lines
  ctx.strokeStyle = "rgba(60,40,30,0.6)"; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(0, -50); ctx.lineTo(-52, 0); ctx.moveTo(0, -50); ctx.lineTo(52, 0); ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(-40, 0); ctx.lineTo(-4, -54); ctx.lineTo(40, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,0.2)";
  ctx.beginPath(); ctx.moveTo(-4, -54); ctx.lineTo(40, 0); ctx.lineTo(10, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#3A2A20";
  ctx.beginPath(); ctx.moveTo(-12, 0); ctx.lineTo(-3, -30); ctx.lineTo(8, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "rgba(255,220,150,0.55)";
  ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-3, -24); ctx.lineTo(6, 0); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawSignpost(x, baseY, labels) {
  ctx.save();
  ctx.translate(x, baseY);
  ctx.fillStyle = "#6B472C";
  ctx.fillRect(-5, -120, 10, 122);
  ctx.fillStyle = "rgba(255,220,170,0.25)";
  ctx.fillRect(-5, -120, 3, 122);
  labels.forEach((lb, i) => {
    const y = -118 + i * 30;
    const dir = lb.dir || 1;
    ctx.save();
    ctx.translate(0, y);
    ctx.fillStyle = "#B9855A";
    ctx.strokeStyle = "#6E4A2E"; ctx.lineWidth = 2;
    const w = 104;
    ctx.beginPath();
    if (dir > 0) { ctx.moveTo(-10, 0); ctx.lineTo(w - 14, 0); ctx.lineTo(w, 12); ctx.lineTo(w - 14, 24); ctx.lineTo(-10, 24); }
    else { ctx.moveTo(10, 0); ctx.lineTo(-w + 14, 0); ctx.lineTo(-w, 12); ctx.lineTo(-w + 14, 24); ctx.lineTo(10, 24); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#FFF4E0";
    ctx.font = "800 14px 'Plus Jakarta Sans', sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(lb.text, dir > 0 ? w / 2 - 8 : -w / 2 + 8, 12);
    ctx.restore();
  });
  ctx.restore();
}

function drawCabin(x, baseY, s = 1) {
  ctx.save();
  ctx.translate(x, baseY);
  ctx.scale(s, s);
  const flick = 0.8 + 0.2 * Math.sin(state.time * 9) * Math.sin(state.time * 5.3);
  // warm glow spilling from windows
  const gg = ctx.createRadialGradient(0, -30, 10, 0, -30, 150);
  gg.addColorStop(0, "rgba(255,190,90," + 0.35 * flick + ")");
  gg.addColorStop(1, "rgba(255,190,90,0)");
  ctx.fillStyle = gg; ctx.fillRect(-150, -180, 300, 300);
  // walls: stacked logs
  ctx.fillStyle = "#8A5836";
  ctx.fillRect(-62, -66, 124, 66);
  for (let i = 0; i < 6; i++) {
    const y = -66 + i * 11;
    ctx.fillStyle = i % 2 ? "#94613C" : "#7E4F30";
    rr(ctx, -64, y, 128, 10, 5); ctx.fill();
    ctx.fillStyle = "#C99A6A";
    ctx.beginPath(); ctx.arc(-62, y + 5, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(62, y + 5, 4, 0, Math.PI * 2); ctx.fill();
  }
  // roof
  ctx.fillStyle = "#4E3022";
  ctx.beginPath(); ctx.moveTo(-80, -62); ctx.lineTo(0, -112); ctx.lineTo(80, -62); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#E9EEF2";
  ctx.beginPath(); ctx.moveTo(-82, -60); ctx.lineTo(0, -114); ctx.lineTo(82, -60); ctx.lineTo(72, -58); ctx.lineTo(0, -104); ctx.lineTo(-72, -58); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "rgba(160,180,200,0.5)";
  ctx.beginPath(); ctx.moveTo(0, -114); ctx.lineTo(-82, -60); ctx.lineTo(-72, -58); ctx.lineTo(0, -104); ctx.closePath(); ctx.fill();
  // chimney
  ctx.fillStyle = "#6E6258";
  ctx.fillRect(34, -128, 16, 34);
  ctx.fillStyle = "#8A7E72";
  ctx.fillRect(31, -132, 22, 7);
  // smoke curls
  for (let i = 0; i < 7; i++) {
    const k = ((state.time * 0.25 + i / 7) % 1);
    const sx = 42 + Math.sin(k * 9 + i) * 10 * k + k * 18;
    const sy = -136 - k * 110;
    ctx.globalAlpha = (1 - k) * 0.55;
    ctx.fillStyle = "#F3EEE6";
    ctx.beginPath(); ctx.arc(sx, sy, 6 + k * 16, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // door
  ctx.fillStyle = "#4A2E1E";
  rr(ctx, -12, -40, 24, 40, 3); ctx.fill();
  ctx.fillStyle = "#E0B060";
  ctx.beginPath(); ctx.arc(7, -20, 2, 0, Math.PI * 2); ctx.fill();
  // glowing windows with cross frames
  for (const wx of [-44, 24]) {
    ctx.fillStyle = "#FFD27A";
    ctx.shadowColor = "rgba(255,190,80,0.9)"; ctx.shadowBlur = 18 * flick;
    rr(ctx, wx, -48, 22, 20, 2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#FFF1C4";
    rr(ctx, wx + 3, -45, 16, 14, 1); ctx.fill();
    ctx.strokeStyle = "#5A3822"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(wx + 11, -48); ctx.lineTo(wx + 11, -28); ctx.moveTo(wx, -38); ctx.lineTo(wx + 22, -38); ctx.stroke();
  }
  ctx.restore();
}

function drawCampfire(x, baseY, s = 1) {
  ctx.save();
  ctx.translate(x, baseY);
  ctx.scale(s, s);
  const t = state.time;
  const fl = 1 + Math.sin(t * 11) * 0.08 + Math.sin(t * 17) * 0.05;
  const gg = ctx.createRadialGradient(0, -20, 4, 0, -20, 120);
  gg.addColorStop(0, "rgba(255,170,70,0.45)");
  gg.addColorStop(1, "rgba(255,150,60,0)");
  ctx.fillStyle = gg; ctx.fillRect(-120, -140, 240, 240);
  // stone ring
  for (let i = 0; i < 7; i++) {
    const a = Math.PI * (0.05 + i * 0.15);
    ctx.fillStyle = i % 2 ? "#8A8078" : "#756C64";
    ctx.beginPath(); ctx.ellipse(Math.cos(a) * 30, 2 + Math.sin(a) * 6, 8, 5, 0, 0, Math.PI * 2); ctx.fill();
  }
  // logs
  ctx.strokeStyle = "#5A3822"; ctx.lineWidth = 7; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(-20, 0); ctx.lineTo(18, -8); ctx.moveTo(-18, -8); ctx.lineTo(20, 0); ctx.stroke();
  // flames
  ctx.fillStyle = "#F08A2E";
  ctx.beginPath();
  ctx.moveTo(-16, -6);
  ctx.quadraticCurveTo(-20, -30 * fl, -4, -40 * fl);
  ctx.quadraticCurveTo(-6, -52 * fl, 2, -66 * fl);
  ctx.quadraticCurveTo(8, -46 * fl, 14, -38 * fl);
  ctx.quadraticCurveTo(22, -26, 16, -6);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#FFD166";
  ctx.beginPath();
  ctx.moveTo(-8, -6);
  ctx.quadraticCurveTo(-10, -24 * fl, 0, -34 * fl);
  ctx.quadraticCurveTo(4, -44 * fl, 6, -30 * fl);
  ctx.quadraticCurveTo(12, -18, 8, -6);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#FFF4C8";
  ctx.beginPath(); ctx.ellipse(0, -12, 4, 8 * fl, 0, 0, Math.PI * 2); ctx.fill();
  // embers
  for (let i = 0; i < 9; i++) {
    const k = ((t * 0.5 + i / 9) % 1);
    const ex = Math.sin(k * 8 + i * 2) * 14 * k;
    const ey = -30 - k * 80;
    ctx.globalAlpha = (1 - k) * 0.9;
    ctx.fillStyle = i % 2 ? "#FFB347" : "#FF7A3C";
    ctx.beginPath(); ctx.arc(ex, ey, 2.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawLantern(x, baseY, s = 1) {
  ctx.save();
  ctx.translate(x, baseY);
  ctx.scale(s, s);
  const fl = 0.8 + 0.2 * Math.sin(state.time * 6 + x);
  const gg = ctx.createRadialGradient(10, -62, 2, 10, -62, 70);
  gg.addColorStop(0, "rgba(255,200,110," + 0.5 * fl + ")");
  gg.addColorStop(1, "rgba(255,200,110,0)");
  ctx.fillStyle = gg; ctx.fillRect(-70, -140, 160, 160);
  ctx.strokeStyle = "#4A3424"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -84); ctx.quadraticCurveTo(0, -92, 10, -90); ctx.stroke();
  ctx.fillStyle = "#3A2A20";
  ctx.fillRect(3, -80, 14, 4);
  ctx.fillStyle = "#FFD27A";
  rr(ctx, 4, -76, 12, 18, 2); ctx.fill();
  ctx.strokeStyle = "#3A2A20"; ctx.lineWidth = 1.5;
  ctx.strokeRect(4, -76, 12, 18);
  ctx.fillStyle = "#3A2A20";
  ctx.fillRect(3, -58, 14, 3);
  ctx.restore();
}

function drawFlower(x, y, c, s = 1) {
  ctx.strokeStyle = "#3E7A4A"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 2, y - 8 * s, x, y - 14 * s); ctx.stroke();
  ctx.fillStyle = c;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * 4.5 * s, y - 15 * s + Math.sin(a) * 4.5 * s, 3.6 * s, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = "#F6D36B";
  ctx.beginPath(); ctx.arc(x, y - 15 * s, 2.6 * s, 0, Math.PI * 2); ctx.fill();
}

function drawBird(x, y, s, flap) {
  ctx.strokeStyle = "#3A2E26"; ctx.lineWidth = 2.2 * s; ctx.lineCap = "round";
  const w = Math.sin(flap) * 5 * s;
  ctx.beginPath();
  ctx.moveTo(x - 10 * s, y - w);
  ctx.quadraticCurveTo(x - 4 * s, y + 3 * s, x, y);
  ctx.quadraticCurveTo(x + 4 * s, y + 3 * s, x + 10 * s, y - w);
  ctx.stroke();
}

function drawEagle(x, y, s) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  const flap = Math.sin(state.time * 2.2) * 10;
  // wings with feather tips
  ctx.fillStyle = "#4A3426";
  ctx.beginPath();
  ctx.moveTo(-70, -10 - flap);
  ctx.lineTo(-58, -2 - flap * 0.7);
  ctx.lineTo(-50, -8 - flap * 0.6);
  ctx.lineTo(-40, 0 - flap * 0.4);
  ctx.quadraticCurveTo(-20, 8, -6, 2);
  ctx.lineTo(6, 2);
  ctx.quadraticCurveTo(24, 8, 44, -2 - flap * 0.4);
  ctx.lineTo(54, -10 - flap * 0.6);
  ctx.lineTo(62, -4 - flap * 0.7);
  ctx.lineTo(74, -12 - flap);
  ctx.quadraticCurveTo(40, -6, 10, -12);
  ctx.lineTo(-10, -12);
  ctx.quadraticCurveTo(-40, -6, -70, -10 - flap);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#6B4A32";
  ctx.beginPath(); ctx.ellipse(0, -4, 16, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#F4EFE6";
  ctx.beginPath(); ctx.arc(16, -10, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#E0A93B";
  ctx.beginPath(); ctx.moveTo(21, -11); ctx.lineTo(29, -8); ctx.lineTo(21, -5); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#F4EFE6";
  ctx.beginPath(); ctx.moveTo(-14, -2); ctx.lineTo(-30, 10); ctx.lineTo(-22, 10); ctx.lineTo(-8, 3); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawWaterfall(x, topY, h = 220) {
  ctx.save();
  const w = 34;
  // cliff notch
  ctx.fillStyle = "#7E4A38";
  ctx.beginPath();
  ctx.moveTo(x - w, topY - 10); ctx.lineTo(x - w - 16, topY + h); ctx.lineTo(x + w + 18, topY + h); ctx.lineTo(x + w, topY - 10);
  ctx.closePath(); ctx.fill();
  const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  g.addColorStop(0, "rgba(190,222,238,0.95)");
  g.addColorStop(0.5, "rgba(240,250,255,0.98)");
  g.addColorStop(1, "rgba(180,214,232,0.95)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x - w / 2, topY);
  ctx.lineTo(x + w / 2, topY);
  ctx.lineTo(x + w / 2 + 14, topY + h);
  ctx.lineTo(x - w / 2 - 12, topY + h);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.85)"; ctx.lineWidth = 2.5;
  for (let i = 0; i < 4; i++) {
    const off = ((state.time * 150 + i * 55) % (h - 20));
    const xx = x - 12 + i * 8;
    ctx.beginPath(); ctx.moveTo(xx, topY + off); ctx.lineTo(xx + 1, topY + off + 28); ctx.stroke();
  }
  // pool and mist
  ctx.fillStyle = "rgba(200,228,240,0.9)";
  ctx.beginPath(); ctx.ellipse(x, topY + h + 4, 52, 12, 0, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 6; i++) {
    const k = ((state.time * 0.4 + i / 6) % 1);
    ctx.globalAlpha = (1 - k) * 0.45;
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath(); ctx.arc(x + Math.sin(i * 2.1 + k * 3) * 40 * k, topY + h - k * 40, 10 + k * 22, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawIcicles(x, y, n) {
  for (let i = 0; i < n; i++) {
    const ix = x + i * 13;
    const len = 16 + hash(i + x) * 26;
    const g = ctx.createLinearGradient(0, y, 0, y + len);
    g.addColorStop(0, "rgba(236,246,252,0.98)");
    g.addColorStop(1, "rgba(170,206,232,0.9)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(ix, y); ctx.lineTo(ix + 9, y); ctx.lineTo(ix + 4.5, y + len); ctx.closePath(); ctx.fill();
  }
}

// layered cloud with shaded underside and sunlit top
function cloudPuff(x, y, s, alpha, warm = true) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const lobes = [[0, 0, 40], [42, 8, 32], [-44, 10, 30], [16, -22, 32], [-18, -14, 26], [70, 16, 22], [-72, 18, 20]];
  // underside shadow
  ctx.fillStyle = warm ? "#E9CDB8" : "#C9D3E4";
  ctx.beginPath();
  lobes.forEach(([dx, dy, r]) => { ctx.moveTo(x + dx * s + r * s, y + (dy + 8) * s); ctx.arc(x + dx * s, y + (dy + 8) * s, r * s, 0, Math.PI * 2); });
  ctx.fill();
  ctx.fillRect(x - 80 * s, y + 8 * s, 160 * s, 26 * s);
  // body
  ctx.fillStyle = warm ? "#FFF8EE" : "#F4F6FA";
  ctx.beginPath();
  lobes.forEach(([dx, dy, r]) => { ctx.moveTo(x + dx * s + r * s, y + dy * s); ctx.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2); });
  ctx.fill();
  ctx.fillRect(x - 80 * s, y, 160 * s, 24 * s);
  // sunlit highlight
  ctx.fillStyle = warm ? "#FFFDF6" : "#FFFFFF";
  ctx.beginPath(); ctx.arc(x + 14 * s, y - 26 * s, 20 * s, Math.PI, Math.PI * 2); ctx.fill();
  ctx.restore();
}

const FLAG_COLORS = { base: "#E0A93B", pine: "#D9482B", cliff: "#F2C14E", snow: "#3E8ED0", cloud: "#D9482B", summit: "#F2B632" };

function drawProps() {
  // ---------- Basecamp u ~ 0 ----------
  {
    for (let i = 0; i < 26; i++) {
      const u = -0.1 + i * 0.008;
      const p = groundAt(u);
      const below = 58 + hash(i * 2.2) * 150;
      drawFlower(SX(p.x) + (hash(i) - 0.5) * 30, SY(p.y) + below, ["#F28C6B", "#F6D36B", "#FFF6EA", "#E86A8A", "#C9A0E8"][i % 5], 0.9 + hash(i * 3) * 0.5);
    }
    drawTent(SX(trailX(-0.03)), SY(trailY(-0.03)) + 130, "#D9482B", 1.05);
    drawTent(SX(trailX(0.05)), SY(trailY(0.05)) + 175, "#E8B23A", 0.85);
    drawCampfire(SX(trailX(0.012)), SY(trailY(0.012)) + 150, 1);
    drawSignpost(SX(trailX(-0.06)), SY(trailY(-0.06)) + 4, [{ text: "Basecamp", dir: -1 }, { text: "Summit", dir: 1 }]);
    drawPennant(SX(trailX(0.035)), SY(trailY(0.035)) + 2, FLAG_COLORS.base, 1, 76);
    drawLantern(SX(trailX(-0.015)), SY(trailY(-0.015)) + 2, 1);
  }
  // ---------- Pine Ridge ----------
  {
    const u0 = mcToT(10000) / U_SUMMIT;
    // back layer of pines (smaller, hazier)
    ctx.save();
    ctx.globalAlpha = 0.75;
    for (let i = 0; i < 8; i++) {
      const u = u0 - 0.1 + i * 0.024;
      const p = groundAt(u);
      drawPine(SX(p.x), SY(p.y) + 120 + (i % 2) * 20, 90 + hash(i * 2.4) * 40, false, true);
    }
    ctx.restore();
    for (let i = 0; i < 7; i++) {
      const u = u0 - 0.08 + i * 0.026;
      const p = groundAt(u);
      drawPine(SX(p.x) + 20, SY(p.y) + 190 + (i % 3) * 40, 140 + hash(i * 4.4) * 70, false, i % 2 === 0);
    }
    const c = groundAt(u0 + 0.04);
    drawCabin(SX(c.x), SY(c.y) + 190, 1.05);
    drawPennant(SX(trailX(u0 - 0.014)), SY(trailY(u0 - 0.014)) + 2, FLAG_COLORS.pine, 1, 72);
    drawLantern(SX(trailX(u0 + 0.02)), SY(trailY(u0 + 0.02)) + 2, 1);
    for (let i = 0; i < 3; i++) {
      const bx = SX(trailX(u0)) + 520 + i * 46 + Math.sin(state.time * 0.6 + i) * 20;
      const by = SY(trailY(u0)) - 270 - i * 22 + Math.sin(state.time * 1.3 + i) * 6;
      drawBird(bx, by, 1, state.time * 8 + i);
    }
    const ex = SX(trailX(u0)) + 330 + Math.sin(state.time * 0.3) * 60;
    const ey = SY(trailY(u0)) - 470 + Math.sin(state.time * 0.6) * 16;
    drawEagle(ex, ey, 1.0);
  }
  // ---------- Cliffside ----------
  {
    const u0 = mcToT(25000) / U_SUMMIT;
    const p = groundAt(u0 + 0.035);
    drawWaterfall(SX(p.x) + 60, SY(p.y) + 44, 230);
    for (let i = 0; i < 5; i++) {
      const q = groundAt(u0 - 0.07 + i * 0.03);
      const x = SX(q.x), y = SY(q.y) + 80 + (i % 2) * 34;
      ctx.fillStyle = i % 2 ? "#7E4636" : "#9A5840";
      ctx.beginPath();
      ctx.moveTo(x - 50, y); ctx.lineTo(x - 30, y - 24); ctx.lineTo(x + 40, y - 20); ctx.lineTo(x + 62, y + 6); ctx.lineTo(x + 30, y + 22); ctx.lineTo(x - 40, y + 16);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "rgba(230,160,120,0.45)";
      ctx.beginPath(); ctx.moveTo(x - 30, y - 24); ctx.lineTo(x + 40, y - 20); ctx.lineTo(x + 30, y - 12); ctx.lineTo(x - 24, y - 14); ctx.closePath(); ctx.fill();
    }
    drawPennant(SX(trailX(u0 - 0.012)), SY(trailY(u0 - 0.012)) + 2, FLAG_COLORS.cliff);
    const ex = SX(trailX(u0)) + 280 + Math.sin(state.time * 0.4) * 60;
    const ey = SY(trailY(u0)) - 300 + Math.sin(state.time * 0.7) * 14;
    drawEagle(ex, ey, 1.25);
  }
  // ---------- Snowline ----------
  {
    const u0 = mcToT(75000) / U_SUMMIT;
    for (let i = 0; i < 7; i++) {
      const u = u0 - 0.07 + i * 0.024;
      const p = groundAt(u);
      drawPine(SX(p.x), SY(p.y) + 190 + (i % 2) * 44, 120 + hash(i * 3.3) * 60, true, true);
    }
    const q = groundAt(u0 + 0.025);
    // snow ledge with icicles
    ctx.fillStyle = "#E7EEF5";
    rr(ctx, SX(q.x) - 110, SY(q.y) + 40, 130, 16, 6); ctx.fill();
    drawIcicles(SX(q.x) - 104, SY(q.y) + 54, 9);
    drawPennant(SX(trailX(u0 - 0.014)), SY(trailY(u0 - 0.014)) + 2, FLAG_COLORS.snow);
    drawLantern(SX(trailX(u0 + 0.018)), SY(trailY(u0 + 0.018)) + 2, 1);
  }
  // ---------- Cloudline: cloud sea below ----------
  {
    const u0 = mcToT(150000) / U_SUMMIT;
    for (let i = 0; i < 9; i++) {
      const u = u0 - 0.12 + i * 0.03;
      const p = groundAt(Math.min(u, 0.985));
      const drift = Math.sin(state.time * 0.25 + i) * 22;
      cloudPuff(SX(p.x) + drift, SY(p.y) + 170 + (i % 3) * 60, 1.5 + (i % 2) * 0.6, 0.96, true);
    }
    drawPennant(SX(trailX(u0 - 0.014)), SY(trailY(u0 - 0.014)) + 2, FLAG_COLORS.cloud);
  }
  // ---------- Summit flags + beacon ----------
  {
    const sy = SY(surfaceY(SUMMIT_X)) + 12;
    // beacon beam
    const bx = SX(SUMMIT_X) + 150;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const beamA = 0.35 + 0.1 * Math.sin(state.time * 2);
    const bg = ctx.createLinearGradient(bx, sy - 150, bx - 500, sy - 520);
    bg.addColorStop(0, "rgba(255,214,120," + beamA + ")");
    bg.addColorStop(1, "rgba(255,214,120,0)");
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(bx - 6, sy - 150); ctx.lineTo(bx + 6, sy - 150);
    ctx.lineTo(bx - 420, sy - 620); ctx.lineTo(bx - 640, sy - 470);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    // cairn + beacon lantern
    ctx.fillStyle = "#7C746C";
    [[0, 0, 34, 14], [2, -13, 28, 13], [-1, -25, 22, 12], [1, -36, 16, 11]].forEach(([dx, dy, w, h]) => {
      ctx.beginPath(); ctx.ellipse(bx + dx, sy + dy - 6, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.fill();
    });
    const gg = ctx.createRadialGradient(bx, sy - 56, 2, bx, sy - 56, 60);
    gg.addColorStop(0, "rgba(255,220,130,0.9)");
    gg.addColorStop(1, "rgba(255,220,130,0)");
    ctx.fillStyle = gg; ctx.fillRect(bx - 60, sy - 116, 120, 120);
    ctx.fillStyle = "#FFE29A";
    ctx.beginPath(); ctx.arc(bx, sy - 56, 9, 0, Math.PI * 2); ctx.fill();

    // prayer-flag line strung from a pole to the right
    const px = SX(SUMMIT_X) + 196;
    ctx.strokeStyle = "#5A3E2A"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(px, sy); ctx.lineTo(px, sy - 170); ctx.stroke();
    const cols = ["#3E8ED0", "#F4F1EA", "#D9482B", "#3E9B5A", "#F2C14E"];
    ctx.strokeStyle = "rgba(60,40,30,0.7)"; ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px, sy - 168);
    ctx.quadraticCurveTo(px + 90, sy - 140, px + 190, sy - 150);
    ctx.stroke();
    for (let i = 0; i < 5; i++) {
      const k = (i + 0.5) / 5;
      const fx = px + k * 190;
      const fy = sy - 168 + Math.sin(k * Math.PI) * 22 + k * 18 - 4;
      const flut = Math.sin(state.time * 6 + i) * 3;
      ctx.fillStyle = cols[i];
      ctx.beginPath();
      ctx.moveTo(fx - 14, fy); ctx.lineTo(fx + 14, fy + 2);
      ctx.lineTo(fx + 13 + flut, fy + 34); ctx.lineTo(fx - 13 + flut, fy + 32);
      ctx.closePath(); ctx.fill();
    }
    // golden summit flag on the left of the shelf
    const gx2 = SX(SUMMIT_X) - 150;
    ctx.save();
    ctx.translate(gx2, sy);
    ctx.strokeStyle = "#5A3E2A"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -130); ctx.stroke();
    const wave = Math.sin(state.time * 4.5) * 5;
    ctx.fillStyle = "#F2B632";
    ctx.beginPath();
    ctx.moveTo(-2, -130);
    ctx.quadraticCurveTo(-36, -136 + wave, -76, -120 + wave);
    ctx.lineTo(-72, -86 + wave);
    ctx.quadraticCurveTo(-36, -98, -2, -92);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#C98A12";
    ctx.beginPath(); ctx.arc(0, -132, 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

// foreground clouds drifting across at cloudline and above
function drawForegroundClouds(camU) {
  const a = clamp((camU - 0.55) / 0.12, 0, 1) * clamp(1 - (camU - 1.0) / 0.15, 0, 1);
  if (a <= 0) return;
  for (let i = 0; i < 3; i++) {
    const span = W + 700;
    const x = ((i * 520 + state.time * 26 - cam.x * 0.5) % span + span) % span - 350;
    const y = H * (0.86 + (i % 2) * 0.08);
    cloudPuff(x, y, 2.2 + (i % 2) * 0.6, a * 0.92, true);
  }
}

function drawSkyClouds(camU) {
  const a = clamp(1 - (camU - 0.5) / 0.25, 0, 1) * 0.9;
  if (a <= 0) return;
  for (let i = 0; i < 4; i++) {
    const x = ((i * 420 + state.time * 8 - cam.x * 0.15) % (W + 500) + W + 500) % (W + 500) - 250;
    const y = H * (0.12 + (i % 2) * 0.1);
    if (x > W * 0.68 && x < W * 0.9 && y < H * 0.4) continue; // keep off the sun
    cloudPuff(x, y, 0.9 + (i % 3) * 0.2, a * 0.85, true);
  }
}
function drawShootingStars(camU) {
  if (camU < 0.8) return;
  const cycle = (state.time % 4.5);
  if (cycle < 0.9) {
    const k = cycle / 0.9;
    const x0 = W * 0.50, y0 = H * 0.10;
    const x = x0 + k * 380, y = y0 + k * 150;
    const g = ctx.createLinearGradient(x - 140, y - 56, x, y);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(1, "rgba(255,250,230,0.95)");
    ctx.strokeStyle = g; ctx.lineWidth = 3; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(x - 140, y - 56); ctx.lineTo(x, y); ctx.stroke();
  }
}

// blowing snow / ice crystals
const FLAKES = Array.from({ length: 120 }, (_, i) => ({ x: hash(i * 1.7), y: hash(i * 3.3 + 2), r: 1 + hash(i * 5.1) * 2.6, s: 0.5 + hash(i * 2.9), p: hash(i) * 6.28 }));
function drawSnowfall(camU) {
  const a = clamp((camU - 0.45) / 0.12, 0, 1) * clamp(1 - (camU - 1.05) / 0.2, 0, 1);
  if (a <= 0) return;
  for (const f of FLAKES) {
    const x = ((f.x * W - state.time * 60 * f.s) % (W + 20) + W + 20) % (W + 20) - 10;
    const y = ((f.y * H + state.time * 40 * f.s + Math.sin(state.time + f.p) * 10) % (H + 20)) - 10;
    ctx.globalAlpha = a * 0.8;
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath(); ctx.arc(x, y, f.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}


// ===================== GOAT =====================
// ===================== GOAT (v3: sculpted alpine ibex) =====================
// Local coords: origin between the hooves, y up is negative. Faces right (uphill).
// Faceted editorial vector: no outlines, angular planes, warm rim light from the sun (upper right).
function drawGoat(pose) {
  const { hop = 0, slip = 0, ear = 0, blink = false, stride = 0, space = 0 } = pose;
  const night = nightAmt();
  const coat = mixHex("#F5EFE2", "#DCE1EC", night * 0.55);
  const coatHi = mixHex("#FBF7EE", "#E6EAF4", night * 0.5);
  const facet = mixHex("#EBDFC9", "#C9D0E0", night * 0.55);
  const shade = mixHex("#D9C8AD", "#A7AFC6", night * 0.6);
  const far = mixHex("#C6B395", "#8E97B0", night * 0.6);
  const dark = "#221D1A";
  const rim = night > 0.45 ? "rgba(196,216,255,0.8)" : "rgba(255,214,150,0.95)";
  const P = (d) => new Path2D(d);
  const fill = (d, c) => { ctx.fillStyle = c; ctx.fill(P(d)); };
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const air = hop > 0 ? Math.sin(Math.min(1, hop) * Math.PI) : 0;
  const panic = slip > 0.08;
  const t = state.time;
  const moving = stride > 0 ? 1 : 0;

  // ---------- jetpack (deep space) ----------
  if (space > 0) {
    ctx.save();
    ctx.globalAlpha = space;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 2; i++) {
      const fl = 1 + Math.sin(t * 26 + i * 2) * 0.12;
      const fx = -92, fy = -84 + i * 14;
      const fg = ctx.createLinearGradient(fx, fy, fx - 170 * fl, fy + 80 * fl);
      fg.addColorStop(0, "rgba(214,242,255,0.95)");
      fg.addColorStop(0.3, "rgba(110,190,255,0.7)");
      fg.addColorStop(1, "rgba(90,120,255,0)");
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(fx, fy - 6);
      ctx.quadraticCurveTo(fx - 80 * fl, fy + 26 * fl, fx - 180 * fl, fy + 92 * fl);
      ctx.quadraticCurveTo(fx - 70 * fl, fy + 46 * fl, fx, fy + 6);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    const pg = ctx.createLinearGradient(-100, 0, -74, 0);
    pg.addColorStop(0, "#8E97A8"); pg.addColorStop(0.5, "#E3E8F0"); pg.addColorStop(1, "#A7B0C0");
    ctx.fillStyle = pg;
    rr(ctx, -100, -118, 24, 50, 10); ctx.fill();
    ctx.fillStyle = "#C8453A";
    rr(ctx, -100, -104, 24, 5, 2); ctx.fill();
    ctx.restore();
  }

  // ---------- scarf streaming behind (drawn first, sits behind the body) ----------
  {
    const f = Math.sin(t * 7) * 5 + air * 12 + slip * 12;
    ctx.fillStyle = "#C9322E";
    ctx.beginPath();
    ctx.moveTo(44, -146);
    ctx.bezierCurveTo(10, -150, -30, -146 - f * 0.4, -70, -140 - f);
    ctx.bezierCurveTo(-96, -136 - f * 1.4, -114, -146 - f * 1.8, -132, -138 - f * 2.2);
    ctx.lineTo(-128, -128 - f * 2.2);
    ctx.bezierCurveTo(-110, -134 - f * 1.8, -92, -124 - f * 1.4, -66, -130 - f);
    ctx.bezierCurveTo(-28, -136 - f * 0.4, 8, -138, 46, -136);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(110,20,20,0.28)";
    ctx.beginPath();
    ctx.moveTo(-60, -137 - f * 0.9); ctx.bezierCurveTo(-90, -132 - f * 1.4, -110, -140 - f * 1.9, -128, -132 - f * 2.2);
    ctx.lineTo(-128, -128 - f * 2.2); ctx.bezierCurveTo(-110, -134 - f * 1.8, -92, -124 - f * 1.4, -66, -130 - f); ctx.closePath(); ctx.fill();
  }

  // ---------- tail ----------
  ctx.save();
  ctx.translate(-84, -112);
  ctx.rotate(Math.sin(t * 6) * 0.12 + air * 0.4 + slip * 0.3);
  fill("M-8 0 L -20 -20 L -8 -16 L 2 4 Z", dark);
  ctx.restore();

  // ---------- legs ----------
  function legSwing(phase, front) {
    let a = Math.sin(phase) * 0.16 * (moving ? 1 : 0.12);
    if (air > 0.05) a = front ? -0.45 * air : 0.4 * air;
    if (panic) a = front ? -0.35 * slip : 0.35 * slip;
    return a;
  }
  function leg(hx, hy, a, isFar, d, stocking, hoof) {
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(a);
    fill(d, isFar ? far : coat);
    fill(stocking, isFar ? "#2A2420" : dark);
    if (hoof) fill(hoof, "#14110F");
    ctx.restore();
  }
  const ph = t * 8.5;
  // far hind
  leg(-72, -92, legSwing(ph, false), true, "M-8 -4 L 8 -4 L 12 22 L 2 42 L 6 88 L -4 88 L -8 40 L 0 22 Z", "M2 58 L 6 88 L -4 88 L -6 58 Z");
  // far front
  leg(29, -92, legSwing(ph + Math.PI, true), true, "M-7 -4 L 7 -4 L 5 32 L 9 88 L 0 88 L -4 32 Z", "M-1 58 L 0 88 L 9 88 L 7 58 Z");

  // ---------- body ----------
  const BODY = "M-94 -104 L -90 -124 L -74 -134 L -30 -132 L 6 -130 L 26 -140 L 44 -142 L 56 -132 L 62 -112 L 58 -92 L 44 -80 L 10 -74 L -30 -76 L -62 -80 L -84 -88 L -92 -96 Z";
  fill(BODY, coat);
  ctx.save(); ctx.clip(P(BODY));
  fill("M-84 -88 L -62 -80 L -30 -76 L 10 -74 L 44 -80 L 58 -92 L 56 -84 L 42 -74 L 8 -68 L -32 -70 L -64 -76 L -86 -84 Z", shade);
  fill("M-90 -140 L -70 -140 C -76 -120, -74 -100, -66 -80 L -94 -80 Z", facet);
  fill("M26 -140 L 44 -142 L 56 -132 L 62 -112 L 50 -116 L 40 -128 Z", coatHi);
  ctx.restore();
  ctx.strokeStyle = rim; ctx.lineWidth = 2.2;
  ctx.stroke(P("M-90 -124 L -74 -134 L -30 -132 L 6 -130 L 26 -140 L 44 -142 L 56 -132"));

  // near hind
  leg(-58, -88, legSwing(ph + Math.PI, false), false, "M-12 -2 L 12 -0 L 14 22 L 4 40 L 8 84 L -4 84 L -6 42 L 2 22 Z", "M-2 54 L -4 84 L 8 84 L 7 54 Z", "M-5 82 L 9 82 L 11 89 L -6 89 Z");
  // near front
  leg(43, -88, legSwing(ph, true), false, "M-9 -2 L 9 -2 L 7 30 L 11 84 L 0 84 L -3 30 Z", "M-1 54 L 0 84 L 11 84 L 9 54 Z", "M-1 82 L 12 82 L 14 89 L -2 89 Z");

  // ---------- neck + head ----------
  ctx.save();
  ctx.translate(46, -120);
  ctx.rotate(slip * 0.18 - air * 0.12 - (space > 0 ? 0.1 * space : 0));
  ctx.translate(-46, 120);

  fill("M30 -132 L 40 -160 L 52 -182 L 74 -176 L 70 -150 L 64 -124 L 58 -104 L 40 -108 Z", coat);
  ctx.save(); ctx.globalAlpha = 0.8;
  fill("M30 -132 L 40 -160 L 52 -182 L 58 -180 L 47 -158 L 38 -130 L 40 -108 Z", shade);
  ctx.restore();

  // scarf collar + small knot
  fill("M38 -150 L 70 -140 L 71 -130 L 38 -140 Z", "#D8403A");
  fill("M60 -132 L 68 -130 L 66 -112 L 62 -116 L 58 -111 Z", "#B32A27");
  // brass bell
  {
    const sw = Math.sin(t * 7) * (0.1 + air * 0.4 + slip * 0.5);
    ctx.save(); ctx.translate(48, -132); ctx.rotate(sw);
    const bell = ctx.createLinearGradient(-6, 0, 6, 0);
    bell.addColorStop(0, "#A8741E"); bell.addColorStop(0.45, "#F2C75A"); bell.addColorStop(1, "#9A6A18");
    ctx.fillStyle = bell;
    ctx.beginPath(); ctx.moveTo(-3.5, 2); ctx.lineTo(3.5, 2); ctx.quadraticCurveTo(5, 7, 6.5, 12); ctx.lineTo(-6.5, 12); ctx.quadraticCurveTo(-5, 7, -3.5, 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#6E4A10"; ctx.beginPath(); ctx.arc(0, 14, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // far horn
  ctx.save(); ctx.translate(22, 6);
  fill("M44 -196 C 40 -226, 26 -252, 2 -266 C -18 -277, -44 -274, -56 -258 C -42 -266, -22 -266, -6 -256 C 14 -244, 24 -222, 26 -196 Z", mixHex("#3A2B21", "#2C2A34", night * 0.5));
  ctx.restore();

  // ear
  const wig = ear > 0 ? Math.sin(ear * Math.PI * 3) * 0.25 : Math.sin(t * 1.3) * 0.03;
  ctx.save(); ctx.translate(56, -188); ctx.rotate(wig + (panic ? 0.3 : 0)); ctx.translate(-56, 188);
  fill("M56 -190 L 34 -196 L 26 -190 L 40 -184 L 54 -183 Z", shade);
  ctx.restore();

  // head
  fill("M48 -184 L 60 -196 L 78 -196 L 96 -186 L 116 -172 L 124 -164 L 120 -156 L 104 -152 L 86 -154 L 70 -160 L 58 -168 L 50 -176 Z", coatHi);
  fill("M70 -160 L 86 -154 L 104 -152 L 120 -156 L 118 -153 L 102 -149 L 84 -151 L 68 -157 Z", shade);
  ctx.save(); ctx.globalAlpha = 0.75;
  fill("M74 -192 L 96 -184 L 116 -171 L 112 -168 L 92 -180 L 72 -188 Z", mixHex("#A8906F", "#7E8298", night * 0.6));
  ctx.restore();
  ctx.strokeStyle = rim; ctx.lineWidth = 1.8;
  ctx.stroke(P("M60 -196 L 78 -196 L 96 -186 L 116 -172 L 123 -165"));
  fill("M116 -166 L 124 -164 L 120 -156 L 114 -158 Z", "#1C1614");
  ctx.strokeStyle = "rgba(42,32,26,0.8)"; ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (panic) { ctx.moveTo(104, -152); ctx.quadraticCurveTo(110, -146, 116, -152); }
  else { ctx.moveTo(104, -152); ctx.quadraticCurveTo(110, -149, 116, -153); }
  ctx.stroke();

  // eye
  if (blink && !panic) {
    ctx.strokeStyle = "#1C1614"; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(72, -182); ctx.lineTo(85, -184); ctx.stroke();
  } else {
    fill("M72 -184 L 84 -186 L 85 -181 L 73 -179 Z", "#D9A441");
    fill("M74 -183.5 L 84 -185 L 84.4 -182.6 L 74.4 -181.2 Z", "#14100E");
    if (panic) { ctx.strokeStyle = "#1C1614"; ctx.lineWidth = 1.4; ctx.stroke(P("M71 -186 L 86 -188")); }
  }

  // beard
  fill("M92 -153 L 100 -152 L 96 -128 L 90 -136 Z", coatHi);

  // near horn
  ctx.save(); ctx.translate(24, 8);
  fill("M52 -192 C 50 -224, 36 -252, 10 -268 C -12 -281, -42 -278, -56 -260 C -60 -255, -55 -251, -50 -255 C -36 -268, -12 -270, 4 -258 C 24 -244, 34 -220, 34 -192 Z", mixHex("#4A3526", "#38343E", night * 0.5));
  ctx.strokeStyle = mixHex("#8A6644", "#6A6278", night * 0.5); ctx.lineWidth = 2.6;
  ctx.stroke(P("M48 -200 C 46 -226, 34 -248, 12 -262 C -6 -272, -32 -272, -48 -260"));
  ctx.strokeStyle = rim; ctx.lineWidth = 1.6;
  ctx.stroke(P("M50 -206 C 48 -228, 38 -248, 18 -262"));
  ctx.strokeStyle = "rgba(20,12,6,0.4)"; ctx.lineWidth = 1.5;
  ctx.stroke(P("M40 -214 L 50 -213 M36 -230 L 46 -228 M28 -244 L 37 -240 M14 -256 L 20 -250 M-4 -266 L 0 -259 M-22 -270 L -20 -262"));
  ctx.restore();

  // ---------- astronaut visor (deep space) ----------
  if (space > 0) {
    ctx.save();
    ctx.globalAlpha = space;
    const hx = 80, hy = -176;
    const vg = ctx.createRadialGradient(hx - 18, hy - 22, 4, hx, hy, 62);
    vg.addColorStop(0, "rgba(235,248,255,0.40)");
    vg.addColorStop(0.65, "rgba(160,205,240,0.12)");
    vg.addColorStop(1, "rgba(120,170,230,0.30)");
    ctx.fillStyle = vg;
    ctx.beginPath(); ctx.ellipse(hx, hy, 62, 56, -0.1, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(235,246,255,0.75)"; ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.8)"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(hx, hy, 48, Math.PI * 1.1, Math.PI * 1.3); ctx.stroke();
    ctx.restore();
  }
  ctx.restore(); // head group
  ctx.restore();
}

// ===================== PARTICLES =====================
function puff(x, y, n, color, spread = 1) {
  for (let i = 0; i < n; i++) {
    state.parts.push({
      x: x + (Math.random() - 0.5) * 30, y: y - Math.random() * 6,
      vx: (Math.random() - 0.5) * 160 * spread - 40, vy: 30 + Math.random() * 90,
      r: 4 + Math.random() * 7, life: 0.6 + Math.random() * 0.5, t: 0, c: color, g: 60,
    });
  }
}
function pebbles(x, y, n) {
  for (let i = 0; i < n; i++) {
    state.parts.push({
      x, y: y - 4,
      vx: -60 - Math.random() * 180, vy: 60 + Math.random() * 120,
      r: 3 + Math.random() * 4, life: 0.9 + Math.random() * 0.5, t: 0, c: Math.random() > 0.5 ? "#8E6A50" : "#B9B2A6", g: 420, rock: true,
    });
  }
}
function snowyHere(t) { return t >= mcToT(60000); }

// ===================== EVENTS =====================
const WALLETS = ["7xKp…Q2", "3nPa…1c", "Bq9L…aa", "Hf2m…9d", "Qw8Z…k4", "Ld4T…x7", "9vRc…m1", "Mn6J…e8", "Pk3E…r5", "Zr7B…t3"];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

function pushFeed(side, wallet, sol, note) {
  state.feed.push({ side, wallet, sol, note });
  if (state.feed.length > 5) state.feed.shift();
  renderFeed();
}
function renderFeed() {
  el.feedList.innerHTML = "";
  state.feed.forEach((f) => {
    const row = document.createElement("div");
    row.className = "feed-row";
    const amt = f.sol != null ? (f.side === "buy" ? "+" : "−") + f.sol.toFixed(2) + " SOL" : (f.note || "");
    row.innerHTML = '<span class="feed-side ' + f.side + '">' + (f.side === "buy" ? "BUY" : "SELL") + '</span>' +
      '<span class="feed-wallet">' + f.wallet + '</span><span class="feed-amt ' + f.side + '">' + amt + "</span>";
    el.feedList.appendChild(row);
  });
}

function setTargetMc(mc, opts = {}) {
  state.targetMc = clamp(mc, MIN_MC, MAX_MC);
  if (opts.snap) state.mc = state.targetMc;
  if (!opts.keepInspect) state.inspecting = false;
  updateHud();
}

function goatScreen() {
  const p = goatPath(mcToT(state.mc));
  return { x: SX(p.x), y: SY(p.y), p };
}

function triggerBuy({ sol = 0.5, wallet = null, whale = false, feed = true } = {}) {
  wallet = wallet || pick(WALLETS);
  state.hop = { t: 0, dur: whale ? 1.5 : 0.62, amp: whale ? 120 : 70, hops: whale ? 3 : 1, landed: -1 };
  state.earWiggle = 1;
  const g = goatScreen();
  const label = sol != null ? "+" + sol.toFixed(2) + " SOL" : "+ BUY";
  state.pops.push({ dx: 120, dy: -215, text: label, t: 0, life: 1.7, color: whale ? "#C98A12" : "#1F9D62", big: whale });
  if (feed) pushFeed("buy", wallet, sol);
  sfx.hop();
  if (whale) setTimeout(() => sfx.bell(), 250);
}

function triggerSell({ sol = 0.4, wallet = null, dump = false, feed = true } = {}) {
  wallet = wallet || pick(WALLETS);
  const size = dump ? 1 : clamp((sol || 0.4) / 3, 0.25, 0.8);
  state.slip = { t: 0, dur: dump ? 2.2 : 1.1, dist: dump ? 150 : 40 + size * 70, dump };
  state.comic = { text: dump ? "WHOA!" : (Math.random() > 0.5 ? "WHOA!" : "BAA!"), t: 0, life: dump ? 2.0 : 1.3 };
  const g = goatScreen();
  const label = sol != null ? "−" + sol.toFixed(2) + " SOL" : "− SELL";
  state.pops.push({ dx: -125, dy: -150, text: label, t: 0, life: 1.7, color: "#D8403F", big: dump });
  pebbles(g.x, g.y, dump ? 14 : 6);
  puff(g.x - 20, g.y, dump ? 16 : 8, snowyHere(mcToT(state.mc)) ? "rgba(255,255,255,0.9)" : "rgba(214,180,138,0.9)", 1.2);
  if (dump) {
    // avalanche: snowballs and boulders roll down from uphill
    const snowy = snowyHere(mcToT(state.mc));
    for (let i = 0; i < 22; i++) {
      const ahead = 120 + i * 46 + Math.random() * 36;
      state.balls.push({
        d: ahead, r: (snowy ? 26 : 20) + Math.random() * 26, v: 300 + Math.random() * 160,
        rot: Math.random() * 6, snow: snowy ? Math.random() > 0.2 : Math.random() > 0.7, delay: i * 0.05,
      });
    }
    state.shake = 10;
    sfx.avalanche();
  } else {
    sfx.slip();
  }
  sfx.baa();
  if (feed) pushFeed("sell", wallet, sol);
}

// ===================== UPDATE =====================
function update(dt) {
  state.time += dt;
  // ease mc — steady visible uphill walk so you watch the goat climb ridge by ridge
  const k = 1 - Math.pow(0.18, dt);
  state.mc += (state.targetMc - state.mc) * Math.min(1, k);
  if (Math.abs(state.mc - state.targetMc) < 1) state.mc = state.targetMc;

  const gt = mcToT(state.mc);
  const camGoal = state.inspecting ? state.inspectT : gt;
  state.camT += (camGoal - state.camT) * Math.min(1, dt * 3.2);

  // hop
  if (state.hop) {
    const h = state.hop;
    h.t += dt;
    const per = h.dur / h.hops;
    const idx = Math.floor(h.t / per);
    const local = (h.t % per) / per;
    if (idx !== h.landed && local > 0.85 && idx < h.hops) {
      h.landed = idx;
    }
    if (h.t >= h.dur) {
      const g = goatScreen();
      puff(g.x, g.y, 8, snowyHere(gt) ? "rgba(255,255,255,0.9)" : "rgba(214,180,138,0.85)");
      sfx.land();
      state.hop = null;
    } else if (h._lastIdx !== idx) {
      if (h._lastIdx !== undefined) {
        const g = goatScreen();
        puff(g.x, g.y, 6, snowyHere(gt) ? "rgba(255,255,255,0.9)" : "rgba(214,180,138,0.85)");
        sfx.land();
      }
      h._lastIdx = idx;
    }
  }
  if (state.slip) {
    state.slip.t += dt;
    if (state.slip.t >= state.slip.dur) state.slip = null;
  }
  if (state.comic) {
    state.comic.t += dt;
    if (state.comic.t >= state.comic.life) state.comic = null;
  }
  state.earWiggle = Math.max(0, state.earWiggle - dt * 0.9);
  state.shake = Math.max(0, state.shake - dt * 14);

  // blink
  state.nextBlink -= dt;
  if (state.nextBlink <= 0) { state.blink = 0.14; state.nextBlink = 2 + Math.random() * 3; }
  state.blink = Math.max(0, state.blink - dt);

  for (const p of state.parts) {
    p.t += dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vy -= p.g * dt;
    if (p.rock && p.y < 0) { p.y = 0; p.vy *= -0.3; }
  }
  state.parts = state.parts.filter((p) => p.t < p.life);
  for (const p of state.pops) p.t += dt;
  state.pops = state.pops.filter((p) => p.t < p.life);

  // avalanche balls: d = distance ahead of goat along slope (positive = uphill)
  const gp = goatPath(gt);
  for (const b of state.balls) {
    if (b.delay > 0) { b.delay -= dt; continue; }
    b.d -= b.v * dt;
    b.v += 60 * dt;
    b.rot -= b.v * dt / b.r;
    if (b.d < 40 && !b.hit) {
      b.hit = true;
      state.shake = Math.max(state.shake, 6);
    }
  }
  state.balls = state.balls.filter((b) => b.d > -900);

  // zone change
  const zi = zoneIndexForMc(state.mc);
  if (state.lastZoneIdx !== -1 && zi !== state.lastZoneIdx && zi > state.lastZoneIdx) sfx.bell();
  state.lastZoneIdx = zi;
  updateHudLive();
}

// ===================== RENDER =====================
function spaceAmt() { return clamp((state.mc - 750000) / 120000, 0, 1); }
function hopOffset() {
  if (!state.hop) return { y: 0, k: 0 };
  const h = state.hop;
  const per = h.dur / h.hops;
  const local = clamp((h.t % per) / per, 0, 1);
  const k = Math.sin(local * Math.PI);
  return { y: k * h.amp, k };
}
function slipOffset() {
  if (!state.slip) return { d: 0, k: 0 };
  const s = state.slip;
  const k = clamp(s.t / s.dur, 0, 1);
  // slide back quickly then recover
  const env = k < 0.35 ? easeOut(k / 0.35) : 1 - easeInOut((k - 0.35) / 0.65);
  return { d: env * s.dist, k: env };
}

function render() {
  const camPath = goatPath(state.camT);
  cam.x = camPath.x;
  cam.y = camPath.y;
  const camU = uOfT(state.camT);
  camU_global = camU;

  ctx.save();
  if (state.shake > 0) ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);

  const sky = drawSky(camU);
  drawSkyClouds(camU);
  drawShootingStars(camU);
  drawMotes(camU);
  drawDistant(camU, sky);
  drawSummitMass();
  drawMountain();
  drawProps();
  drawSnowfall(camU);

  // avalanche: powder cloud wave + tumbling faceted snow/rock chunks
  const gt = mcToT(state.mc);
  const gp = goatPath(gt);
  const ang = (gp.air > 0 || gp.x >= SUMMIT_X - PLATEAU) ? 0 : trailSlope(Math.min(gp.u, 1));
  const activeBalls = state.balls.filter((b) => b.delay <= 0);
  if (activeBalls.length) {
    const lead = Math.min(...activeBalls.map((b) => b.d));
    const tail = Math.max(...activeBalls.map((b) => b.d));
    const snowy = activeBalls.some((b) => b.snow);
    // billowing powder wave rolling down the slope behind the leading edge
    ctx.save();
    const n = 26;
    for (let i = 0; i < n; i++) {
      const d = lead - 30 + (i / n) * (tail - lead + 260) + Math.sin(state.time * 3 + i) * 8;
      const bx = gp.x + d * Math.cos(ang);
      const by = gp.y + d * Math.sin(ang);
      const x = SX(bx), y = SY(by);
      const k = i / n;
      const r = 40 + Math.sin(k * Math.PI) * 70 + hash(i * 3.1) * 24;
      const lift = r * 0.55 + Math.sin(state.time * 4 + i * 1.3) * 6;
      const g = ctx.createRadialGradient(x, y - lift, r * 0.1, x, y - lift, r);
      const col = snowy ? "255,255,255" : "214,196,170";
      g.addColorStop(0, "rgba(" + col + "," + (0.85 * (1 - k * 0.45)) + ")");
      g.addColorStop(0.7, "rgba(" + col + "," + (0.5 * (1 - k * 0.45)) + ")");
      g.addColorStop(1, "rgba(" + col + ",0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y - lift, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  for (const b of activeBalls) {
    const bx = gp.x + b.d * Math.cos(ang);
    const by = gp.y + b.d * Math.sin(ang) + b.r * 0.55;
    const x = SX(bx), y = SY(by);
    const r = b.r * 0.8;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(b.rot);
    // faceted chunk: irregular polygon with lit and shadow faces
    const pts = [];
    const m = 6;
    for (let i = 0; i < m; i++) {
      const a = (i / m) * Math.PI * 2;
      const rr2 = r * (0.78 + hash(i * 2.7 + b.r) * 0.34);
      pts.push([Math.cos(a) * rr2, Math.sin(a) * rr2 * 0.86]);
    }
    ctx.beginPath(); pts.forEach((q, i) => (i === 0 ? ctx.moveTo(q[0], q[1]) : ctx.lineTo(q[0], q[1]))); ctx.closePath();
    ctx.fillStyle = b.snow ? "#EAF1F8" : "#6E6258";
    ctx.fill();
    ctx.save(); ctx.clip();
    // lit facet (upper right, toward the sun)
    ctx.fillStyle = b.snow ? "#FFFFFF" : "#9A8878";
    ctx.beginPath(); ctx.moveTo(-r * 1.2, -r * 1.2); ctx.lineTo(r * 1.2, -r * 1.2); ctx.lineTo(r * 1.2, -r * 0.1); ctx.lineTo(-r * 0.2, r * 0.15); ctx.closePath(); ctx.fill();
    // shadow facet (lower left)
    ctx.fillStyle = b.snow ? "rgba(150,176,208,0.55)" : "rgba(30,24,20,0.35)";
    ctx.beginPath(); ctx.moveTo(-r * 1.2, r * 1.2); ctx.lineTo(r * 1.2, r * 1.2); ctx.lineTo(r * 0.3, r * 0.1); ctx.lineTo(-r * 1.2, -r * 0.2); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  // goat
  const hop = hopOffset();
  const slip = slipOffset();
  const gx = SX(gp.x) - slip.d * Math.cos(ang);
  const gy = SY(gp.y) + 12 + slip.d * Math.sin(ang) - hop.y - (gp.air > 0 ? Math.sin(state.time * 1.6) * 8 : 0);
  // shadow
  if (gp.air <= 0) {
    ctx.fillStyle = "rgba(30,20,10,0.18)";
    ctx.beginPath();
    ctx.ellipse(gx, SY(gp.y) + slip.d * Math.sin(ang) + 4, 70 - hop.k * 18, 10, -ang, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.save();
  ctx.translate(gx, gy);
  ctx.rotate(-ang);
  const scale = W < 900 ? 0.8 : 1.18;
  ctx.scale(scale, scale);
  if (slip.k > 0) ctx.rotate(0.28 * slip.k); // lean back while sliding
  if (hop.k > 0) ctx.rotate(-0.08 * hop.k);
  if (gp.air > 0) ctx.rotate(-0.25 * Math.min(1, gp.air * 2));
  drawGoat({
    hop: hop.k, slip: slip.k, ear: state.earWiggle, blink: state.blink > 0,
    stride: Math.abs(state.mc - state.targetMc) > 10 ? 1 : 0, air: gp.air,
    space: spaceAmt(),
  });
  ctx.restore();

  drawForegroundRidge();
  drawForegroundClouds(camU);

  // particles (screen-space offsets from goat stored as screen coords at spawn... we stored screen)
  for (const p of state.parts) {
    const a = 1 - p.t / p.life;
    ctx.globalAlpha = a;
    ctx.fillStyle = p.c;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (p.rock ? 1 : 1 + p.t), 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // trade popups
  for (const p of state.pops) {
    const k = p.t / p.life;
    const a = k < 0.1 ? k / 0.1 : clamp(1 - (k - 0.7) / 0.3, 0, 1);
    ctx.font = "700 " + (p.big ? 20 : 17) + "px 'JetBrains Mono', monospace";
    const pw = ctx.measureText(p.text).width + 26;
    const gpNow = goatScreen();
    const mmLeft = W > 860 ? W - 18 - 124 - 12 : W - 10;
    const x = clamp(gpNow.x + p.dx, pw / 2 + 12, mmLeft - pw / 2);
    const y = Math.max(92, gpNow.y + p.dy - easeOut(k) * 46);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = "700 " + (p.big ? 20 : 17) + "px 'JetBrains Mono', monospace";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const w = ctx.measureText(p.text).width + 26;
    ctx.fillStyle = p.color;
    rr(ctx, x - w / 2, y - 17, w, 34, 17); ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.fillText(p.text, x, y + 1);
    ctx.restore();
  }
  ctx.restore();

  // night UI switch based on sky brightness at top
  const lum = rgbLum(sky.top);
  el.stage.classList.toggle("night", lum < 0.42);

  renderMinimap();
}

// ===================== MINIMAP =====================
function buildMinimapMarks() {
  el.mmMarks.innerHTML = "";
  ZONES.forEach((z) => {
    const t = mcToT(z.mc);
    const m = document.createElement("div");
    m.className = "mm-mark";
    m.dataset.mc = String(z.mc);
    m.style.bottom = (t * 100) + "%";
    m.innerHTML = "<i></i><div><span>" + z.name + "</span><b>" + formatMc(z.mc) + "</b></div>";
    el.mmMarks.appendChild(m);
  });
}
function renderMinimap() {
  const railH = el.mmRail.clientHeight || 1;
  const frac = mcToT(state.mc);
  el.mmCursor.style.bottom = (frac * 100) + "%";
  // viewport: portion of the t range visible. Approximate by world span.
  const span = (H / (RUN * 0.9));
  const top = clamp(state.camT + span * 0.45, 0, 1.02);
  const bot = clamp(state.camT - span * 0.55, 0, 1);
  el.mmView.style.top = (1 - top) * railH + "px";
  el.mmView.style.height = Math.max(16, (top - bot) * railH) + "px";
  el.mmTop.hidden = !state.inspecting;
  for (const m of el.mmMarks.children) m.classList.toggle("reached", state.mc >= Number(m.dataset.mc));
}
let mmDrag = false;
function mmInspectAt(clientY) {
  const r = el.mmRail.getBoundingClientRect();
  const frac = clamp(1 - (clientY - r.top) / r.height, 0, 1);
  state.inspecting = true;
  state.inspectT = frac;
}
el.mmRail.addEventListener("pointerdown", (e) => { mmDrag = true; el.mmRail.setPointerCapture(e.pointerId); mmInspectAt(e.clientY); });
el.mmRail.addEventListener("pointermove", (e) => { if (mmDrag) mmInspectAt(e.clientY); });
el.mmRail.addEventListener("pointerup", () => { mmDrag = false; });
el.mmRail.addEventListener("pointercancel", () => { mmDrag = false; });
el.mmTop.addEventListener("click", () => { state.inspecting = false; });
el.cv.addEventListener("wheel", (e) => {
  e.preventDefault();
  const cur = state.inspecting ? state.inspectT : mcToT(state.mc);
  const next = clamp(cur + e.deltaY * 0.0006, 0, 1);
  state.inspecting = true;
  state.inspectT = next;
}, { passive: false });

// ===================== HUD =====================
function isLive() { return Boolean(TOKEN_CONFIG.liveMode && TOKEN_CONFIG.ca); }
function updateHud() {
  const mc = state.targetMc;
  const zi = zoneIndexForMc(mc);
  const zone = ZONES[zi];
  const mode = state.simOverride ? "SIM" : isLive() ? "LIVE" : "DEMO";
  el.dockTag.textContent = mode;
  el.dockTag.className = "dock-tag" + (mode === "LIVE" ? " live" : mode === "SIM" ? " sim" : "");
  el.dockMc.textContent = formatMc(mc);
  el.dockAlt.textContent = altitudeForMc(mc);
  el.altAlt.textContent = altitudeForMc(mc);
  el.dockZone.textContent = zone.name;
  el.altZone.textContent = zone.name;
  el.zoneDot.style.background = zone.color;
  el.altDot.style.background = zone.color;
  el.simVal.textContent = formatMc(mc);
  el.simZone.textContent = zone.name;
  el.simAlt.textContent = altitudeForMc(mc);
  const next = ZONES[zi + 1];
  el.simNext.textContent = next ? formatMc(next.mc) : "Top";
  el.range.value = String(Math.round(mcToT(mc) * 1000));
  for (const b of el.presets.children) b.classList.toggle("active", Math.abs(Number(b.dataset.mc) - mc) / mc < 0.02);
  el.backLive.hidden = !state.simOverride;
  el.backLiveLabel.textContent = isLive() ? "Back to live" : "Back to demo";
  el.introMode.textContent = isLive() ? "Live, market cap moves the goat" : "Demo preview, live feed ready";
  el.introDot.classList.toggle("is-live", isLive());
  el.feedTitle.textContent = isLive() ? "Live trades" : "Demo trades";
  el.feedDot.classList.toggle("is-live", isLive());
}
let hudTick = 0;
function updateHudLive() {
  hudTick++;
  if (hudTick % 3) return;
  if (Math.abs(state.mc - state.targetMc) > 1) el.dockMc.textContent = formatMc(state.mc);
}

// ===================== UI WIRING =====================
function applyConfig() {
  el.brand.textContent = TOKEN_CONFIG.name;
  el.ticker.textContent = TOKEN_CONFIG.ticker;
  el.simTicker.textContent = TOKEN_CONFIG.ticker;
  document.title = TOKEN_CONFIG.name + " (" + TOKEN_CONFIG.ticker + "): Every buy hops the goat uphill";
  const ca = String(TOKEN_CONFIG.ca || "").trim();
  el.caText.textContent = ca ? (ca.length > 10 ? ca.slice(0, 4) + "…" + ca.slice(-4) : ca) : "pending";
  if (TOKEN_CONFIG.xHandle) el.xHandle.textContent = TOKEN_CONFIG.xHandle;
  el.xLink.href = TOKEN_CONFIG.xUrl || (TOKEN_CONFIG.xHandle ? "https://x.com/" + TOKEN_CONFIG.xHandle.replace(/^@/, "") : "https://x.com");
}
let toastTimer = null;
el.caPill.addEventListener("click", async () => {
  const ca = String(TOKEN_CONFIG.ca || "").trim();
  if (!ca) { showToast("CA drops at launch"); return; }
  try { await navigator.clipboard.writeText(ca); showToast("CA copied"); } catch (_) { showToast(ca); }
});
function showToast(t) {
  el.toast.textContent = t; el.toast.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.toast.hidden = true; }, 1600);
}

function openSim() {
  state.simOpen = true;
  el.sheet.classList.add("open"); el.sheet.setAttribute("aria-hidden", "false");
  el.stage.classList.add("sim-open");
  el.btnSim.setAttribute("aria-expanded", "true");
}
function closeSim() {
  state.simOpen = false;
  el.sheet.classList.remove("open"); el.sheet.setAttribute("aria-hidden", "true");
  el.stage.classList.remove("sim-open");
  el.btnSim.setAttribute("aria-expanded", "false");
}
el.btnSim.addEventListener("click", () => { state.simOpen ? closeSim() : openSim(); });
el.closeSim.addEventListener("click", closeSim);
window.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSim(); });

function markSim() { state.simOverride = true; }

el.range.addEventListener("input", () => {
  markSim();
  setTargetMc(tToMc(Number(el.range.value) / 1000));
});
el.presets.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-mc]");
  if (!b) return;
  markSim();
  const mc = Number(b.dataset.mc);
  const up = mc > state.targetMc;
  setTargetMc(mc);
  if (up) triggerBuy({ sol: 1.2, feed: false });
  else if (mc < state.mc) triggerSell({ sol: 0.8, feed: false });
});

$("act-buy").addEventListener("click", () => {
  markSim();
  setTargetMc(state.targetMc * 1.12 + 600);
  triggerBuy({ sol: 0.5 });
});
$("act-whale").addEventListener("click", () => {
  markSim();
  setTargetMc(state.targetMc * 1.45 + 4000);
  triggerBuy({ sol: 5, whale: true });
});
$("act-sell").addEventListener("click", () => {
  markSim();
  setTargetMc(state.targetMc * 0.93);
  triggerSell({ sol: 0.6 });
});
$("act-dump").addEventListener("click", () => {
  markSim();
  setTargetMc(state.targetMc * 0.68);
  triggerSell({ sol: 8.4, dump: true });
});
el.backLive.addEventListener("click", () => {
  state.simOverride = false;
  setTargetMc(isLive() && lastLiveMc ? lastLiveMc : TOKEN_CONFIG.demoStartMc);
});

window.addEventListener("pointerdown", unlockAudio, { once: false });
window.addEventListener("keydown", unlockAudio, { once: false });
el.btnSound.addEventListener("click", (e) => {
  e.stopPropagation();
  ensureAudio();
  if (sound.ctx && sound.ctx.state === "suspended") sound.ctx.resume().catch(() => {});
  if (sound.unlockedAt && performance.now() - sound.unlockedAt < 500) sound.enabled = true;
  else sound.enabled = !sound.enabled;
  sound.unlocked = true;
  syncSoundIcon();
});

// ===================== LIVE SOLANA FEED =====================
const liveFeed = { solUsd: 0, ws: null, retryMs: 1500, seen: new Set(), wsTradesSincePoll: 0 };
let lastLiveMc = null;
let lastPolledMC = null;

async function refreshSolPrice() {
  try {
    const r = await fetch("https://lite-api.jup.ag/price/v3?ids=" + SOL_MINT);
    if (!r.ok) return;
    const d = await r.json();
    const p = Number(d?.[SOL_MINT]?.usdPrice ?? d?.data?.[SOL_MINT]?.usdPrice);
    if (Number.isFinite(p) && p > 0) liveFeed.solUsd = p;
  } catch (_) {}
}
function shortWallet(w) { const s = String(w || ""); return s.length > 8 ? s.slice(0, 4) + "…" + s.slice(-2) : s; }

function applyLiveMc(mcUsd, source) {
  if (!Number.isFinite(mcUsd) || mcUsd <= 0) return;
  lastLiveMc = mcUsd;
  if (state.simOverride) return;
  const prev = state.targetMc;
  setTargetMc(mcUsd);
  if (source === "poll") {
    const delta = mcUsd - prev;
    if (liveFeed.wsTradesSincePoll > 0) { liveFeed.wsTradesSincePoll = 0; return; }
    if (delta > Math.max(40, prev * 0.004)) triggerBuy({ sol: null, wallet: "live", feed: false });
    else if (delta < -Math.max(60, prev * 0.01)) triggerSell({ sol: null, wallet: "live", feed: false });
  }
}

function onLiveTrade(msg) {
  if (!msg || typeof msg !== "object") return;
  const mint = String(TOKEN_CONFIG.ca || "").trim();
  if (msg.mint && String(msg.mint) !== mint) return;
  const sig = msg.signature ? String(msg.signature) : null;
  if (sig) {
    if (liveFeed.seen.has(sig)) return;
    liveFeed.seen.add(sig);
    if (liveFeed.seen.size > 400) liveFeed.seen.delete(liveFeed.seen.values().next().value);
  }
  const mcUsdDirect = Number(msg.marketCapUsd ?? msg.usdMarketCap);
  const mcSol = Number(msg.marketCapSol);
  if (Number.isFinite(mcUsdDirect) && mcUsdDirect > 0) applyLiveMc(mcUsdDirect, "ws");
  else if (Number.isFinite(mcSol) && mcSol > 0 && liveFeed.solUsd > 0) applyLiveMc(mcSol * liveFeed.solUsd, "ws");
  else if (Number.isFinite(mcSol) && mcSol > 0) refreshSolPrice().then(() => { if (liveFeed.solUsd > 0) applyLiveMc(mcSol * liveFeed.solUsd, "ws"); });
  const tx = String(msg.txType || "").toLowerCase();
  const sol = Number(msg.solAmount);
  const wallet = msg.traderPublicKey ? shortWallet(msg.traderPublicKey) : "anon";
  if (tx === "buy" || tx === "sell" || tx === "create") {
    liveFeed.wsTradesSincePoll += 1;
    const side = tx === "sell" ? "sell" : "buy";
    if (state.simOverride) { pushFeed(side, wallet, Number.isFinite(sol) ? sol : null); return; }
    if (side === "buy") triggerBuy({ sol: Number.isFinite(sol) ? sol : 0.5, wallet, whale: sol >= 3 });
    else triggerSell({ sol: Number.isFinite(sol) ? sol : 0.4, wallet, dump: sol >= 3 });
  }
}

function connectTradeSocket() {
  if (!isLive() || typeof WebSocket === "undefined") return;
  let ws;
  try { ws = new WebSocket("wss://pumpportal.fun/api/data"); } catch (_) { setTimeout(connectTradeSocket, liveFeed.retryMs); return; }
  liveFeed.ws = ws;
  ws.addEventListener("open", () => {
    liveFeed.retryMs = 1500;
    try { ws.send(JSON.stringify({ method: "subscribeTokenTrade", keys: [String(TOKEN_CONFIG.ca).trim()] })); } catch (_) {}
  });
  ws.addEventListener("message", (ev) => {
    let msg; try { msg = JSON.parse(typeof ev.data === "string" ? ev.data : ""); } catch (_) { return; }
    if (Array.isArray(msg)) msg.forEach(onLiveTrade); else onLiveTrade(msg);
  });
  const retry = () => {
    if (liveFeed.ws !== ws) return;
    liveFeed.ws = null;
    const wait = liveFeed.retryMs;
    liveFeed.retryMs = Math.min(15000, liveFeed.retryMs * 1.6);
    setTimeout(connectTradeSocket, wait);
  };
  ws.addEventListener("close", retry);
  ws.addEventListener("error", () => { try { ws.close(); } catch (_) {} });
}

async function pollLiveMc() {
  if (!isLive()) return;
  const ca = encodeURIComponent(String(TOKEN_CONFIG.ca).trim());
  let fetched = null;
  try {
    const r = await fetch("https://lite-api.jup.ag/price/v3?ids=" + ca);
    if (r.ok) {
      const d = await r.json();
      const price = Number(d?.[TOKEN_CONFIG.ca]?.usdPrice ?? d?.data?.[TOKEN_CONFIG.ca]?.usdPrice);
      if (Number.isFinite(price) && price > 0) fetched = price * (TOKEN_CONFIG.supply || 1e9);
    }
  } catch (_) {}
  if (!fetched) {
    try {
      const r = await fetch("https://api.dexscreener.com/latest/dex/tokens/" + ca);
      if (r.ok) {
        const d = await r.json();
        const pairs = Array.isArray(d?.pairs) ? d.pairs.slice().sort((a, b) => (b?.liquidity?.usd || 0) - (a?.liquidity?.usd || 0)) : [];
        const val = Number(pairs[0]?.marketCap || pairs[0]?.fdv);
        if (Number.isFinite(val) && val > 0) fetched = val;
      }
    } catch (_) {}
  }
  if (fetched) { lastPolledMC = fetched; applyLiveMc(fetched, "poll"); }
}

let geckoPool = TOKEN_CONFIG.pool || "";
let geckoBootstrapped = false;

async function ensureGeckoPool() {
  if (geckoPool) return geckoPool;
  try {
    const ca = encodeURIComponent(String(TOKEN_CONFIG.ca).trim());
    const r = await fetch("https://api.geckoterminal.com/api/v2/networks/solana/tokens/" + ca + "/pools");
    if (!r.ok) return "";
    const d = await r.json();
    const id = d?.data?.[0]?.id || "";
    if (id.startsWith("solana_")) geckoPool = id.slice(7);
  } catch (_) {}
  return geckoPool;
}

async function pollGeckoTrades() {
  if (!isLive()) return;
  const pool = await ensureGeckoPool();
  if (!pool) return;
  try {
    const r = await fetch("https://api.geckoterminal.com/api/v2/networks/solana/pools/" + encodeURIComponent(pool) + "/trades");
    if (!r.ok) return;
    const d = await r.json();
    const list = Array.isArray(d?.data) ? d.data : [];
    if (!list.length) return;

    // Update live MC from the newest trade's token USD price
    const newest = list[0]?.attributes;
    if (newest) {
      const isBuy = newest.kind === "buy";
      const tokenUsd = Number(isBuy ? newest.price_to_in_usd : newest.price_from_in_usd);
      if (Number.isFinite(tokenUsd) && tokenUsd > 0) {
        applyLiveMc(tokenUsd * (TOKEN_CONFIG.supply || 1e9), "ws");
      }
    }

    if (!geckoBootstrapped) {
      geckoBootstrapped = true;
      // Mark all initial trades as seen and seed the latest 6 into the live tape
      list.forEach((t) => { if (t?.id) liveFeed.seen.add(t.id); });
      const recent = list.slice(0, 6).reverse();
      recent.forEach((t, idx) => {
        const a = t?.attributes;
        if (!a) return;
        const side = a.kind === "sell" ? "sell" : "buy";
        const sol = Number(side === "buy" ? a.from_token_amount : a.to_token_amount);
        const wallet = a.tx_from_address ? shortWallet(a.tx_from_address) : "anon";
        if (idx === recent.length - 1 && !state.simOverride) {
          if (side === "buy") triggerBuy({ sol: Number.isFinite(sol) ? sol : 0.3, wallet, whale: sol >= 3 });
          else triggerSell({ sol: Number.isFinite(sol) ? sol : 0.3, wallet, dump: sol >= 3 });
        } else {
          pushFeed(side, wallet, Number.isFinite(sol) ? sol : null);
        }
      });
      return;
    }

    const fresh = [];
    for (const t of list) {
      if (!t?.id || liveFeed.seen.has(t.id)) continue;
      liveFeed.seen.add(t.id);
      if (liveFeed.seen.size > 600) liveFeed.seen.delete(liveFeed.seen.values().next().value);
      fresh.push(t);
    }
    fresh.reverse().slice(-8).forEach((t, i) => {
      const a = t?.attributes;
      if (!a) return;
      const side = a.kind === "sell" ? "sell" : "buy";
      const sol = Number(side === "buy" ? a.from_token_amount : a.to_token_amount);
      const wallet = a.tx_from_address ? shortWallet(a.tx_from_address) : "anon";
      const tokenUsd = Number(side === "buy" ? a.price_to_in_usd : a.price_from_in_usd);
      setTimeout(() => {
        liveFeed.wsTradesSincePoll += 1;
        if (Number.isFinite(tokenUsd) && tokenUsd > 0) applyLiveMc(tokenUsd * (TOKEN_CONFIG.supply || 1e9), "ws");
        if (state.simOverride) { pushFeed(side, wallet, Number.isFinite(sol) ? sol : null); return; }
        if (side === "buy") triggerBuy({ sol: Number.isFinite(sol) ? sol : 0.3, wallet, whale: sol >= 3 });
        else triggerSell({ sol: Number.isFinite(sol) ? sol : 0.3, wallet, dump: sol >= 3 });
      }, i * 260);
    });
  } catch (_) {}
}

function startLiveFeed() {
  if (!isLive()) return;
  refreshSolPrice();
  setInterval(refreshSolPrice, 20000);
  pollGeckoTrades();
  setInterval(pollGeckoTrades, 3500);
  pollLiveMc();
  setInterval(pollLiveMc, TOKEN_CONFIG.pollIntervalMs || 2000);
}

// ===================== DEMO AMBIENT =====================
let demoTimer = 0;
function demoAmbient(dt) {
  if (isLive() || !TOKEN_CONFIG.demoAmbient || state.simOverride || state.simOpen) return;
  demoTimer += dt;
  if (demoTimer < 5.5) return;
  demoTimer = 0;
  const r = Math.random();
  if (r < 0.7) {
    const sol = 0.1 + Math.random() * 1.4;
    setTargetMc(clamp(state.targetMc * (1 + 0.015 + Math.random() * 0.03), MIN_MC, 4040));
    triggerBuy({ sol });
  } else {
    setTargetMc(clamp(state.targetMc * 0.975, MIN_MC, MAX_MC));
    triggerSell({ sol: 0.2 + Math.random() * 0.6 });
  }
}

// ===================== LOOP =====================
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  demoAmbient(dt);
  update(dt);
  render();
  requestAnimationFrame(frame);
}

// ===================== BOOT =====================
applyConfig();
buildMinimapMarks();
const params = new URLSearchParams(location.search);
if (params.get("mc")) { state.simOverride = true; setTargetMc(Number(params.get("mc")), { snap: true }); }
if (params.get("still") === "1") TOKEN_CONFIG.demoAmbient = false;
state.camT = mcToT(state.mc);
state.inspectT = state.camT;
if (!isLive()) {
  pushFeed("buy", "7xKp…Q2", 0.42);
  pushFeed("buy", "3nPa…1c", 1.10);
  pushFeed("sell", "Bq9L…aa", 0.18);
  pushFeed("buy", "Hf2m…9d", 0.75);
}
if (params.get("sim") === "1") openSim();
updateHud();
syncSoundIcon();
startLiveFeed();
requestAnimationFrame(frame);

window.__peak = {
  state, TOKEN_CONFIG,
  setMc: (mc) => { markSim(); setTargetMc(mc); },
  buy: (o) => triggerBuy(o || {}),
  sell: (o) => triggerSell(o || {}),
  dump: () => triggerSell({ sol: 8.4, dump: true }),
  zoneIndexForMc,
};
