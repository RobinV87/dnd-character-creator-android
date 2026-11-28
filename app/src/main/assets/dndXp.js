// Standard D&D character experience thresholds. XP is cumulative: level N
// begins at its threshold and ends one point before level N+1 begins.
export const XP_THRESHOLDS = Object.freeze([0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000]);

export function xpTrack(level, xp) {
  const safeLevel = Math.max(1, Math.min(20, Math.floor(Number(level) || 1)));
  const total = Math.max(0, Math.floor(Number(xp) || 0));
  const start = XP_THRESHOLDS[safeLevel - 1], next = safeLevel < 20 ? XP_THRESHOLDS[safeLevel] : null;
  return { level: safeLevel, total, start, next, needed: next == null ? 0 : Math.max(0, next - total), ready: next != null && total >= next };
}
