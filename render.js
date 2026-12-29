/* WebGL2 drawing of one simulation snapshot: smooth field and shaded particles.
   Grid point (i, j), i = 1..L, sits at the centre of screen cell i-1; j grows downwards. */
const PALETTES = {
  ocean: { name: "Ocean", a: [0.11, 0.47, 0.56], b: [0.035, 0.065, 0.16], edge: [0.45, 0.95, 0.87], body: [0.90, 0.95, 0.97], cap: [1.00, 0.55, 0.22], glow: 0.55, relief: 0.55, style: 0 },
  ember: { name: "Ember", a: [0.96, 0.83, 0.62], b: [0.19, 0.07, 0.17], edge: [1.00, 0.52, 0.30], body: [0.22, 0.30, 0.55], cap: [0.55, 0.93, 0.95], glow: 0.45, relief: 0.45, style: 0 },
  paper: { name: "White and gray", a: [1, 1, 1], b: [0.42, 0.42, 0.42], edge: [0.7, 0.7, 0.7], body: [0.17, 0.30, 0.62], cap: [0.80, 0.10, 0.10], glow: 0, relief: 0, style: 1 }
};

const FIELD_VS = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0, 1); }`;

const FIELD_FS = `#version 300 es
precision highp float;
uniform highp sampler2D field;
uniform float L, size, psiEq, glow, relief;
uniform vec3 colA, colB, colEdge;
out vec4 o;
float at(ivec2 p){ int n = int(L); return texelFetch(field, ivec2((p.x % n + n) % n, (p.y % n + n) % n), 0).r; }
/* periodic cubic B-spline interpolation */
float smoothField(vec2 g){
  ivec2 i = ivec2(floor(g)); vec2 f = fract(g);
  vec4 wx = vec4(pow(1.0-f.x,3.0), 3.0*f.x*f.x*f.x-6.0*f.x*f.x+4.0, -3.0*f.x*f.x*f.x+3.0*f.x*f.x+3.0*f.x+1.0, f.x*f.x*f.x)/6.0;
  vec4 wy = vec4(pow(1.0-f.y,3.0), 3.0*f.y*f.y*f.y-6.0*f.y*f.y+4.0, -3.0*f.y*f.y*f.y+3.0*f.y*f.y+3.0*f.y+1.0, f.y*f.y*f.y)/6.0;
  float s = 0.0;
  for (int b = 0; b < 4; b++) for (int a = 0; a < 4; a++) s += wx[a] * wy[b] * at(i + ivec2(a - 1, b - 1));
  return s;
}
void main(){
  vec2 g = vec2(gl_FragCoord.x, size - gl_FragCoord.y) / size * L - 0.5;
  float s = smoothField(g) / psiEq;
  float perCell = size / L;                                    /* screen pixels per grid cell */
  float dx = 2.0 * dFdx(s) * perCell, dy = -2.0 * dFdy(s) * perCell;
  float m = smoothstep(-0.45, 0.45, s);
  vec3 c = mix(colB, colA, m);
  c *= 1.0 + relief * 0.45 * clamp(dx + dy, -1.0, 1.0);      /* light from the upper left */
  c += colEdge * glow * exp(-s * s / 0.07);
  o = vec4(c, 1);
}`;

const PART_VS = `#version 300 es
in vec3 p;                       /* x, y, orientation */
uniform float L, radius; uniform vec2 shift;
out vec2 q; out vec2 dir;
void main(){
  vec2 k = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  q = k * 1.5;                   /* in particle radii */
  vec2 g = mod(p.xy - 0.5, L) + q * radius + shift * L;
  dir = vec2(cos(p.z), sin(p.z));
  gl_Position = vec4(g.x / L * 2.0 - 1.0, 1.0 - g.y / L * 2.0, 0, 1);
}`;

const PART_FS = `#version 300 es
precision highp float;
in vec2 q; in vec2 dir;
uniform vec3 body, cap; uniform int style; uniform float aa;
out vec4 o;
void main(){
  float r = length(q);
  if (style == 1) {              /* ring with an arrow */
    float ring = smoothstep(2.0 * aa, 0.0, abs(r - 0.88) - 0.07);
    float t = clamp(dot(q, dir), 0.0, 0.95);
    float arrow = smoothstep(aa, -aa, length(q - dir * t) - 0.13);
    vec3 c = mix(body, cap, arrow);
    o = vec4(c, max(ring, arrow));
    return;
  }
  float disc = smoothstep(1.0 + aa, 1.0 - aa, r);
  float shadow = 0.38 * smoothstep(1.5, 0.75, length(q - vec2(0.22, 0.28)));
  vec3 n = vec3(q, sqrt(max(0.0, 1.0 - r * r)));
  vec3 base = mix(body, cap, smoothstep(-0.12, 0.12, dot(q, dir) - 0.18));
  vec3 light = normalize(vec3(-0.5, -0.6, 0.62));
  float dif = max(dot(n, light), 0.0);
  float spec = pow(max(dot(reflect(-light, n), vec3(0, 0, 1)), 0.0), 24.0);
  vec3 c = base * (0.42 + 0.68 * dif) + 0.45 * spec;
  float alpha = disc + shadow * (1.0 - disc);
  o = vec4(c * disc / max(alpha, 1e-4), alpha);
}`;

function createRenderer(canvas) {
  const gl = canvas.getContext("webgl2", { antialias: false, preserveDrawingBuffer: true });
  if (!gl) return createRenderer2D(canvas);
  const compile = (vs, fs) => {
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(prog, s);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    const u = name => gl.getUniformLocation(prog, name);
    return { prog, u };
  };
  const F = compile(FIELD_VS, FIELD_FS), Q = compile(PART_VS, PART_FS);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const vao = gl.createVertexArray(), vbo = gl.createBuffer(), empty = gl.createVertexArray();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  const loc = gl.getAttribLocation(Q.prog, "p");
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(loc, 1);

  return function draw(frame, paletteName, showParticles) {
    const { L, psi, x, y, a, n, psiEq } = frame, W = L + 2, pal = PALETTES[paletteName];
    const size = Math.min(1200, Math.round(canvas.clientWidth * (window.devicePixelRatio || 1)));
    if (canvas.width !== size) canvas.width = canvas.height = size;
    const inner = new Float32Array(L * L);
    for (let j = 0; j < L; j++) inner.set(psi.subarray((j + 1) * W + 1, (j + 1) * W + 1 + L), j * L);
    gl.viewport(0, 0, size, size);
    gl.disable(gl.BLEND);
    gl.useProgram(F.prog); gl.bindVertexArray(empty);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, L, L, 0, gl.RED, gl.FLOAT, inner);
    gl.uniform1f(F.u("L"), L); gl.uniform1f(F.u("size"), size); gl.uniform1f(F.u("psiEq"), psiEq);
    gl.uniform1f(F.u("glow"), pal.glow); gl.uniform1f(F.u("relief"), pal.relief);
    gl.uniform3fv(F.u("colA"), pal.a); gl.uniform3fv(F.u("colB"), pal.b); gl.uniform3fv(F.u("colEdge"), pal.edge);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!showParticles || !n) return;
    const data = new Float32Array(3 * n);
    for (let p = 0; p < n; p++) { data[3 * p] = x[p]; data[3 * p + 1] = y[p]; data[3 * p + 2] = a[p]; }
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(Q.prog); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW);
    const radius = 1.7;
    gl.uniform1f(Q.u("L"), L); gl.uniform1f(Q.u("radius"), radius);
    gl.uniform3fv(Q.u("body"), pal.body); gl.uniform3fv(Q.u("cap"), pal.cap); gl.uniform1i(Q.u("style"), pal.style);
    gl.uniform1f(Q.u("aa"), L / (size * radius));
    for (let sx = -1; sx <= 1; sx++) for (let sy = -1; sy <= 1; sy++) {   /* periodic images */
      gl.uniform2f(Q.u("shift"), sx, sy);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    }
  };
}

/* Same picture drawn without the graphics card (Canvas 2D), for browsers without WebGL2.
   The field is computed at a few pixels per grid cell; particles are pre-drawn sprites. */
function createRenderer2D(canvas) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const low = document.createElement("canvas"), lctx = low.getContext("2d");
  const NA = 48;                                   /* sprite orientations */
  let img = null, sprites = [], spriteKey = "";

  function sprite(pal, r, ang) {                   /* r: particle radius in pixels */
    const S = Math.ceil(3 * r) + 2, c = document.createElement("canvas"); c.width = c.height = S;
    const g = c.getContext("2d"), d = g.createImageData(S, S), aa = 1 / r;
    const dx = Math.cos(ang), dy = Math.sin(ang), step = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    const lx = -0.5 / 1.0005, ly = -0.6 / 1.0005, lz = 0.62 / 1.0005;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const qx = (i + 0.5 - S / 2) / r, qy = (j + 0.5 - S / 2) / r, rr = Math.hypot(qx, qy), k = 4 * (j * S + i);
      let col, alpha;
      if (pal.style === 1) {                       /* ring with an arrow */
        const ring = step(2 * aa, 0, Math.abs(rr - 0.88) - 0.07), t = Math.max(0, Math.min(0.95, qx * dx + qy * dy));
        const arrow = step(aa, -aa, Math.hypot(qx - dx * t, qy - dy * t) - 0.13);
        col = pal.body.map((v, n) => v + (pal.cap[n] - v) * arrow); alpha = Math.max(ring, arrow);
      } else {
        const disc = step(1 + aa, 1 - aa, rr), shadow = 0.38 * step(1.5, 0.75, Math.hypot(qx - 0.22, qy - 0.28));
        const nz = Math.sqrt(Math.max(0, 1 - rr * rr)), dif = Math.max(0, qx * lx + qy * ly + nz * lz);
        const spec = Math.pow(Math.max(0, 2 * dif * nz - lz), 24), m = step(-0.12, 0.12, qx * dx + qy * dy - 0.18);
        alpha = disc + shadow * (1 - disc);
        const f = disc / Math.max(alpha, 1e-4);
        col = pal.body.map((v, n) => ((v + (pal.cap[n] - v) * m) * (0.42 + 0.68 * dif) + 0.45 * spec) * f);
      }
      d.data[k] = 255 * col[0]; d.data[k + 1] = 255 * col[1]; d.data[k + 2] = 255 * col[2]; d.data[k + 3] = 255 * alpha;
    }
    g.putImageData(d, 0, 0);
    return c;
  }

  return function draw(frame, paletteName, showParticles) {
    const { L, psi, x, y, a, n, psiEq } = frame, W = L + 2, pal = PALETTES[paletteName];
    const size = Math.min(1000, Math.round(canvas.clientWidth * (window.devicePixelRatio || 1)));
    if (canvas.width !== size) canvas.width = canvas.height = size;
    const m = L <= 96 ? 5 : L <= 128 ? 3 : L <= 256 ? 2 : 1, N = L * m;          /* field pixels per grid cell */
    if (!img || img.width !== N) { low.width = low.height = N; img = lctx.createImageData(N, N); }

    /* periodic cubic B-spline interpolation, one direction at a time */
    const w = [], off = [];
    for (let k = 0; k < m; k++) {
      const g = (k + 0.5) / m - 0.5, i0 = Math.floor(g), f = g - i0;
      off.push(i0 - 1);
      w.push([(1 - f) ** 3 / 6, (3 * f ** 3 - 6 * f * f + 4) / 6, (-3 * f ** 3 + 3 * f * f + 3 * f + 1) / 6, f ** 3 / 6]);
    }
    const tmp = new Float32Array(L * N), s = new Float32Array(N * N);
    for (let j = 0; j < L; j++) for (let i = 0; i < L; i++) for (let k = 0; k < m; k++) {
      let v = 0;
      for (let q = 0; q < 4; q++) v += w[k][q] * psi[(j + 1) * W + 1 + (i + off[k] + q + L) % L];
      tmp[j * N + i * m + k] = v / psiEq;
    }
    for (let j = 0; j < L; j++) for (let k = 0; k < m; k++) {
      const row = (j * m + k) * N, wk = w[k];
      const r0 = (j + off[k] + L) % L * N, r1 = (j + off[k] + 1 + L) % L * N,
            r2 = (j + off[k] + 2 + L) % L * N, r3 = (j + off[k] + 3 + L) % L * N;
      for (let i = 0; i < N; i++) s[row + i] = wk[0] * tmp[r0 + i] + wk[1] * tmp[r1 + i] + wk[2] * tmp[r2 + i] + wk[3] * tmp[r3 + i];
    }
    const d = img.data, A = pal.a, B = pal.b, E = pal.edge;
    for (let j = 0; j < N; j++) {
      const up = ((j + N - 1) % N) * N, dn = ((j + 1) % N) * N, row = j * N;
      for (let i = 0; i < N; i++) {
        const v = s[row + i];
        const grad = (s[row + (i + 1) % N] - s[row + (i + N - 1) % N] + s[dn + i] - s[up + i]) * m;
        const t = Math.max(0, Math.min(1, (v + 0.45) / 0.9)), mix = t * t * (3 - 2 * t);
        const light = 1 + pal.relief * 0.45 * Math.max(-1, Math.min(1, grad));
        const e = v * v < 0.5 ? pal.glow * Math.exp(-v * v / 0.07) : 0;
        const k = 4 * (row + i);
        d[k]     = 255 * ((B[0] + (A[0] - B[0]) * mix) * light + E[0] * e);
        d[k + 1] = 255 * ((B[1] + (A[1] - B[1]) * mix) * light + E[1] * e);
        d[k + 2] = 255 * ((B[2] + (A[2] - B[2]) * mix) * light + E[2] * e);
        d[k + 3] = 255;
      }
    }
    lctx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.drawImage(low, 0, 0, size, size);
    if (!showParticles || !n) return;

    const r = 1.7 * size / L, key = paletteName + ":" + r.toFixed(2);
    if (key !== spriteKey) { spriteKey = key; sprites = Array.from({ length: NA }, (_, k) => sprite(pal, r, k * 2 * Math.PI / NA)); }
    const half = sprites[0].width / 2, k = size / L;
    for (let p = 0; p < n; p++) {
      const im = sprites[Math.round(a[p] / (2 * Math.PI) * NA) % NA];
      const px = (((x[p] - 0.5) % L + L) % L) * k, py = (((y[p] - 0.5) % L + L) % L) * k;
      for (const ox of [0, px < half ? size : px > size - half ? -size : null]) for (const oy of [0, py < half ? size : py > size - half ? -size : null])
        if (ox !== null && oy !== null) ctx.drawImage(im, px + ox - half, py + oy - half);
    }
  };
}
