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

export function isToyAnimation(source) {
  const url = new URL(source)
  return (
    ['https://seer2-pet-resource.yuuinih.com', 'https://seer2-resource.yuuinih.com'].includes(url.origin) &&
    url.pathname.endsWith('.swf')
  )
}

export function isToyMusic(source) {
  return source.startsWith('https://seer2-resource.yuuinih.com/music/') && source.endsWith('.mp3')
}
