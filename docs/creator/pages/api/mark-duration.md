**适用位置**　内容包源文件 `data/marks/*.yaml` 的 `config`。

| 字段                         | 减速印记中的作用                                                 |
| ---------------------------- | ---------------------------------------------------------------- |
| `duration`                   | 模板初值为 2。教程改为 3，表示命中施加时的剩余回合数。           |
| `stackable`、`stackStrategy` | 模板使用 `true` 和 `refresh`，再次施加会刷新既有印记的持续时间。 |
| `maxStacks`                  | 模板上限为 1，连续命中时仍为一层。                               |
| `persistent`                 | 模板值为 `false`，允许按回合倒计时、自然到期。                   |

## 施加层数

施加印记时优先使用 `ops.addMark(mark, { stack: 3 })` 显式指定的层数。省略 `stack` 时使用 `config.defaultStacks`，两者都省略时沿用 `config.maxStacks` 作为施加层数。`defaultStacks` 接受非负安全整数，`maxStacks` 仍控制叠层上限，叠层方式仍由 `stackStrategy` 决定。例如基础内容包的流血配置 `defaultStacks: 30`，诅咒随机施加流血时会施加 30 层，每回合造成 30 点伤害。

## 持续时间单位

设置 `persistent: false` 后，`duration` 表示剩余的扣减次数。`persistent: true` 的印记不会自然扣减。

| `config.durationClock`                    | 扣减时机                                                                                         |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 省略或 `{ kind: globalRound }`            | 全局回合结束时扣减一次。沿用原有规则，当回合施加的印记也会扣减，精灵印记只在持有者在场时扣减。   |
| `{ kind: globalRound, start: nextRound }` | 从施加或刷新后的下个完整回合开始计时。精灵印记只在持有者在场的回合结束时扣减。                   |
| `{ kind: petAction, bind: owner }`        | 初次施加时的目标精灵完成一次符合条件的正常行动机会后扣减。该精灵下场时暂停。                     |
| `{ kind: petAction, bind: source }`       | 按施加方的正常行动机会扣减，原施加者被换下后仍按该方计时。若印记附在精灵身上，持有者下场时暂停。 |
| `{ kind: playerAction, bind: owner }`     | 初次施加时的目标方完成一次符合条件的正常行动机会后扣减。换场后仍按同一方计时。                   |
| `{ kind: playerAction, bind: source }`    | 施加方完成一次符合条件的正常行动机会后扣减。换下原施加者后，该方仍可扣时。                       |

行动计时按战斗编排的正常行动机会扣减。等待、技能受阻、执行失败或取消仍占用该机会。同一次机会内的多段攻击和嵌套追加施法只扣一次。施加或刷新所在的机会不扣减该印记，强制换场阶段也不额外扣时。计时归零时触发 `EffectTrigger.OnMarkDurationEnd`。

例如，在第 3 回合中施加 `duration: 1`、`start: nextRound` 的印记，界面显示剩余 1 回合。若印记在第 4 回合结束时满足扣减条件，就会在此时到期。

`owner` 在施加时绑定到目标精灵或其所属方，`source` 绑定到施加方。印记转移后仍沿用原绑定。`petAction` 的精灵印记会在持有者下场时暂停；`playerAction` 仍可随绑定方扣时。换场移除、保留与转移由印记的换场配置决定。全场行动计时印记使用 `source`，并通过有施加精灵的效果施加。

下面的减速印记会在初始目标精灵接下来第二次符合条件的正常行动机会结束时到期。若目标在这两次机会中都只能等待，仍会扣完两次。

```yaml
id: slow-for-two-actions
config:
  persistent: false
  duration: 2
  durationClock: { kind: petAction, bind: owner }
  stackable: true
  stackStrategy: refresh
```

用技能的 `BeforeHit` 效果延迟伤害时，给承载印记配置 `source` 行动时钟，并调用 `ops.deferSkillDamage(holder, { afterActions: 2 })`。两种 `source` 时钟都等待施加方的两个正常行动机会，换上其他精灵后的机会也可计入。伤害结算时的施加者条件仍由延迟伤害选项决定。回合延迟使用 `afterTurns` 与省略 `start` 的全局回合时钟。

## 原始模板

<<< data/marks/slow.yaml

运行时印记实例的 `duration` 是剩余次数。战斗状态与回放消息可通过 `durationClock` 读取单位，缺失时按全局回合显示。浏览器战报播放已记录的状态变化。原型战报与当前战报使用相同的行动计时字段，无法仅凭字段识别当时的扣减时机，所以回放显示记录的剩余次数，不推断具体哪次行动会扣减。要修改以后新施加的印记，请编辑源定义并重新准备试玩。印记施加和[速度变化](./bind-attribute.md)可以分别验证。[返回霜击教程](../frost-strike.md)
