# 战斗行为约定

## 运行时约定

| 领域       | 当前约定                                                                                                                           | 回归入口（`packages/battle/test/engine/`）                                 |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 同步值     | Signal/ReactiveValue/derived 提供同步读取、订阅与释放；自定义 RxJS 输入需适配                                                      | `reactivity.test.ts`、`value-binding.test.ts`                              |
| RNG        | 独立 `sfc32-v1`，支持状态续接                                                                                                      | `rng.test.ts`                                                              |
| 阶段错误   | 默认传播；非零 retryCount/timeout 在修改前拒绝，自动回滚重试尚未实现                                                               | `phase-lifecycle.test.ts`                                                  |
| 阶段 scope | Current 取最近活跃匹配实例，无则取下一实例；Next 跳过注册时活跃实例；显式 phaseId 优先；Any 在匹配类型中生效并于首个匹配完成时清理 | `historical-fixes.test.ts`                                                 |
| 伤害/怒气  | [伤害结算](damage-resolution.md)区分来源与适用规则。受伤怒气按实际损血计算，归属最终目标                                           | `historical-damage-lifecycle.test.ts`、`historical-rage-lifecycle.test.ts` |
| 层数消耗   | 经 ConsumeStackPhase；前事件可取消/修改，扣层固定后派发后事件与消息，后事件取消不回滚已扣层                                        | `historical-stack-consumption.test.ts`                                     |
| 技能结束   | SkillUseEnd 效果在技能 finally 的印记清理后派发；try 之前的早期失败不派发                                                          | `automatic-stack-consumption.test.ts`                                      |
| 临时效果   | 绑定最近 Skill、其次 Turn、否则当前阶段；阶段 finally 清理；加入效果不重派当前触发器                                               | `temporary-effects.test.ts`、`random-temporary-effect.test.ts`             |

变身恢复使用切换前当前 HP 比例，原生印记采用 suppression 保留身份与来源清理。完整状态约定见[快照](snapshots.md)。

战斗默认在阶段完成或取消后释放上下文。`battle.phaseManager.getAllPhases()` 返回仍在执行、待处理及失败的阶段。调试时可在开战前调用 `battle.phaseManager.enablePhaseHistory()`，保留此后的完整阶段记录直到清理本局。失败阶段会阻止生成快照。

换场时，配置为不转移也不保留的印记按正常销毁流程解除绑定，触发销毁事件。`destroyable: false` 可以阻止普通驱散，换场是否保留则由 `keepOnSwitchOut` 决定。处于压制状态的印记不会执行自身的销毁效果。

怒气增加、扣除和赋值分别在 `BeforeRageGain`、`BeforeRageLoss`、`BeforeRageSet` 后检查取消。取消时保留前置效果已经写入的余额，结果为 `cancelled`，本次操作不发送 `RageChange`。

## 行动顺序

计划与派发使用 UseSkillContext priority。相同优先级、速度下保持 A 后 B 派发，计划 pop 视图相反。`contexts` 按 pop 顺序保存计划，`contextQueue` 在派发前移除当前项；`appledContexts` 在 Skill/Switch wrapper 的钩子前登记尝试，包含随后失败的尝试。first/last 查询递归查找最近技能与回合，跳过换宠条目。

多段命中的 `currentHitCount` 从 1 开始，循环条件为 `<= multihitResult`，后者表示总数。逐段结算时，每段独立判定命中和暴击，命中与未命中都会推进游标。同一上下文再次执行不重置游标。

`AfterUseSkillCheck` 后依次判定首段命中、连击次数和首段暴击。`BeforeMultiHit` 只触发一次，可以读取首段结果并调整总次数。后续段依次判定命中和暴击。没有强制判定时，未命中也消耗暴击随机数，但 `crit` 为假。只有即时伤害才抽取伤害浮动。攻方或目标倒下后，剩余段数不再抽取随机数。

`BeforeHit` 和 `OnHit` 只在命中时触发，`OnMiss` 只在落空时触发。`landedHitCount` 在 `BeforeHit` 前加一，首次命中时为 1，即使首段落空也能正确识别。逐段效果读取当前段的 `hitResult` 和 `crit`。从 `AfterSkillHits` 开始，两者分别表示整招是否至少命中过一次、是否至少有一段命中并暴击。攻击技能命中任意段只获得一次命中怒气。

自定义环境合并威力时，一次判定覆盖所有攻击段，`landedHitCount` 为 0 或 1，`multihitResult` 仍保留调整后的连击数。结算结束后游标越过总段数。延迟伤害沿用单次预约规则，在首次命中时预约，按到期时的战斗状态结算。

每次实际尝试命中都会消耗一次计算预算，包括变化技和未命中的段。合并威力的攻击只计一次，因倒下而跳过的段不计入。后续伤害求值另计。

联机协议 11 的 `SkillMiss.strike` 标识落空的连击段号，`SkillUseEnd.landedHitCount` 表示整招命中次数。旧版 P2P 主机会沿用整招共用的命中与暴击判定，双方必须使用匹配的协议版本。

## 内容行为

- 飞旋阵：换宠怒气为 `floor(rage * 0.8)`，损失通过 RagePhase 处理。出场印记可取消损失并移除自身；无损失时不消费保护。
- 心灵制约：在百分比/delta 后、取整前，以当前层数限制每次怒气增加；多个上限取最小，减怒和赋值不受影响。
- 飞翔：特性印记实例在 `SkillUseEnd` 记录本招是否为飞行系。若上一次也是飞行系，本次飞行系技能每段命中都回复怒气；未通过出招检查不更新记录。
- 戏法：每次选择一个效果并使用临时效果生命周期。同一 BeforeSort 中新增的优先级效果不追溯改变本次排序。

## 参数作用域

命名与标签 Config 修饰按来源所有者作用域读取。Player 范围不自动覆盖全队，修饰器记录存在也不代表当前读取者会获得加成。效果作者应明确参数接收方和读取方。
