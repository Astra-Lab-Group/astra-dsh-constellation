# astra-dsh-constellation — design and contract

Status: first version. Scope: the read-only constellation catalog as a host
service, its prompt-layer summary, and its failure semantics.

## Purpose

The team SSOT — the constellation roster and its member cards — served read-only
to consumers inside the harness. The service never resolves reference fields
(`host`, `model`, `channel`, `owner`), never invents records, and never probes
anything: resolution belongs to the layer that owns each namespace.

## What it provides

| Layer | Content | Mechanism |
|:--|:--|:--|
| prompt summary | the roster rendered as a system-prompt section | `systemPrompt.section` |
| service | lookups over the loaded catalog | a cordis service |
| dynamic discovery | **reserved, not implemented** | — |

## Catalog sources and refresh

- A local registry file (YAML: the roster and member cards) is loaded at mount.
- A remote registry URL may be configured with `cachePath`, `refreshIntervalMs`
  and `reloadOnChange`; the cache file is the fallback when the URL is down.
- The remote failure surfaces through the service's `ready()` — it is never
  silently treated as an empty roster.

## Soft injection

No consumer may require this service. Absence degrades each consumer to its
configured path (the prompt section disappears, lookups return "unknown"), and
nothing else breaks. The prompt layer is a summary; the authoritative records
are the cards, and a consumer that needs a field reads the record, not the
summary.

## Failure semantics

| Condition | Behaviour |
|:--|:--|
| missing or malformed local registry | the mount fails |
| remote URL unreachable | `ready()` reports it; the last cache keeps serving |
| empty roster | served as empty; distinguishable from an unreadable registry |
| record absent from the catalog | lookups say "unknown", never fabricate |

## Non-goals (v1)

Reference resolution, write paths, probing, dynamic discovery. The service is a
read-only projection of the registry, nothing more.
