import { onBeforeUnmount, shallowReactive, type ObjectDirective } from 'vue'

// Only mount PetIcon for visible families and the neighbouring rows.
export function useRosterIcons(rootMargin: string) {
  const visible = shallowReactive(new Set<string>())
  const observer =
    typeof IntersectionObserver === 'undefined'
      ? undefined
      : new IntersectionObserver(
          entries => {
            for (const { target, isIntersecting } of entries) {
              if (!target.isConnected) continue
              const family = (target as HTMLElement).dataset.family!
              if (isIntersecting) visible.add(family)
              else visible.delete(family)
            }
          },
          { rootMargin },
        )

  const vRosterIcon: ObjectDirective<HTMLElement> = {
    mounted(el) {
      observer?.observe(el)
    },
    beforeUnmount(el) {
      observer?.unobserve(el)
      visible.delete(el.dataset.family!)
    },
  }
  onBeforeUnmount(() => observer?.disconnect())

  return { vRosterIcon, showIcon: (family: string) => !observer || visible.has(family) }
}
