export function normalizeVideoPoints(values) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.filter(value => Number.isFinite(value) && value >= 0)
    .map(value => Math.round(value * 100) / 100))].sort((a, b) => a - b);
}

export function generateVideoPoints(duration) {
  if (!Number.isFinite(duration) || duration <= 0) return [];
  const interval = Math.max(10, Math.ceil(duration / 200));
  return Array.from({ length: Math.ceil(duration / interval) }, (_, index) => index * interval);
}

export function adjacentVideoPoint(points, current, direction) {
  return direction > 0
    ? points.find(point => point > current + 0.25)
    : points.findLast(point => point < current - 0.25);
}

export function videoTimeLabel(seconds) {
  const centiseconds = Math.round(seconds * 100);
  const whole = Math.floor(centiseconds / 100);
  const fraction = centiseconds % 100;
  const minutes = Math.floor(whole / 60);
  return `${minutes}:${String(whole % 60).padStart(2, '0')}${fraction ? ',' + String(fraction).padStart(2, '0') : ''}`;
}
