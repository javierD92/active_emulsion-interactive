/* Advanced view: chemical potential as a colour map and flux of psi, J = -M grad(mu), as arrows.
   frame.mu and frame.muAvg are L*L arrays; J is quoted in grid units with M_eff = M/3, the
   long-wavelength value of the 9-point Laplacian used in the update. */
function createFluxView(canvas, readout) {
  const ctx = canvas.getContext("2d");
  const low = document.createElement("canvas"), lctx = low.getContext("2d");
  return function draw(frame, averaged) {
    const { L, psi, mu, muAvg, avgTime } = frame, W = L + 2;
    if (!mu) return;
    const field = averaged ? muAvg : mu;
    const size = Math.min(900, Math.round(canvas.clientWidth * (window.devicePixelRatio || 1)));
    if (canvas.width !== size) canvas.width = canvas.height = size;

    const stats = f => {
      let m = 0, v = 0, g = 0;
      for (let k = 0; k < L * L; k++) m += f[k];
      m /= L * L;
      for (let j = 0; j < L; j++) for (let i = 0; i < L; i++) {
        const c = j * L + i, dx = f[j * L + (i + 1) % L] - f[c], dy = f[((j + 1) % L) * L + i] - f[c];
        v += (f[c] - m) ** 2; g += dx * dx + dy * dy;
      }
      return { mean: m, std: Math.sqrt(v / (L * L)), grad: Math.sqrt(g / (L * L)) };
    };
    const now = stats(mu), shown = averaged ? stats(muAvg) : now;
    /* colour and arrow scales come from the instantaneous field in both views */
    const range = 2.5 * now.std || 1;

    low.width = low.height = L;
    const img = lctx.createImageData(L, L), d = img.data;
    const inside = (i, j) => psi[(j + 1) * W + i + 1] > 0;
    for (let j = 0; j < L; j++) for (let i = 0; i < L; i++) {
      const t = Math.max(-1, Math.min(1, (field[j * L + i] - shown.mean) / range)), a = Math.abs(t);
      const end = t > 0 ? [178, 24, 43] : [33, 102, 172];
      const s = inside(i, j), edge = s !== inside((i + 1) % L, j) || s !== inside(i, (j + 1) % L);
      const q = 4 * (j * L + i);
      for (let n = 0; n < 3; n++) d[q + n] = edge ? 40 : 247 + (end[n] - 247) * a;
      d[q + 3] = 255;
    }
    lctx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(low, 0, 0, size, size);

    /* arrows: -grad(mu) averaged over square blocks */
    const nb = 22, b = L / nb, cell = size / nb;
    const block = f => {
      const out = [];
      for (let J = 0; J < nb; J++) for (let I = 0; I < nb; I++) {
        let gx = 0, gy = 0, n = 0;
        for (let j = Math.floor(J * b); j < Math.floor((J + 1) * b); j++)
          for (let i = Math.floor(I * b); i < Math.floor((I + 1) * b); i++) {
            gx -= (f[j * L + (i + 1) % L] - f[j * L + (i + L - 1) % L]) / 2;
            gy -= (f[((j + 1) % L) * L + i] - f[((j + L - 1) % L) * L + i]) / 2;
            n++;
          }
        out.push([(I + 0.5) * cell, (J + 0.5) * cell, gx / n, gy / n]);
      }
      return out;
    };
    const ref = Math.sqrt(block(mu).reduce((s, v) => s + v[2] ** 2 + v[3] ** 2, 0) / (nb * nb)) || 1;
    ctx.strokeStyle = ctx.fillStyle = "#111"; ctx.lineWidth = Math.max(1, size / 520);
    for (const [x, y, gx, gy] of block(field)) {
      const m = Math.hypot(gx, gy), len = Math.min(1.3, 0.6 * m / ref) * cell;
      if (len < 0.08 * cell) continue;
      const ux = gx / m, uy = gy / m, x1 = x + ux * len / 2, y1 = y + uy * len / 2, h = Math.min(0.3 * cell, 0.45 * len);
      ctx.beginPath(); ctx.moveTo(x - ux * len / 2, y - uy * len / 2); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x1, y1);
      ctx.lineTo(x1 - h * ux + 0.5 * h * uy, y1 - h * uy - 0.5 * h * ux);
      ctx.lineTo(x1 - h * ux - 0.5 * h * uy, y1 - h * uy + 0.5 * h * ux);
      ctx.closePath(); ctx.fill();
    }
    readout.now.textContent = (now.grad / 3).toExponential(2);
    readout.avg.textContent = avgTime > 0 ? (stats(muAvg).grad / 3).toExponential(2) : "–";
    readout.time.textContent = avgTime.toFixed(avgTime < 10 ? 2 : 1);
  };
}
