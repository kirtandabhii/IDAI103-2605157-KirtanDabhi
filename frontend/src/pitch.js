// Draws the football pitch on a 2D canvas. Used for the 3D turf, the no-WebGL fallback and the poster.
export const W = 68, L = 105;

export function drawPitch(ctx, x0, y0, scale, { stripes = true, line = 'rgba(255,255,255,.82)', a = '#2f8a55', b = '#2a7f4d', width = 0.28 } = {}) {
  const X = x => x0 + x * scale, Y = y => y0 + (L - y) * scale; // y = 105 (the goal we attack) is at the top
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = stripes && i % 2 ? b : a;
    ctx.fillRect(X(0), Y(L - (i * L) / 14), W * scale, L * scale / 14 + 1);
  }
  ctx.strokeStyle = line; ctx.fillStyle = line; ctx.lineWidth = Math.max(1, scale * width);
  const box = (x, y, w, h) => ctx.strokeRect(X(x), Y(y + h), w * scale, h * scale);
  const arc = (x, y, r, from, to) => { ctx.beginPath(); ctx.arc(X(x), Y(y), r * scale, from, to); ctx.stroke(); };
  const dot = (x, y) => { ctx.beginPath(); ctx.arc(X(x), Y(y), scale * 0.35, 0, 7); ctx.fill(); };
  box(0, 0, W, L); box(0, L / 2, W, 0.001);
  arc(34, L / 2, 9.15, 0, 7); dot(34, L / 2);
  for (const top of [false, true]) {
    const at = (y, h) => top ? L - y - h : y;
    box(13.84, at(0, 16.5), 40.32, 16.5); box(24.84, at(0, 5.5), 18.32, 5.5); dot(34, top ? L - 11 : 11);
    const half = Math.acos(5.5 / 9.15);
    top ? arc(34, L - 11, 9.15, Math.PI / 2 - half, Math.PI / 2 + half) : arc(34, 11, 9.15, -Math.PI / 2 - half, -Math.PI / 2 + half);
  }
  return { X, Y };
}
