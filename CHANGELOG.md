# Changelog

All notable changes to this package are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/), and versions follow
[Semantic Versioning](https://semver.org/).

## [0.1.0-alpha.1] — 2026-12-12

### Added

- The first standalone release: the constellation registry split out of the
  harness tree with its design notes and its format, tier and plugin suites.

  The package keeps the harness's compatibility line: it depends on the
  published `@astra-lab-group/astra-dsh-util-sexp@0.1.0-alpha.2`.

## [0.1.0-alpha.2] — 2026-12-15

### Fixed

- The live-registry suite no longer names a path on one machine or a private
  roster; it reads the registry `CONSTELLATION_REGISTRY` names and skips when
  that variable is unset. The duplicate live-format suite is gone — the format
  equivalence it asserted is covered by the offline suite.

## [0.1.0-alpha.3] — 2026-12-15

### Changed

- Published by the release workflow over OIDC, with provenance attestations.
