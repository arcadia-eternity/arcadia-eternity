export {
  defineSkinPackage,
  SkinPackageSchema,
  ResourceDefinitionSchema,
  ContentPresentationSchema,
  PresentationBindingSchema,
  BattleRendererSchema,
  type SpeciesPresentation,
  type ContentPresentation,
  type BattleRenderer,
  skinResourceIds,
  SkinDependenciesSchema,
  SkinReleaseSchema,
  type SkinRelease,
  type SkinPackage,
  type SkinDefinition,
  type SkinModel,
} from '@arcadia-eternity/schema'
export type {
  CodeEffectModule as EffectModule,
  CodeEffectModuleContext as EffectModuleContext,
  EffectSdk,
} from '@arcadia-eternity/battle/authoring'

export { effect, on } from '@arcadia-eternity/battle/effect-loading'
export type { EffectSource, EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
export type { MarkDurationClock } from '@arcadia-eternity/const'
export * from '@arcadia-eternity/battle/authoring'
