# Self-propelled particles in a demixing liquid

Interactive simulation in the browser of active Brownian particles in a phase-separating binary mixture.

Javier Díaz, Universitat de Barcelona.

Live page: https://javierd92.github.io/active_emulsion-interactive/

## Use

Open the live page, or download `index.html` and open it in a browser. It is a single file and needs no server and no network connection.

Pick a scenario, then move the sliders (activity, particle concentration, mixture composition) while the simulation runs.

## Model

Cahn-Hilliard dynamics for the composition field, coupled to active Brownian particles that prefer one of the two liquids. The model is that of J. Díaz and I. Pagonabarraga, Phys. Rev. Lett. 134, 098301 (2025), https://doi.org/10.1103/PhysRevLett.134.098301

This implementation uses a harmonic repulsion between particles and no thermal noise in the field, so its runs differ in detail from the published ones.

## Files

| File | Content |
|---|---|
| `index.html` | the built page |
| `template.html` | page layout, controls and chart |
| `kernel.js` | simulation (field and particles) |
| `render.js` | drawing, with WebGL2 and without it |
| `qr_code.png` | QR code of the live page, for slides |
| `flux.js` | advanced view: chemical potential and flux |
| `states/` | stored ordered-droplet state and the script that packs it |
| `build.py` | builds `index.html`: `python3 build.py` |
| `vendor/katex/` | equation typesetting library (MIT licence) |
| `gpu_test/field_test.html` | timing of the field update on the graphics card (WebGPU) |

## Licence

MIT, see `LICENSE`.
