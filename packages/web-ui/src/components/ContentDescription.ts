import { defineComponent, h, type PropType } from 'vue'
import { useTranslation } from 'i18next-vue'
import { contentText } from '@/i18n/serverContent'
import { descriptionValues } from '@/i18n/richDescription'
import { useGameDataStore } from '@/stores/gameData'
import SeerRichText from './SeerRichText'

const ContentDescription = defineComponent({
  name: 'ContentDescription',
  props: {
    namespace: { type: String, required: true },
    contentId: { type: String, required: true },
    fallback: { type: String, default: '' },
    nested: Boolean,
    context: { type: Object as PropType<Record<string, unknown>>, default: () => ({}) },
  },
  setup(props) {
    const { i18next } = useTranslation()
    const data = useGameDataStore()
    return () => {
      const value = contentText(props.namespace, props.contentId, 'description', props.fallback)
      const values = descriptionValues(props.context)
      if (props.namespace === 'mark' && props.context.mark) values.stack ??= 'N'
      if (props.namespace === 'skill') {
        Object.assign(values, data.descriptionParameters?.get(props.contentId))
        values.combineMultihitPower = data.rules?.mechanics?.combineMultihitPower ?? false
      }
      return h(SeerRichText, {
        class: 'content-description',
        text: value,
        nested: props.nested,
        language: i18next.language || 'zh-CN',
        values,
      })
    }
  },
})

export default ContentDescription
