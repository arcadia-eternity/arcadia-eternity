# TypeScript 效果编写

直接使用官方领域 API 编写代码效果，先看 [Effect SDK](effect-sdk.md)：包含原生 `triggers / when / apply`、上下文和领域操作索引、来源清理与可运行示例。本文说明可选的选择、计算和持续绑定工具。

官方效果维护在 `packs/base/src/effects/`。作者 API 通过 `@arcadia-eternity/battle/authoring` 或内核的 `effectAuthoring` 命名空间使用，示例见[作者 API 示例](../../packages/battle/design/effect-authoring/README.md)。

新的 npm 代码包使用 `defineCodeEffect` 和宿主注入的 SDK，见 [npm 内容包](npm-content.md)。运行时参数继续支持其他效果修改；取消的是强制的效果参数表单，不是参数声明、验证、作用域或生命周期。

所有效果遵守 [状态归属与引用生命周期](effect-sdk.md#状态归属与引用生命周期)：普通函数与闭包可用于组织逻辑，跨触发的可变状态必须进入引擎管理的实体状态。不得保留调用上下文供后续触发使用；持续捕获和跟随通过 SDK 绑定声明。依赖模块变量、私有容器或闭包保存战斗历史的写法不受支持，也不能依赖 VM 每局重建来清空它们。

## 一次执行

直接创建可执行效果时使用 `compileEffect({ id, triggers, when, apply })`。需要单独导出定义，或由宿主在 `build()` 返回后编译时，使用 `defineEffect({ id, triggers, when, apply })`。

效果装载采用标准装饰器与文件自动发现，详见 [装饰器与 SDK 装载](effect-loading-redesign.md)。普通内容包使用 `@effect` / `@on`；基础包的固定效果族使用 `@effectGroup`。新增 `*.effect.ts` 不需要修改中央注册表。已有 `defineEffects` 和原生操作继续用于效果机制实现。

两者都从 `triggers` 推导回调类型，从 `parameters` 推导参数名称和类型。`triggers` 始终是 `EffectTrigger` 数组，单触发也使用数组。多触发效果可以用 `ctx.trigger` 缩窄 `ctx.parent` 的事件类型。辅助上下文另外提供 `read` 和 `ops`，不修改引擎原始上下文。直接事件与 `contexts.nearestSkillUse` 等祖先查询分别使用；嵌套伤害/效果不能凭直接父级推断施放者。

- 条件在收集时读取；动作在执行到该步时重新查询。条件通过后，HP、归属或目标可能已变化。
- `actions.sequence` 按顺序执行，每步独立查询；后续步骤不隐式依赖前一步成功。
- all/any 按顺序短路，`values.choose` 只读取选中分支；查询失败与数值缺失按各操作合同处理。
- 瞬时值、可写引用、持续绑定采用不同类型。写操作先检查目标属于本局，避免跨战斗修改。
- `values.randomInt` 每次取值通过本局 RNG 抽样，包含两端；声明不抽样，单点区间也消耗一次。随机查询不能直接放入持续 capture/follow。

`selfPlayer`、`opponentPlayer` 在直接技能上下文按施放者/实际目标查询，其他上下文按效果所有者及其对手查询。持久绑定按来源身份查询，不携带临时事件。体重/身高条件使用 Pet 的可选原始字段，缺失不补成属性回退值；`spe` 为速度，`spd` 为特防。

## 持续取值与生命周期

绑定的每一步明确选择 capture 或 follow。选择实例与读取属性是两步：捕获实例后仍可跟随它的属性；跟随位置后也可对每次入选实例捕获属性。

- `scope: binding` 在建立本次绑定时捕获；`scope: input` 在当前输入连续入选期间捕获。真正离开后重新进入形成新输入代次，即使没有中间读取。
- 持续 map 只做纯标量计算。读取可变战斗状态须通过声明的依赖，不能藏在闭包里。
- `missing: detach` 暂撤数值贡献并保留结构监听，follow 找到有效输入后可恢复；capture 的空值不会追认后来实例，已捕获实例不会改绑。
- 来源印记销毁永久释放绑定；suppression 暂停贡献并保留跟踪与捕获。刷新不重跑效果或 RNG。
- 图节点 key 在计划内唯一，循环依赖明确报错。持续计划通过稳定 Effect ID、binding key 与可信工厂恢复。

领域关系由构造器与快照恢复初始化。`pet.marks` 赋值复制成员数组，修改应通过当前 `pet.marks` 句柄；旧句柄与原传入数组不再影响当前集合。列表方法完成后统一通知，索引及 length 修改也会通知，避免中间数组移动制造虚假离开/重新进入。

## 参数

`numberParam` / `booleanParam` / `stringParam` 声明配置值，编译后使用 `parameterAddress(effectId, 'parameters', name)`。`effectParameters(effect)` 返回现有 `ParameterCatalog`，新对战在派发前安装；读取使用当前来源作用域。恢复注册相同定义与工厂，保留保存的参数值。

参数读取可 capture/follow。未安装或未声明的参数明确失败；别名解析到规范地址，同一 token 不能在一个效果内使用两个名字。命名/标签修饰复用 ConfigSystem 的排序、作用域和来源清理。命名与标签修饰的读取规则见[参数作用域](compatibility.md#参数作用域)。

实例印记参数在 `OnMarkCreated` 之前注入。叠层合并时校验参数兼容性，冲突在副作用前拒绝。快照恢复时需注册同一参数合同。

### 查询效果操作

`operationsOf(source, filter?)` 列出已编译效果、技能或印记可能直接执行的操作。技能和印记原型只查询自身效果，实例还包含当前挂载的临时效果。`hasOperation(filter)` 可以直接传给 `.where()`。

```ts
const healers = targets.selfSkills.where(hasOperation('heal'))
const drains = targets.ownerMarks.where(hasOperation({ operation: 'reduceRage', target: 'opponent' }))
const heals = operationsOf(skill, { operation: 'heal', target: 'self' })
```

操作名与 `ops` 的方法名一致。每条结果包含 `effectId`、`operation` 和可确定的 `target`。`changeStatStage` 还记录 `stat` 与 `direction`。同一效果内所有字段相同的记录只列一次。无法静态确定的字段留空，查询时指定该字段则不匹配。

例如，火源斩在对手为火系时降低物防。下面的筛选可以在选招前找到它并降低怒耗，无需执行本次命中的条件判断。

```ts
const lowerDefense = { operation: 'changeStatStage', stat: 'def', direction: 'down' } as const
const moves = targets.selfSkills.where(hasOperation(lowerDefense))
const discount = targets.ownerPet.apply(ops.addSkillModifier({ hasOperation: lowerDefense }, 'rage', 'delta', -5))
```

`stat`、`direction` 和 `target` 必须命中同一条操作。方向取声明时的变化量符号，正数为 `up`，负数为 `down`。`values.choose` 登记各分支，零和无法推断的动态公式不推断方向。手写 `operations` 可以为同一目标和属性补充方向。实际结算时的升降仍用 `conditions.statStageChange` 判断。

查询会合并 `actions.sequence`、`actions.choose` 的两条分支和 `consumeStacks` 的支付成功动作，不执行条件、抽取随机数或追踪后续触发的其他效果。普通攻击的基础伤害不计入 `dealDamage`。例如雷龙之息按实际伤害的 25% 回复体力，能查到 `heal`，即使公式没有可单独修改的治疗量参数。

用选择器 `.apply(ops.heal(...))` 构建动作时，编译器会自动登记。需要自行控制抽取、顺序或重复次数时，用 `actions.custom` 列出可能使用的子动作。编译器会收集它们的操作、印记关联、参数和绑定。执行时只调用回调，子动作由回调选择和执行。

```ts
const choices = [
  targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
  targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
]
const randomBoost = actions.custom(choices, ctx => {
  const index = ctx.read(values.randomInt(0, choices.length - 1))
  choices[index]!(ctx)
})
```

如果动作只能在回调内动态构建，通过 `operations` 补充声明。声明仅用于查询，不执行动作。只更新 `EffectState` 的回调没有直接操作。`consumesStacks` 是触发代价，和 `ops.consumeStacks` 主动扣层分别处理。

```ts
const recovery = defineEffect({
  id: 'example_recovery',
  triggers: [EffectTrigger.TurnEnd],
  operations: [{ operation: 'heal', target: 'self' }],
  apply(frame) {
    targets.ownerPet.apply(ops.heal(10))(frame)
  },
})
```

`tag` 适合拳系等创作者定义的分类。`lifesteal`、`healByMaxHp` 和 `healByLostHp` 同时登记 `heal`，`reflectDamage` 同时登记 `dealDamage`。只找吸血时用 `hasOperation('lifesteal')`。手写 `ops.heal` 的公式不会自动推断为吸血。查询具体印记的施加、消耗、移除等关系时使用 `hasMarkRelation`。

选招限制在 `OnDetermineSelections` 执行。例如 `targets.selfPlayer.apply(ops.disableSelections(option => option.type === 'switch-pet'))` 禁止己方换宠。谓词的第二个参数是本次选招的玩家。只有该玩家在选择器结果中时才会执行限制。

阵营印记可以用 `targets.selfPlayer.apply(ops.win())` 让己方直接获胜，或用 `targets.opponentPlayer.apply(ops.win())` 让对方获胜。胜方由执行顺序中第一次成功的声明确定。当前行动结算完毕后跳过剩余行动，以 `direct_win` 结束战斗。声明本身不会扣除体力或触发击败效果。伤害试算阶段不能声明胜利。

双打中，搭档出手也满足 `conditions.skillActorDiffersFromOwner`。效果写明「对手使用技能」时，在技能事件中检查 `ctx.parent.origin === ctx.read(targets.opponentPlayer.first())`。判断「击败对手」时，在 `OnDefeat` 中用 `conditions.selfUsesSkill(ctx)` 确认击败归属，再检查倒下精灵的 `ctx.parent.target.owner` 是否为敌方。

### 技能与印记关联

`skillMarkRelations(skill, filter?)` 查询技能可能直接执行的印记操作。`BaseSkill` 只包含原型效果，`SkillInstance` 还包含当前的临时效果。查询不执行条件或动作，也不消耗随机数。`hasMarkRelation(filter)` 可以直接传给 `.where()`。

```ts
const burn: MarkRelationFilter = { operation: 'add', markId: 'mark_shaoshang', target: 'opponent' }
const moves = targets.selfSkills.where(hasMarkRelation(burn))
const chances = skillParameters(skill, { ...burn, role: 'probability' })
```

| `operation` | 含义                               |
| ----------- | ---------------------------------- |
| `add`       | 尝试施加印记，包含由施加引发的叠加 |
| `consume`   | 消耗层数，即使耗尽后印记被移除     |
| `remove`    | 直接移除印记                       |
| `modify`    | 调整已有印记的层数或持续时间       |
| `transfer`  | 将已有印记从原持有者转给接收者     |
| `check`     | 读取印记作为条件或计算依据         |

目标按选择器区分。`self`、`opponent`、`ally`、`selfPlayer`、`opponentPlayer` 和 `field` 分别对应自身、对方出战精灵、己方队伍、双方阵营和战场。`skillTarget` 与 `hitTarget` 分别指实际技能目标和命中目标，可能因重定向而变化。未指定目标的查询匹配所有目标。缺少目标信息的关联不会命中指定目标的查询。

`transfer` 的 `from` 表示原持有者，`target` 表示接收者。查询可以只限定其中一方，手写转移声明需要同时给出双方。例如「光影魔术」把自身的不良印记转给对手。

```ts
const statuses = targets.ownerMarks.byMark({ tag: 'status' }).all()
const moveStatuses = targets.opponentActive.apply(ops.transferMarks(statuses))
const transferBurn: MarkRelationFilter = {
  operation: 'transfer',
  from: 'self',
  target: 'opponent',
  markId: 'mark_shaoshang',
}
const moves = targets.selfSkills.where(hasMarkRelation(transferBurn))
```

同一次转移只登记 `transfer`。如果 `values.choose` 根据另一个印记决定转移哪一组印记，条件中的印记仍登记为 `check`。换场继承和能力等级转移不计入 `ops.transferMarks`。

`byMarkId` 接受单个 ID、数组或集合，选中其中任意一种印记。连续调用取交集。`.where()` 继续在运行时过滤成员，编译时保留已有候选。下面的条件同时提供三种 `check` 关联。

```ts
const senseLoss = ['mark_shiqutingjue', 'mark_shiquxiujue', 'mark_shiquweijue']
const opponentLostAnySense = targets.opponentMarks.byMarkId(senseLoss).condition(checks.exists())
```

基础包的 `opponentHasMark(senseLoss)` 封装了这一步。效果已经使用这个条件时，无需再写 `markRelations`。

`byMark` 可以按 `tag`、`isShield` 或 `idPrefix` 选择一类印记。`tag` 数组中任一标签命中即可。多个字段、连续选择以及与 `byMarkId` 的组合都取交集。查询只要有一条关联同时满足所有条件就命中。一个技能即使能清除多种护盾，同一条减费规则也只生效一次。

```ts
const shield = { isShield: true }
const breakShields = targets.skillTargetMarks.byMark(shield).apply(ops.removeMark())
const removeShield: MarkRelationFilter = { operation: 'remove', target: 'skillTarget', mark: shield }
const breakers = targets.selfSkills.where(hasMarkRelation(removeShield))
const discount = targets.selfPlayer.apply(ops.addSkillModifier({ markRelation: removeShield }, 'rage', 'delta', -5))
```

关联按当前内容目录的印记原型展开，包含同一目录里的社区印记。临时效果使用所在技能的目录。实际执行时 `byMark` 检查印记实例，战斗中临时改变的标签和配置不会改写技能的关联。客户端通过目录中的具体 ID 查询，公开目录省略印记配置时可从关联行的 `isShield` 识别护盾。旧目录缺少这项信息时仍能按 ID 查询。

`ops.addMark` 能识别固定印记、`values.choose` 的分支和 `selectFrom(marks).shuffled().first()` 的候选。`actions.choose`、`actions.sequence` 和支付成功的后续动作合并各自的关联。`ops.payDamageStacks` 产生 `consume`，包括消耗全部层数的情况。通过 `select`、`first`、`all`、`attribute`、`map` 和 `values.combine` 传给操作的印记读数会保留 `check`。查询只看直接操作。例如万事俱备施加准备印记，之后由准备印记消耗东风，技能自身没有这条消耗关联。

自定义回调可以在同一个效果上用 `markRelations` 补充关联。`markId` 同样支持一组 ID。`parameters` 直接引用该效果的数值参数。下面的 `applyBurn` 是作者自己的回调，内部自行检查失感状态并按概率施加烧伤。

```ts
const chance = numberParam({ default: 30 })
const effect = defineEffect({
  id: 'effect_skill_try_burn',
  triggers: [EffectTrigger.OnHit],
  parameters: { chance },
  markRelations: [
    { operation: 'check', target: 'opponent', markId: senseLoss },
    { operation: 'add', target: 'opponent', markId: 'mark_shaoshang', parameters: { probability: chance } },
  ],
  apply: applyBurn,
})
```

每条手写声明在 `markId` 和 `mark` 中选一个。例如回调清除自身异常时可声明 `{ operation: 'remove', target: 'self', mark: { tag: ['status', 'exceptional'] } }`。同一效果、操作、转移来源、目标和印记只保留一条关联。声明省略目标时，若只有一个匹配目标就沿用它。多个目标需要分别指定。未注册的参数、冲突的绑定和不适用于该操作的参数角色会导致编译失败。声明只提供查询信息，实际行为由回调实现。

引擎新增 `ops` 操作时，必须在 `operatorDescriptions` 中登记印记关联，在 `operatorInputs` 中登记数值用途或选项解析方式。两张表分别检查全部操作，没有对应语义时明确写 `'none'`。通用赋值、修饰器自身的数值和优先级不自动暴露为战斗参数。任意 TypeScript 回调和自定义公式需要作者显式声明参数和关联。

印记参数按用途区分。`probability` 表示概率，`stack` 表示施加或调整的层数，`cost` 表示消耗量，`duration` 表示持续时间。公式可以单独声明 `probabilityMultiplier`、`stackMultiplier` 和 `stackLimit`。例如「脂肪燃烧」的 75 是每层增重对应的倍率，调整 `stack` 不会改变这个倍率。

`conditions.all` 和 `conditions.any` 会收集各分支的正向概率条件。`values.choose` 会收集两个候选值，选择条件里的参数不会被当成结果。查询时两条分支都可见，结算仍然短路求值。`actions.choose` 的概率只绑定到成功分支，另一分支使用剩余概率。`map` 和 `values.combine` 的任意公式需要作者显式指出哪些参数对应哪种用途。旧的 `markId` 和标签声明继续提供关联。

`ops.consumeStacks(cost, onPaid)` 在整笔支付成功后执行后续动作。基础包的定额费用为正整数。`ops.consumeStacks('all')` 按每个选中印记的当前层数发起消耗，仍经过消耗前后事件。它与伤害结算的 `ops.payDamageStacks('all', ...)` 都登记 `consume`，都没有可减免的 `cost`。触发门槛可以另设参数，例如熊斩杀的元气层数和对手体力阈值。

### 查询效果参数

`parametersOf(source, filter?)` 接受技能或印记的原型、实例。基础包的特性和纹章都用印记表示。原型查询只看原型上的效果，实例查询包含当前效果和临时效果。引擎可调用 `effectAuthoring.parametersOf`，内容包可从 SDK 导入 `parametersOf`。保留 `skillParameters` 作为兼容别名。

查询按参数地址去重，返回 `effectId`、`name`、`address`、`defaultValue`、`tags`、`operations` 及可选的 `markId` 和 `roles`。`defaultValue` 是编译时的声明值。宿主用 `effectParameters(effect).read(battle.configSystem, entry.address, instance)` 读取结算参数。`configSystem.get` 返回修饰叠加后、参数取整和限制范围前的值。只给 `markId` 时查询参数自己的声明。指定操作时查询对应印记关联上的参数。

```ts
const grants = parametersOf(skill, 'skill_effect_stack')
const costs = parametersOf(skill, { role: 'cost' })
const related = parametersOf(skill, { markId: 'mark_yinbo' })
const healing = parametersOf(mark, { role: 'heal' })
```

### 只改一招

精灵印记可在创建时选中一个 `SkillInstance`。下面的操作让选中招式已声明的附加概率增加 10 个百分点。同一只精灵的其他招式即使共用该效果，也只获得原来的精灵或阵营加成。

```ts
const move = targets.selfSkills.where(skill => skill.id === selectedSkillId)
const improveChance = move.apply(ops.addTaggedParameterModifier('skill_effect_probability', 'delta', 10))
```

`addParameterModifier` 按参数地址修改，`addTaggedParameterModifier` 和 `bindTaggedParameter` 按安装当时已注册的标签匹配。两者都可同时指定 `tag` 和 `markId`。同一印记有多个同标签参数时，可用地址单独修改。三种修饰都跟随来源印记，压制时暂停，移除时清理。`setParameter` 直接写入所选实例的基础值，来源移除后仍保留。

技能变身或原位换招保留实例，沿用该实例上匹配的参数修饰。新建的技能实例不会自动继承。只强化所选实例的威力、命中、优先级或怒耗时，用 `move.apply(ops.addSkillAttributeModifier('power', 'delta', 20))`。

### 按当前技能持续匹配

`ops.addSkillModifier` 把规则挂在精灵或阵营上。技能读取属性时会按当前形态匹配，后来获得、临时调用和变身得到的技能都能享受加成。变成其他技能后，原条件不再匹配时加成随之消失。

```ts
const discount = targets.ownerPet.apply(ops.addSkillModifier({ baseId: 'skill_touxiequwuzong' }, 'rage', 'delta', -5))
const burnBoost = targets.selfPlayer.apply(
  ops.addSkillModifier({ markRelation: { operation: 'add', markId: 'mark_shaoshang' } }, 'power', 'percent', 20),
)
```

第一条只影响持有者的指定技能。第二条影响全队所有关联到施加烧伤的技能，包括后备精灵。`markRelation` 使用 `hasMarkRelation` 的查询语义，表示技能可能执行该操作，无需本次实际施加成功。

筛选条件可组合 `baseId`（单个 ID 或数组）、`tag`、`element`、`category`、`exceptCategory`、`hasOperation` 和 `markRelation`，同时指定时取交集。`{}` 匹配作用域内的所有技能。修饰量和优先级在安装时读取。规则和实例修饰共用技能属性计算，按优先级从高到低应用，同优先级依次应用实例、精灵和阵营修饰。

`hasOperation` 在技能属性和效果参数规则中都筛选整个来源。下例让全队能给自己回血的技能少消耗 5 点怒气，另外让持有者身上带有治疗操作的印记多回 3 点怒气。第二条只调整这些印记的 `rageGain` 参数。

```ts
const discountHealing = targets.selfPlayer.apply(
  ops.addSkillModifier({ hasOperation: { operation: 'heal', target: 'self' } }, 'rage', 'delta', -5),
)
const bonusRage = targets.ownerPet.apply(
  ops.addEffectParameterModifier({ kind: 'mark', hasOperation: 'heal', role: 'rageGain' }, 'delta', 3),
)
```

选招、随机候选筛选、技能消息和出招初始化都读取修饰后的属性。免费追击仍免除怒耗。依赖本次攻击目标、场地或连击结果的加成留在出招阶段判断。

### 只修饰某个操作的参数

「超强提升」同时提升物防和特防各 1 级。用 `ofOperation` 选中提升自身物防的操作，再给它的 `stageDelta` 加 1，物防提升 2 级，特防仍提升 1 级。把同一个条件传给 `hasOperation` 则会选中整招，双防都提升 2 级。

```ts
const defense = { operation: 'changeStatStage', target: 'self', stat: 'def', direction: 'up' } as const
const filter = { ofOperation: defense, role: 'stageDelta' } as const
const changes = parametersOf(skill, filter)
const boost = targets.ownerPet.apply(ops.addSkillParameterModifier(filter, 'delta', 1))
```

`parametersOf`、`addSkillParameterModifier` 和 `addEffectParameterModifier` 共用 `ofOperation`。它接受与 `hasOperation` 相同的操作名或条件。查询印记关联的 `operation` 字段保持原义。对印记层数、时长等参数同时指定印记关联和 `ofOperation` 时，两者须匹配同一参数。`heal` 等别名沿用原操作的参数及单位，例如查吸血比例可用 `ofOperation: 'heal'` 配合 `role: 'lifestealPercent'`。

直接传给操作的数值自动绑定。`values.choose` 的能力变化按各分支的方向匹配，`values.combine` 和 `.map()` 会跟踪公式引用的具名数值参数，沿用参数已有的用途。触发条件的概率和支付成功后的子动作各自独立。多个操作共用同一参数时，修改会影响所有读取它的地方。需要分别调整时请分开声明。

手写回调中动态构建的动作可在 `operations` 里显式绑定参数。引用的参数须在效果的 `parameters` 中声明。

```ts
const amount = numberParam({ default: 15 })
const recovery = defineEffect({
  id: 'example_custom_recovery',
  triggers: [EffectTrigger.TurnEnd],
  parameters: { amount },
  operations: [{ operation: 'heal', target: 'self', parameters: { heal: amount } }],
  apply(frame) {
    targets.ownerPet.apply(ops.heal(amount))(frame)
  },
})
```

### 按用途持续修饰效果参数

例如让精灵所有回怒技能额外恢复 5 点怒气，让全队特性的治疗量提高 50%，让持有者的纹章治疗额外恢复 10 点体力。后续获得的技能和印记也参与匹配。

```ts
const bonus = targets.ownerPet.apply(ops.addEffectParameterModifier({ kind: 'skill', role: 'rageGain' }, 'delta', 5))
const drain = targets.ownerPet.apply(ops.addSkillParameterModifier({ role: 'lifestealPercent' }, 'delta', 10))
const ability = targets.selfPlayer.apply(
  ops.addEffectParameterModifier({ kind: 'mark', tag: 'ability', role: 'heal' }, 'percent', 50),
)
const emblem = targets.ownerPet.apply(
  ops.addEffectParameterModifier({ kind: 'mark', tag: 'emblem', role: 'heal' }, 'delta', 10),
)
```

`drain` 将吸血比例提高 10 个百分点。例如雷龙之息从 25% 提高到 35%。固定治疗量 `heal` 与吸血比例各自独立。需要调整实际治疗量时，使用治疗事件修饰或 `OnBeforeHeal`。

`kind` 选择产生效果的技能或印记。`baseId` 可传单个 ID 或数组。规则里的 `tag` 指来源标签，`parametersOf` 里的 `tag` 指参数标签。技能还可以按属性和类别筛选。调整技能本身的怒耗用 `addSkillModifier` 的 `rage`，调整技能效果的回怒量用 `rageGain`。`markRelation` 与普通效果角色组合时先筛选整个来源，再调整来源中符合用途的参数。与印记角色组合时只匹配关联上绑定的参数。

| 效果                                         | 参数角色                                                      |
| -------------------------------------------- | ------------------------------------------------------------- |
| 回怒、减怒、治疗、直接伤害                   | `rageGain`、`rageLoss`、`heal`、`damage`                      |
| 吸血、反伤的百分数                           | `lifestealPercent`、`reflectDamagePercent`                    |
| 按最大体力、已损失体力恢复的百分数           | `healMaxHpPercent`、`healLostHpPercent`                       |
| 设置怒气、余额下限、获得上限、怒气转伤害系数 | `rage`、`rageFloor`、`rageGainLimit`、`rageDamageCoefficient` |
| 怒气、治疗的增量和百分比                     | `rageDelta`、`ragePercent`、`healDelta`、`healPercent`        |
| 伤害增量、百分比                             | `damageDelta`、`damagePercent`                                |
| 伤害上下限、属性克制倍率下限                 | `damageMax`、`damageMin`、`minimumTypeMultiplier`             |
| 预防量、整点预防量、预防比例                 | `preventionAmount`、`preventionPoints`、`preventionFraction`  |
| 伤害转治疗比例、保命体力                     | `damageHealFraction`、`survivalHp`                            |
| 延迟回合、延迟行动、转移额外层数             | `delayTurns`、`delayActions`、`transferStackBonus`            |
| 印记时长、时长增量、层数、上限、费用         | `duration`、`durationDelta`、`stack`、`stackLimit`、`cost`    |
| 威力增量、倍率                               | `powerDelta`、`powerMultiplier`                               |
| 能力等级和变化、连击次数和增量               | `stageLevel`、`stageDelta`、`hitCount`、`hitCountDelta`       |
| 暴击率增量、命中值和增量                     | `critRateDelta`、`accuracy`、`accuracyDelta`                  |
| 效果触发概率                                 | `triggerChance`                                               |

直接传给相应操作的 `numberParam` 自动获得用途。自定义回调可以在 `numberParam({ default: 15, role: 'rageGain' })` 中指定用途，照常在 `parameters` 声明并在执行时读取。对于随战况变化的值，可以像「同感音调」一样声明只允许 `delta` 的附加量。

引擎编译所有效果时，都会为上述操作的直接数值和 `values.choose` 数值分支自动登记参数，无需特定的效果 ID 前缀。技能、特性、纹章和印记中的 `ops.addRage(20)` 都会生成默认值为 20 的 `rageGain` 参数。修改器的选择器决定哪些参数受影响，技能修改器仍只匹配技能。

`ops.addRage(-5)` 和 `ops.reduceRage(5)` 都登记为默认值为 5 的 `rageLoss`，结算时扣除怒气。自动登记会跳过伤害、治疗和怒气调整中占位的 0、默认印记配置、永久时长字面量 `-1` 和单层状态的显式 1 层。生成名按用途和出现顺序分配，例如 `rageGain`、`rageGain2`，并避开显式声明的名称。需要稳定地址、旧别名或多个操作共用一个值时，请显式声明具名参数。

`ops.addSkillParameterModifier` 沿用 `addSkillModifier` 的技能筛选条件，另用 `role` 选中印记关联上绑定的参数。比如「面具」让「威炎」施加害怕的概率提高 10 个百分点。

```ts
const fearBoost = targets.ownerPet.apply(
  ops.addSkillParameterModifier(
    { baseId: 'skill_weiyan', markRelation: { operation: 'add', markId: 'mark_haipa' }, role: 'probability' },
    'delta',
    10,
  ),
)
```

去掉 `baseId` 后，持有者所有施加害怕的技能都能获得加成，前提是对应关联绑定了可调整的概率参数。规则也可以挂在单个技能实例或整个阵营上。读取时按技能当前形态和临时效果匹配，后来注册的参数同样参与。技能筛选中的 `tag` 指技能标签。

`role` 必填。省略 `markRelation` 时，同时匹配直接登记和关联绑定的角色。多个关联共用一个参数时，每条规则对同一地址只应用一次。需要分别调整的分支应使用独立参数。

数值参数默认允许 `delta`、`percent` 和 `override`。例如 40% 的触发概率使用 `delta` 加 10 得 50%，使用 `percent` 加 10 得 44%。按用途或标签安装的规则跳过未开放该操作的参数。规则与按地址、标签安装的修饰共用优先级。同优先级下依次应用实例、精灵、阵营的修饰，同一层内先应用地址和标签修饰，再应用关联规则。来源印记受压制时暂停，移除后清理。

所有修饰叠加后，整数参数向零截断一次，再按用途和 `scalarParameterSchema` 声明的数值上下限取值。触发概率限制在 0 到 100，预防比例限制在 0 到 1，固定费用最低为 0，连击次数最低为 1。伤害和治疗的中间值保留小数，交给对应阶段结算。显式基础值和生效值仍需通过各自的校验。已发布的行为参数遵守原有契约，静态参数不开放修饰。

### 纹章的生效时机

基础包的 `modifySkills` 在 `OnBattleStart` 给持有者安装持续规则。战斗中获得的印记可在 `OnMarkCreated` 安装，转移后要跟随新持有者的贡献效果声明 `rebindOnOwnerTransfer: true`。来源印记受压制时规则暂停，来源移除时规则清理。

常驻印记加成也在 `OnBattleStart` 安装。`modifyAppliedMark` 修饰持有者施加的印记，包括施加给对手或场地的印记。`modifyReceivedMark` 修饰持有者收到的印记，来源不限。针灸纹章因此也能延长使命之火提供的免疫异常。

```ts
const discount = modifySkills({ baseId: 'skill_touxiequwuzong' }, 'rage', 'delta', -5)
const stillAir = modifyAppliedMark('mark_global_wufeng', 'duration', 'delta', 5)
const immunity = modifyReceivedMark('mark_mianyiyichang', 'duration', 'delta', 1)
```

这些函数位于基础包 `src/effects/shared/skills/skill-modifiers.ts` 和 `src/effects/shared/marks/mark-application.ts`。

### 已有印记的换场规则

迪兰特的「追击」让自己施加的弱点记号随对手换场转移。效果在开局安装，换场时按印记记录的施加者和当前持有者重新判断。

```ts
const pursuit = targets.ownerPet.apply(
  ops.addMarkModifier({ source: 'self', markId: 'mark_ruodianjihao' }, 'transferOnSwitch', 'override', true),
)
```

`source: 'self'` 匹配该作用域施加的印记，`target: 'self'` 匹配当前挂在该作用域的印记。可按 `markId` 或印记 `tag` 筛选。`transferOnSwitch` 决定是否转移给换入者，`keepOnSwitchOut` 决定未转移时是否留在换出者身上。两者均支持布尔覆盖，优先级更高的规则生效。同优先级按来源方、仅限接收方的顺序收集，取最后一条。

`mark.config` 保存实例原有配置。引擎的 `markSwitchConfig(battle, mark)` 和印记消息给出当前生效值。「追击」被压制时，已经施加的弱点记号恢复原有换场规则，解除压制后再次生效。若只想在施加时写入固定配置，可继续用 `ops.setMarkTransferOnSwitch`。

### 修饰一次事件的数值

技能参数决定技能提出的数值。技能省略烧伤回合数时，申请沿用烧伤的默认时长。`ops.addEventModifier` 可以直接修饰这次申请，无需给每个施加烧伤的技能补一个参数。常驻纹章可在 `OnBattleStart` 安装规则，战斗中获得的印记可在 `OnMarkCreated` 安装。规则在来源印记被压制时暂停，移除时清理，已经生效的印记保留原有时长。

```ts
const burn = { event: 'addMark', field: 'duration', markId: 'mark_shaoshang' } as const
const upgrade = targets.selfSkills
  .where(hasMarkRelation({ operation: 'add', markId: burn.markId }))
  .apply(ops.addEventModifier({ ...burn, source: 'self' }, 'delta', 2))
const party = targets.selfPlayer.apply(ops.addEventModifier({ ...burn, source: 'self' }, 'delta', 1))
const resistance = targets.ownerPet.apply(ops.addEventModifier({ ...burn, target: 'self' }, 'delta', -1))
```

选择器决定把规则挂在哪个实例上。`source: 'self'` 匹配该实例发出的事件，`target: 'self'` 匹配它收到的事件。至少指定一项，同时写两项时必须同时满足，规则只计算一次。技能实例只能作为来源。精灵的规则覆盖其技能，阵营的规则覆盖全队。上例的 `upgrade` 和 `party` 装在施加方，`resistance` 装在接收方。

- `addMark` 支持 `duration`、`stack` 和 `maxStacks`。可按 `markId`（单个 ID、数组或集合）和印记 `tag` 筛选，同时指定时取交集。能力等级和已有印记的转移不参与。`stack` 是申请层数，最终层数还取决于叠加策略和上限。
- `heal` 和 `damage` 使用 `field: 'amount'`。伤害只在 `policy.skillModifiers` 开启时应用，默认的固定效果伤害跳过这一步。
- `experience` 使用 `field: 'amount'` 和 `target: 'self'`，可挂在接收经验的精灵或其阵营上。宿主在清理战斗前调用 `resolveExperienceGain(battle, pet, base)` 计算最终经验。`base` 是非负整数，基础奖励和发放由宿主决定。例如「速成」使持有者的 101 点基础经验变为 151 点。
- `override` 先确定基数，第四个参数 `priority` 较大的覆盖生效。同优先级按收集顺序取最后一个，先收集来源规则，再收集仅限接收方的规则。随后计算 `percent`，再加 `delta`，最后向下取整，最低为 0。百分比默认相加，伤害沿用战斗的正加成连乘选项。永久时长 `-1` 不参与加减和百分比计算。

引擎侧可用 `previewEventModifiers` 查询数值和修饰来源。只传已知的参与方，缺失一方时跳过依赖该方的规则。以下从烧伤默认的 3 回合开始，假设点燃已获得上述两项加成，对手有烧伤抗性。

```ts
const query = { event: 'addMark', field: 'duration', mark: burnMark, source: skill } as const
const outgoing = previewEventModifiers(battle, query)
const incoming = previewEventModifiers(battle, { ...query, target: opponent.activePet })
```

`outgoing.value` 为 6，`incoming.value` 为 5。`base` 是申请值，`modifiers` 列出每项的 `sourceId`、`type`、`value` 和 `priority`。技能显式指定时长时传入 `base`。治疗传入申请量，伤害传入已计算随机系数的数值，并按实际策略传入 `skillModifiers`。预览不会执行触发器、支付代价或计算护盾和免疫。

需要判断本次条件、消耗层数、取消或反射印记时，使用 `EffectTrigger.OnBeforeAddMark`。用 `conditions.ownerAddsMark` 匹配施加方，用 `conditions.ownerReceivesMark` 匹配接收方。此时读到的 `duration` 和 `stack` 已包含事件修饰。`requestedDuration` 和 `requestedStack` 保留原始申请值。反射从原始值发起新申请，按反射者和实际接收者重新计算。

### 施加与消耗层数

`markId` 填基础印记 ID（`BaseMark.id`）。施加概率、施加层数和消耗层数可以分别指向对应的印记。随机选择印记、能力等级变化等没有唯一对应印记的参数省略这个字段。按印记筛选时只匹配明确声明了该 ID 的参数。

例如，音波纹章在开局给持有者的音波施加量增加 5。查询和修饰可以共用同一个筛选条件。

```ts
const soundWave = { tag: 'skill_effect_stack', markId: 'mark_yinbo' }
const moves = targets.selfSkills.where(skill => skillParameters(skill, soundWave).length > 0)
const boost = targets.ownerPet.apply(ops.addTaggedParameterModifier(soundWave, 'delta', 5))
```

`skill_effect_stack` 表示施加量，`skill_effect_consume_stack` 表示消耗量。以水蒸气兑换蒸馏水为例，原本消耗两层得到两层，可以把消耗改为一层、产出改为三层。两个数值分别传给 `consumeStacks` 和 `addMark`。参数决定本次请求数量，随后仍会经过 `OnBeforeConsumeStack`、`OnBeforeAddMark` 和相应的结算阶段。

```ts
const cost = numberParam({ default: 2, tags: ['skill_effect_consume_stack'], markId: 'mark_shuizhengqi' })
const stack = numberParam({ default: 2, tags: ['skill_effect_stack'], markId: 'mark_zhengliushui' })
const exchange = {
  parameters: { cost, stack },
  triggers: [EffectTrigger.OnHit],
  when: conditions.selfUsesSkill,
  apply: vaporMarks.apply(ops.consumeStacks(cost, targets.ownerPet.apply(ops.addMark(condensate, { stack })))),
}
```

`ops.consumeStacks(amount)` 允许部分扣除。传入第二个参数 `onPaid` 后，每个选中印记独立支付，余额不足、取消或前置钩子将实际扣除量降到请求量以下时均不扣层，也不执行后续动作。足额扣除后即使 `OnConsumeStack` 返还层数，后续动作仍执行一次。

`ops.payDamageStacks(cost, fallback, paid)` 按生效费用预留层数，伤害提交时再扣除。数字形式的 `consumesStacks` 和伤害替换操作的定额费用也登记为 `cost`。普通效果的 `consumesStacks` 表示自动扣层，阻止扣层仍会执行效果。需要足额支付才能生效时用 `ops.consumeStacks(cost, onPaid)`。费用降低到 0 时仍需选中有效印记，执行支付成功分支，不预留、不扣层，也不派发消耗事件。`'all'` 仍消耗全部层数，不享受减免。

### 印记施加者

`mark.owner` 是当前持有者。`mark.appliedBy` 记录施加时的阵营、精灵以及直接施加技能的身份。阵营印记直接施加时可能只有 `playerId`。开局挂载和旧快照中的印记可能没有施加者。`targets.markApplier` 从当前来源印记查找施加精灵，换下后仍指向原精灵，没有记录时返回空集合。

```ts
const explode = targets.ownerPet.apply(ops.dealDamage(300, { credit: 'markApplier' }))
```

上述选项把伤害与击败归给施加精灵。伤害仍由印记执行，不会再次触发原技能的命中效果。没有施加精灵时沿用默认归属。自伤、反伤等需要按当前持有者结算的效果省略 `credit`。

转移、刷新、叠层、延长和取最大值保留存续实例的施加者。`replace` 成功提交时改用传入印记的施加者。能力等级跨零反向时新实例记录反向施加者。需要观察本次叠层的来源时，读取 `StackContext.incomingMark.appliedBy`。同一印记不逐层记录不同来源。

## 内容包、兼容模板与执行预算

UGC 新效果直接以 TypeScript 编写，经 npm 产物安装和宿主准入执行。已有模板载荷继续兼容；定义、独立使用、参数及结构化引用见[可复用行为与独立使用](behavior-uses.md)。旧草稿／固定版本合同见[UGC 作品](ugc-works.md)。浏览器使用服务器内容与状态，服务器目录和客户端接入的剩余验收见 #244／#224。

目标选择、数值计算、捕获／跟随与属性贡献由本文的原生作者 API 提供。复用通过普通 TS 函数和类型化配置完成；不继续建设通用模板目录、效果表单或可展开规则。

作品通过 `NativePackLoader.fromWorks`／共同环境准备流程解析精确依赖、校验可信导出与参数，冻结运行目录。当前 Release 摘要基于规范化源载荷，并非旧规则展开结果或全部有效默认值归一化后的语义；该合同的剩余工作见 #243。归档传输摘要、Release 摘要和环境摘要分别表达不同身份。

执行预算由 Battle 拥有，嵌套派发复用当前 root，回合累计跨 root 保留。效果执行入口、SDK 动作组合和受计费的值计算均参与计数；具体计费位置见 [SDK 预算合同](effect-sdk.md#执行预算与失败)。耗尽后 fault 锁存并停止计时、释放等待，skipOnError 不能吞掉；快照保存已花费的回合预算。限额见 [budget.ts](../../packages/battle/src/engine/execution/budget.ts)。可信任意回调中的无限循环无法由同步计数器抢占；旧 ReactiveValue 内部与未来 Config 图的全面计费仍需扩展。

作者工作台与 CLI 已接入作品运行；完整宿主体验、Mod 安装准入、服务端环境策略及资源预算矩阵仍有独立验收。能力允许列表和有限参数不能代替对可信 TS 实现的审查。

## 维护与检查

修改行为直接编辑 TS，调整相应机制或完整战斗回归。类型负向测试、持续值、参数、领域关系和 JSON 恢复的回归入口分别位于作者设计目录与 `packages/battle/test/engine/`。常用命令统一见 [验证](battle-engine.md#验证)。

## 模板的持有者贡献与转移

原生作者可以在纯属性初始化效果上声明 `rebindOnOwnerTransfer: true`。它只接受无条件、无层数消费的 `OnMarkCreated` 定义：用于安装持有者的属性或技能属性贡献，不应包含治疗、附加印记等一次性游戏动作。该标记只由可信 TypeScript 声明，普通内容数据不能开启它。

对应的静态与绑定贡献会在转移前从旧目标解除，转移后重新对新持有者初始化，重新读取配置并选择当前技能；合并进目标已有印记时不重复初始化。重挂载不会派发全局创建事件，抑制状态仍有效。原有未选择此合同的目标绑定保留既有语义。贡献迁移标记随快照保存，初始化函数从本次加载的可信内容重新注册。

怒气增加使用 `ops.addRage`，减少使用 `ops.reduceRage`，两者分别经过怒气获得与损失事件。

## 印记语义与远征宝石

招式与印记的关系由作者 SDK 根据效果声明导出。新增招式给印记叠层时，使用正常的 `ops.addMark` 与目标选择器，并在印记原定义中设置 `stackable` 和 `maxStacks`。加印和储能会读取这些定义。加层数是字面量或带默认值的参数时，构建产物会附上 `stackAmounts`。运行时计算且无法静态确定的数量不保证进入这两种宝石的投放候选。最终效果仍按战斗中实际增加的层数结算。

只有可被招式当作资源消耗的印记才需要在本体定义中标记 `resource:self` 或 `resource:opponent`，两者选一。支付整枚资源用 `ops.consumeStacks('all')`，清除印记用 `ops.removeMark()`。引擎以不同事件报告这两种操作，因而回收、残留和试炼计数不会把清除误算成支付。普通可叠层印记无须加资源标签。

`beneficial` 标记对持有者有益的印记。有限时长的增益及持续伤害可分别声明 `duration:self-buff`、`duration:damage-over-time`。需要区分特殊原生效果时，可在效果定义旁声明其语义，例如 `hp-cost` 与 `fixed-damage`。这些标签描述本体行为，远征不再记录相应的印记、招式或效果 ID 名单。
