# CRIM: Claude's Range of Ions in Materials

Browser-based Monte Carlo simulators for ion and electron beams in solids. Each tool is a single self-contained HTML file: no installation, no server-side code, and all calculations run in the visitor's browser.

| Page | What it does |
|---|---|
| `index.html` | Landing page linking the tools |
| `crim.html` | Ion transport (He, Ne, Ar, Ga, Kr, Xe; 100 eV – 1 MeV): ranges, straggle, damage cascades, vacancies, sputtering, energy deposition, stopping powers, energy sweeps |
| `crim-sweep.html` | Line plots of Range, straggle, sputter yield, damage or stopping versus beam energy, with overlaid runs and PDF/CSV export |
| `electron.html` | Electron transport (100 eV – 1 MeV): trajectories, interaction volume, depth–dose, backscatter, lateral spread, optional secondary electron transport |
| `electron.html?module=thickness` | Lamella thickness sweep: front/back secondary yields, collected signal, uncertainty and CSV export |

## Running it

Open the GitHub Pages site for this repository, or download any HTML file and open it directly in a browser.

URL parameters set the starting values, for example:

```
crim.html?ion=Xe&material=si&energy=30&tilt=52
crim-sweep.html?ion=Ga&material=gaas&plot=Rp
```

## Physics (ion tools)

Binary-collision approximation in an amorphous target: ZBL universal potential with the magic-formula scattering angle, ZBL85 electronic stopping with Bragg additivity, TRIM-style free flight, displacement/replacement rules, and planar surface binding for sputtering. Ranges typically agree with SRIM within about 10%; sputter yields are typically within a factor of two of experiment. No channeling, damage build-up or electronic straggling.

## Credits

Developed by David A. Muller and Claude. 
ZBL85 electronic-stopping coefficients are taken from [pyRUMP](https://github.com/ikost/pyRUMP) (MIT License). See `THIRD_PARTY_NOTICES.md`.

## Secondary electrons and lamella thickness

Enable **Track secondary electrons** in `electron.html`, or use
`electron.html?module=thickness#thicknessModule` for a thickness sweep.
The module has its own beam angle, defaulting to **35° from the film normal**.
Beam energy, target and incident histories per thickness are inherited from the
sidebar. Sweeps always enable SE tracking and use a 10 eV primary cutoff.
Front/back yields count emitted generated electrons at ≤50 eV; faster generated
electrons are counted separately. Curves include history-level standard errors
and CSV exports with the complete material parameters and model identifiers.

Cu/Ag/Au use a finite-film adaptation of **Luo & Joy (1988), Eqs. 4–5 and 11–15**,
with branching, explicit fast-secondary transport, and quantum surface escape.
Silicon uses a **separately labeled dielectric extension**, with the loss function
and oscillator parameters from **Cushing et al. (2018), Eqs. 3–5**, supplemented
by published band-edge and core-binding data. Neither implementation is claimed
to reproduce an original author's full simulator or an experimental calibration.
Other target materials have primary-only transport until an SE model is supplied.

[Read the equations, parameter tables, sources, energy conventions, numerical
coupling and limitations](docs/secondary-electrons.md). In particular, the metal
cascade retains both outgoing electrons, fast generated electrons are tracked
explicitly, and source limits follow binary kinematics. Quantum surface
transmission applies at both interfaces. A documented energy-budget closure
couples resolved ionization to the existing primary stopping formula; the
primary elastic/stopping tables and material constants are unchanged. The
silicon pair/transport closures remain explicit extensions.

The seeded generator also now keeps its required 32-bit state; long runs no
longer lose random-state precision after roughly five million draws.

The quadrature selector controls numerical resolution, not a physical fit.
Compare resolutions and increase incident histories before interpreting small
thickness trends. Quantitative use still requires experimental validation and
detector calibration. Motivation:
[Conlan et al.](https://doi.org/10.1111/jmi.12852).

Run the dependency-free physics, transport and worker checks with:

```sh
node --test tests/electron.test.cjs
```

The [current SE-4 Cu/Ag/Au benchmark](benchmarks/luo-joy-1987/README.md)
uses the supplied 1987 Appendix I free/d reference and Appendix II cascade, with updated plots, raw data,
and separate source-equation/reference controls. The earlier
[SE-3 benchmark](benchmarks/luo-joy-table1/se3-report.md) is historical. The metal model
does not reproduce Table 1 and should not be treated as quantitatively validated.

The [Fermi-energy audit](benchmarks/luo-joy-fermi-audit/README.md) tests source
and cascade reference conversions independently, separates unresolved hole
excitation from prompt heat, and isolates the paper's source-window switch.

The [current Si-3.2 comparison with the EELS-calibrated Conlan experiment](benchmarks/si-loss-partition/README.md)
adds finite valence-band electron/hole sharing and separates unresolved electronic
excitation from prompt heat. Source, cascade and surface effects are tested
independently. The yield decreases but the thickness-response mismatch remains.
Primary transport and metal histories are preserved exactly. The earlier
[Si-3.1 report](benchmarks/si-conlan/fixed-report.md) is retained historically.

The [direct comparison with published Conlan Fig.3(a)/(b)](benchmarks/si-conlan-fig3/README.md)
maps TLD to front emission and ICE to front+back. The normalized front curve
follows TLD reasonably well; the summed curve misses the ICE peak and decline.

The [later Joy literature review](docs/joy-literature.md) lists useful follow-up
papers, their relevance to the SE model, and which PDFs remain unavailable.

The [one-component SE benchmark](benchmarks/luo-joy-se-controls/conclusions.md)
isolates source coupling, cascade partition and surface escape while preserving
the primary transport laws. It includes full energy curves, matched source-window
controls, and the limits of attributing the Table 1 discrepancies to each choice.

The [cascade continuation source trace](benchmarks/luo-joy-cascade/README.md)
establishes two-electron continuation and benchmarks internal-energy and
Pauli-allowed Fermi-gas kernels, with the primary transport unchanged.
The [1987 full-text follow-up](benchmarks/luo-joy-1987/README.md) resolves the
literal pair and normalization directly and records the remaining differences.

The [Si exit-surface audit](benchmarks/si-exit-audit/README.md) finds local
back-side SE production persists. Separate flight/surface-angle and launch-memory
controls do not recover Fig. 3b, including with identical primary trajectories.
These are diagnostic variants; production remains Si-3.2.

The [Si loss-to-SE conversion audit](benchmarks/si-conversion-audit/README.md)
traces persistent exit-side production to slower primaries generating more
source events per unit path. Separate DOS partitions, a three-particle cascade
kernel and optical-phonon controls do not recover Fig. 3b. All controls retain
identical primary histories; production remains Si-3.2.
