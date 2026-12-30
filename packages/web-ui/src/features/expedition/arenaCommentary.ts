import { BattleMessageType as Event, type PlayerBattleMessage } from '@arcadia-eternity/const'
import type { ArenaCue } from './arenaSounds'

// Use only messages already applied on the stage. Replaying the short log also
// handles fast-forward, remounts and multiple strikes delivered in a single tick.
export function arenaCommentary(id: string, log: readonly PlayerBattleMessage[]) {
  const sounds: ArenaCue[] = []
  let line = ''
  let move = ''
  let skill = ''
  let reflection = ''
  let hits = 0
  let replay: number | undefined
  let envelopes = ''
  let threes = 0
  let missedThree = false
  let letters = 0
  let missedLetter = false
  let reflected = false
  const calls = new Map<string, string>()
  let charged = false
  let flight: string | undefined
  let firstRelay = true
  for (const m of log) {
    // The spectator feed strips Damage.result. The source still identifies the
    // actual skill or mark, even when a reflection consumes its mark first.
    if (m.type === Event.MarkApply && m.data.baseMarkId === 'mark_fanshe') reflection = m.data.mark.id
    if (m.type === Event.SkillUse) {
      move = m.data.baseSkill
      skill = m.data.skill
      hits = 0
      if (id === 's16') {
        if (move === 'skill_woyaobianqiang') sounds.push('dribble')
        // Leave the replay up through the drive, until the next punch takes over.
        if (move === 'skill_xiagouquan' || (m.turn ?? 0) > 3) replay = undefined
        if (move === 'skill_zhunbeidongzuo') line = '二十四号正在热身。队医正在给詹姆斯做准备工作。'
        if (move === 'skill_danhansanfen' && ++threes === 2) {
          sounds.push('whatNow')
          line = '詹姆斯又一次站在三分线外。'
        }
      }
      if (id === 's17') {
        if (move === 'skill_rejiasu') {
          flight = m.data.user
          sounds.push('rotor')
          line = '「塔台提醒，前方有山。」「收到，正在加速。」'
        }
        if (move === 'skill_feikongluoxuanzhan') {
          sounds.push('whirlwind')
          line = '机舱里传来一声「哼，想逃？闪电旋风劈！」'
        }
        if (move === 'skill_xiezuojieli' && firstRelay) {
          firstRelay = false
          sounds.push('nooo')
          line = '「塔台，谁来接机？」埃鲁达克举起了两只手。'
        }
      }
      if (id === 's18') {
        if (move === 'skill_youzhengbianma') {
          sounds.push('online')
          line = '信封上的邮戳已经褪色了。2009.07.16'
        }
        if (move === 'skill_guoshixinjian') {
          sounds.push('inbox')
          line = '贾君鹏，你妈妈喊你——'
        }
        if (move === 'skill_huijiachifan') {
          sounds.push('slurp')
          line = missedLetter ? '信从头顶飞过去了。贾君鹏还是回家吃饭了。' : '贾君鹏使用了【回家吃饭】！'
        }
        if (move === 'skill_jiajixinjian') {
          sounds.push('nudge')
          line = '第二封信就两个字。「现在。」'
        }
        if (move === 'skill_putongxinjian') {
          letters++
          line = ''
          envelopes = ''
        }
      }
      if (id === 's19' && move === 'skill_qilingruoxiao') line = '双方十分熟悉。布鲁托甚至没看对面是谁。'
      if (id === 's20') {
        if (m.turn === 1) line = '双方正在交换姓名。'
        if (m.turn === 2) line = '双方体力全满。第一排已经空了。'
        if (m.turn === 3 && (move === 'skill_changmingbuzhi' || move === 'skill_tianhuo')) {
          calls.set(m.data.user, move)
          if (calls.size === 2) {
            if (new Set(calls.values()).size > 1) line = '一只喊老吴，一只冲它哈。隔壁摊主放下了手里的扇子。'
            else {
              sounds.push('duet')
              line = '异口同声。隔壁摊主手里的孜然撒多了。'
            }
          }
        }
        if (m.turn === 4) line = '隔壁摊主翻过了护栏。'
      }
    }
    // This match has no revives. Cue on the visible loss of the last HP
    // before the KO banner, with PetDefeated covering non-damage knockouts.
    if (
      id === 's17' &&
      flight &&
      ((m.type === Event.Damage && m.data.target === flight && m.data.currentHp === 0 && m.data.hpLoss) ||
        (m.type === Event.PetDefeated && m.data.pet === flight))
    ) {
      sounds.push('mayday')
      line = '「Mamba out.」'
      flight = undefined
    }
    if (id === 's19' && m.type === Event.Transform && m.data.toBase === 'pet_shugenshizhe') {
      sounds.push('glint')
      line = ''
    }
    if (m.type === Event.SkillMiss && m.data.skill === skill) {
      if (id === 's16' && move === 'skill_danhansanfen') {
        if (threes === 1) missedThree = true
        sounds.push('bruh')
      }
      if (id === 's17' && move === 'skill_lumangchongzhuang') line = '这是本次飞行最成功的一次操作。'
      if (id === 's18' && move === 'skill_guoshixinjian') missedLetter = true
      if (id === 's19' && move === 'skill_tizhongyapo' && m.turn === 3) line = '这是布鲁托职业生涯中第一次主动让座。'
    }
    if (m.type === Event.Damage) {
      const { source, hpLoss } = m.data
      if (id === 's19' && source === reflection && hpLoss) {
        reflected = true
        sounds.push('thorns')
        line = '布鲁托坐下了。布鲁托站起来了。'
      }
      if (source !== skill || m.data.target === m.data.actorId) continue
      hits++
      if (id === 's16') {
        if (move === 'skill_xiaxiaxiagouquan') {
          if (hits === 3) {
            replay = hpLoss
            sounds.push('elbow')
          }
          line =
            hits < 3
              ? '詹姆斯正在申请回放。'
              : missedThree
                ? '詹姆斯打铁，二十四号打人。双方都有清脆的响声。'
                : '詹姆斯命中了三分，二十四号命中了詹姆斯。一、二、肘！'
        }
        if (move === 'skill_yongmengyizhuang') charged = true
        if (move === 'skill_xiagouquan' && charged) line = '裁判一边比画进攻犯规，一边往后退。双方都在跟着他比画。'
      }
      if (id === 's17' && move === 'skill_taitanzhinu' && hpLoss === 0) {
        sounds.push('huh')
        line = '泰坦之怒，零点伤害。「塔台，刚才那座山是不是在笑？」'
      }
      if (id === 's18' && move === 'skill_putongxinjian' && letters === 1) {
        envelopes = '贾君鹏'.slice(0, hits)
        sounds.push('ping')
      }
      if (id === 's19' && move === 'skill_qilingruoxiao' && hpLoss) sounds.push('seat')
      if (id === 's19' && reflected && move === 'skill_chongfeng') line = '布鲁托决定，剩下的比赛站着打。'
    }
  }
  return { line, replay, envelopes, sounds }
}
