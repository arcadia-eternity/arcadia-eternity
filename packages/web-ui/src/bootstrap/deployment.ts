import { parseDeploymentConfig, type DeploymentConfig } from './deploymentConfig'
export { parseDeploymentConfig, type DeploymentConfig } from './deploymentConfig'

let config: DeploymentConfig | undefined
let desktopSelection = false
let managementWindow = false

/** Only the isolated host bridge sets the window purpose. Web configuration and URLs cannot change it. */
export function isManagementWindow() {
  return managementWindow
}

export async function loadDeploymentConfig(): Promise<void> {
  config = undefined
  desktopSelection = false
  managementWindow = false
  const remote = window.arcadiaRemotePlay
  if (remote) {
    const supplied = await remote.getBootConfig()
    config = parseDeploymentConfig({ ...supplied, allowServerSelection: false }, supplied.backendOrigin)
    managementWindow = supplied.purpose === 'management'
    return
  }
  const desktop = window.arcadiaDesktop as typeof window.arcadiaDesktop & {
    getBackendConfig?: () => Promise<DeploymentConfig>
  }
  desktopSelection = !!desktop?.getBackendConfig
  if (desktopSelection) {
    const supplied = await desktop!.getBackendConfig!()
    config = parseDeploymentConfig(supplied, supplied.backendOrigin)
    return
  }
  if (import.meta.env.VITE_STATIC_MODE === '1') {
    config = { schemaVersion: 1, backendOrigin: 'http://offline.invalid' }
    return
  }
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 15_000)
  try {
    const response = await fetch('/arcadia-client.json', {
      cache: 'no-store',
      redirect: 'error',
      signal: controller.signal,
    })
    if (!response.ok) throw new Error(`无法读取客户端部署配置 (${response.status})`)
    config = parseDeploymentConfig(await response.json(), window.location.origin)
  } catch (error) {
    if (controller.signal.aborted) throw new Error('读取客户端部署配置超时')
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

export function getBackendOrigin(): string {
  if (!config) throw new Error('客户端部署配置尚未加载')
  return config.backendOrigin
}

export function getDefaultAutoConnect(): boolean {
  if (!config) throw new Error('客户端部署配置尚未加载')
  return config.autoConnect ?? true
}

export function canSelectBackend(): boolean {
  return desktopSelection || config?.allowServerSelection === true
}

export function checkBackendSelection(value: string): void {
  if (canSelectBackend()) {
    const origin = parseDeploymentConfig(
      { schemaVersion: 1, backendOrigin: value },
      desktopSelection ? value : window.location.origin,
    ).backendOrigin
    if (origin !== value) throw new Error('请输入完整的服务器地址')
    return
  }
  if (value !== getBackendOrigin()) throw new Error('此网页仅连接部署者配对的服务器')
}
