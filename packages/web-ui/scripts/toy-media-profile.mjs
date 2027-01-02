import profile from './toy-media-profile.json' with { type: 'json' }

export function toyMediaProfile(animations, fullCdn = false) {
  if (fullCdn) {
    return {
      defaults: { delivery: 'remote', preload: true },
      rules: [{ match: { kind: 'audio', pathPrefix: '/music/' }, preload: false }],
      runtime: { ...profile.runtime, staticRenderer: false },
    }
  }
  if (!animations) return profile
  return {
    ...profile,
    // The two local Ruffle cores need the space occupied by bundled background music.
    rules: [
      ...profile.rules,
      { match: { kind: 'swf' }, delivery: 'remote', preload: true },
      { match: { kind: 'audio', pathPrefix: '/music/' }, delivery: 'remote', preload: false },
    ],
    runtime: { ...profile.runtime, staticRenderer: false },
  }
}

// The build catalog and the browser verifier must agree on permitted media.
export function toyCdnKind(source) {
  const url = new URL(source)
  if (url.username || url.password) return
  if (url.origin === 'https://seer2-pet-resource.yuuinih.com') {
    if (url.pathname.startsWith('/public/') && url.pathname.endsWith('.swf')) return 'swf'
    return
  }
  if (url.origin !== 'https://seer2-resource.yuuinih.com') return
  if (url.pathname.endsWith('.swf')) return 'swf'
  if (url.pathname.startsWith('/png/') && url.pathname.endsWith('.png')) return 'image'
  if (url.pathname.startsWith('/sound/') && url.pathname.endsWith('.mp3')) return 'audio'
  if (url.pathname.startsWith('/music/') && url.pathname.endsWith('.mp3')) return 'music'
}
