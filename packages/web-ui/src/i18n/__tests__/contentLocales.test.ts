import { readFileSync, readdirSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import YAML from 'yaml'
import { mount } from '@vue/test-utils'
import { readSkillParameterCatalog } from '@arcadia-eternity/const'
import { useGameDataStore } from '@/stores/gameData'
import { createPinia } from 'pinia'
import i18next from 'i18next'
import I18NextVue from 'i18next-vue'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { buildDisplayCatalog, buildDisplayLocales } from '@arcadia-eternity/pack-loader/native'
import { environmentName, gameplayName, natureTranslation, parameterGroupLabel } from '../environment'
import { validateEnvironmentContent } from '@/services/serverContentValidation'
import { descriptionValues, formatRichDescription } from '../richDescription'
import { setServerContentText } from '../serverContent'
import AuthorDescription from '@/features/authoring/AuthorDescription'
import ContentDescription from '@/components/ContentDescription'

const root = resolve(import.meta.dirname, '../../../../../')
const namespaces = /^(species|skill|mark(?:_ability|_emblem|_global)?)\.(json|ya?ml)$/
function descriptions(
  directory: string,
): Array<{ file: string; namespace: string; language: string; id: string; name: string; text: string }> {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = join(directory, entry.name)
    if (entry.isDirectory()) return descriptions(file)
    const namespace = namespaces.exec(entry.name)?.[1]
    if (!namespace) return []
    const rows = YAML.parse(readFileSync(file, 'utf8')) as Record<string, { name?: string; description?: string }>
    return Object.entries(rows).map(([id, row]) => ({
      file: relative(root, file),
      namespace,
      language: directory.split(/[\\/]/).at(-1)!,
      id,
      name: row.name ?? id,
      text: row.description ?? '',
    }))
  })
}
const base = descriptions(join(root, 'packs/base/locales'))
const template = descriptions(join(root, 'packages/content-dev/template/locales'))
const chinese = base.filter(row => row.language === 'zh-CN')
const official = (id: string) => chinese.find(row => row.id === id)!.text
const { data } = JSON.parse(readFileSync(join(root, 'packs/base/dist/content.json'), 'utf8'))
const markNames = new Map(chinese.filter(row => row.namespace.startsWith('mark')).map(row => [row.id, row.name]))
const marks = data.marks.map(({ id, tags }: { id: string; tags?: string[] }) => ({
  id,
  tags,
  name: markNames.get(id) ?? id,
}))

function preview(id: string, context: Record<string, unknown> = {}) {
  return mount(AuthorDescription, { props: { text: official(id), language: 'zh-CN', context, marks } })
}

it('keeps repair-server annotations and unresolved numeric placeholders out of Chinese descriptions', () => {
  const leaked = chinese.filter(row => {
    const text = row.text.replace(/<[^>]+>/g, '').normalize('NFKC')
    return /实际效果|设计效果|请勿购买|(?<![a-z])[xyn]\s*(?:%|点|层|次|级|倍|个|回合)/i.test(text)
  })
  expect(leaked.map(row => `${row.file} → ${row.id}: ${row.text}`)).toEqual([])
})

it('keeps every official content translation attached to a declared object', () => {
  const manifest = JSON.parse(readFileSync(join(root, 'packs/base/pack.json'), 'utf8')) as {
    data: Record<string, string[]>
  }
  const ids = Object.fromEntries(
    ['species', 'skills', 'marks'].map(kind => [
      kind,
      new Set(
        manifest.data[kind].flatMap(file => {
          const value = YAML.parse(readFileSync(join(root, 'packs/base/data', file), 'utf8'), { merge: true })
          return (Array.isArray(value) ? value : [value]).map((row: { id: string }) => row.id)
        }),
      ),
    ]),
  )
  const orphaned = base
    .filter(
      row =>
        !ids[row.namespace.startsWith('mark') ? 'marks' : row.namespace === 'skill' ? 'skills' : 'species'].has(row.id),
    )
    .map(row => `${row.file} → ${row.id}`)
  expect(orphaned, orphaned.join('\n')).toEqual([])
})

it.each([
  ['skill_ruodiangongji', 'markName', '弱点记号'],
  ['skill_xuehongyinji', 'markName', '血红印记'],
  ['skill_fangqing', 'markName', '晴天'],
  ['skill_lirendaoye', 'status', '流血'],
  ['skill_chaozhongliangongji', 'markName', '瘫痪'],
  ['skill_wuxianbingjie', 'guaranteedHit', '必中'],
  ['skill_fanjiangdaohai', 'guaranteedHit', '必中'],
  ['skill_fanjiangdaohai', 'debuff', '弱化对手特防1级'],
  ['skill_chaoshui', 'status', '溺水'],
  ['skill_pensheshuiqiang', 'buff', '先制+1'],
  ['skill_yinshui', 'heal', '恢复自身最大体力的1/4'],
  ['skill_xishui', 'rage', '20点怒气'],
  ['mark_zhifanghudun', 'shield', '{stack}点伤害'],
  ['mark_ability_xushui', 'damage', '5%'],
  ['mark_emblem_yeshi', 'markName', '必中'],
  ['skill_bingzhao', 'markName', '冰妖'],
  ['skill_kongbaishijie', 'markName', '环境'],
])('preserves the %s highlight for %s', (id, kind, text) => {
  const wrapper = preview(id)
  try {
    expect(wrapper.get(`[data-description-kind="${kind}"]`).text()).toBe(text)
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
  } finally {
    wrapper.unmount()
  }
})

it.each([
  ['skill_xingjiu', ['mark_weizui', 'mark_lanzui', 'mark_huifu_1_16']],
  ['skill_huixin', ['mark_huixin_crit_rate']],
  ['skill_liuyang', ['mark_shuimang', 'mark_mingzhongxiajiang_5_rounds']],
  ['mark_emblem_yingguang', ['mark_mingzhongxiajiang']],
  ['skill_zhagen', ['mark_zhagen']],
  ['skill_zhagen_huifu_1_8', ['mark_huifu']],
  ['skill_yuzhi', ['mark_shanbi']],
  ['skill_chaozhongliangongji', ['mark_tanhuan']],
  ['skill_bingzhao', []],
  ['skill_kongbaishijie', ['mark_ranliao']],
])('links %s to the marks used by its effects', async (id, targets) => {
  const wrapper = preview(id)
  try {
    for (const button of wrapper.findAll('button')) await button.trigger('click')
    expect(wrapper.emitted('mark') ?? []).toEqual(targets.map(target => [target]))
  } finally {
    wrapper.unmount()
  }
})

it.each([
  ['base pack', base],
  ['author template', template],
] as const)('renders every %s description with the production formatter', (_name, rows) => {
  expect(rows.length).toBeGreaterThan(0)
  const game = useGameDataStore(createPinia())
  if (rows === base) {
    game.skillParameterCatalog = readSkillParameterCatalog(data)
  }
  const parameters = game.descriptionParameters
  const errors: string[] = []
  for (const row of rows) {
    // Exercise plural zero/one/other and all skill categories, not just syntax compilation.
    for (const [power, category] of [
      [0, 'Physical'],
      [1, 'Special'],
      [40, 'Status'],
    ] as const) {
      try {
        formatRichDescription(
          row.text,
          row.language,
          descriptionValues({ power, category, accuracy: 95, stack: 12, ...parameters.get(row.id) }),
        )
      } catch (error) {
        errors.push(`${row.file} → ${row.id}.description: ${(error as Error).message}`)
        break
      }
    }
  }
  expect(errors, errors.join('\n')).toEqual([])
})

beforeEach(async () => {
  setServerContentText(null)
  await i18next.init({ lng: 'zh-CN', resources: {} })
})
afterEach(() => setServerContentText(null))

it('renders official skill thresholds and the power cap from the active profile', () => {
  const game = useGameDataStore(createPinia())
  game.skillParameterCatalog = readSkillParameterCatalog(data)
  function text(id: string) {
    const wrapper = preview(id, game.descriptionParameters.get(id))
    const text = wrapper.text()
    wrapper.unmount()
    return text
  }
  expect(text('skill_yutubaibashi')).toContain('超过500的部分作为固定伤害')
  expect(text('skill_dongqipenshe')).toBe('附加自身最大体力超过500的部分作为威力')
  game.rules = { schemaVersion: 2, skillParameters: { profile: 'base:120' } }
  expect(text('skill_yutubaibashi')).toContain('超过589的部分作为固定伤害')
  expect(text('skill_dongqipenshe')).toContain('超过600的部分作为威力，最多增加65点威力')
  expect(text('skill_hanbingbaofa')).toContain('超过589')
  expect(text('skill_hanbinghujia')).toContain('超过589一点，获得2层')
  expect(text('skill_fansheguike')).toContain('超过500')
})

it('resolves the shipped environment labels from locales with gameplay-only catalog records', () => {
  const dist = join(root, 'packs/base/dist')
  const manifest = JSON.parse(readFileSync(join(dist, 'presentation.json'), 'utf8'))
  const catalog = buildDisplayCatalog(data)
  const locales = buildDisplayLocales([{ namespace: '', manifest }], {}, catalog)
  const content = { ...catalog, locales }
  validateEnvironmentContent(content)
  setServerContentText(content)
  for (const [kind, rows] of [
    ['element', catalog.elements],
    ['nature', catalog.natures],
    ['enhancement', catalog.enhancements],
  ] as const) {
    expect(rows?.length).toBeGreaterThan(0)
    for (const row of rows!) {
      expect(row).not.toHaveProperty('name')
      expect(gameplayName(kind, row.id)).not.toBe(row.id)
    }
  }
  expect(gameplayName('nature', 'Modest')).toBe('保守')
  expect(gameplayName('nature', 'Jolly')).toBe('开朗')
  try {
    natureTranslation.value = 'pokemon'
    expect(gameplayName('nature', 'Modest')).toBe('内敛')
    expect(gameplayName('nature', 'Jolly')).toBe('爽朗')
  } finally {
    natureTranslation.value = 'seer2'
  }
  expect(gameplayName('nature', 'base:nature-25')).toBe('孤傲')
  expect(gameplayName('enhancement', 'base:evolve-1')).toBe('神化一星')
  expect(locales.bundles['zh-CN'].element.Fire).toEqual({ name: '火', emoji: '🔥' })
  i18next.addResourceBundle(
    'zh-CN',
    'environment',
    JSON.parse(readFileSync(join(dist, 'locales/zh-CN/environment.json'), 'utf8')),
  )
  expect(parameterGroupLabel(catalog.skillParameters!.groups[0])).toBe('最大体力超额基准 · HP')
  expect(environmentName('ruleSets', 'base:classic')).toBe('基础养成')
  expect(gameplayName('nature', 'custom:quiet', '旧包名称')).toBe('旧包名称')
  expect(gameplayName('nature', 'custom:missing')).toBe('custom:missing')
})

it('previews actual official skill styling and mark values in the workbench', async () => {
  const wrapper = preview('skill_ruodiangongji')
  try {
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    expect(wrapper.text()).toBe('暴击率增加5% 使对手获得1个弱点记号')
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('mark')).toEqual([['mark_ruodianjihao']])
    await wrapper.setProps({ text: official('mark_liuxie'), context: { mark: { stack: 12 } } })
    expect(wrapper.text()).toBe('回合结束时受到12点伤害')
    await wrapper.setProps({ context: {} })
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    expect(wrapper.text()).toBe('回合结束时受到{stack}点伤害')
  } finally {
    wrapper.unmount()
  }
})

it.each([false, true])('renders official descriptions in the game (locale overlay: %s)', async overlay => {
  if (overlay)
    setServerContentText({
      species: [],
      skills: [],
      marks: [],
      locales: {
        defaultLocale: 'zh-CN',
        bundles: {
          'zh-CN': {
            mark: {
              mark_liuxie: { description: official('mark_liuxie') },
            },
          },
        },
      },
    })
  const wrapper = mount(ContentDescription, {
    global: { plugins: [createPinia(), [I18NextVue, { i18next }]] },
    props: {
      namespace: 'mark',
      contentId: 'mark_liuxie',
      fallback: official('mark_liuxie'),
      context: { mark: { stack: 12 } },
    },
  })
  try {
    expect(wrapper.attributes('data-format-error')).toBeUndefined()
    expect(wrapper.text()).toBe('回合结束时受到12点伤害')
    await wrapper.setProps({ context: { mark: { stack: 0 } } })
    expect(wrapper.text()).toBe('回合结束时受到0点伤害')
    await wrapper.setProps({ context: {} })
    expect(wrapper.attributes('data-format-error')).toBeUndefined()
    expect(wrapper.text()).toBe('回合结束时受到{stack}点伤害')
  } finally {
    wrapper.unmount()
  }
})

it.each([
  ['skill_dafengche', '每次命中都有15%', '50%弱化对手物防1级'],
  ['skill_yinbofeidan', '每次命中都能使对手获得10点音波值', '使对手获得50点音波值'],
  ['skill_fushilianji', '每次命中附加25点固伤', '附加70点固伤'],
  ['skill_shandiandashe', '每次命中有10%概率使对手麻痹', '10%使对手麻痹'],
  ['skill_tianleiji', '每次命中有10%概率使对手昏迷', '10%使对手昏迷'],
  ['skill_dianshanleiming', '每次命中有10%概率使对手麻痹', '10%使对手麻痹'],
  ['skill_dianshanleiming', '对手麻痹时每次命中约20.63%使对手昏迷', '对手麻痹时50%使对手昏迷'],
  ['skill_linghunchenji', '2击时约5.13%，3击时约3.45%', '10%使对手沉默'],
  ['skill_erliandingquan', '每次命中10%弱化对手物防1级', '20%弱化对手物防1级'],
  ['skill_sanliandingquan', '每次命中10%弱化对手物防1级', '30%弱化对手物防1级'],
  ['skill_wuliandingquan', '每次命中10%弱化对手物防1级', '50%弱化对手物防1级'],
  ['skill_shiliandingquan', '每次命中10%弱化对手物防1级', '75%弱化对手物防1级'],
  ['skill_techaoshenzhanbo', '每次命中约7.17%同时强化', '20%同时强化'],
])('renders both multihit rules for %s', async (id, segmented, combined) => {
  const wrapper = preview(id, { combineMultihitPower: false })
  try {
    expect(wrapper.text()).toContain(segmented)
    await wrapper.setProps({ context: { combineMultihitPower: true } })
    expect(wrapper.text()).toContain(combined)
    expect(wrapper.text()).not.toContain('每次')
  } finally {
    wrapper.unmount()
  }
})
