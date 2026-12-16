# 跨战斗的属性、参数、实体状态与阶段

从 `@arcadia-eternity/battle/systems` 引入独立系统。战斗内容继续从 `/engine` 或 `/authoring` 引入原有 API。两边共享计算和校验逻辑，各自管理实例及其生命周期。

## 技能成长

队员决定每次击败的成长量，技能改造持有击败数。将 `state` 放到技能实例上，就可以在移除改造后保留击败数。

```ts
import {
  AttributeSystem,
  ConfigSystem,
  EntityState,
  Modifier,
  defineState,
  derived,
} from '@arcadia-eternity/battle/systems'

interface Scope {
  owner?: Scope
}

const run: Scope = {}
const member: Scope = { owner: run }
const move: Scope = { owner: member }
const config = new ConfigSystem<Scope>(scope => scope.owner)
config.registerConfig('powerPerKill', 1)
config.set('powerPerKill', 3, member)

const kills = defineState({ id: 'example:kills', type: 'number', default: 0 })
const trait = { id: 'harvest-1', state: new EntityState() }
const stats = new AttributeSystem<{ power: number }>()
stats.registerBaseAttribute('power', 80)
const bonus = derived(() => {
  const gain = config.get('powerPerKill', move)
  if (typeof gain !== 'number') throw new Error('Missing powerPerKill')
  return gain * trait.state.get(kills)
})
const detach = stats.addModifier('power', new Modifier('harvest', bonus, 'delta', 0, trait))

trait.state.set(kills, trait.state.get(kills) + 1)
stats.getCurrentValue('power') // 83
const saved = trait.state.snapshot()
detach()
stats.getCurrentValue('power') // 80
const restored = EntityState.restore(saved)
restored.get(kills) // 1
stats.destroy()
config.destroy()
```

## 用 Phase 组织跨战斗流程

远征可以持有自己的 `PhaseManager<Expedition>`。主循环和奖励选择继承 `InteractivePhase`，同步结算继承 `SynchronousPhase`。两个类型的第一个参数是宿主类型，第二个参数是本阶段的上下文类型，可以直接用普通对象。

```ts
class ExpeditionLoopPhase extends InteractivePhase<Expedition, Progress> {
  protected createContext() {
    return this.host.progress
  }

  protected async executeOperation() {
    const { phases, progress } = this.host
    while (progress.pending || progress.wins < 2) {
      const step = progress.pending ? new RewardPhase(this.host) : new ExpeditionBattlePhase(this.host)
      const result = await phases.runAsync(step)
      if (!result.success || this.isCancelled()) return
    }
  }
}
```

- 每场战斗仍有独立的 `Battle` 和阶段管理器。外层等待战斗结束，再用战果推进进度。战斗执行预算、临时效果与参数作用域都在内层处理。
- 同步子阶段调用 `run`，交互子阶段调用 `await runAsync`。同一个管理器按嵌套顺序执行，每次调用都要创建新的阶段实例。取消等待输入的阶段时，在 `onCancel` 中解除等待，恢复执行后检查取消状态。宿主结束时调用 `await phases.cleanup()`。
- 存档由宿主定义。在奖励选择处保存已结算进度和待选奖励。读档时重建宿主和主循环，先消费待选奖励，避免重复战斗和结算。战斗中途存档仍需单独保存战斗快照。

[两场连战样例](../test/engine/expedition-loop.test.ts)演示了奖励选择、取消与读档。

## 归属和清理

- `ConfigSystem.get` 从当前作用域向上找最近的基础值，合并全局及各层修改器。优先级高的先应用。同优先级先处理全局，再从当前作用域向上处理。`getOwnConfig` 只读本层原值。
- 作用域使用对象身份。父级由构造器回调给出。回调读取 Signal 时会自动追踪变化，直接替换普通字段后可以调用 `publishScopes()` 通知订阅者。
- `Modifier` 和 `ConfigModifier` 的来源至少提供 `id`，可提供响应式的 `isActive`、`isSuppressed`。来源用于控制生效和批量移除。参数作用范围由注册时传入的 scope 决定。
- 移除贡献时调用注册返回的清理函数，或在对应系统上调用 `removeModifiersFromSource(id)`。移除作用域时调用 `config.releaseScope(entity)`。结束整次运行时销毁属性及参数系统。
- `EntityState` 只保存自身的有限数值、布尔值和字符串。定义 ID 带命名空间。同一实体上的同名定义必须具有相同类型和默认值。存档保存标量和声明，读档后重新建立 Modifier 与订阅。
- 通用属性保留小数。战斗侧负责整数取整、永久印记、技能匹配、阶段失效和伤害试算限制。进入战斗时传入选定的初始值，避免把跨战斗实体引用放进战斗快照。
