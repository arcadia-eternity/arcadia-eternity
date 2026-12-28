import type { ContentIndex } from '@arcadia-eternity/battle/engine'
import { effectiveElements, Category } from '@arcadia-eternity/const'
import type { OriginalTrial, SkillTrial, TrialContext } from '../profile/trials'
import type { Member } from '../run/member'
import { initialFamilies } from './departure'
import { standardRoster } from './roster'
import { originalTrials, objectives } from './originalTrials.generated'
import { yiteBrawlGoal } from './yiteBrawlTrial'

function climax(member: Member, { facts, content }: TrialContext) {
  const finisher = facts.find(row => row.member === member.id)?.finisher
  return !!finisher && content.index.getSkill(finisher).category === Category.Climax
}

// The participant ids come from the host, not from the roster. Reserve pets
// and temporary transformations cannot impersonate a missing branch.
function formation(names: string, species: readonly string[], learners = species): SkillTrial {
  return {
    exclusive: true,
    learners,
    teamForms: species,
    hint: names + '同场出战，由该伙伴用必杀收尾',
    accepts(member, _, ctx) {
      if (!climax(member, ctx)) return false
      const forms = new Set(ctx.run.team.filter(m => ctx.facts.some(f => f.member === m.id)).map(m => m.species))
      return species.every(id => forms.has(id))
    },
  }
}

// The king's hidden moves are shipped by a separate trusted package.
// Accept any confirmed knockout by this wearer, including an effect kill.
const royal: [string, SkillTrial][] = [
  ['nishixingzhen', '超能', 'Psychic'],
  ['qingtianxiuluo', '暗影', 'Shadow'],
  ['shenglingmieshi', '风', 'Wind'],
  ['jinglingwangzhinu', '光', 'Light'],
].map(([skill, label, element]) => [
  'joseph-community:skill_' + skill,
  {
    exclusive: true,
    participants: true,
    learners: ['joseph-community:pet_yuese'],
    hint: '佩戴王者纹章击败' + label + '系对手',
    accepts: (m, e, { content, facts }) =>
      m.emblem === 'joseph-community:mark_emblem_wangzhe' &&
      !!facts
        .find(f => f.member === m.id)
        ?.defeated?.some(id =>
          e.enemies.some(
            enemy =>
              enemy.id === id &&
              effectiveElements(content.index.getSpecies(enemy.species), content.index.dualElements).includes(element),
          ),
        ),
  },
])

export const trialRules = new Map<string, SkillTrial>([
  [
    'skill_xuanfengduyandan',
    {
      learners: ['pet_dayanzai', 'pet_maoguai'],
      hint: '大眼仔与毛怪都可出战时，由该伙伴在首回合击败对手',
      exclusive: true,
      participants: true,
      accepts: (member, _, { run, facts }) =>
        !!facts.find(f => f.member === member.id)?.openingDefeat &&
        run.team.some(
          m => m.species === (member.species === 'pet_maoguai' ? 'pet_dayanzai' : 'pet_maoguai') && m.hp > 0,
        ),
    },
  ],
  [
    'skill_tongganyindiao',
    {
      learners: ['pet_duopuli'],
      hint: '首发，再由多摩或多摩桑换入击败对手',
      exclusive: true,
      participants: true,
      accepts: (member, _, { run, facts }) =>
        run.previousLead === member.id &&
        run.team.some(
          m =>
            ['pet_duomo', 'pet_duomosang'].includes(m.species) && facts.some(f => f.member === m.id && f.defeats > 0),
        ),
    },
  ],
  [
    'skill_binghuzhiwu',
    {
      learners: ['pet_duopuli'],
      hint: '多摩或多摩桑首发，再换入击败对手',
      exclusive: true,
      participants: true,
      accepts: (member, _, { run, facts }) =>
        run.team.some(m => m.id === run.previousLead && ['pet_duomo', 'pet_duomosang'].includes(m.species)) &&
        facts.some(f => f.member === member.id && f.defeats > 0),
    },
  ],
  [
    'skill_xiezuojieli',
    {
      learners: ['pet_ailudake'],
      hint: '在同一战换入至少 3 次',
      exclusive: true,
      participants: true,
      accepts: (member, _, { facts }) => (facts.find(f => f.member === member.id)?.switchedIn ?? 0) >= 3,
    },
  ],
  [
    'skill_mingwangmieshi',
    {
      learners: ['pet_sadan'],
      hint: '本局参战并获胜 30 次',
      exclusive: true,
      participants: true,
      progress: { kind: 'victories', goal: 30 },
      accepts: (_, __, ctx) => ctx.total >= 30,
    },
  ],
  ['skill_yitesanlianxing', formation('风、电、冰伊特', ['pet_fengyite', 'pet_dianyite', 'pet_bingyite'])],
  ['skill_guangyinghuanxiang', formation('光、暗伊特', ['pet_guangyite', 'pet_anyite'])],
  ['skill_miewangsanjiaozhen', formation('飞、沙、虫伊特', ['pet_feiyite', 'pet_shayite', 'pet_chongyite'])],
  ['skill_podibaolongzhan', formation('地、龙伊特', ['pet_diyite', 'pet_longyite'])],
  ['skill_chaoshenjunengbo', formation('超、神伊特', ['pet_chaoyite', 'pet_shenyite'])],
  [
    'skill_techaoshenzhanbo',
    formation('特、超、神伊特', ['pet_teyite', 'pet_chaoyite', 'pet_shenyite'], ['pet_teyite']),
  ],
  ['skill_yuansusanmangzhen', formation('草、水、火伊特', ['pet_caoyite', 'pet_shuiyite', 'pet_huoyite'])],
  [
    'skill_shengmoshizizhan',
    {
      learners: ['pet_kateluo', 'pet_kaluote'],
      teamForms: ['pet_kateluo', 'pet_kaluote'],
      hint: '同一战中卡特罗、卡罗特各施放一次必杀并取胜',
      exclusive: true,
      participants: true,
      accepts: (member, _, { run, facts, content }) =>
        ['pet_kateluo', 'pet_kaluote'].every(species =>
          run.team.some(
            m =>
              m.species === species &&
              (member.species !== species || member.id === m.id) &&
              facts
                .find(f => f.member === m.id)
                ?.moves.some(id => content.index.getSkill(id).category === Category.Climax),
          ),
        ),
    },
  ],
  [
    'skill_lingdangshouhu',
    {
      learners: ['pet_acai'],
      hint: '使用长鸣不止累计 10 次',
      exclusive: true,
      participants: true,
      progress: { kind: 'casts', id: 'skill_changmingbuzhi', goal: 10 },
      accepts: (_, __, ctx) => ctx.total >= 10,
    },
  ],
  [
    'skill_yitedaluandou',
    {
      learners: ['pet_zhanyite'],
      hint: `在「伊特大乱斗」事件中累计获胜 ${yiteBrawlGoal} 场，并解锁战伊特`,
      profileProgress: profile => `${profile.yiteBrawlWins ?? 0}/${yiteBrawlGoal}`,
      exclusive: true,
      // The friendly match and evolution chip settle this trial outside ordinary battles.
      accepts: () => false,
    },
  ],
  [
    'skill_jishuichuanliu',
    {
      learners: ['pet_akanasi'],
      hint: '一战消耗 2 层水纹震击，或累计消耗 4 层',
      exclusive: true,
      participants: true,
      progress: { kind: 'spent', id: 'mark_shuiwenzhenji', goal: 4 },
      accepts: (_, __, ctx) => ctx.amount >= 2 || ctx.total >= 4,
    },
  ],
  [
    'skill_ruodianbiaoji',
    {
      learners: ['pet_dilante'],
      hint: '累计消耗 4 层弱点记号',
      participants: true,
      progress: { kind: 'spent', id: 'mark_ruodianjihao', goal: 4 },
      accepts: (_, __, ctx) => ctx.total >= 4,
    },
  ],
  [
    'skill_dixiulazhinu',
    {
      learners: ['pet_dilante', 'pet_xiuluosi', 'pet_laaoye'],
      hint: '三主宠同场出战首领战，由该伙伴用必杀击败最后一名对手',
      exclusive: true,
      accepts(member, encounter, ctx) {
        if (!['leader', 'champion', 'final'].includes(encounter.kind) || !climax(member, ctx)) return false
        const families = new Set(
          ctx.run.team
            .filter(m => ctx.facts.some(row => row.member === m.id))
            .map(m => ctx.content.forSpecies(m.species)?.id),
        )
        return initialFamilies.every(id => families.has(id))
      },
    },
  ],
  [
    'skill_yazhi',
    {
      learners: ['pet_akanasi'],
      hint: '用反射水盾反弹击败对手',
      exclusive: true,
      participants: true,
      accepts(member, _, { facts }) {
        const row = facts.find(r => r.member === member.id)
        return (
          !!row?.moves.includes('skill_fansheshuidun') &&
          !!row.effects?.includes('effect_mark_reflect_quarter_hp_loss_capped_at_145')
        )
      },
    },
  ],
])

// Each installed move has exactly one source tier regardless of the order
// of evolution branches or learnset rows. Named exceptions take precedence.
export function hiddenTiers(index: ContentIndex, hidden: readonly string[]) {
  const common: string[] = [],
    rare: string[] = [],
    trial: string[] = []
  for (const id of [...new Set(hidden)].sort()) {
    const move = index.getSkill(id)
    if (trialRules.get(id)?.exclusive || royal.some(([key]) => key === id)) trial.push(id)
    else if (id === 'skill_ruodianbiaoji' || move.category === Category.Climax || move.power >= 100) rare.push(id)
    else common.push(id)
  }
  // A one-tier egg pool still needs an ordinary roll for its family.
  if (!common.length) common.push(...rare.splice(0))
  return { common, rare, trial }
}

export function installedTrials(index: ContentIndex, forms: Iterable<string> = Object.values(standardRoster).flat()) {
  const selected = new Set(forms)
  const species = new Map(index.species.filter(s => selected.has(s.id) && !s.battleOnly).map(s => [s.id, s]))
  const rules = new Map<string, SkillTrial>()
  for (const [id, rule] of [...trialRules, ...royal]) {
    const learners = rule.learners?.filter(form => species.has(form))
    if (learners?.length) rules.set(id, { ...rule, learners })
  }
  const originals = new Map<string, Map<string, OriginalTrial[]>>()
  for (const [form, skill, , kind, goal, argument, other] of originalTrials) {
    const member = species.get(form)
    if (!member?.learnable_skills.some(m => m.hidden && m.skill_id === skill)) continue
    const learns = (id: string) => member.learnable_skills.some(m => m.skill_id === id)
    let trial: OriginalTrial
    switch (kind) {
      case 'weatherDefeat':
        if (
          !index.marks.some(mark => mark.id === argument && mark.config?.mutexGroup === 'weather') ||
          (other && !learns(other))
        )
          continue
        trial = { kind, goal, mark: argument, id: other }
        break
      case 'comboDefeat':
        if (!learns(argument) || !learns(other)) continue
        trial = { kind, goal, moves: [argument, other] }
        break
      case 'lowHpDefeat':
        if (argument !== '1/4' && argument !== '1/8') continue
        trial = { kind, goal, denominator: argument === '1/4' ? 4 : 8 }
        break
      case 'roundVictory':
        trial = { kind, goal, rounds: Number(argument) }
        break
      case 'direct':
      case 'casts':
      case 'castVictories':
        if (!learns(argument)) continue
        trial = { kind, goal, id: argument }
        break
      default:
        trial = { kind, goal }
    }
    const byForm = originals.get(skill) ?? new Map<string, OriginalTrial[]>()
    byForm.set(form, [...(byForm.get(form) ?? []), trial])
    originals.set(skill, byForm)
  }
  for (const [form, skill, , task, goal, args, label, reason] of objectives) {
    const member = species.get(form)
    if (!member?.learnable_skills.some(m => m.hidden && m.skill_id === skill)) continue
    const byForm = originals.get(skill) ?? new Map<string, OriginalTrial[]>()
    byForm.set(form, [...(byForm.get(form) ?? []), { kind: 'objective', task, goal, args, label, reason }])
    originals.set(skill, byForm)
  }
  for (const [skill, original] of originals)
    rules.set(skill, { ...(rules.get(skill) ?? { hint: '', accepts: () => false }), original })
  return rules
}
