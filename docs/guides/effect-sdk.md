# Effect SDK：使用现有战斗 API 编写 TypeScript 效果

从 `@arcadia-eternity/content-sdk` 导入装饰器和效果类型，在 `src/effects/*.effect.ts` 中声明效果。效果接口版本通过 `arcadia.sdkApi: 6` 声明。[执行宿主](effect-sandbox.md) 选择 QuickJS 沙盒或官服的 Node 原生执行。两种模式使用同一套效果 API。

从 API 5 迁移时，将 `arcadia.sdkApi` 更新到 `6` 并重新构建。`lastSkillUsedTimes` 和 `conditions.everyNthUse` 已删除；需要连续次数的技能在 `OnSkillAttempt` 中更新来源实例的私有字段。`getEffectState` 和 `ops.setEffectState` 不再接收实体参数。

从 API 4 迁移还需注意：使用装饰器、`parameter` 与 `ops` 的效果通常可直接重建。若沙箱效果直接传递 TypeBox 对象给底层参数定义，先改用 SDK 的 `scalarParameterSchema` 构造参数模式。效果产物的 `version` 仍为 `1`。

从 API 3 迁移时，还需将直接调用阶段函数的代码改为在当前回调执行 `ops`。

## 从一个效果开始

```ts
import {
  effect,
  on,
  EffectTrigger,
  conditions,
  targets,
  ops,
  type NativeEffectContext,
} from '@arcadia-eternity/content-sdk'

@effect({ id: 'heal-on-hit', sourceKind: 'skill' })
export class HealOnHit {
  @on(EffectTrigger.OnHit)
  static apply(context: NativeEffectContext<EffectTrigger.OnHit>) {
    if (conditions.selfUsesSkill(context)) targets.ownerPet.apply(ops.heal(20))(context)
  }
}
```

`@on` 的静态方法收到与 `defineEffect` 相同的效果上下文。需要参数或绑定时，可在装饰类的 `static create(context)` 中返回 `defineCodeEffect`。见 [slow 示例](../../examples/ugc/slow/src/effects/slow.effect.ts)。

在技能或印记的 `behaviors` 中通过独立 `useId` 引用效果 ID。SDK 从 `effectSources` 指定的目录发现装饰类，构建 `effectArtifact`；加载器在准入后读取产物，检查实际效果是否适用于引用它的对象。未被内容引用的效果不会注册。完整格式见 [npm 内容包](npm-content.md)。

基础包用 `defineEffects` 编译固定效果，由 `@effectGroup` 汇总。普通 npm 内容包使用 `@effect` 与 `@on`。两种写法均通过 `ops` 提交战斗操作。

## 事件与操作

`context.parent` 提供当前触发事件的只读字段。多触发回调用 `context.trigger` 缩窄类型。条件收集与结算之间可能发生其他效果，需要最新目标或数值时，在执行操作时重新读取。伤害提交与结果的时机见[伤害结算](damage-resolution.md)。

| 用途                       | SDK                                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------------ |
| 确认本技能出招、取得施法者 | `conditions.selfUsesSkill(context)`、`targets.skillActor`                                        |
| 定量伤害与治疗             | `ops.dealDamage(amount)`、`ops.heal(amount)`                                                     |
| 按实际扣血吸血与反伤       | `ops.lifesteal(percent)`、`ops.reflectDamage(percent)`                                           |
| 按目标体力恢复             | `ops.healByMaxHp(percent)`、`ops.healByLostHp(percent)`                                          |
| 怒气变化                   | `ops.addRage(amount)`、`ops.reduceRage(amount)`                                                  |
| 印记生命周期               | `ops.addMark(mark)`、`ops.removeMark()`、`ops.consumeStacks(amount)`、`ops.transferMarks(marks)` |
| 当前伤害提案               | `context.ops.modifyDamage(event, { percent, delta })`                                            |
| 防止伤害                   | `ops.preventDamagePoints(7)`、`ops.preventDamageFraction(0.5)`                                   |
| 读取参数、抽样             | `context.read(params.amount)`、`context.read(values.randomInt(min, max))`                        |

选择器可以直接执行操作，例如 `targets.ownerPet.apply(ops.heal(20))(context)`。已有目标时，可写 `ops.heal(20)(context, [target])`。随机整数使用本局 RNG，包含两个端点。

[合体和双属性](fusion-and-dual-elements.md)介绍了如何用 `ops.requireFusionPartner` 限制选招和出手、用 `ops.fuse` 决定合体形态，以及用 `ops.separate` 控制解体、击败和恢复。

### 按比例恢复与反伤

在 `OnDamage` 中，`targets.ownerPet.apply(ops.lifesteal(25))` 恢复本次实际扣血量的 25%。`targets.damageOriginPet.apply(ops.reflectDamage(50))` 向伤害来源造成实际扣血量的 50% 作为效果伤害。两者都取最近一次伤害上下文的 `result.hpLoss`，尚无结果时跳过。由 `when` 限定出招者、受击者和伤害类型。每击触发时逐击计算，整招合计需在出招结束时读取 `damageSummary`。

`ops.healByMaxHp(12.5)` 为每个目标恢复其最大体力的八分之一。`ops.healByLostHp(50)` 为每个目标恢复其当前已损失体力的一半。四个操作均接受非负百分数，允许超过 100。按比例计算后先向下取整，再走常规治疗或伤害结算。

### 技能目标与命中判定

| 选择器                | 直接技能事件中的字段          | 用途                                                         |
| --------------------- | ----------------------------- | ------------------------------------------------------------ |
| `targets.skillActor`  | `context.parent.pet`          | 本次出招的精灵，例如接收转移的武者之心                       |
| `targets.skillTarget` | `context.parent.actualTarget` | 改向后技能作用的精灵，例如判断属性技能是对自己还是对对手使用 |
| `targets.hitTarget`   | `context.parent.hitTarget`    | 参与命中判定的精灵，例如结算闪避和被命中反应                 |

这三个选择器用于事件回调，会沿上下文查找最近一次出招，每次读取时重新取值。没有对应精灵时，选择器返回空集合。`conditions.ownerIsSkillTarget` 和 `conditions.ownerIsHitTarget` 只检查直接技能事件。后者在判定前和未命中时也可成立，需要命中成功才触发的效果应使用 `BeforeHit` 或 `OnHit`。倒下事件用 `conditions.ownerIsDefeated`。

以气力为例，两套环境的技能作用对象都是施法者。120 复刻环境下，命中判定对象是对手。对手闪避时强化失败，命中时施法者获得强化并可接收对手的武者之心。默认环境下气力没有命中判定对象，仍会检查技能自己的命中率。

`targets.selfPlayer`、`targets.selfTeam`、`targets.selfSkills` 和 `targets.selfAvailableSkills` 均以效果持有者为基准，`targets.opponentActive`、`targets.opponentPlayer` 和 `targets.opponentMarks` 取该持有者的对方。需要读取技能作用对象的印记时，使用 `targets.skillTarget.flatMap(pet => pet.marks)`。

### 能力等级

`ops.changeStatStage('atk', -1)` 将攻击能力等级降低一级。`ops.setStatLevelMarkLevel(-2)` 将待添加的能力等级印记设为 −2 级，并同步将层数设为 2。这两个操作接受正数、负数或零，但输入必须是安全整数。

可以直接传入整数字面量。动态计算出的等级变化量用 `stageDelta(amount)` 校验，待添加印记的等级用 `stageLevel(level)` 校验。查询可用 `value.map(stageDelta)` 或 `value.map(stageLevel)`。查询没有结果时跳过操作。伤害和属性百分比等连续数值仍可使用有限小数。

用 `hasOperation` 筛选包含某种操作的技能或印记，用 `ofOperation` [只修饰某个操作的参数](effect-authoring.md#只修饰某个操作的参数)。例如双防强化技能可以单独调整物防的变化量。

### 战斗事件的数值结算

`ops.modifyDamage`、`ops.modifyHeal` 和 `ops.modifyRage` 的 `percent` 以百分点为单位，`delta` 以对应事件的点数为单位，两者都接受有限小数。引擎分别累加两组修正，按 `base * (1 + sum(percent) / 100) + sum(delta)` 计算，再应用事件的上下限并结算为整数。治疗和怒气的结算点数可能高于实际恢复量，实际变化还受当前余额与上限约束。增减点数时先向下取整变化量的绝对值，再按增减方向入账。小于一点的变化量可以结算为零。

### 防止伤害

在 `OnDamageReplacement` 或 `Shield` 回调中，用 `contexts.damage.apply(ops.preventDamagePoints(7))(context)` 防止 7 点伤害。点数须为非负安全整数。可以直接传入符合要求的整数字面量，动态数值用 `damagePoints(value)` 校验；对查询值使用 `value.map(damagePoints)`。

`ops.preventDamageFraction(0.5)` 防止结算时剩余伤害的 50%。可以直接传入 `[0, 1]` 范围内的数值字面量，动态比例用 `damageFraction(value)` 校验；对查询值使用 `value.map(damageFraction)`。两种操作的第二个参数均可指定消耗的印记层数或 `'all'`。查询没有结果或规则未抵挡伤害时不扣层数。

旧版 `ops.preventDamage()` 仍可防止全部剩余伤害。旧版 `ops.preventDamage({ amount })` 为兼容已有内容仍接受宽泛的 `number` 和 `Value<number>`。新效果可用 `ops.preventDamagePoints(amount)` 获得点数类型检查和运行时校验。

### 状态归属与引用生命周期

Effect 保存逻辑和不可变定义；影响后续触发结果的可变状态归属于本局实体。此合同统一适用于官方与 UGC 效果、开发、本地和服务端执行。

- 普通函数、闭包、不可变配置和单次调用内的局部变量可以正常使用。
- 跨触发的计数、历史目标、已使用标记、阶段进度和抽样结果，必须通过引擎支持的状态接口保存。按语义归属技能实例、印记实例、精灵、玩家或 Battle，并由引擎管理清理、转移和快照恢复。
- 模块变量、工厂闭包、对象或函数属性、类静态字段、Map/WeakMap 等作者私有容器，不得保存这类状态。`const` 声明不代表引用的对象不可变。
- `context`、`context.parent`、辅助 frame 及其操作能力仅用于当前同步回调。不得将它们保存到外层变量、返回的延迟回调或异步任务中供以后使用。
- 后续触发应从新的上下文重新取得来源和目标。需要持续追踪或捕获实体时，使用 SDK 管理的绑定和稳定引用；不要自行在长驻逻辑中保存本局领域对象。不可变内容定义和 SDK 声明句柄可以按各自合同复用。

作者不能依赖模块或工厂只执行一次、每局重新执行、某个包独占 VM，或 Worker 的创建与复用顺序来决定战斗结果。相同内容、输入、引擎状态和 RNG 应产生相同结果，与作者模块之前处理过哪些对局无关。

这是作者编程合同。项目不支持隐藏状态的保存、恢复或重置，不将禁止全部闭包或静态证明任意 TypeScript 无状态作为准入要求；现有编译和运行检查不保证识别全部违规写法。通过加载或一次试打不代表符合此合同。

### 自定义实体状态

用 `defineEffectState` 声明不可变字段，通过当前回调读写来源技能或印记实例的私有状态。下例在技能实例上记录命中次数；装饰类只保存字段定义：

```ts
@effect({ id: 'hit-counter', sourceKind: 'skill' })
export class HitCounter {
  static create({ sdk, id }: EffectModuleContext) {
    const hits = sdk.defineEffectState({ id: id('hit-count'), type: 'number', default: 0 })
    return sdk.defineCodeEffect({
      id: id('hit-counter'),
      sourceKind: 'skill',
      triggers: [sdk.EffectTrigger.OnHit],
      when: sdk.conditions.selfUsesSkill,
      apply(context) {
        const previous = context.getEffectState(hits)
        context.ops.setEffectState(hits, previous + 1)
      },
    })
  }
}
```

字段 ID 使用包命名空间，例如 `id('hit-count')`。同一实体上的同一 ID 指向同一个字段；不同实体互不共享，不继承持有者或 Battle 的值，也不参与参数修饰器计算。同一 ID 的类型和默认值必须一致，快照恢复后仍检查这一约束。

状态支持有限数值、布尔值和最多 16,384 个 UTF-16 代码单元的字符串。对象、函数和实体引用不能作为字段值；持续实体引用使用既有绑定 API。读写不接收目标实体参数。状态随等待点快照一起保存和恢复，下一局重新使用默认值。

印记创建回调可以初始化该印记的状态。原实例转移时状态随实例保留；被合并吸收、覆盖或销毁的印记释放其状态，不自动合并双方的自定义字段。其他实体状态保留至实体所属对局清理。不能通过随意挂字段或闭包变量绕过这些生命周期。

## 属性贡献与清理

`ops.addAttributeModifier` 和 `ops.addSkillAttributeModifier` 在触发时读取操作数。`ops.bindAttribute` 和 `ops.bindSkillAttribute` 可用 `follow` 跟踪层数或参数，通过 `lifetime: 'sourceMark'` 指定印记生命周期。需随印记转移时，在定义中指定 `rebindOnOwnerTransfer: true`。完整示例见 [native-effects.ts](../../examples/ugc/native-effects.ts)。

对攻击、防御、特攻、特防、速度、最大体力、技能威力、技能怒气消耗与先制，`delta` 和 `override` 使用有符号安全整数点数。可以直接传入 `-25` 等整数字面量。计算值使用 `attributeModifierPoints(amount)` 校验，选择器或绑定使用 `value.map(attributeModifierPoints)`。校验保留原值，遇到小数、非有限数值或超出安全范围的数值会报错。如果公式需要舍入，在校验前显式选择舍入方式。

`percent` 以百分点为单位，允许有限小数。命中、闪避、暴击率、每回合怒气收益、身高和体重的属性修正同样接受有限小数。属性修正按优先级依次计算，每步结算其有效属性值。一次性操作在触发时校验采样值，绑定每次重新计算时也会校验。

`BeforeSort` 中通过 `contexts.skillUse.property('priority')` 设置或调整本次出招的先制时，同样使用有符号安全整数。出招顺序使用通过校验的先制值，先制相同则比较当前速度。

快照只支持既有普通选择、强制／奖励换宠和队伍预选等待点。恢复须提供匹配的内容、代码与构建，以及原有参数和绑定工厂；不保存任意函数，不扩展到阶段中断点。

## 执行预算与失败

递归派发共享同一 root 的深度和计数；同回合累计预算跨 root 保留，支持的等待点快照保留累计计数。一次编译后的 SDK 效果回调计一项 action。选择器 apply、sequence 的每个子动作、choose 的选中分支和 frame 的伤害修改操作也计费；这些嵌套开销累加。即时值读取和受计费的持续计划使用 computation 计数。具体限额来自 `executionBudgetPolicy`，由宿主决定。

预算耗尽锁存本局的 `ExecutionBudgetExceeded`，停止计时、释放等待并阻止继续进入引擎结算；捕获异常、消息监听器重入或 skipOnError 不重置预算。它不选择胜负，也不回滚此前操作。普通条件错误跳过该次收集；普通 apply 错误产生 `EffectApplyFail` 并按既有规则继续，已有副作用不回滚。

计数覆盖引擎入口和已计费工具调用。任意 JS 循环和外部 I/O 不因此自动受逐步计费或抢占。沙盒中的 npm 作者代码运行于宿主按包或按环境分组的 Arena VM；局级 Worker 看门狗、VM 执行限额和故障锁存另见 [沙箱执行宿主](effect-sandbox.md)。

核心／SDK 的构建身份保留，内容元数据、依赖图和策略参与环境身份；本地代码不做逐文件摘要准入，相同元数据不证明代码语义相同。版本更新准备新环境，活动对局保留原环境。见 [npm 环境生命周期](npm-content.md#环境生命周期)。

## 可运行示例和验证

- [原生回调与属性贡献](../../examples/ugc/native-effects.ts)：使用本局随机治疗、层数贡献和来源清理。[真实 Node 引擎测试](../../packages/battle/test/engine/effect-sdk-native.test.ts)覆盖重复使用、双局隔离、抑制、转移、移除和 JSON 等待点恢复。
- [slow npm 包](../../examples/ugc/slow)：原生 OnHit 回调加印记，现有绑定 API 跟随运行时参数；实际打包、安装和试打测试覆盖命中／未命中、刷新、到期与恢复。
- [类型验证](../../packages/battle/design/effect-authoring/type-tests.ts)：事件类型推导、多触发缩窄及错误用法；[预算测试](../../packages/battle/test/engine/execution-budget.test.ts)验证递归、重入、累计限额和失败。

```sh
pnpm typecheck:battle
pnpm typecheck:effect-authoring-design
pnpm test:battle
pnpm --filter @arcadia-eternity/pack-loader test:run
pnpm --dir examples/ugc/slow build
node --test examples/ugc/slow/test/slow.test.mjs
```

本地 SDK 物料仍用 `node scripts/stage-author-sdk.mjs /absolute/new-directory` 生成，先构建依赖包。同宿主构建的包和类型一起安装，清单记录 SDK API 版本、核心／SDK 构建标识；安装时检查所需包与 API 版本；本工具不发布 npm，也不声明已完成正式发行。
