import { defineComponent, h, type PropType } from 'vue'
import SeerMarkReference from './SeerMarkReference.vue'
import { formatRichDescription } from '@/i18n/richDescription'

type FormatArgs = Parameters<typeof formatRichDescription>

export default defineComponent({
  name: 'SeerRichText',
  props: {
    text: { type: String, required: true },
    language: { type: String, default: 'zh-CN' },
    values: { type: Object as PropType<FormatArgs[2]>, default: () => ({}) },
    nested: Boolean,
  },
  setup(props) {
    return () => {
      try {
        const nodes = formatRichDescription(props.text, props.language, props.values, id =>
          h(SeerMarkReference, { id, nested: props.nested }),
        )
        return h('div', { class: 'seer-rich' }, nodes)
      } catch {
        // Keep invalid author input visible as plain text.
        return h('div', { class: 'seer-rich', 'data-format-error': true }, props.text)
      }
    }
  },
})
