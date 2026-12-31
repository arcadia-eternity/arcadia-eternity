<script setup lang="ts">
import type { UpdatePrivateRoomConfigRequest } from '@arcadia-eternity/protocol'

const battleMode = defineModel<'server' | 'p2p'>({ required: true })
const transport = defineModel<NonNullable<UpdatePrivateRoomConfigRequest['p2pTransport']>>('transport', {
  required: true,
})
defineProps<{ serverOnly?: boolean; peerOnly?: boolean }>()
</script>

<template>
  <el-form-item label="对战方式">
    <div class="seer-choices" role="radiogroup" aria-label="对战方式">
      <label class="seer-tab seer-tab--gold">
        <input v-model="battleMode" type="radio" name="battle-mode" value="server" :disabled="peerOnly" />
        服务器对战
      </label>
      <label class="seer-tab seer-tab--gold">
        <input v-model="battleMode" type="radio" name="battle-mode" value="p2p" :disabled="serverOnly" />
        房主运行对战
      </label>
    </div>
    <p v-if="battleMode === 'p2p'" class="text-xs text-(--seer-sub) mt-2">房主需保持页面开启。P2P 对战不支持观战。</p>
  </el-form-item>
  <el-form-item v-if="battleMode === 'p2p'" label="P2P 传输">
    <div class="seer-choices" role="radiogroup" aria-label="P2P 传输">
      <label class="seer-tab seer-tab--gold"
        ><input v-model="transport" type="radio" name="p2p-transport" value="auto" />自动</label
      >
      <label class="seer-tab seer-tab--gold"
        ><input v-model="transport" type="radio" name="p2p-transport" value="webrtc" />WebRTC</label
      >
      <label class="seer-tab seer-tab--gold"
        ><input v-model="transport" type="radio" name="p2p-transport" value="relay" />Relay</label
      >
    </div>
  </el-form-item>
</template>
