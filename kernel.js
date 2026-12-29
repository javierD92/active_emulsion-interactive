/* Port of active_particles-binary_mixtures/Code (Fortran, single precision) to JavaScript.
   Field: Cahn-Hilliard (Model B), 9-point stencil (1/6, 1/12, -1), explicit Euler.
   Particles: active Brownian, harmonic repulsion, coupling bump of radius Reff.
   Lengths are in grid cells; the particle diameter is 2*R0 = 3.4 cells. */
"use strict";
function createSim(opts) {
  const P = Object.assign({
    L: 128, M: 1, kappa: 1, tau: 0.35, u: 0.5, psimean: 0, phip: 0.2, Pe: 13,
    R0: 1.7, Reff: 1.7, epsilon: 10, sigma: 1, affinity: 1, temperature: 0.05,
    eta: 0.03362761932879757, dtReduced: 0.01, init: "quench", seed: 1
  }, opts || {});
  const L = P.L, W = L + 2, TWO_PI = 2 * Math.PI, diam = 2 * P.R0;
  const psiEq = Math.sqrt(P.tau / P.u);
  const gammaT = 6 * Math.PI * P.eta * P.R0;
  const gammaR = 8 * Math.PI * P.eta * P.R0 ** 3;
  const Dr = P.temperature / gammaR;
  const tBM = (P.kappa / P.tau) / (P.M * P.tau);

  /* arrays with one halo layer: index (i,j), i,j = 1..L */
  const psi = new Float32Array(W * W), mu = new Float32Array(W * W);
  const nMax = Math.ceil(0.6 * L * L / (Math.PI * P.R0 ** 2));
  const x = new Float32Array(nMax), y = new Float32Array(nMax), ang = new Float32Array(nMax);
  const fx = new Float32Array(nMax), fy = new Float32Array(nMax);
  const gx = new Float32Array(nMax), gy = new Float32Array(nMax);
  const next = new Int32Array(nMax);
  const nc = Math.max(3, Math.floor(L / diam)), head = new Int32Array(nc * nc);

  let s = P.seed >>> 0;
  function rand() {                         /* mulberry32 */
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  const sim = { P, L, W, psi, mu, x, y, ang, fx, fy, gx, gy, Np: 0, t: 0, steps: 0,
                dt: 0, v: 0, Dr, diam, psiEq, unstable: false };

  sim.setPe = function (Pe) {
    P.Pe = Pe;
    sim.v = Pe * Dr * diam;
    const tSw = sim.v > 0 ? diam / sim.v : 1e9;
    sim.dt = P.dtReduced * Math.min(tSw, tBM, 1 / Dr);
  };

  function halo(a) {
    for (let j = 1; j <= L; j++) { const r = j * W; a[r] = a[r + L]; a[r + L + 1] = a[r + 1]; }
    a.copyWithin(0, L * W, L * W + W);
    a.copyWithin((L + 1) * W, W, 2 * W);
  }

  function chemicalPotential() {
    const tau = P.tau, u = P.u, k = P.kappa, a = 1 / 6, b = 1 / 12;
    halo(psi);
    for (let j = 1; j <= L; j++) {
      let c = j * W + 1;
      for (let i = 1; i <= L; i++, c++) {
        const p = psi[c];
        const lap = a * (psi[c + 1] + psi[c - 1] + psi[c + W] + psi[c - W]) +
                    b * (psi[c + W + 1] + psi[c + W - 1] + psi[c - W + 1] + psi[c - W - 1]) - p;
        mu[c] = -tau * p + u * p * p * p - k * lap;
      }
    }
  }

  function coupling() {
    const N2 = Math.floor(P.Reff) + 1, R2 = P.Reff * P.Reff, iR2 = 1 / R2;
    const psi0 = P.affinity * psiEq, sig = P.sigma, n = sim.Np;
    for (let p = 0; p < n; p++) {
      const px = x[p], py = y[p], ix = Math.round(px), iy = Math.round(py);
      let sx = 0, sy = 0;
      for (let j = -N2; j <= N2; j++) {
        const gj = iy + j, dy = py - gj;
        if (dy * dy >= R2) continue;
        const row = (((gj - 1) % L + L) % L + 1) * W;
        for (let i = -N2; i <= N2; i++) {
          const gi = ix + i, dx = px - gi, r2 = dx * dx + dy * dy;
          if (r2 >= R2) continue;
          const c = row + (((gi - 1) % L + L) % L + 1);
          const q = 1 - r2 * iR2, bump = Math.exp(1 - 1 / q), d = psi[c] - psi0;
          mu[c] += 2 * sig * bump * d;
          const k1 = sig * (bump * 2 * iR2 / (q * q)) * d * d;
          sx += k1 * dx; sy += k1 * dy;
        }
      }
      fx[p] = sx; fy[p] = sy;
    }
  }

  function evolveField() {
    const h = sim.dt * P.M, a = 1 / 6, b = 1 / 12;
    halo(mu);
    for (let j = 1; j <= L; j++) {
      let c = j * W + 1;
      for (let i = 1; i <= L; i++, c++) {
        psi[c] += h * (a * (mu[c + 1] + mu[c - 1] + mu[c + W] + mu[c - W]) +
                       b * (mu[c + W + 1] + mu[c + W - 1] + mu[c - W + 1] + mu[c - W - 1]) - mu[c]);
      }
    }
  }

  function pair(i, j) {
    let dx = x[i] - x[j], dy = y[i] - y[j];
    if (dx > L / 2) dx -= L; else if (dx < -L / 2) dx += L;
    if (dy > L / 2) dy -= L; else if (dy < -L / 2) dy += L;
    const r2 = dx * dx + dy * dy;
    if (r2 >= diam * diam) return;
    const r = Math.sqrt(Math.max(r2, 1e-12)), f = P.epsilon * (diam - r) / r;
    gx[i] += f * dx; gy[i] += f * dy; gx[j] -= f * dx; gy[j] -= f * dy;
  }

  function repulsion() {
    const n = sim.Np;
    head.fill(-1); gx.fill(0); gy.fill(0);
    for (let i = 0; i < n; i++) {
      const c = Math.min(nc - 1, (x[i] * nc / L) | 0) + Math.min(nc - 1, (y[i] * nc / L) | 0) * nc;
      next[i] = head[c]; head[c] = i;
    }
    const off = [[1, 0], [-1, 1], [0, 1], [1, 1]];
    for (let jc = 0; jc < nc; jc++) for (let ic = 0; ic < nc; ic++) {
      const c = ic + jc * nc;
      for (let i = head[c]; i >= 0; i = next[i]) for (let j = next[i]; j >= 0; j = next[j]) pair(i, j);
      for (let k = 0; k < 4; k++) {
        const o = (ic + off[k][0] + nc) % nc + ((jc + off[k][1]) % nc) * nc;
        for (let i = head[c]; i >= 0; i = next[i]) for (let j = head[o]; j >= 0; j = next[j]) pair(i, j);
      }
    }
  }

  function move() {
    const dt = sim.dt, v = sim.v, n = sim.Np, iz = dt / gammaT;
    const aPos = Math.sqrt(2 * P.temperature * dt / gammaT) * 3.4641;
    const aRot = Math.sqrt(2 * P.temperature * dt / gammaR) * 3.46;
    const max2 = diam * diam;
    for (let i = 0; i < n; i++) {
      const dx = (fx[i] + gx[i]) * iz + v * Math.cos(ang[i]) * dt;
      const dy = (fy[i] + gy[i]) * iz + v * Math.sin(ang[i]) * dt;
      if (!(dx * dx + dy * dy <= max2)) { sim.unstable = true; return; }
      let px = (x[i] + dx + aPos * (rand() - 0.5)) % L;
      let py = (y[i] + dy + aPos * (rand() - 0.5)) % L;
      if (px < 0) px += L; if (py < 0) py += L;
      x[i] = px; y[i] = py;
      let a = (ang[i] + aRot * (rand() - 0.5)) % TWO_PI;
      ang[i] = a < 0 ? a + TWO_PI : a;
    }
  }

  /* running sum of mu, for its time average (only while the advanced view is open) */
  function accumulate() {
    const s = sim.muSum;
    for (let j = 1; j <= L; j++) for (let i = 1, c = j * W + 1; i <= L; i++, c++) s[c] += mu[c];
    sim.muCount++;
  }
  sim.average = function (on) { sim.muSum = on ? new Float64Array(W * W) : null; sim.muCount = 0; };
  sim.muSnapshot = function () {
    const now = new Float32Array(L * L), avg = new Float32Array(L * L), n = Math.max(1, sim.muCount);
    for (let j = 0; j < L; j++) for (let i = 0; i < L; i++) {
      const c = (j + 1) * W + i + 1;
      now[j * L + i] = mu[c]; avg[j * L + i] = sim.muSum ? sim.muSum[c] / n : 0;
    }
    return { mu: now, muAvg: avg, avgTime: sim.muCount * sim.dt * Dr };
  };

  sim.step = function (count) {
    for (let k = 0; k < count && !sim.unstable; k++) {
      chemicalPotential();
      if (P.sigma > 0) coupling(); else { fx.fill(0); fy.fill(0); }
      if (sim.muSum) accumulate();
      evolveField();
      repulsion();
      move();
      sim.steps++; sim.t += sim.dt * Dr;          /* time in units of 1/Dr */
    }
  };

  /* particle number at area fraction phip; new particles go where there is room */
  sim.setPhi = function (phip, allowed) {
    P.phip = phip;
    const target = Math.min(nMax, Math.floor(phip * L * L / (Math.PI * P.R0 ** 2)));
    while (sim.Np > target) {                     /* remove at random */
      const k = (rand() * sim.Np) | 0, l = --sim.Np;
      x[k] = x[l]; y[k] = y[l]; ang[k] = ang[l];
    }
    while (sim.Np < target) {
      let tx, ty, tries = 0, ok = false;
      while (!ok && tries++ < 400) {
        tx = rand() * L; ty = rand() * L; ok = true;
        if (allowed && tries < 200 && !allowed(tx, ty)) { ok = false; continue; }
        for (let j = 0; j < sim.Np; j++) {
          let dx = tx - x[j], dy = ty - y[j];
          dx -= L * Math.round(dx / L); dy -= L * Math.round(dy / L);
          if (dx * dx + dy * dy < diam * diam * (tries < 200 ? 1 : 0.5)) { ok = false; break; }
        }
      }
      const k = sim.Np++;
      x[k] = tx; y[k] = ty; ang[k] = rand() * TWO_PI;
    }
  };

  /* uniform shift of psi: changes the conserved mean composition */
  sim.setPsiMean = function (m) {
    let sum = 0;
    for (let j = 1; j <= L; j++) for (let i = 1; i <= L; i++) sum += psi[j * W + i];
    const d = m - sum / (L * L);
    for (let j = 1; j <= L; j++) for (let i = 1; i <= L; i++) psi[j * W + i] += d;
    P.psimean = m;
  };

  /* R = 2 L^2 / (number of sign changes of psi - psimean between neighbours) */
  sim.domainSize = function () {
    const m = P.psimean; let n = 0;
    halo(psi);
    for (let j = 1; j <= L; j++) for (let i = 1; i <= L; i++) {
      const c = j * W + i, a = psi[c] - m;
      if (a * (psi[c + 1] - m) < 0) n++;
      if (a * (psi[c + W] - m) < 0) n++;
    }
    return n ? 2 * L * L / n : L;
  };

  /* start from a stored field and particle set (same grid size) */
  function load(state) {
    for (let j = 0; j < L; j++) for (let i = 0; i < L; i++) psi[(j + 1) * W + i + 1] = state.psi[j * L + i];
    sim.Np = state.particles.length / 3;
    for (let p = 0; p < sim.Np; p++) {
      x[p] = state.particles[3 * p]; y[p] = state.particles[3 * p + 1]; ang[p] = state.particles[3 * p + 2];
    }
  }

  sim.reset = function () {
    sim.t = 0; sim.steps = 0; sim.unstable = false; sim.Np = 0;
    if (P.init === "saved") { load(P.saved); return; }
    let allowed = null;
    for (let j = 1; j <= L; j++) for (let i = 1; i <= L; i++) {
      const c = j * W + i;
      if (P.init === "flat") {
        /* A-rich slab on the left, width fixed by the mean composition */
        const frac = Math.min(0.95, Math.max(0.05, 0.5 * (1 + P.psimean / psiEq)));
        psi[c] = i <= frac * L ? psiEq : -psiEq;
      } else psi[c] = (rand() - 0.5) * 0.1 + P.psimean;
    }
    if (P.init === "flat") allowed = (tx, ty) => psi[(Math.floor(ty) + 1) * W + Math.floor(tx) + 1] > 0;
    sim.setPsiMean(P.psimean);
    sim.setPhi(P.phip, allowed);
  };

  sim.setPe(P.Pe);
  sim.reset();
  return sim;
}
if (typeof module !== "undefined") module.exports = createSim;
