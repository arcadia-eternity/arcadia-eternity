import profile from './toy-media-profile.json' with { type: 'json' }

export function toyMediaProfile(animations) {
  if (!animations) return profile
  return {
    ...profile,
    rules: [...profile.rules, { match: { kind: 'swf' }, delivery: 'remote', preload: false }],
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
