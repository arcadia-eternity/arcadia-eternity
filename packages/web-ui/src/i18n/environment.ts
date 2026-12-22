import { ref, watch } from 'vue'
import { readLocalData, writeLocalData } from '@/services/localStorage'
import i18next from 'i18next'
import { contentLanguage, environmentLocaleText } from './serverContent'

const preferenceKey = 'display.natureTranslation'
export const natureTranslation = ref(readLocalData(preferenceKey) === 'pokemon' ? 'pokemon' : 'seer2')
watch(natureTranslation, value => writeLocalData(preferenceKey, value), { flush: 'sync' })

// Only replace the stock Chinese labels. Custom environments can rename the same IDs.
const natureNames = new Map([
  ['Hardy', ['勤奋', '实干']],
  ['Lonely', ['怕寂寞', '孤独']],
  ['Naughty', ['顽皮', '调皮']],
  ['Impish', ['淘气', '顽皮']],
  ['Lax', ['乐天', '无虑']],
  ['Jolly', ['爽朗', '开朗']],
  ['Modest', ['内敛', '保守']],
  ['Mild', ['慢吞吞', '稳重']],
  ['Calm', ['温和', '沉着']],
  ['Sassy', ['自大', '狂妄']],
])

type EnvironmentKind = 'elements' | 'matchupTables' | 'parameterGroups' | 'parameterProfiles' | 'ruleSets'

function label(ns: string, key: string, fallback: string) {
  return i18next.t(key, { ns, nsSeparator: false, lng: contentLanguage.value, defaultValue: fallback }) || fallback
}

export function environmentName(kind: EnvironmentKind, id: string, inlineName?: string) {
  const fallback = inlineName ?? id
  if (kind === 'elements') return label('element', id + '.name', fallback)
  return label('environment', kind + '.' + id + '.name', fallback)
}

export function gameplayName(kind: 'element' | 'nature' | 'enhancement', id: string, inlineName?: string) {
  const selected = environmentLocaleText(kind, id, 'name')
  const name = selected ?? label(kind, id + '.name', inlineName ?? id)
  const names = kind === 'nature' && natureTranslation.value === 'seer2' && natureNames.get(id)
  return names && name === names[0] ? names[1] : name
}

export function parameterGroupLabel(group: { id: string; name?: string; unit?: string }) {
  const name = environmentName('parameterGroups', group.id, group.name)
  const unit = label('environment', 'parameterGroups.' + group.id + '.unit', group.unit ?? '')
  return unit ? name + ' · ' + unit : name
}
