# Planetary textures — license and attribution

Surface maps for the Solar System, built by `apps/ingest` from published
imagery. **Not covered by the Apache-2.0 license on the source code.**

Most of these are **public domain**: NASA and USGS imagery is not subject to
copyright. The exceptions are marked `cc-by-4.0` in `manifest.json` and are
listed below; CC BY 4.0 requires attribution but imposes no share-alike, so
unlike the star catalog these do not make anything downstream of them
CC-licensed.

- Earth and Moon imagery: NASA Earth Observatory (Blue Marble Next Generation, Black Marble) and NASA Scientific Visualization Studio (LRO LROC color, LOLA topography). Public domain.

- Io, Europa, Ganymede and Callisto: NASA / JPL / USGS Astrogeology Science Center global mosaics, from Voyager and Galileo. Public domain.

- Pluto and Charon: New Horizons Team (NASA, Johns Hopkins University Applied Physics Laboratory, Southwest Research Institute, Lunar and Planetary Institute) — the LORRI and MVIC global mosaics (Schenk et al. 2018, https://doi.org/10.1016/j.icarus.2018.06.008 and https://doi.org/10.1016/j.icarus.2018.06.010), published by USGS Astrogeology Science Center. Public domain.

- Ceres and Vesta: NASA/JPL-Caltech/UCLA/MPS/DLR/IDA — the Dawn Framing Camera global mosaics (Preusker et al. 2016, http://www.hou.usra.edu/meetings/lpsc2016/pdf/1954.pdf; Roatsch et al. 2012, https://doi.org/10.1016/j.pss.2012.08.021), published by USGS Astrogeology Science Center. Public domain.

- Phobos: Mars Express HRSC Instrument Team, German Aerospace Center (DLR), Institute of Planetary Research — the Mars Express SRC global mosaic (Willner et al. 2008, https://doi.org/10.1051/0004-6361:200809787), published by USGS Astrogeology Science Center. Public domain.

- Bennu: NASA / Goddard / University of Arizona (OSIRIS-REx), via USGS Astrogeology — the OCAMS global color mosaic at 25 cm per pixel. Public domain.

- Mercury, Venus, Mars, Jupiter, Saturn, Uranus, Neptune and Saturn’s rings: Solar System Scope (https://www.solarsystemscope.com/textures/), licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Modified: resized and re-encoded.

Per-file provenance — source URL, license and output digest — is in
`manifest.json`. Rebuild with `pnpm textures:build`; see
`docs/guides/catalog.md`.
