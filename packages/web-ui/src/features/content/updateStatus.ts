import { inject, provide, reactive, type InjectionKey } from 'vue'

type SetStatus = (id: string, revision: string, label: string) => void
const statusKey: InjectionKey<SetStatus> = Symbol('environment-update-status')

/** Each mounted workspace owns its own results. Discard results when a new revision is loaded. */
export function provideUpdateStatus() {
  const results = reactive(new Map<string, { revision: string; label: string }>())
  const key = (id: string) => id.replace(/^workshop:/, '')
  provide(statusKey, (id, revision, label) => {
    if (label) results.set(key(id), { revision, label })
    else results.delete(key(id))
  })
  return (id: string, revision?: string) => {
    const result = results.get(key(id))
    return result && result.revision === revision ? result.label : undefined
  }
}
export const useUpdateStatus = () => inject(statusKey, () => {})
