---
description: "The team SSOT as a read-only, soft-injected registry service for Astra Harness."
kind: "package-reference"
---

# astra-dsh-constellation

English | [中文](README.zh.md)

## Summary


The team SSOT as a read-only, soft-injected registry service for Astra Harness.

The plugin loads one registry file per team — S-expressions, or XML — and publishes it as the `constellation` service. Consumers (adapters, agent tools, panels) resolve it like any harness service and degrade gracefully when it is absent.

The contract lives in the harness repository: `docs/design/constellation-service.md`.

## Table of Contents

- Usage
- Development

## Usage

```yaml
- id: constellation
  name: astra-dsh-constellation
  inject: []
  config:
    # One fleet, one URL — the published SSOT (read-only, fleet CA):
    url: https://registry.example.test/fleet-constellation/registry
    # path: /path/to/registry.yaml                      # local checkout instead
    # tokenEnv: CONSTELLATION_TOKEN                     # only if the endpoint needs a bearer
    # exposeSnapshot: false                             # opt out of the layer-1 roster section
    reloadOnChange: true                                 # local files only
```

## Development

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm typecheck
pnpm build
pnpm test
```

CI runs the same chain inside the pinned Guix toolchain (`.guix/manifest.scm`, `.guix/channels.scm`).

## Dev Note

Developed in-tree: build and test with the repository's standard workflow (`pnpm run build`, `pnpm run test`); see the root README and AGENTS.md for the loop.

## Routing (tier)

The registry may carry an interaction tier on each agent (see ADR 0008):

| tier | meaning |
|:--|:--|
| `primary` | the one main user surface |
| `secondary` | has a UI, lower interaction frequency |
| `relay` | hand-offs only, never faces the user |

`route(kind, from?)` answers **who**, never how: an `rsi-request` goes to the primary, while `dispatch` and `handoff` go to the requester's `owner`. A roster that declares two primaries is rejected as a configuration error rather than served partially.

`accepts` lists the interaction kinds an agent is willing to receive; an agent declaring `rsi-improve` is one that can produce and verify an improvement.

## Model Experience

Indirectly, through the consumers that resolve the registry into tools, panels, and notices.

#### KV Cache effect

Resolution reaches the model only through those consumers' own output, which appends like any other tool result; the registry itself issues no request.

## Known Limitations and Deferred Work

- **Read-only and soft-injected** — an absent registry degrades consumers gracefully, but a stale one is served as-is until it reloads.
- **Reload is local-file only** — a URL registry is fetched at startup, so a changed fleet document waits for a restart.
