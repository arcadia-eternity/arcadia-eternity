import './abortSignal'
import { loadDeploymentConfig } from './deployment'

const onlineWeb = import.meta.env.VITE_BROWSER_ONLY === '1' && import.meta.env.VITE_STATIC_MODE !== '1'
const retryKey = 'arcadia:startup-retry'

function isModuleLoadFailure(error: unknown) {
  return (
    error instanceof TypeError &&
    /dynamically imported module|importing a module script|module script failed/i.test(error.message)
  )
}

async function start() {
  await loadDeploymentConfig()
  try {
    await import('../main')
  } catch (error) {
    // A deployment or interrupted download can invalidate the entry's module graph.
    // Only retry before the app mounts, and never loop when storage is unavailable.
    if (onlineWeb && navigator.onLine && isModuleLoadFailure(error)) {
      try {
        if (!sessionStorage.getItem(retryKey)) {
          sessionStorage.setItem(retryKey, '1')
          window.location.reload()
          return
        }
      } catch {
        // The manual retry below also works with storage disabled.
      }
    }
    throw error
  }
  if (onlineWeb) {
    try {
      sessionStorage.removeItem(retryKey)
    } catch {
      // Storage is optional.
    }
  }
}

void start().catch(error => {
  console.error('Client bootstrap failed:', error)
  const container = document.getElementById('app')
  if (!container) return
  const message = document.createElement('main')
  message.setAttribute('role', 'alert')
  message.style.cssText = 'max-width:40rem;margin:12vh auto;padding:2rem;font:1rem/1.6 system-ui'
  message.textContent =
    onlineWeb && isModuleLoadFailure(error)
      ? '网页资源加载失败，请检查网络后重试。'
      : `无法启动网页：${error instanceof Error ? error.message : String(error)}`
  if (onlineWeb) {
    const retry = document.createElement('button')
    retry.textContent = '重新加载'
    retry.style.cssText =
      'display:block;margin-top:1rem;padding:.5rem 1rem;border-radius:.5rem;background:#1d4ed8;color:white;cursor:pointer'
    retry.onclick = () => window.location.reload()
    message.append(retry)
  }
  container.replaceChildren(message)
})
