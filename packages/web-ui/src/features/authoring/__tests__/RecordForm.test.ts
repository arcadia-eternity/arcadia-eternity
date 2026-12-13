import { ElSelect, ElOption, ElSelectV2 } from 'element-plus'
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import * as mediaLoader from '@/services/mediaLoader'
import RecordForm from '../RecordForm.vue'
import ChoicePicker from '../ChoicePicker.vue'
import type { ContentRow, SharedField } from '../types'

const shared = (path: (string | number)[], reason: SharedField['reason'] = 'alias'): SharedField => ({
  path,
  reason,
  anchor: 'status',
  sourcePath: [0, 'config'],
  line: 5,
  column: 5,
})
const form = (record: ContentRow, sharedFields: SharedField[], kind = 'marks') =>
  mount(RecordForm, {
    props: { record, kind, sharedFields, records: [], projectId: 'test', assets: [] },
  })

it('edits a legacy round duration as a complete clock and respects shared clock bindings', async () => {
  const wrapper = form({ id: 'slow', config: { duration: 2 } }, [])
  try {
    const clock = wrapper.getComponent(ElSelect)
    expect(clock.props('modelValue')).toBe(0)
    await clock.setValue(2)
    const edited = wrapper.emitted('change')?.[0]?.[0] as ContentRow
    expect(edited.config).toEqual({ duration: 2, durationClock: { kind: 'petAction', bind: 'source' } })
    await wrapper.setProps({ record: edited, sharedFields: [shared(['config', 'durationClock', 'bind'])] })
    expect(clock.props('disabled')).toBe(true)
    await clock.setValue(0)
    expect(wrapper.emitted('change')).toHaveLength(1)
    await wrapper.setProps({ sharedFields: [] })
    await clock.setValue(0)
    expect(wrapper.emitted('change')?.[1]?.[0]).toMatchObject({
      config: { duration: 2, durationClock: { kind: 'globalRound' } },
    })
    expect((wrapper.emitted('change')?.[1]?.[0] as ContentRow).config).toEqual({
      duration: 2,
      durationClock: { kind: 'globalRound' },
    })
  } finally {
    wrapper.unmount()
  }
})

it('round-trips the next full round option', async () => {
  const config = { duration: 1, persistent: false, durationClock: { kind: 'globalRound', start: 'nextRound' } }
  const wrapper = form({ id: 'slow', config }, [])
  try {
    const clock = wrapper.getComponent(ElSelect)
    const nextRound = wrapper
      .findAllComponents(ElOption)
      .find(option => option.props('label') === '全局回合（从下个完整回合计时）')!
      .props('value')
    expect(clock.props('modelValue')).toBe(nextRound)
    await clock.setValue(0)
    const edited = wrapper.emitted('change')?.[0]?.[0] as ContentRow
    expect(edited.config).toEqual({ ...config, durationClock: { kind: 'globalRound' } })
    await wrapper.setProps({ record: edited })
    await clock.setValue(nextRound)
    expect(wrapper.emitted('change')?.[1]?.[0]).toEqual({ id: 'slow', config })
  } finally {
    wrapper.unmount()
  }
})

describe('shared YAML fields', () => {
  it('shows the existing element icon while localized choices retain their schema values', async () => {
    const releaseWater = vi.fn()
    const releaseFire = vi.fn()
    const acquireImageUrl = vi
      .spyOn(mediaLoader, 'acquireImageUrl')
      .mockResolvedValueOnce({ url: 'blob:water', release: releaseWater })
      .mockResolvedValueOnce({ url: 'blob:fire', release: releaseFire })
    onTestFinished(() => {
      acquireImageUrl.mockRestore()
      mediaLoader.setBaseBattleUi([])
    })
    mediaLoader.setBaseBattleUi([
      { id: 'water', source: 'https://assets.test/water.png', tags: ['battle-ui:element:Water'] },
      { id: 'fire', source: 'https://assets.test/fire.png', tags: ['battle-ui:element:Fire'] },
    ])
    const wrapper = form({ id: 'hit', element: 'Water', category: 'Physical' }, [], 'skills')
    try {
      await flushPromises()
      expect(wrapper.get('.element-icon').attributes()).toMatchObject({ alt: 'Water', src: 'blob:water' })
      expect(acquireImageUrl).toHaveBeenLastCalledWith('https://assets.test/water.png', expect.any(AbortSignal))
      await wrapper.findAllComponents(ElSelect)[0]!.setValue('Fire')
      expect(wrapper.emitted('change')?.[0]?.[0]).toMatchObject({ element: 'Fire', category: 'Physical' })
      await wrapper.findAllComponents(ElSelect)[1]!.setValue('Special')
      expect(wrapper.emitted('change')?.[1]?.[0]).toMatchObject({ element: 'Water', category: 'Special' })
      expect(
        wrapper
          .findAllComponents(ElOption)
          .find(option => option.props('value') === 'Special')!
          .props('label'),
      ).toBe('特攻')
      await wrapper.setProps({ record: { id: 'hit', element: 'Fire', category: 'Special' } })
      await flushPromises()
      expect(wrapper.get('.element-icon').attributes()).toMatchObject({ alt: 'Fire', src: 'blob:fire' })
      expect(acquireImageUrl).toHaveBeenLastCalledWith('https://assets.test/fire.png', expect.any(AbortSignal))
      expect(releaseWater).toHaveBeenCalledOnce()
      expect(releaseFire).not.toHaveBeenCalled()
    } finally {
      wrapper.unmount()
    }
    expect(releaseFire).toHaveBeenCalledOnce()
  })
  it('keeps shared values visible, allows an independent edit and locates the source definition', async () => {
    const wrapper = form({ id: 'burn', name: 'Burn', config: { duration: 3, maxStacks: 6, stackable: true } }, [
      shared(['config']),
    ])
    try {
      const numbers = wrapper.findAll('input[type="number"]')
      expect(numbers.map(input => (input.element as HTMLInputElement).value)).toEqual(['3', '6'])
      expect(numbers.every(input => input.attributes('disabled') !== undefined)).toBe(true)
      expect(wrapper.get('input[type="checkbox"]').attributes('disabled')).toBeDefined()
      await wrapper.get('.fields input').setValue('New name')
      expect(wrapper.emitted('change')?.[0]?.[0]).toMatchObject({ name: 'New name', config: { duration: 3 } })
      await wrapper.get('.sharing button').trigger('click')
      expect(wrapper.emitted('external')).toEqual([[5, 5]])
    } finally {
      wrapper.unmount()
    }
  })

  it('allows a local merge override while keeping inherited siblings read-only', async () => {
    const wrapper = form({ id: 'burn', config: { duration: 5, maxStacks: 6 } }, [
      shared(['config', 'maxStacks'], 'merge'),
    ])
    try {
      const [duration, stacks] = wrapper.findAll('input[type="number"]')
      expect(duration!.attributes('disabled')).toBeUndefined()
      expect(stacks!.attributes('disabled')).toBeDefined()
      await duration!.setValue('7')
      expect(wrapper.emitted('change')?.[0]?.[0]).toMatchObject({ config: { duration: 7, maxStacks: 6 } })
    } finally {
      wrapper.unmount()
    }
  })

  it('locks a shared definition itself and blocks structural edits to a reference list containing aliases', async () => {
    const wrapper = form(
      { id: 'pet', name: 'Pet', learnable_skills: [{ skill_id: 'hit', level: 1, hidden: false }] },
      [shared(['learnable_skills', 0])],
      'species',
    )
    try {
      const remove = wrapper.findAll('button').find(button => button.text() === '移除关联')!
      expect(remove.attributes('disabled')).toBeDefined()
      expect(wrapper.get('.reference input[type="number"]').attributes('disabled')).toBeDefined()
      await wrapper.setProps({ sharedFields: [shared([], 'anchor')] })
      expect(wrapper.get('.fields input').attributes('disabled')).toBeDefined()
      // Guard change handlers too, including synthetic events on disabled controls.
      await wrapper.get('.fields input').setValue('Blocked')
      expect(wrapper.emitted('change')).toBeUndefined()
    } finally {
      wrapper.unmount()
    }
  })
})

it('distinguishes local and dependency references with the same ID and name', async () => {
  const wrapper = form({ id: 'pet', learnable_skills: [{ skill_id: 'hit', level: 1 }] }, [], 'species')
  try {
    await wrapper.setProps({
      records: [
        { kind: 'skills', file: 'data/skills/hit.yaml', index: 0, version: '1', record: { id: 'hit', name: '撞击' } },
      ],
      dependencyCatalog: {
        items: [
          {
            kind: 'skills',
            projectId: 'base',
            packageName: '@arcadia-eternity/data-pack-base',
            id: 'hit',
            label: '撞击',
          },
          { kind: 'skills', projectId: 'friend', packageName: '@friend/skills', id: 'hit', label: '撞击' },
        ],
        diagnostics: [],
      },
    })
    await wrapper
      .findAll('button')
      .find(button => button.text() === '关联已有技能…')!
      .trigger('click')
    await wrapper.get('.choice-picker input').setValue('撞击')
    const picker = wrapper.getComponent(ElSelectV2)
    const options = picker.props('options')
    expect(options).toHaveLength(3)
    expect(options.find(option => option.detail.includes('data-pack-base'))?.disabled).toBe(true)
    await picker.setValue(options.find(option => option.detail.includes('@friend/skills'))!.id)
    const record = wrapper.emitted('change')![0]![0] as ContentRow
    expect(record.learnable_skills).toEqual([
      { skill_id: 'hit', level: 1 },
      {
        skill_id: { $ref: { projectId: 'friend', kind: 'skill', id: 'hit' } },
        level: 1,
        hidden: false,
      },
    ])
    await wrapper.setProps({ record })
    expect(wrapper.findAll('.reference-name').map(button => button.text())).toEqual([
      '撞击 · @arcadia-eternity/data-pack-base',
      '撞击 · @friend/skills',
    ])
  } finally {
    wrapper.unmount()
  }
})

it('keeps the selected Flash adapter and lets Unity models bind a separate material', async () => {
  const wrapper = form({ id: 'art', battle: { renderer: 'flash-timeline', source: 'old' } }, [], 'species')
  await wrapper.setProps({
    section: 'media',
    assets: [
      { id: 'movie', source: 'pet.swf', kind: 'swf' },
      { id: 'mesh', source: 'mesh.bundle', kind: 'unity' },
      { id: 'atlas', source: 'atlas.bundle', kind: 'unity' },
    ],
  })
  async function choose(label: string, id: string) {
    const slot = wrapper.findAll('.media-slot').find(row => row.get('strong').text() === label)!
    await slot
      .findAll('button')
      .find(button => button.text().includes('选择已有资源'))!
      .trigger('click')
    const picker = slot.getComponent(ChoicePicker)
    expect(picker.props('options').some(row => row.id === id)).toBe(true)
    picker.vm.$emit('choose', id)
    const result = wrapper.emitted('change')!.at(-1)![0] as ContentRow
    await wrapper.setProps({ record: result })
    return result.battle
  }
  expect(await choose('战斗素材', 'movie')).toEqual({ renderer: 'flash-timeline', source: 'movie' })
  expect(await choose('战斗素材', 'mesh')).toEqual({ renderer: 'unity-mesh', source: 'mesh' })
  expect(await choose('Unity 材质', 'atlas')).toEqual({ renderer: 'unity-mesh', source: 'mesh', materials: 'atlas' })
  expect(await choose('战斗素材', 'movie')).toEqual({ renderer: 'seer2-swf', source: 'movie' })
  wrapper.unmount()
})
