import { readFileSync } from 'node:fs'
import { parse } from 'yaml'
import { createOfficialContentIndex } from '@arcadia-eternity/data-pack-base/metadata'
import { registerExpedition, type ExpeditionContent, type Family } from '../src/content'
import type { Campaign } from '../src/run/state'
import { restore } from '../src/save'
const base = new URL('../../../packs/base/', import.meta.url)
export const data = JSON.parse(readFileSync(new URL('dist/content.json', base), 'utf8')).data
export const index = createOfficialContentIndex(data, 'base-integration')
export const { groups, relations } = parse(readFileSync(new URL('content-groups.yaml', base), 'utf8'))
// Distribution fixtures use real families and moves. No final balance choices in the engine.
const entry = (name: string, tier: NonNullable<Family['egg']>['tier'], weight = 1): Family => ({
  id: name,
  starter: 'pet_' + name,
  cost: 3,
  discounts: [{ price: 2, cost: 2 }],
  common: [],
  rare: [],
  trial: [],
  egg: { tier, weight, candy: 2 },
})
export const config = {
  revision: 'integration-1',
  natures: ['Hardy', 'Modest'],
  families: [
    {
      ...entry('dilan', 'rare'),
      common: ['skill_shuihuajianshe', 'skill_yanmo'],
      rare: ['skill_ruodianbiaoji'],
      trial: ['skill_dixiulazhinu'],
    },
    entry('xiuxiu', 'rare'),
    entry('laao', 'common'),
    entry('buer', 'epic'),
    entry('lanmiao', 'legendary'),
    entry('maoguai', 'legendary'),
    entry('xiaoshugen', 'special', 7),
    entry('qilu', 'special'),
    { ...entry('sadan', 'legendary'), egg: undefined },
  ],
}
export const content = registerExpedition(index, groups, config)

export function auditCampaign(game: ExpeditionContent, campaign: Campaign) {
  const owner = { platform: 'lamp', account: 'audit' } as const
  const save = { format: 'arcadia.expedition', version: 1, owner, sequence: 1, revision: game.revision, campaign }
  restore(game, owner, save, 'audit')
}
