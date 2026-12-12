# AGENTS.md — astra-dsh-constellation

## Scope

The constellation registry: how a fleet of harness instances is described,
discovered and routed to, published as `@astra-lab-group/astra-dsh-constellation`.
It reads registry documents in their several formats, projects them into one
model, and answers which instance a request belongs to.

## Boundaries

- The S-expression reader is `@astra-lab-group/astra-dsh-util-sexp`, a published
  package; this repository does not carry a copy.
- Only registry formats and tier routing live here. The transport that carries a
  routed request is the protocol host's and the A2A package's business.

## Gates

`pnpm typecheck`, `pnpm build` and `pnpm test` are the gates CI runs, and the
documentation gates live in their own workflow. Two suites reach a live registry
and a live SCM; they skip when the environment does not offer one.
