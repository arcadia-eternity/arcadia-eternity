/** Environment sharing historically has a default STUN endpoint. Battles only use an explicit list. */
export function roomIceConfiguration(purpose: 'battle' | 'environment'): RTCConfiguration {
  const fallback = purpose === 'environment' ? 'stun:stun.cloudflare.com:3478' : ''
  const configured: string = import.meta.env.VITE_ROOM_STUN_URLS ?? fallback
  const urls = configured
    .split(',')
    .map(url => url.trim())
    .filter(Boolean)
  return { iceServers: urls.length ? [{ urls }] : [] }
}
