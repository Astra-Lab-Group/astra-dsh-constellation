/** Public surface: the plugin, the contract, and the structural types. */

export { apply, createReloader, inject, type HarnessContext } from './plugin.ts'
export {
  assertRegistryShape, ConstellationService, RegistryShapeError,
  type RouteKind,
} from './service.ts'
export { renderSnapshot } from './snapshot.ts'
export { loadRegistry, loadRegistrySync, parseRegistry, RegistryError } from './registry.ts'
export type {
  AgentRecord,
  ConstellationContract,
  ConstellationPluginOptions,
  SystemPromptSurface,
} from './types.ts'
