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
