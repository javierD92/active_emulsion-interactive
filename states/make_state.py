"""Pack a final state of the Fortran code (field_psi_*.txt, particles_*.txt) into states/<name>.js.

usage: python3 states/make_state.py RUN_FOLDER STEP NAME
The field is stored as 16-bit integers (psi * 16384), particles as 32-bit floats (x, y, angle).
"""
import base64
import sys
from pathlib import Path
import numpy as np

run, step, name = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
field = np.loadtxt(run / f"field_psi_{step}.txt")
particles = np.loadtxt(run / f"particles_{step}.txt")
L = int(field[:, 0].max())
assert field.shape[0] == L * L and np.abs(field[:, 2]).max() < 1.99
assert np.array_equal(field[:L, 0], np.arange(1, L + 1))      # i runs fastest
psi = np.round(field[:, 2] * 16384).astype("<i2")
par = particles.astype("<f4")
b64 = lambda a: base64.b64encode(a.tobytes()).decode()
(Path(__file__).parent / f"{name}.js").write_text(
    f'const SAVED_STATE = {{ L: {L}, Np: {len(par)}, psi: "{b64(psi)}", particles: "{b64(par)}" }};\n')
print(name, "L", L, "Np", len(par))
