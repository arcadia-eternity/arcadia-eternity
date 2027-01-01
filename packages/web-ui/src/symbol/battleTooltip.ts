import type { InjectionKey, Ref } from 'vue'

export const battleTooltipsDisabledKey: InjectionKey<Readonly<Ref<boolean>>> = Symbol('battleTooltipsDisabled')

export const battleTooltipPortalKey: InjectionKey<{
  toggleOnTap?: boolean
  container: Readonly<Ref<HTMLElement | null>>
  size?: Readonly<Ref<{ width: number; height: number }>>
  scale: Readonly<Ref<number>>
}> = Symbol('battleTooltipPortal')
