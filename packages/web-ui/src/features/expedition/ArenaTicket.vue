<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { exhibitionPurse } from '@arcadia-eternity/expedition'
import { exhibitionReceipt, type Ledger } from './exhibition'

const { ledger } = defineProps<{ ledger: Ledger }>()
defineEmits<{ close: [] }>()
const receipt = exhibitionReceipt(ledger)
const dialog = ref<HTMLDialogElement>()
const poster = ref('')
const feedback = ref('')
const manual = ref(false)
let file: File | undefined

// Typeset the ticket locally so the image also works inside an offline Toy iframe.
function printTicket() {
  const paper = document.createElement('canvas')
  paper.width = 900
  paper.height = 1020
  const ctx = paper.getContext('2d')
  if (!ctx) return
  const ink = '#4f2920'
  const red = '#a73020'
  const cream = '#fff0c9'
  const line = (text: string, y: number, size: number, color = ink, weight = 700) => {
    ctx.font = weight + ' ' + size + 'px "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.fillStyle = color
    ctx.textAlign = 'center'
    ctx.fillText(text, 450, y, 750)
  }
  ctx.fillStyle = '#371d29'
  ctx.fillRect(0, 0, 900, 1020)
  ctx.fillStyle = cream
  ctx.fillRect(30, 30, 840, 960)
  ctx.fillStyle = red
  ctx.fillRect(48, 48, 804, 174)
  line('阿 卡 迪 亚 远 征    /    特 别 公 演', 105, 33, cream)
  line('沙漠之鹰斗鸡场', 185, 64, cream, 900)
  line('本 次 净 收 益', 314, 34)
  line(receipt.profit, 434, 94, red, 900)
  line('入场 ' + exhibitionPurse + '     散场 ' + ledger.chips + '     共 ' + ledger.rounds + ' 场', 511, 36)
  line(receipt.record, 586, 34)
  ctx.strokeStyle = '#bd8c65'
  ctx.lineWidth = 4
  ctx.setLineDash([14, 11])
  ctx.beginPath()
  ctx.moveTo(30, 654)
  ctx.lineTo(870, 654)
  ctx.stroke()
  ctx.fillStyle = '#371d29'
  for (const x of [30, 870]) {
    ctx.beginPath()
    ctx.arc(x, 654, 28, 0, Math.PI * 2)
    ctx.fill()
  }
  line('末场  《' + ledger.last + '》', 742, 38)
  line('周扒皮「' + receipt.comment + '」', 826, 36)
  ctx.translate(450, 914)
  ctx.rotate(-0.08)
  ctx.strokeStyle = red
  ctx.setLineDash([])
  ctx.strokeRect(-120, -40, 240, 80)
  ctx.translate(-450, 0)
  line(receipt.stamp, 16, 48, red, 900)
  poster.value = paper.toDataURL()
  paper.toBlob(blob => {
    if (blob) file = new File([blob], '斗鸡场票根.png', { type: 'image/png' })
  })
}

onMounted(() => {
  dialog.value?.showModal()
  printTicket()
})

async function copy() {
  try {
    await navigator.clipboard.writeText(receipt.text)
    feedback.value = '战绩已复制'
  } catch {
    manual.value = true
    feedback.value = '长按票根保存，或选中文字复制'
  }
}
async function share() {
  try {
    const data = file && navigator.canShare?.({ files: [file] }) ? { files: [file] } : { text: receipt.text }
    if (navigator.share) return await navigator.share(data)
    if (file && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
      await navigator.clipboard.write([new ClipboardItem({ [file.type]: file })])
      feedback.value = '票根图片已复制'
      return
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return
  }
  await copy()
}
</script>

<template>
  <dialog ref="dialog" class="show-ticket" aria-label="公演战绩" @close="$emit('close')">
    <img v-if="poster" :src="poster" :alt="receipt.text" />
    <div class="tools">
      <button type="button" class="primary" @click="share">分享战绩</button>
      <a v-if="poster" :href="poster" download="斗鸡场票根.png">保存图片</a>
      <button type="button" @click="copy">复制文字</button>
      <button type="button" @click="dialog?.close()">关闭</button>
    </div>
    <p v-if="feedback" role="status">{{ feedback }}</p>
    <textarea
      v-if="manual || !poster"
      readonly
      :value="receipt.text"
      rows="5"
      @focus="($event.target as HTMLTextAreaElement).select()"
    />
  </dialog>
</template>

<style scoped>
.show-ticket {
  margin: auto;
  box-sizing: border-box;
  width: min(94vw, 450px);
  max-height: 94dvh;
  padding: 14px;
  background: #371d29;
  color: #fff0c9;
  border-radius: 14px;
  border: 2px solid #ffcf7c;
  text-align: center;
  font-size: 15px;
}
.show-ticket::backdrop {
  background: #110919c4;
}
img {
  margin: auto;
  max-height: min(70dvh, 470px);
  max-width: 100%;
  object-fit: contain;
  user-select: auto;
  -webkit-touch-callout: default;
}
.tools {
  display: flex;
  gap: 6px;
  justify-content: center;
  flex-wrap: wrap;
  margin-top: 10px;
}
.show-ticket :is(a, button) {
  background: #643740;
  border-radius: 8px;
  border: 1px solid #bc8567;
  color: #fff0c9;
  padding: 10px 12px;
  cursor: pointer;
  min-height: 42px;
  text-decoration: none;
  font-weight: 700;
}
.show-ticket .primary {
  color: #452118;
  background: #ffcd67;
}
.tools :is(a, button):hover {
  filter: brightness(1.15);
}
p,
textarea {
  margin-top: 8px;
}
textarea {
  width: 100%;
  user-select: text;
}
</style>
