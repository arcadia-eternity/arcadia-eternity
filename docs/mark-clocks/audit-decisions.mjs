import assert from 'node:assert/strict'

const group = (reason, ids) =>
  ids
    .split(/\s+/)
    .filter(Boolean)
    .map(id => [id, reason])

export const roundClocks = new Map([
  ...group(
    '周期效果在 TurnEnd、扣减前结算',
    `
    mark_nishui mark_shaoshang mark_dongshang mark_zhongdu mark_liuxie mark_manxingduyao
    mark_huifu mark_jingyangshengxi mark_huifu_1_16 mark_huifu_50_per_turn mark_leishenjuexing mark_fanjiyizhi
  `,
  ),
  ...group(
    '自然到期触发独立的结算、状态链或延迟效果',
    `
    mark_jishengzhadan mark_shiyanzhiyue mark_dingshizhadan mark_shijianzhadan
    mark_qianglipenti mark_chaojipenti mark_lanzui mark_kuanghuanqu mark_nuoji_dongfeng_countdown
  `,
  ),
  ...group('自然到期的状态链末段，技能在此窗口内读取状态', 'mark_penti'),
  ...group(
    '原文明确为回合窗口，效果以该窗口判定',
    `
    mark_shiquxiujue mark_shiqutingjue mark_longlinjia mark_buxieanguang
    mark_huixin_crit_rate mark_taohongyinji mark_hongxinlianjie mark_abuzhiyuan mark_qingfengzhiwu
    mark_tanhuangtizhi mark_nuoji_nbjihua
  `,
  ),
  ...group('同回合先出手才施加，且保留当回合末到期', 'mark_shanduo mark_qitiao mark_guangzhidun'),
  ...group(
    '通过回合数修改器或明确回合数的施加来源决定时限',
    `
    mark_yanhuo mark_baozou mark_mianyiruohua mark_mianyiyichang mark_xuanyun
    mark_mianyibuliang mark_zhaocai mark_jinbao
  `,
  ),
])

const action = (previousDuration, duration, bind = 'owner') => ({
  previousDuration,
  duration,
  durationClock: { kind: 'petAction', bind },
})
export const shortlistMigrations = new Map([
  ['mark_pofang', action(6, 5, 'source')],
  ['mark_shahezhili', action(6, 5)],
  ['mark_xingzhihui', action(5, 5)],
  ['mark_xunjie', action(5, 5)],
  ['mark_chuansuoweilai', action(2, 1)],
  ['mark_chihuan', action(5, 5)],
  ['mark_wulicao', action(3, 3)],
  ['mark_exin', action(3, 3)],
  ['mark_shiming', action(3, 3)],
  ['mark_bizhong', action(5, 5)],
  ['mark_weilibianhua', action(5, 5)],
  ['mark_guangxiansuoding', action(3, 3)],
  ['mark_xudian', action(2, 2)],
  ['mark_xingzhili', action(5, 5)],
  ['mark_hunzhuoshuiyu', action(5, 5)],
  ['mark_jingshenshikong', action(4, 3)],
  ['mark_zhenshihuanxiang', action(4, 3)],
  ['mark_xuruoshuipao', action(5, 5)],
  ['mark_shiquweijue', action(5, 5)],
  ['mark_zhengfa', action(3, 3)],
])

export const unconditionalDenialMigrations = new Map([
  ...'mark_meihuo mark_haipa mark_tanhuan mark_hunmi mark_shuimian mark_shihua mark_zhixi mark_bingdong mark_taobi'
    .split(' ')
    .map(id => [id, action(3, 2)]),
  ['mark_xuankong', action(1, 2)],
  ['mark_lijie', action(1, 2)],
])

export const conditionalDenials = new Map([
  ['mark_mabi', { effect: 'effect_mark_40probability_stun', duration: 5, reason: '每次技能检查保留 40% 禁招' }],
  ['mark_chenmo', { effect: 'effect_mark_taunt', duration: 3, reason: '仅禁止属性技能' }],
  [
    'mark_jingu',
    { effect: 'effect_mark_physical_stun', duration: 3, reason: '仅禁止物攻技能；持有人出招时设必中优先级 1' },
  ],
])

export const roleMigrations = new Map([
  ['mark_kongju', action(3, 2)],
  ['mark_xueruoshuipao', action(5, 4, 'source')],
])

export const actionMigrations = new Map([
  ...shortlistMigrations,
  ...unconditionalDenialMigrations,
  ...[...conditionalDenials].map(([id, { duration }]) => [id, action(duration, duration)]),
  ...roleMigrations,
])

export const nextRoundMigrations = new Map(
  `
  mark_guanghuizhiying mark_anhunqu mark_yishouzhuangong mark_meijiuyouhuo mark_shiqieshi
  mark_tefongfantan_atongtie mark_wugongjianban_atongtie mark_shuxingshixiao_atongtie
  mark_zuogu mark_youpan mark_zhanqian mark_yanghou mark_fengkuangdaocao
`
    .trim()
    .split(/\s+/)
    .map(id => [
      id,
      {
        previousDuration: 2,
        duration: 1,
        durationClock: { kind: 'globalRound', start: 'nextRound' },
      },
    ]),
)

export function expectedCurrentMark(mark) {
  const migration = actionMigrations.get(mark.id) ?? nextRoundMigrations.get(mark.id)
  if (migration) {
    assert.equal(mark.config.duration, migration.previousDuration, mark.id)
    assert.equal(mark.config.durationClock, undefined, mark.id)
    const { duration, durationClock } = migration
    return { ...mark, config: { ...mark.config, duration, durationClock } }
  }
  return roundClocks.has(mark.id)
    ? { ...mark, config: { ...mark.config, durationClock: { kind: 'globalRound' } } }
    : mark
}

export const unresolvedClocks = new Map([
  ...group('销毁从 status 标签抽样，含自然到期和提前清除。确认异常/不良分类与销毁条件', 'mark_zuzhou'),
  ...group('通过技能检查后才触发自伤；一回合内后手施加可能零次触发，动作计数会改变此情形', 'mark_hunluan'),
  ...group(
    '受伤时可多次反弹；持有人尝试可以先于来袭，按合格受伤次数则在等待时保留反弹',
    'mark_fantan mark_yurenfantan mark_niandongfanshe',
  ),
  ...group(
    '按来袭伤害类别减伤；持有人尝试与对手攻击可能顺序互换，多段可重复获得减伤',
    'mark_rouhua mark_yinghua mark_bihu mark_shengyou mark_yihuopingzhang mark_zhaomingdan',
  ),
  ...group(
    '在 OnBeforeAddMark 拦截指定类别，可同回合响应多次；自身行动与来袭印记独立',
    'mark_gongzheng mark_mingshi mark_anfu',
  ),
  ...group('受攻击后有概率给伤害来源施加印记；行动、受击、通过概率为三个边界', 'mark_judushenti mark_huohuaquti'),
  ...group('技能施加印记但未挂载先制操作，文案描述概率与生效次数；需先确认缺失机制', 'mark_suijixianzhi'),
  ...group('与心之印记共享标签，实际消耗路径精确匹配心之印记 ID；需确认哪些技能应承认其替代关系', 'mark_xuehongyinji'),
  ...group('BeforeRageGain 限制每次怒气收入，回合怒气也可能触发；自身出招次数不覆盖全部来源', 'mark_xinlingzhiyue'),
  ...group('当前在持有人出招时设必中优先级 1，冰弧之舞另读对方活动位印记；需决定两侧的覆盖窗口', 'mark_yinzhiwang'),
  ...group('计时占位有定义但无挂载、无 TS 字面使用、无描述；缺少可核实触发事件', 'mark_damage_counter'),
  ...group(
    '有来袭闪避及伤害放大条件，窗口内可能分别覆盖不同类别；按自身尝试或只按实际闪避扣期会改变两侧覆盖',
    'mark_guanghua mark_lingqiao mark_houkongfan',
  ),
  ...group('伤害计算减免；无攻击回合仍过期，按受击次数或自身尝试会改变防御窗口', 'mark_fenshen mark_jueduifangyu_lulu'),
  ...group(
    '创建时绑定闪避属性；尝试、被瞄准、闪避成功均为不同消费边界，当前只按在场回合',
    'mark_fenshenhying mark_shanbitisheng',
  ),
  ...group('伤害结算后按实际失血自伤；等待和落空不触发但仍扣期，多次命中可多次触发', 'mark_jingshencuoluan'),
  ...group('时间炸弹、伤害减免和能力等级变更读取持有状态；没有单一合格用途可作计数边界', 'mark_shijianfaze'),
  ...group(
    '只在致死伤害流程中有作用，可同回合早于或晚于持有人的尝试；攻击不足致死仍按回合老化',
    'mark_shiguangchongsheng',
  ),
  ...group('受伤条件满足才扣对手怒气；若按合格受伤次数计时，超过阈值、未受击和等待会延长窗口', 'mark_lingtongchuanda'),
  ...group('伤害替换只拦必杀；按必杀次数计能跨回合保留，按持有人尝试可能提前移除', 'mark_hanshuangpingzhang'),
  ...group('换场事件清怒，正常等待时照样变老；选择换宠是生命周期事件，不能代替期限', 'mark_shuanghunxuanlv'),
  ...group('无挂载，庞胖特性在 TurnEnd 读醉酒状态，技能可另行消费；需确认两种入口的覆盖', 'mark_weizui'),
  ...group('每次 OnBeforeHeal 拦截治疗，时钟与出招、回合或伤害引发治疗的来源独立', 'mark_xianzubinghun'),
  ...group('对手技能通过检查后可闪避；持有人动作可能结束在对手行动前，等待也会自然到期', 'mark_haixiuduobi'),
  ...group('受到攻击技能伤害后独立抽取反击概率；一次尝试可有多段，触发次数无自然扣期语义', 'mark_fangong'),
  ...group(
    '在伤害替换中检查伤害类别与阈值；等待或非合格攻击仍计回合，特殊反射另有成功消费路径',
    'mark_wulixishou_atongtie mark_teshufanshe_atongtie',
  ),
  ...group('通过技能检查的属性技能才给对手怒气；其他技能或等待不触发但仍扣期', 'mark_jinu_atongtie'),
  ...group('OnHit 恢复怒气；落空或等待仍扣期，多段的命中阶段与技能尝试不等同', 'mark_badu_fankangyishi'),
  ...group('OnMiss 且符合闪避条件才回满怒气；回合内没有合格闪避也会到期', 'mark_manhuinuqi'),
])

export function clockDecision(mark) {
  if (mark.config?.persistent !== false) {
    if (mark.id === 'mark_zhunbeidongzuo')
      return {
        status: '保留',
        reason:
          '永久到下一次通过检查的非属性技能；AfterUseSkillCheck 增威、设必中并消耗 1 层，等待和属性技能不消费，换场移除',
      }
    const reason = mark.config?.duration > 0 ? '正数被 persistent 覆盖，保留原始配置' : '保留永久或缺省配置'
    return { status: '保留', reason }
  }
  if (roundClocks.has(mark.id))
    return {
      status: 'globalRound',
      reason: roundClocks.get(mark.id),
    }
  if (actionMigrations.has(mark.id)) {
    const { duration, durationClock } = actionMigrations.get(mark.id)
    const status = `petAction / ${durationClock.bind} · ${duration}`
    if (mark.id === 'mark_kongju')
      return { status, reason: '按持有人窗口扣期，保留技能检查随机换招和实际失血至少 100 时提前解除' }
    if (mark.id === 'mark_xueruoshuipao')
      return { status, reason: '施加方同侧窗口计数，换宠和等待均扣期，持有人后备时暂停，保留两层上限及来袭增伤' }
    const conditionalDenial = conditionalDenials.get(mark.id)
    const reason =
      mark.id === 'mark_pofang'
        ? '施加方共用常规行动窗口，同队重施按 max 合并为单个印记，施加者退场后仍随己方窗口推进'
        : mark.id === 'mark_taobi'
          ? '禁招和免伤共用两个持有人常规行动窗口，等待也扣期'
          : unconditionalDenialMigrations.has(mark.id)
            ? '持有人常规行动窗口计数，包含等待和被阻止的出招。保留提前解除与关联效果'
            : conditionalDenial
              ? `持有人常规行动窗口计数，等待和未被拦截的常规窗口均扣期。${conditionalDenial.reason}`
              : '按持有人常规行动窗口计数，等待计期，额外技能不追加窗口。详见批次迁移记录'
    return { status, reason }
  }
  if (nextRoundMigrations.has(mark.id))
    return {
      status: 'globalRound / nextRound',
      reason: '基线 2 回合改为 1 个合资格在场回合。跳过施加回合扣减，保留原本的兑现阶段',
    }
  return {
    status: '待审',
    reason: unresolvedClocks.get(mark.id),
  }
}
