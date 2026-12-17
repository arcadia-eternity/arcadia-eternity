export const officialBackendOrigin = 'https://api.battle.yuuinih.com'
export const legacyBackendOrigin = 'https://test-battle.fly.dev'

// Only retire a saved Fly selection for clients already paired with the new official backend.
export function isRetiredSelection(origin: string, defaultOrigin: string) {
  return defaultOrigin === officialBackendOrigin && origin === legacyBackendOrigin
}
