# 在环境中启用双属性和合体

两个开关分别生效，省略时都关闭。在环境管理的机制设置中勾选，或在环境的 `rules` 下填写以下字段。

```yaml
schemaVersion: 2
mechanics:
  dualElements: true
  fusion: true
```

## 给精灵加第二套属性

基础包和社区包共用种族字段。给已有精灵保留 `element`，再补一行 `elements`。表中每行都可以独立使用。

| 种族字段                                          | 关闭双属性 | 开启双属性 |
| ------------------------------------------------- | ---------- | ---------- |
| `element: Fire`                                   | 火         | 火         |
| `element: Normal` 和 `elements: [Fire, Electric]` | 普通       | 火、电     |
| 只写 `elements: [Fire, Electric]`                 | 火         | 火、电     |

`elements` 必须包含两个不同的、在环境中已注册的属性 ID。只写双属性时把希望回退到的属性放在第一位。开启后，单属性回退值不再参与这只精灵的属性判定。

技能仍有一个属性。命中自身任一属性时，本系加成只算一次。防守时将两格克制倍率相乘。例如在默认表中，地面攻击火、电精灵时为 4 倍。若一格为 0，结果就是 0。

写效果时用 `pet.elements.includes('Fire')` 判断当前是否含火属性。战斗中的 `pet.element` 表示当前第一属性。读取种族定义时，用 `effectiveElements(species, enabled)` 解析当前环境的有效属性。战斗消息只在可见的双属性精灵上附带 `elements`。

## 用 effect 触发合体

种族只需配置结果形态的基础数据和 `battleOnly: true`。触发时机、搭档、结果种族和技能都由效果代码决定。以下基础包示例让两只精灵都能发起合体，只有命中时才合体。

```ts
import { conditions, defineEffects, EffectTrigger, ops, targets } from '@arcadia-eternity/battle/authoring'

const partner = targets.ownerPet
  .select(pet => {
    if (pet.base.id === 'pet_a') return 'pet_b'
    if (pet.base.id === 'pet_b') return 'pet_a'
    return ''
  })
  .first()

const effects = defineEffects({
  effect_skill_require_fusion_partner: {
    triggers: [EffectTrigger.OnDetermineSelections, EffectTrigger.BeforeUseSkillCheck],
    apply: targets.sourceSkill.apply(ops.requireFusionPartner(partner)),
  },
  effect_skill_fuse_after_hit: {
    triggers: [EffectTrigger.SkillUseEnd],
    when: ctx => conditions.selfUsesSkill(ctx) && ctx.parent.landedHitCount > 0,
    apply: targets.ownerPet.apply(
      ops.fuse(partner, (first, second) => ({
        species: 'pet_joint',
        baseStats: { atk: Math.floor((first.baseStats.atk + second.baseStats.atk) / 2) },
        element: first.element,
        elements: first.element === second.element ? undefined : [first.element, second.element],
        skills: [...new Set([...first.skills.slice(0, 2), ...second.skills.slice(0, 2)])],
        ability: second.ability,
        emblem: first.emblem,
        maxHp: first.maxHp + second.maxHp,
        currentHp: first.currentHp + second.currentHp,
        marks: ['mark_joint_timer'],
      })),
    ),
  },
})
```

在基础包的 `@effectGroup` 中返回这组效果，在技能上引用它们。

```yaml
effect:
  - effect_skill_require_fusion_partner
  - effect_skill_fuse_after_hit
```

社区包使用 [Effect SDK](effect-sdk.md) 的 `@effect`、`@on` 和 `behaviors`。在 `@on(EffectTrigger.SkillUseEnd)` 的回调中可以这样使用同一操作，`content.id` 负责解析包内 ID。

```ts
if (conditions.selfUsesSkill(ctx) && ctx.parent.landedHitCount > 0) {
  targets.ownerPet.apply(ops.fuse(content.id('pet_b'), content.id('pet_joint'), { skills: [content.id('skill_a')] }))(
    ctx,
  )
}
```

如果只想让普通攻击附带合体，省略第一个效果。这样缺少搭档或未启用合体时，攻击仍会正常结算。两个操作的搭档参数都可直接传入种族 ID。结果技能列表包含 1 至 5 个不同的技能。只读目录不会执行效果代码，运行时会在替换队伍前解析结果种族和技能。

- 发起者和同队搭档必须存活、保持原形且尚未合体。默认按队伍顺序查找后备。自动行动的友军不能作为素材。
- 示例在至少命中一次时请求合体。技能事件中的合体请求在本次技能结束后执行。合体占据发起者的场上位置，双方退出本场可用队伍，不触发击败。结果以新的战斗 ID 入场，保留双方来源，后手攻击可以命中新实体。

## 双打场上合体

把以下两个效果挂到同一招。示例中，发起者支付技能本身的怒气，场上搭档另付 50。若要双方各付 50，技能的 `rage` 也填 50。技能命中后把两者的剩余怒气合并，最高为发起者的怒气上限。

```ts
const fieldEffects = defineEffects({
  effect_skill_require_field_partner: {
    triggers: [EffectTrigger.OnDetermineSelections, EffectTrigger.BeforeUseSkillCheck],
    apply: targets.sourceSkill.apply(
      ops.requireFusionPartner(partner, {
        partnerPosition: 'field',
        action: 'both',
        speed: 'slower',
        partnerRageCost: 50,
      }),
    ),
  },
  effect_skill_join_field_after_hit: {
    triggers: [EffectTrigger.SkillUseEnd],
    when: ctx => conditions.selfUsesSkill(ctx) && ctx.parent.landedHitCount > 0,
    apply: targets.ownerPet.apply(
      ops.fuse(partner, (first, second) => ({
        species: 'pet_joint',
        skills: ['skill_a', 'skill_b'],
        rage: Math.min(first.maxRage, first.rage + second.rage),
        switchOut: 'separate',
      })),
    ),
  },
})
```

`ops.requireFusionPartner` 在选招时决定是否需要第二条指令，在出手时复查搭档。已经锁定的场上搭档倒下、被换走或怒气不足时，本次出招失败，双方都不扣怒。即使后备有同种精灵也不会改用它。出手后未命中仍支付费用，示例中的命中条件决定是否合体。

| 选招选项          | 含义                                                                                                                   |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `partnerPosition` | 默认 `'reserve'` 只找后备。`'field'` 只找另一位出战者。`'either'` 优先找场上搭档，没有时再找后备                       |
| `action`          | 场上默认 `'both'`，首位选招后同时锁定双方行动。改用 `'actor'` 可分别选招，已完成的行动保留，合体后未执行的素材行动跳过 |
| `speed`           | 默认 `'actor'` 使用发起者的速度。`'slower'` 使用两者中较慢的速度。技能优先度照常生效                                   |
| `partnerRageCost` | 场上搭档的额外怒气消耗，默认 0。后备不支付费用                                                                         |

技能中的 `ops.fuse` 会沿用这次出招锁定的场上搭档。独立触发的特性或印记可以写 `ops.fuse(partner, build, { partnerPosition: 'field' })` 或 `ops.fuse(partner, 'pet_joint', { skills: ['skill_a'] }, { partnerPosition: 'field' })`。独立触发不会追溯修改已经提交的选招。回调通过 `second.deployed` 区分场上与后备搭档。

场上合体占据两个站位，只行动一次、只获得一次回合怒气。后手技能锁定任一素材时都会命中合体。没有后备补入被占用的站位。合体的 `rage` 默认沿用发起者所在位置的怒气。解体默认恢复各自冻结时的怒气，也可以用 `ops.separate(joined => ({ first: { rage: Math.ceil(joined.rage / 2) }, second: { rage: Math.floor(joined.rage / 2) } }))` 重新分配。

- 场上合体的 `switchOut` 默认 `'locked'`。选 `'separate'` 时，换下会让替补接管发起者位置，搭档恢复到另一格。`OnOwnerSwitchOut` 仍可指定恢复策略。
- 场上直接解体时双方回到原位，`active` 选择前排。若合体倒下且没有效果解体，素材继续冻结，存活后备依次补位。
- 与后备合体只占一个站位，另一位队友照常行动，换下规则仍由普通效果控制。

## 合体时保存什么

`first` 是发起者，`second` 是搭档。回调读取双方的战斗数据副本，包含 ID、种族、等级、种族值、属性、技能 ID、特性、纹章、生命值和印记。印记提供 ID、层数和剩余时间，能力等级还提供对应的能力和有符号等级。引擎只保存结算结果，回放无需序列化回调。

两只素材保留原实例，暂时移出可用队伍。技能、印记、能力等级和效果状态都保存在战斗快照中。冻结期间它们不触发效果，印记暂停计时，来源于它们的修正暂停生效。合体使用新实例，合体期间得到的印记不会自动转给素材。

| 合体选项              | 省略时的行为                                                                                           |
| --------------------- | ------------------------------------------------------------------------------------------------------ |
| `baseStats`           | 未指定的项沿用结果种族。等级、学习力、个体值、性格沿用发起者                                           |
| `element`、`elements` | 都省略时沿用结果种族。若覆盖属性，仍按环境开关解析，只有双属性时回退到第一项                           |
| `ability`、`emblem`   | 各取结果种族的第一项。传 `null` 可明确取消                                                             |
| `maxHp`               | 根据合体种族值计算                                                                                     |
| `currentHp`           | 用两只素材的当前生命总和除以生命上限总和，按比例折算并向上取整。指定值不能超过合体上限，超出部分会截去 |
| `marks`               | 不额外添加印记。指定时按顺序走普通印记施加流程                                                         |

## 解体和击败

`targets.ownerPet.apply(ops.separate())` 恢复原队伍顺序、双方冻结时的生命和印记，默认由发起者出战。静态选项和回调都可用。以下效果可挂在上面的 `mark_joint_timer` 上。印记配置 `duration`、`persistent: false` 和 `durationClock: { kind: globalRound, start: nextRound }` 后，会从下一回合开始按正常的场上印记时钟倒计时。

```ts
const exitEffects = defineEffects({
  effect_mark_separate_on_expiry: {
    triggers: [EffectTrigger.OnMarkDurationEnd],
    apply: targets.ownerPet.apply(
      ops.separate((joined, first, second) => ({
        first: { hp: Math.ceil((first.maxHp * joined.currentHp) / joined.maxHp), stages: 'clear' },
        second: { hp: second.currentHp, marks: 'restore' },
        active: 'second',
      })),
    ),
  },
  effect_mark_separate_before_defeat: {
    triggers: [EffectTrigger.BeforeDefeat],
    when: conditions.ownerIsDefeated,
    apply: targets.ownerPet.apply(ops.separate({ first: { hp: 1 }, second: { hp: 1 } })),
  },
})
```

- 每只素材可单独设置 `hp`、`rage`、`marks` 和 `stages`。生命限制在 0 到自身上限，0 表示倒下，不额外派发击败。能力等级与普通印记都支持 `'restore'` 和 `'clear'`。普通印记还可传要保留的 ID 列表，清理不会移除素材的特性和纹章。
- `active` 可选 `'first'` 或 `'second'`。指定者倒下时优先派另一只存活的素材。两只都倒下时走正常补位或战斗结束流程。后备解体不改变当前出战者，双打只替换合体占据的位置。
- `BeforeDefeat` 解体替代本次击败，不记击败奖励。改用 `OnDefeat` 则先记录一次合体被击败，等该阶段的效果都执行完再解体。同一阶段对同一合体只采纳首个解体请求。两处都不处理时，倒下的是合体，素材继续冻结。
- 在 `OnOwnerSwitchOut` 调用 `ops.separate()` 可以换下即解体。已选替补正常出战。若要禁止主动换下，给印记挂 `OnDetermineSelections` 效果，在轮到持有者且存活时用 `ops.disableSelections(option => option.type === 'switch-pet')` 限制选项。
- 远征按单场合体结算。已解体时分别回写两只素材的生命，仍合体时按合体最后的生命比例回写双方。合体期间的击败记给发起者一次。结果种族和技能不会写入远征队伍。

联机协议版本为 17。新环境能力为 `battle.dual-elements.v1` 和 `battle.fusion.v1`。使用新字段前请同步客户端、服务器和内容构建工具。
