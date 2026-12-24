import { ref, watch } from 'vue'
import { ElMessage } from 'element-plus'

interface SearchHost {
  checkInputSafety(req: { text: string }): Promise<{ passed: boolean; status: 'ok' | 'rejected' | 'unavailable' }>
}

export function useExpeditionSearch() {
  const query = ref('')
  if (import.meta.env.MODE !== 'expedition-toy') return query

  // Filtering stays local and immediate. A pause commits the current term to Toy.
  watch(
    query,
    (value, _, onCleanup) => {
      const text = value.trim()
      if (!text) return
      let current = true
      const timer = setTimeout(async () => {
        let message = '搜索词检测暂不可用，请稍后重试'
        try {
          const toy = (window as Window & { toy?: SearchHost }).toy
          const result = await toy?.checkInputSafety({ text })
          if (result?.status === 'ok' && result.passed) return
          if (result?.status === 'rejected') message = '请换个搜索词'
        } catch (error) {
          if ((error as { code?: string } | null)?.code === 'not_logged_in') message = '请登录哔哩哔哩后搜索'
        }
        if (!current) return
        query.value = ''
        ElMessage.warning(message)
      }, 800)
      onCleanup(() => {
        current = false
        clearTimeout(timer)
      })
    },
    { flush: 'sync' },
  )
  return query
}
