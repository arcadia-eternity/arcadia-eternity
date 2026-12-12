<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import { useTranslation } from 'i18next-vue'
import { ElMessageBox, ElMessage } from 'element-plus'
import {
  SkinReleaseSchema,
  type SkinRelease,
  inspectMedia,
  checkPresentationMedia,
  describePresentationFile,
  mediaKindForMime,
  mediaKindForResource,
} from '@arcadia-eternity/schema'
import { useGameDataStore } from '@/stores/gameData'
import { installedSkins, prepareSkins, removeSkins, skinError, type SkinMaterial } from '@/services/skins'
import InstallProgress from '../content/InstallProgress.vue'
import { useInstallProgress } from '../content/installProgress'
import SkinPreview from '@/components/team/SkinPreview.vue'
import { packageLimit } from './packageArchive'
import { openSkinArchive } from './skinMaterial'
import { exportSkinArchive, confirmSkinInstall } from './skinInstall'

defineEmits<{ close: [] }>()
const data = useGameDataStore()
const { i18next } = useTranslation()
const species = computed(() =>
  data.teamSpeciesList.map(row => ({
    value: row.id,
    label: i18next.t(row.id + '.name', { ns: 'species', nsSeparator: false, defaultValue: row.id }) + ' · ' + row.id,
  })),
)
const creating = ref(false)
const selected = ref('')
const target = ref(species.value[0]?.value ?? '')
void data.whenReady().then(
  () => {
    if (!target.value) target.value = species.value[0]?.value ?? ''
  },
  () => {
    error.value = '精灵目录加载失败，可直接填写目标精灵 ID'
  },
)
const library = computed(() => installedSkins.value.flatMap(row => row.skins))
const draft = shallowRef<ReturnType<typeof prepareSkins>>()
const preview = computed(() =>
  creating.value
    ? (draft.value?.skins.find(row => row.key === selected.value) ?? draft.value?.skins[0])
    : (library.value.find(row => row.key === selected.value) ?? library.value[0]),
)
const currentSpecies = computed(() => data.teamSpeciesList.find(row => row.id === preview.value?.species))
const material = shallowRef<SkinMaterial>()
let blobs = new Map<string, Blob>()
const manifest = ref('')
const assets = shallowRef<SkinRelease['resources']>([])
const error = ref('')
const busy = ref(false)
const { progress, report: reportInstall } = useInstallProgress()
const filePicker = ref<HTMLInputElement>()
const mode = ref<'install' | 'edit'>('install')

function invalidate() {
  draft.value?.release()
  draft.value = undefined
  material.value = undefined
}
onBeforeUnmount(invalidate)
function edit(input: SkinMaterial) {
  const { resources, ...document } = input.pack
  blobs = input.assets
  assets.value = resources
  manifest.value = JSON.stringify(document, null, 2)
  creating.value = true
  validate()
}
function validate() {
  invalidate()
  error.value = ''
  try {
    const source = JSON.parse(manifest.value)
    const pack = SkinReleaseSchema.parse({ ...source, resources: assets.value })
    const next = { pack, assets: blobs }
    draft.value = prepareSkins(next, '草稿')
    material.value = next
  } catch (cause) {
    report(cause)
  }
}
function report(cause: unknown) {
  error.value = cause instanceof Error ? cause.message : String(cause)
}
function create() {
  edit({
    assets: new Map(),
    pack: {
      format: 'arcadia.skins.v2',
      name: 'my-arcadia-skins',
      version: '1.0.0',
      license: 'UNLICENSED',
      resources: [],
      skins: [{ species: target.value, id: 'large', name: '放大镜', scale: 1.2, offset: [0, -20] }],
    },
  })
}
function choose(action: typeof mode.value) {
  mode.value = action
  filePicker.value?.click()
}
async function run(action: () => Promise<void>) {
  error.value = ''
  busy.value = true
  try {
    await action()
  } catch (cause) {
    report(cause)
  } finally {
    busy.value = false
    progress.value = undefined
  }
}
async function install(input: SkinMaterial) {
  reportInstall({ stage: 'installing', name: input.pack.name })
  if (await confirmSkinInstall(input, '本地文件')) {
    selected.value = ''
    creating.value = false
    ElMessage.success('皮肤已安装')
  }
}
function open(event: Event) {
  const picker = event.target as HTMLInputElement
  const file = picker.files?.[0]
  picker.value = ''
  if (file)
    void run(async () => {
      if (file.size > packageLimit) throw Error('工坊归档过大')
      reportInstall({ stage: 'verifying', name: file.name })
      const source = await openSkinArchive(new Uint8Array(await file.arrayBuffer()), undefined, mode.value === 'edit')
      if (mode.value === 'edit') edit(source)
      else await install(source)
    })
}
function removeFile(id: string) {
  assets.value = assets.value.filter(item => item.id !== id)
  const used = new Set(assets.value.filter(row => row.kind === 'file').map(row => 'arcadia-resource:' + row.sha256))
  blobs = new Map([...blobs].filter(([key]) => used.has(key)))
  validate()
}
function addFiles(event: Event) {
  const picker = event.target as HTMLInputElement
  const files = Array.from(picker.files ?? [])
  picker.value = ''
  void run(async () => {
    const next = assets.value.slice()
    const nextBlobs = new Map(blobs)
    let size = next.reduce((n, row) => n + (row.kind === 'file' ? row.bytes : 0), 0)
    for (const file of files) {
      const id = file.name.replace(/\.[^.]+$/, '')
      if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/.test(id)) throw Error('资源名需以字母或数字开头，最长 96 字符')
      if (next.some(row => row.id === id || row.source === 'assets/' + file.name)) throw Error('资源 ID 重复 · ' + id)
      size += file.size
      if (size > packageLimit) throw Error('工坊归档过大')
      const kind = mediaKindForResource({ source: file.name }) ?? 'unity'
      const bytes = new Uint8Array(await file.arrayBuffer())
      const mime = inspectMedia(kind, bytes)
      if (kind === 'swf') await checkPresentationMedia(mime, bytes)
      const row = describePresentationFile(id, 'assets/' + file.name, mime, bytes)
      next.push(row)
      nextBlobs.set('arcadia-resource:' + row.sha256, new Blob([bytes], { type: mime }))
    }
    blobs = nextBlobs
    assets.value = next
    validate()
  })
}
async function uninstall(name: string) {
  if (
    await ElMessageBox.confirm(name, '卸载皮肤包？', { confirmButtonText: '卸载', cancelButtonText: '取消' }).then(
      () => true,
      () => false,
    )
  )
    await run(() => removeSkins(name))
}
async function download() {
  if (!material.value) return
  const { name, version } = material.value.pack
  const link = document.createElement('a')
  link.download = name.replace(/^@/, '').replace('/', '-') + '-' + version + '.tgz'
  link.href = URL.createObjectURL(await exportSkinArchive(material.value))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
</script>
<template>
  <el-drawer title="皮肤库" :model-value="true" size="min(980px,100%)" append-to-body @closed="$emit('close')">
    <div class="studio">
      <InstallProgress :value="progress" />
      <div class="tools">
        <input ref="filePicker" type="file" hidden accept=".tgz,.tar.gz" @change="open" />
        <el-button type="primary" :disabled="busy" @click="choose('install')">安装皮肤包</el-button>
        <el-button :disabled="busy" @click="choose('edit')">打开草稿</el-button>
        <el-button v-if="creating" @click="creating = false">已安装</el-button>
        <el-button v-else-if="manifest" @click="creating = true">返回草稿</el-button>
        <template v-else>
          <el-select-v2
            v-model="target"
            filterable
            allow-create
            aria-label="目标精灵"
            placeholder="目标精灵 ID"
            :options="species"
            style="width: min(230px, 100%)"
          />
          <el-button :disabled="!target" @click="create">新建皮肤包</el-button>
        </template>
      </div>
      <el-alert v-if="error || skinError" type="error" :title="error || skinError" :closable="false" />
      <section v-if="creating">
        <div class="tools">
          <label class="add-file"
            >添加资源<input type="file" multiple hidden :disabled="busy" @change="addFiles"
          /></label>
          <el-tag v-for="asset in assets" :key="asset.id" closable @close="removeFile(asset.id)"
            >{{ mediaKindForMime(asset.mime) }} · {{ asset.id }}</el-tag
          >
        </div>
        <el-input
          v-model="manifest"
          class="editor"
          type="textarea"
          :rows="18"
          aria-label="皮肤定义"
          spellcheck="false"
          @input="invalidate"
        />
        <div class="tools">
          <el-button type="primary" :disabled="busy" @click="validate">校验并预览</el-button>
          <el-button :disabled="!material || busy" @click="run(() => install(material!))">安装草稿</el-button>
          <el-button :disabled="!material || busy" @click="run(download)">导出皮肤包</el-button>
        </div>
      </section>
      <section v-else>
        <el-empty v-if="!installedSkins.length" description="暂无已安装皮肤" />
        <article v-for="entry in installedSkins" :key="entry.name">
          <div class="tools">
            <strong>{{ entry.name }} · {{ entry.version }}</strong
            ><el-button v-if="!entry.bundled" text type="danger" @click="uninstall(entry.name)">卸载</el-button>
          </div>
          <small>{{ entry.origin }} · {{ entry.license }}</small>
          <button
            v-for="skin in entry.skins"
            :key="skin.key"
            :aria-pressed="skin.key === preview?.key"
            @click="selected = skin.key"
          >
            {{ skin.name }} · {{ skin.species }}
          </button>
        </article>
      </section>
      <section v-if="preview">
        <el-select v-if="creating" v-model="selected" :placeholder="preview.name" aria-label="预览皮肤">
          <el-option v-for="skin in draft?.skins" :key="skin.key" :value="skin.key" :label="skin.name" />
        </el-select>
        <SkinPreview :skin="preview" :species="currentSpecies" />
      </section>
    </div>
  </el-drawer>
</template>
<style scoped>
.studio {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(360px, 100%), 1fr));
  gap: 18px;
  align-items: start;
  overflow-wrap: anywhere;
}
.studio > .tools,
.studio > .el-alert {
  grid-column: 1/-1;
}
.tools {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.tools .el-button {
  margin: 0;
}
article,
section {
  display: grid;
  gap: 10px;
  min-width: 0;
}
article {
  border-bottom: 1px solid var(--el-border-color);
  padding-bottom: 14px;
}
article small {
  color: var(--el-text-color-secondary);
}
article button[aria-pressed] {
  text-align: left;
  border-radius: 6px;
  cursor: pointer;
  padding: 10px;
}
article button[aria-pressed='true'] {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}
.editor :deep(textarea) {
  font:
    13px/1.55 ui-monospace,
    monospace;
}
.add-file {
  cursor: pointer;
  color: var(--el-color-primary);
}
</style>
