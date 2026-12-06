import { parseBundle, loadMaterialBundle } from '@seer-pet-anim/swf-bundle/parse'
import { MaterialResolver } from '@seer-pet-anim/swf-bundle'

self.onmessage = async ({ data }: MessageEvent<{ movie: ArrayBuffer; materials?: ArrayBuffer }>) => {
  try {
    const resolver = new MaterialResolver()
    if (data.materials) await loadMaterialBundle(data.materials, resolver)
    const clip = await parseBundle(data.movie, 'bundle', resolver)
    if (
      clip.atlasWidth > 8192 ||
      clip.atlasHeight > 8192 ||
      clip.sequences.length > 128 ||
      !clip.sequences.length ||
      clip.sequences.reduce((sum, row) => sum + row.frames.length, 0) > 10000 ||
      !(clip.frameRate > 0 && clip.frameRate <= 120)
    )
      throw Error('动画尺寸或帧数超出限制')
    self.postMessage({ clip }, { transfer: [clip.atlas] })
  } catch (error) {
    self.postMessage({ error: String(error) })
  }
}
