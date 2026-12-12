/** The SSOT loader: one registry file in — S-expressions, or XML — validated records out.
 *
 * Guile Scheme is the SSOT and the first choice. XML is the fallback door: a
 * consumer that cannot read S-expressions, or a contributor who does not write
 * them, can author a record in XML and the loader reads it. There is no third
 * format — a second reader for the same facts is how two sources appear.
 * Detection is by content, so a registry served from a URL needs no filename.
 *
 * "No agents" and "the registry could not be read" must not look the same:
 * a missing or malformed file raises `RegistryError` instead of yielding an
 * empty roster.
 */

import { readFileSync } from 'node:fs'
import type { AgentRecord } from './types.ts'
import { looksLikeScheme, parseRegistrySexp } from './registry-scm.ts'
import { looksLikeXml, parseRegistryXml } from './registry-xml.ts'
import { RegistryError } from './types.ts'
export { RegistryError }

export interface LoadedRegistry {
  readonly records: readonly AgentRecord[]
  readonly registryVersion: string | undefined
  readonly source: string
  /** The registry body exactly as it was read — the last-known-good cache
   * stores this verbatim. */
  readonly raw: string
}

/** Fetches a URL body; injected so tests never touch the network. */
export type UrlFetcher = (url: string, token: string | undefined) => Promise<string>

export interface LoadOptions {
  path?: string | undefined
  url?: string | undefined
  tokenEnv?: string | undefined
  env?: Record<string, string | undefined>
  fetchText?: UrlFetcher | undefined
}

/** Resolves the file body: a local path or a one-shot URL fetch. */
async function resolveBody(options: LoadOptions): Promise<{ body: string; source: string }> {
  if (options.path !== undefined && options.url !== undefined) {
    throw new RegistryError('constellation: path and url are mutually exclusive')
  }
  if (options.path !== undefined) {
    try {
      return { body: readFileSync(options.path, 'utf8'), source: options.path }
    } catch (error: unknown) {
      throw new RegistryError(`constellation: cannot read ${options.path}: ${(error as Error).message}`)
    }
  }
  if (options.url !== undefined) {
    if (options.fetchText === undefined) {
      throw new RegistryError('constellation: url mode requires a fetcher')
    }
    const token = options.tokenEnv !== undefined ? options.env?.[options.tokenEnv] : undefined
    const body = await options.fetchText(options.url, token)
    return { body, source: options.url }
  }
  throw new RegistryError('constellation: either path or url is required')
}

/** The minimal shape every registry must satisfy; the rest passes through. */
export function parseRegistry(body: string, source: string): Omit<LoadedRegistry, 'raw'> {
  // The shape decides the reader, not the file extension: a registry served
  // from a URL has no name to go by.
  if (looksLikeScheme(body)) return { ...parseRegistrySexp(body, source), source }
  if (looksLikeXml(body)) return { ...parseRegistryXml(body, source), source }
  // Neither reader claimed it. Name both formats so the error is actionable,
  // and never fall back to a permissive parser that would half-read a document.
  throw new RegistryError(
    `constellation: ${source} is neither S-expressions nor XML `
    + `(expected a leading '(' or '<'; got ${JSON.stringify(body.trimStart().slice(0, 40))})`,
  )
}

/** Load and validate the registry described by `options`. */
export async function loadRegistry(options: LoadOptions): Promise<LoadedRegistry> {
  const { body, source } = await resolveBody(options)
  return { ...parseRegistry(body, source), raw: body }
}

/** Synchronous variant: a local file, or a body already in hand (the
 * last-known-good cache). */
export function loadRegistrySync(
  options: { path?: string | undefined; text?: string | undefined; source?: string | undefined },
): LoadedRegistry {
  let body: string
  let source: string
  if (options.text !== undefined) {
    body = options.text
    source = options.source ?? '<text>'
  } else if (options.path !== undefined) {
    try {
      body = readFileSync(options.path, 'utf8')
    } catch (error: unknown) {
      throw new RegistryError(`constellation: cannot read ${options.path}: ${(error as Error).message}`)
    }
    source = options.path
  } else {
    throw new RegistryError('constellation: either path or text is required')
  }
  return { ...parseRegistry(body, source), raw: body }
}
