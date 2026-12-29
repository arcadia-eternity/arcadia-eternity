<script setup lang="ts">
import RunReport from './RunReport.vue'
import { computed, ref } from 'vue'
import type { ExpeditionContent, Profile } from '@arcadia-eternity/expedition'
import { useGameDataStore } from '@/stores/gameData'
import PetIcon from '@/components/PetIcon.vue'
import ItemIcon from './ItemIcon.vue'
import PartnerArt from './PartnerArt.vue'
import { rewardIcon } from './itemArt'
import { skillName, skillUpgrades, rewardName, emblemName, stats } from './labels'

const props = defineProps<{ content: ExpeditionContent; record: Profile['history'][number] }>()
const world = props.content.world!
const data = useGameDataStore()
const item = props.content.rewards.item
const selected = ref(0)
const member = computed(() => props.record.team[selected.value])
const inactive = computed(() =>
  [...new Set(Object.values(member.value.gems).flat())].filter(s => !member.value.skills.includes(s)),
)
</script>

<template>
  <article class="book-sheet seer-scroll seer-inset">
    <RunReport :run="record" :content="content" />
    <div role="group" aria-label="最终阵容" class="book-team">
      <button
        class="seer-slot"
        v-for="(m, i) in record.team"
        :key="m.id"
        :aria-pressed="selected === i"
        :aria-label="m.name"
        @click="selected = i"
      >
        <PetIcon aria-hidden="true" :species="data.getSpecies(m.species)" :id="data.getSpecies(m.species)?.num" />
        <span>{{ m.name }}</span>
      </button>
    </div>
    <div class="book-portrait seer-arena">
      <PartnerArt :species="member.species" />
      <dl class="seer-fields">
        <div>
          <dt>姓名</dt>
          <dd>{{ member.name }}</dd>
        </div>
        <div>
          <dt>等级</dt>
          <dd>{{ member.level }}</dd>
        </div>
        <div>
          <dt>体力</dt>
          <dd>{{ Math.ceil(member.hp * 100) }}%</dd>
        </div>
        <div v-if="member.ability">
          <dt>特性</dt>
          <dd>{{ emblemName(member.ability) }}</dd>
        </div>
        <div>
          <dt>纹章</dt>
          <dd>{{ member.emblem ? emblemName(member.emblem) : '无' }}</dd>
        </div>
      </dl>
    </div>
    <h3>技能与宝石</h3>
    <ul class="book-build">
      <li v-for="id in [...member.skills, ...inactive]" :key="id">
        <strong>{{ skillName(id) }}</strong><small v-if="inactive.includes(id)">未装备</small>
        <p v-for="key in skillUpgrades(member, id)" :key="key">
          <ItemIcon :icon="rewardIcon(key, item(key).gem?.family)" /> {{ item(key).title }} · {{ item(key).detail }}
        </p>
      </li>
    </ul>
    <p v-for="(count, key) in member.partnerGems" :key="key">
      <ItemIcon :icon="rewardIcon('partner.' + key)" />
      <strong>{{ item('partner.' + key).title }} × {{ count }}</strong> ·
      {{ item('partner.' + key).partnerGem?.describe(member, count) }}
    </p>
    <h3>学习力</h3>
    <dl class="book-values">
      <div v-for="(value, key) in member.evs" :key="key">
        <dt>{{ stats[key] }}</dt>
        <dd>{{ value }}</dd>
      </div>
    </dl>
    <h3>遗物</h3>
    <p v-if="!Object.keys(record.relics).length">无</p>
    <p v-for="(count, key) in record.relics" :key="key">
      <ItemIcon :icon="rewardIcon(key)" /> {{ rewardName(key) }} × {{ count }}
    </p>
    <h3>行程</h3>
    <p>{{ record.path.map(key => world.region(key).name).join(' → ') }}</p>
    <p>出发队伍 · {{ record.starters.map(id => world.name(content.family(id).starter)).join('、') }}</p>
    <p>种子 · {{ record.seed }}</p>
  </article>
</template>
