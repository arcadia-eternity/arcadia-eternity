import { expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import WorkshopCover from '../WorkshopCover.vue'

const cover = 'https://media.example.org/forest.jpg'
const project = { id: 'demo.forest', kind: 'package' }

it('renders decorative artwork with anonymous requests and lazy loading on cards', () => {
  const wrapper = mount(WorkshopCover, { props: { ...project, src: cover } })
  expect(wrapper.attributes('aria-hidden')).toBe('true')
  expect(wrapper.get('img').attributes()).toMatchObject({
    src: cover,
    alt: '',
    loading: 'lazy',
    crossorigin: 'anonymous',
    referrerpolicy: 'no-referrer',
  })
  expect(wrapper.find('.fallback').exists()).toBe(false)
})

it('provides a graphic fallback without requesting an image when no cover is supplied', () => {
  const wrapper = mount(WorkshopCover, { props: project })
  expect(wrapper.find('img').exists()).toBe(false)
  expect(wrapper.find('.fallback svg').exists()).toBe(true)
  expect(wrapper.text()).toBe('')
})

it('skips same-origin artwork to avoid sending browser credentials', () => {
  const wrapper = mount(WorkshopCover, {
    props: { ...project, src: new URL('/artwork.jpg', window.location.href).href },
  })
  expect(wrapper.find('img').exists()).toBe(false)
})

it('falls back after an error and tries the cover of the next project even if it shares the URL', async () => {
  const wrapper = mount(WorkshopCover, { props: { ...project, src: cover, size: 'hero' } })
  await wrapper.get('img').trigger('error')
  expect(wrapper.find('img').exists()).toBe(false)
  expect(wrapper.find('.fallback').exists()).toBe(true)

  await wrapper.setProps({ id: 'demo.cup', kind: 'environment' })
  expect(wrapper.get('img').attributes()).toMatchObject({ src: cover, loading: 'eager' })
  expect(wrapper.find('.fallback').exists()).toBe(false)
})
