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

### 只改一招

精灵印记可在创建时选中一个 `SkillInstance`。下面的操作让选中招式已声明的附加概率增加 10 个百分点。同一只精灵的其他招式即使共用该效果，也只获得原来的精灵或阵营加成。

```ts
const move = targets.selfSkills.where(skill => skill.id === selectedSkillId)
const improveChance = move.apply(ops.addTaggedParameterModifier('skill_effect_probability', 'delta', 10))
```

`addParameterModifier` 按参数地址修改，`addTaggedParameterModifier` 和 `bindTaggedParameter` 按安装当时已注册的标签匹配。`skill_effect_stack` 用于声明为可调整的施加层数。标签会匹配同一招里的多个参数，只改其中一个时使用参数地址。三种修饰都跟随来源印记，压制时暂停，移除时清理。`setParameter` 直接写入所选实例的基础值，来源移除后仍保留。

技能变身或原位换招保留实例，沿用该实例上匹配的参数修饰。新建的技能实例不会自动继承。威力、命中、优先级和怒耗仍用 `addSkillAttributeModifier`。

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
