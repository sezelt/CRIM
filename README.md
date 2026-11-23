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

In `electron.html`, enable **Track secondary electrons** for a single run, or open
`electron.html?module=thickness#thicknessModule` for the thickness sweep. The sweep
has its own **beam angle from the film normal**, default **35°** (0° is normal
incidence; supported range 0–80°). Thickness is measured normal to the film,
not along the beam. The front surface is the beam entry at z = 0; the back is
z = thickness. The laterally infinite, amorphous film has no azimuth dependence.

Set material, energy and histories per thickness in the sidebar. Set the thickness
range, linear/logarithmic sampling, beam angle and random seed in the module.
The sweep always enables SE tracking and uses a 50 eV primary cutoff. It reports
front and back SE yields separately from primary backscatter/transmission,
plus a collected signal `front_fraction × front + back_fraction × back`.
Collection fractions can be changed after the run. Error bars and table values
are one standard error estimated from complete incident-electron histories,
including front/back covariance for the collected signal. These describe Monte
Carlo sampling error, not uncertainty in the physical model. Stop retains finished
thicknesses and the current partially sampled thickness. CSV includes settings,
actual history counts, partial flags, uncertainties and an energy-balance check.

The SE model is an **effective, uncalibrated model** intended for exploratory
thickness-response calculations:

- Primary collisional losses generate weighted SE packets with expected count
  `loss / W`. The adjustable `W` (default 50 eV per generated SE) folds cascade
  multiplication into an effective generation rate. No explicit plasmon, core
  ionization or secondary-to-secondary cascade is modeled.
- Internal SE energies follow a gamma distribution (shape 2, scale 4 eV by
  default), conditioned on energy ≤50 eV. Birth positions are sampled along each
  primary segment; surface regions are stratified to resolve shallow generation.
  Packets carry fractional electron counts; drawn paths are representative
  packets, not individual physical electrons.
- Packets undergo isotropic elastic scattering (default mean free path 1 nm)
  and exponential inelastic absorption (default loss length 3 nm). This is a
  constant-energy transport/thermalization approximation, not tabulated
  energy-dependent low-energy cross sections.
- At either surface, the normal kinetic energy must exceed an adjustable
  effective barrier (default 4.5 eV); otherwise the packet reflects specularly.
  Escaped kinetic energy is reduced by the barrier. Deposition, radiation,
  primary exits and SE escape conserve the incident energy without counting
  the primary collisional loss twice. Residual primary energy at the cutoff is
  processed locally with the same effective generation rule.

All default SE parameters are illustrative and shared between surfaces and
materials. Calibrate them before quantitative use. Surface chemistry, charging,
detector fields, chamber-generated SE and detector energy/angular acceptance
are omitted. Constant collection fractions do not reproduce specific TLD or ICE
detectors. Nonmonotonic response can make a thickness estimate ambiguous.

Motivation: [Conlan et al., Direct measurement of TEM lamella thickness in FIB-SEM](https://doi.org/10.1111/jmi.12852).
That work establishes a detector-greyscale calibration against EELS thickness;
this simulator does not reproduce its calibration or convert nm to EELS t/λ.
For a more detailed microscopic generation treatment, see
[Luo and Joy, Monte Carlo Calculations of Secondary Electron Emission](https://digitalcommons.usu.edu/microscopy/vol2/iss4/8/).
The effective model implemented here is not an implementation of their full model.

Run the dependency-free transport and worker checks with:

```sh
node --test tests/electron.test.cjs
```
