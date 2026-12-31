// Use the host device, since even a desktop player's iframe can be phone-sized.
export function mobileSwfDevice(browser: Navigator & { userAgentData?: { mobile?: boolean } }) {
  return (
    browser.userAgentData?.mobile ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(browser.userAgent) ||
    (/Macintosh/i.test(browser.userAgent) && browser.maxTouchPoints > 1)
  )
}

// Both pinned Ruffle cores read DPR through one WASM binding. Override only that
// read so NO_SCALE movies retain their stage coordinates and the page keeps
// its native DPR. Leave unfamiliar builds untouched.
export function bindSwfPixelRatio(bytes: ArrayBuffer) {
  const source = new TextDecoder().decode(bytes)
  const binding = /return (e|We\(e\))\.devicePixelRatio(?=})/g
  if (source.match(binding)?.length !== 1) return bytes
  return new TextEncoder().encode(source.replace(binding, 'return globalThis.__arcadiaSwfRatio||$1.devicePixelRatio'))
    .buffer
}
