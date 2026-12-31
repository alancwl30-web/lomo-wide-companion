const profiles = [
  {
    mm: 35,
    min: 0.6,
    edge: 0,
    falloff: 0.08,
    ring: (d) => (d < 0.9 ? 0 : d <= 2 ? 1 : 2),
    focus: [0.6, 1.5, Infinity],
    scale: 1,
  },
  {
    mm: 21,
    min: 0.3,
    edge: 0.1,
    falloff: 0.32,
    ring: (d) => (d <= 0.4 ? 0 : 2),
    focus: [0.3, 0.75, Infinity],
    scale: 0.46,
  },
];
// Dioptric error is a visual cue. This does not compute a measured circle of confusion.
function optics(lens, d, ring, phone, aspect) {
  const p = profiles[lens],
    selected = p.ring(d);
  const error = Math.abs(1 / d - 1 / p.focus[ring]) * p.scale;
  // Match the film's diagonal after fitting the source to its aspect.
  // If 21 mm exceeds the source, preserve the relative framing of the pair.
  const film = 99 / 62;
  const fit = Math.hypot(film, 1) / Math.hypot(aspect, 1) * Math.min(1, aspect / film);
  const wideCrop = profiles[1].mm / phone * fit;
  return {
    selected,
    tooClose: d < p.min,
    blur: Math.min(7, Math.max(0, error - 0.26) * 6),
    peripheral: Math.min(4, (3 * p.scale) / d),
    zoom: Math.max(1, wideCrop) * (p.mm / profiles[1].mm),
    limited: wideCrop < 0.999,
  };
}
function assess(avg, center, rim, hi, lo, d) {
  const back = rim - center > 52 && center < 128;
  const bright = hi > 0.085 || avg > 191,
    dark = lo > 0.18 || avg < 76;
  const flash = (back || dark || center < 73) && d >= 0.9 && d <= 3;
  const ev =
    back && !flash && center < 94
      ? 1
      : bright && !back
        ? -1
        : dark && !flash && hi < 0.05
          ? 1
          : 0;
  return { back, bright, dark, flash, ev };
}
if (typeof module !== "undefined") module.exports = { optics, assess };

// Exposure time in MediaTrackSettings is expressed in 100 microsecond units.
// Only use inferred scene EV with matched iPhone 16 optics and usable metadata.
function cameraEV(settings, mm) {
  const {iso, exposureTime, exposureCompensation = 0} = settings;
  const aperture = mm === 13 ? 2.2 : mm === 26 ? 1.6 : null;
  if (!aperture || settings.facingMode === "user" || settings.exposureMode === "manual" ||
      !Number.isFinite(iso) || iso < 10 || iso > 51200 ||
      !Number.isFinite(exposureTime) || exposureTime < 1 || exposureTime > 10000 ||
      !Number.isFinite(exposureCompensation)) return null;
  const value = Math.log2(aperture ** 2 * 1000000 / (iso * exposureTime)) + exposureCompensation;
  return value >= -4 && value <= 20 ? value : null;
}
// Approximate program line, not a reverse-engineered meter. Film ISO = 800.
// Select f/22 only if the required f/8 exposure is faster than 1/250 s.
function filmExposure(sceneEV, program, compensation, bulbTime, flashOn, distance) {
  const target = program === 0 ? compensation : 0;
  const rate = 8 * 2 ** sceneEV;
  const aperture = program === 0 && 64 * 2 ** target / rate < 1/250 ? 22 : 8;
  const ideal = aperture ** 2 / rate;
  let time = program === 1 ? 1/30 : program === 2 ? bulbTime :
    Math.min(8, Math.max(1/250, ideal * 2 ** target));
  // Illustrative Auto flash balance: trade some ambient exposure for fill
  // only when a nearby subject can receive it. Not a measured program line.
  const available = (13 / (aperture * Math.max(0.1, distance))) ** 2;
  if (flashOn && program === 0 && time > 1/30) {
    const fraction = Math.min(0.75, available * 0.8 / 2 ** target);
    time -= (time - 1/30) * fraction;
  }
  const ambient = time / ideal;
  const close = Math.max(1, (0.85 / Math.max(0.1, distance)) ** 2);
  const demand = Math.max(0.32 * 2 ** target, 1.12 * 2 ** target - ambient);
  const fill = flashOn ? Math.min(available, demand * Math.min(4, close)) : 0;
  return { time, aperture, ambient, fill, stops: Math.log2(ambient) };
}
function shakeFrame(source, time, tripod, fill, aimX, aimY, width, height, dest = new Uint8ClampedArray(source.length)) {
  dest.set(source);
  if (tripod || time <= 1/30) return dest;
  const radius = Math.min(14, Math.ceil(Math.sqrt(time * 30)));
  const horizontal = new Float32Array(width);
  if (fill) for (let i=0; i<width; i++)
    horizontal[i] = Math.min(0.9, fill) * Math.exp(-8 * (i/width-aimX)**2);
  for (let j = 0; j < height; j++) {
    const vertical = fill ? Math.exp(-8 * (j/height-aimY)**2) : 0;
    for (let i = 0; i < width; i++) {
      const t = (j * width + i) * 4;
      const weight = horizontal[i] * vertical;
      const dx = Math.min(radius, i, width-1-i);
      const dy = Math.min(Math.round(dx/3), j, height-1-j);
      const step = 4 * (dx + width*dy);
      const half = 4 * (Math.round(dx/2) + width*Math.round(dy/2));
      for (let c = t; c < t+3; c++) {
        const blur = (source[c-step]+source[c-half]+source[c]+source[c+half]+source[c+step])/5;
        dest[c] = weight * source[c] + (1-weight) * blur;
      }
    }
  }
  return dest;
}
if (typeof module !== "undefined") Object.assign(module.exports, { cameraEV, filmExposure, shakeFrame });
