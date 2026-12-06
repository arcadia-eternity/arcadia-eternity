import { detectBundleKind, parseSpineBundle } from '@seer-pet-anim/spine-bundle/parse'
import { parseBundle, loadMaterialBundle } from '@seer-pet-anim/swf-bundle/parse'
import { MaterialResolver, type SwfClipData } from '@seer-pet-anim/swf-bundle'
import type { SpineClipData } from '@seer-pet-anim/spine-bundle'

type UnityRequest = { movie: ArrayBuffer; materials?: ArrayBuffer; idle?: string }
type Pose = { x: number; y: number; width: number; height: number }
export type UnityAnimation = { idle: string; pose: Pose } & (
  { kind: 'swf'; clip: SwfClipData } | { kind: 'spine'; clip: SpineClipData }
)

function selectIdle(names: string[], preferred?: string) {
  const idle = [preferred, 'standby', 'await', 'attack'].find(name => name && names.includes(name)) ?? names[0]
  if (!idle) throw Error('缺少可用动画')
  return idle
}

async function decodeSpine({ movie, idle: preferred }: UnityRequest): Promise<UnityAnimation> {
  const { AtlasAttachmentLoader, FakeTexture, MixBlend, MixDirection, Skeleton, SkeletonBinary, TextureAtlas } =
    await import('@esotericsoftware/spine-core')
  const clip = await parseSpineBundle(movie)
  if (!Number.isFinite(clip.scale) || clip.scale <= 0) throw Error('无效的 Spine 缩放')
  // Validate the binary and measure the idle pose inside the time-limited worker, without a WebGL context.
  const atlas = new TextureAtlas(clip.atlasText)
  for (const page of atlas.pages) {
    const bitmap = clip.textures.get(page.name)
    if (!bitmap) throw Error('缺少 Spine 纹理页')
    page.setTexture(new FakeTexture(bitmap))
  }
  const binary = new SkeletonBinary(new AtlasAttachmentLoader(atlas))
  binary.scale = clip.scale
  const data = binary.readSkeletonData(clip.skeletonBytes)
  if (data.animations.length > 128 || data.bones.length > 4096 || data.slots.length > 4096)
    throw Error('Spine 动画或骨骼数量超出限制')
  const names = data.animations.filter(a => Number.isFinite(a.duration) && a.duration >= 0).map(a => a.name)
  const idle = selectIdle(names, preferred)
  const skeleton = new Skeleton(data)
  data.findAnimation(idle).apply(skeleton, -1, 0, false, [], 1, MixBlend.setup, MixDirection.mixIn)
  skeleton.updateWorldTransform()
  const pose = skeleton.getBoundsRect()
  return { kind: 'spine', clip, idle, pose }
}

async function decodeUnity(request: UnityRequest): Promise<UnityAnimation> {
  const resolver = new MaterialResolver()
  if (request.materials) await loadMaterialBundle(request.materials, resolver)
  const kind = await detectBundleKind(request.movie)
  if (kind === 'spine') return decodeSpine(request)
  if (kind !== 'swf') throw Error('不支持的 Unity 动画')
  const clip = await parseBundle(request.movie, 'bundle', resolver)
  if (
    clip.atlasWidth > 8192 ||
    clip.atlasHeight > 8192 ||
    clip.sequences.length > 128 ||
    clip.sequences.reduce((sum, row) => sum + row.frames.length, 0) > 10000 ||
    !(clip.frameRate > 0 && clip.frameRate <= 120)
  )
    throw Error('动画尺寸或帧数超出限制')
  const idle = selectIdle(
    clip.sequences.filter(row => row.frames.length).map(row => row.name),
    request.idle,
  )
  const vertices = clip.sequences.find(row => row.name === idle)?.frames[0]?.mesh.positions
  if (!vertices?.length) throw Error('缺少待机网格')
  let left = Infinity,
    right = -Infinity,
    top = -Infinity,
    bottom = Infinity
  for (let i = 0; i < vertices.length; i += 2) {
    left = Math.min(left, vertices[i])
    right = Math.max(right, vertices[i])
    bottom = Math.min(bottom, vertices[i + 1])
    top = Math.max(top, vertices[i + 1])
  }
  const pose = {
    x: left,
    y: bottom,
    width: right - left,
    height: top - bottom,
  }
  return { kind: 'swf', clip, idle, pose }
}

self.onmessage = async ({ data }: MessageEvent<UnityRequest>) => {
  try {
    const animation = await decodeUnity(data)
    const { pose } = animation
    if (!Object.values(pose).every(Number.isFinite) || Math.max(pose.width, pose.height) <= 0)
      throw Error('无效的待机动画尺寸')
    const transfer = animation.kind === 'swf' ? [animation.clip.atlas] : [...animation.clip.textures.values()]
    self.postMessage({ animation }, { transfer })
  } catch (error) {
    self.postMessage({ error: String(error) })
  }
}
