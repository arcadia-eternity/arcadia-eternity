export const officialBackendOrigin = 'https://api.battle.yuuinih.com'

// Discard stale selections only when the client defaults to the official API.
export function isRetiredSelection(origin: string, defaultOrigin: string) {
  return defaultOrigin === officialBackendOrigin && origin === 'https://test-battle.fly.dev'
}
