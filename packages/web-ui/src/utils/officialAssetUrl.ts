/// <reference types="vite/client" />

const mirrors = [
  ['https://seer2-resource.yuuinih.com/', 'resource/'],
  ['https://seer2-pet-resource.yuuinih.com/', 'pet/'],
  [
    'https://raw.githubusercontent.com/arcadia-eternity/seer2-resource/45ca62f158f29249bd0a21f631e0d6a820ee4241/',
    'resource/revisions/45ca62f158f29249bd0a21f631e0d6a820ee4241/',
  ],
  [
    'https://cdn.jsdelivr.net/gh/arcadia-eternity/seer2-resource@cbb11821d06a780a2d55fb12c6155bc8a7155a50/',
    'resource/revisions/cbb11821d06a780a2d55fb12c6155bc8a7155a50/',
  ],
  [
    'https://fastly.jsdelivr.net/gh/hex3f/Reseer@29bf4ac9db970cec3e98cd1a64f233600c1ad162/gameres/root/resource/fightResource/pet/swf/',
    'seer1/swf/',
  ],
  [
    'https://cdn.jsdelivr.net/gh/SeerAPI/seer-unity-assets@67d30e53c4c62fa62e9892a8c2a6a2320faebb37/newseer/assets/art/ui/assets/pet/',
    'seer1/',
  ],
  [
    'https://cdn.jsdelivr.net/gh/SeerAPI/seer-unity-assets-pet_anim_part@911e637be43e228545c2536a626663b10389fcf4/newseer/assetbundles/PetAnimPackage/',
    'seer1/unity/',
  ],
  [
    'https://raw.githubusercontent.com/SeerAPI/seer-unity-assets-pet_anim_part/911e637be43e228545c2536a626663b10389fcf4/newseer/assetbundles/PetAnimPackage/',
    'seer1/unity/',
  ],
] as const

export function officialAssetPath(url: string) {
  for (const [prefix, directory] of mirrors) {
    if (!url.startsWith(prefix)) continue
    const file = url.slice(prefix.length)
    if (!file || /[?#]/.test(file) || new URL(url).href !== url) return
    if (directory === 'seer1/unity/') return /^ppets_\d+$/.test(file) ? directory + file + '.bundle' : undefined
    return directory + file
  }
}

/** Only the official CDN assets are mirrored by build:static; user pack URLs keep their own origin. */
export function officialAssetUrl(url: string): string {
  if (
    typeof document === 'undefined' ||
    import.meta.env?.VITE_STATIC_MODE !== '1' ||
    import.meta.env.VITE_MIRROR_OFFICIAL_MEDIA === '0'
  )
    return url
  const relative = officialAssetPath(url)
  if (!relative) return url
  // Static builds use hash routes, so document.baseURI remains at the deployed directory.
  return new URL(`${import.meta.env.BASE_URL}official-assets/${relative}`, document.baseURI).href
}
