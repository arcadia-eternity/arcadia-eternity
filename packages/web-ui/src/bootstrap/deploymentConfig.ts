export interface DeploymentConfig {
  schemaVersion: 1
  backendOrigin: string
  autoConnect?: boolean
  allowServerSelection?: boolean
}

export function parseDeploymentConfig(value: unknown, siteOrigin: string): DeploymentConfig {
  if (!value || typeof value !== 'object') throw new Error('缺少客户端部署配置')
  const input = value as Record<string, unknown>
  if (input.schemaVersion !== 1 || typeof input.backendOrigin !== 'string' || !input.backendOrigin.trim())
    throw new Error('客户端部署配置版本或服务器地址无效')
  if (input.autoConnect !== undefined && typeof input.autoConnect !== 'boolean')
    throw new Error('自动连接默认值必须是布尔值')
  if (input.allowServerSelection !== undefined && typeof input.allowServerSelection !== 'boolean')
    throw new Error('切服设置必须是布尔值')
  const url = new URL(input.backendOrigin, siteOrigin)
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new Error('部署服务器地址必须是 HTTP 或 HTTPS 主机地址')
  if (new URL(siteOrigin).protocol === 'https:' && url.protocol !== 'https:')
    throw new Error('HTTPS 站点必须配对 HTTPS 服务器')
  return {
    schemaVersion: 1,
    backendOrigin: url.origin,
    autoConnect: input.autoConnect,
    allowServerSelection: input.allowServerSelection === true,
  }
}
