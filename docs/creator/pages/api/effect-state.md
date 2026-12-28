私有状态属于提供当前效果的技能或印记实例。同一实例上的效果可以复用同一个字段；即使观察的是主人的行动，记录也只写在来源实例上。「这个效果基础减速多少」是效果参数；「这一次出招打到了谁」只在当前回调里读取。

| 需要保存什么           | SDK 入口                                                            | 例子                                       |
| ---------------------- | ------------------------------------------------------------------- | ------------------------------------------ |
| 可由其他机制调节的数值 | `numberParam`、`parameterAddress`                                   | 霜击默认 −25，可针对这枚印记调整           |
| 参数变化时同步更新属性 | `amount.follow(...)`、`ops.bindAttribute`                           | 印记被移除时，速度恢复                     |
| 两次触发之间的计数     | `defineEffectState`、`getEffectState`、`context.ops.setEffectState` | 同一技能实例已经命中过几次                 |
| 可复现的随机选择       | `context.read(values.randomInt(min, max))`                          | 同一固定种子和输入可以复现，区间两端都包含 |

## 计数归谁

在效果的 `static create({ sdk, id })` 中声明一个数值状态字段，再在命中回调中，对本局的来源实例读写。下面两个片段分别位于创建定义和执行回调的位置：

```ts
const hits = sdk.defineEffectState({ id: id('hit-count'), type: 'number', default: 0 })
```

```ts
const previous = context.getEffectState(hits)
context.ops.setEffectState(hits, previous + 1)
```

用两个独立对局验证隔离：在第一局连续命中两次，第二局的同名技能仍从零开始。还需要支持存档时，在等待输入的位置保存并恢复，再触发一次，核对计数继续增长。模块变量、类静态计数器和长期保存的回调上下文无法表达这种实例归属。

要验证印记参数和快照恢复，可直接对照[模板的场景测试](../test/scenarios.md)。

## 在战斗中显示印记计数

印记把需要公开的数值写入 `sdk.markCounters` 中的字段。它们与普通状态共用实例存储，初值为零。每个字段只能写入非负安全整数。

| 字段               | 含义                               |
| ------------------ | ---------------------------------- |
| `storedDamage`     | 已经储存的伤害点数                 |
| `pendingDamage`    | 下一只出场精灵将承受的伤害点数     |
| `pendingSpeedDrop` | 下一只出场精灵将受到的速度弱化级数 |

例如，印记在受击后记录伤害，在释放时清零。伤害计算期间只读，可在命中回调中清零。

```ts
const field = sdk.markCounters.storedDamage
const previous = context.getEffectState(field)
context.ops.setEffectState(field, Math.min(2400, previous + damage))
```

首次写入后，战斗消息的 `mark.counters` 和印记详情会显示对应数值。写入零保留印记和零值提示。创建和叠加时使用原有消息，其余时机只在数值变化时发送印记更新。自定义私有字段不会发往客户端。真正能叠加、消耗的层数和护盾量仍使用 `stack`。
