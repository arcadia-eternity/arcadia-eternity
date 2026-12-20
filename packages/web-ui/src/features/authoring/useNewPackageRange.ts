import { computed, ref } from 'vue'
import { validRange } from 'semver'
import loader from '@arcadia-eternity/pack-loader/package.json' with { type: 'json' }

export function arcadiaRangeError(value: string) {
  return value.trim() && (value.length > 256 || !validRange(value.trim())) ? '请输入有效的 Arcadia 版本范围。' : ''
}

export function useNewPackageRange() {
  const defaultRange = '^' + loader.arcadiaEngineVersion
  const arcadiaRange = ref(defaultRange)
  const rangeError = computed(() => arcadiaRangeError(arcadiaRange.value))
  return { arcadiaRange, defaultRange, rangeError }
}
