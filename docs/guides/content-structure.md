# 内容结构与批量整理

战斗引擎提供装配和执行能力，基础内容包提供官方原生效果，宿主选择安装哪个内容实现。Species、Skill、Mark 仍是可编辑的 YAML 数据，行为仍由已审阅的 TypeScript 定义。

## 目录与依赖

| 位置                                                       | 职责                                                                     |
| ---------------------------------------------------------- | ------------------------------------------------------------------------ |
| `packages/battle/src/engine/content/definition-catalog.ts` | 分配原型、解析引用、组合原生效果与独立行为使用、冻结目录、创建与恢复对战 |
| `packs/base/src/effects/`                                  | 系列专属实现位于 `groups/<group>/`，通用效果按机制放在 `shared/`         |
| `packs/base/src/content.ts`                                | 基础包的装配入口                                                         |
| `packs/base/data/groups/<group>/`                          | 系列种族、专属技能及印记（含特性、纹章）                                 |
| `packs/base/data/shared/`、`unassigned/`                   | 跨系列共用的定义、归属待确认的旧定义                                     |
| `packs/base/data/presentations/`、`resources/`             | 按系列名查找表现绑定和专属资源，共用内容在各自的 `shared/` 下            |
| `packs/base/content-groups.yaml`                           | 稳定系列 ID、种族成员、关系和可选显式维护归属                            |
| `packages/pack-loader`                                     | 文件或 HTTP 传输、manifest、结构检查与内容修订标识                       |

依赖方向为基础内容包依赖战斗引擎，宿主依赖所选择的内容包与加载器。加载器通过构造参数接收可信内容工厂，不自行选择官方实现。引擎不导入基础包。

```ts
import { NativePackLoader } from '@arcadia-eternity/pack-loader/native'
import { createOfficialContent } from '@arcadia-eternity/data-pack-base/effects'
import { nativeBuildIdentity } from '@arcadia-eternity/data-pack-base/build'

const loader = new NativePackLoader(nativeBuildIdentity, createOfficialContent)
const { content } = await loader.load('builtin:base')
```

`createContentCatalog(data, revision, trustedFactory, behaviorRegistrations)` 是通用装配入口。它先分配所有 Mark，再调用可信工厂，随后连接 Effect、Skill、Species。技能与印记通过 BehaviorUse 引用宿主注册的可信原生行为；所有参数、来源与引用先通过校验，再执行行为构建器。重复 ID、缺失引用和使用来源不匹配会在发布目录前失败。

每场对战有独立的运行状态和参数配置。内容引用允许环；动作顺序、参数地址、捕获与跟随语义沿用已有实现。宿主提供的 revision 必须覆盖全部内容输入，包括作品版本、行为参数和可信构建。基础包的构建身份覆盖核心和原生实现，编辑数据由加载器计入内容修订。

## 编辑与归属

编辑器和工具应从 `pack.json` 的文件列表读取内容，保存回记录所在文件。默认文件名仅用于新建数据，不能假设整个种类只有一个文件。文件位置变化不改变内容 ID。

基础包的 `data.effects` 为空，效果行为由已编译的 TS 提供。`loadMetadata` 读取可编辑元数据，供编辑器合并数据层和资源加载使用；`load` 或 `fromMetadata` 再完成行为装配与引用检查。

系列用于组织内容，不是运行时命名空间，也不决定所有被引用技能的维护归属。跨系列引用合法；同一个技能可以由一个系列维护，被多个系列使用。未引用资源仍保留，动态行为可能使用它们。

归属配置可以增加：

```yaml
owners:
  skills:
    skill_example: example_group
  marks:
    mark_example: example_group
  effects:
    effect_example: example_group
```

系列目录里的 `skills.yaml` 和 `marks.yaml` 直接声明维护归属，清点工具读取文件路径。`owners` 可为其他位置的条目指定系列。确认技能归属时核对种族学习表；印记还需核对特性、纹章、行为参数及原生效果引用。新增引用时沿用原 ID。

表现按目标条目归档到 `data/presentations/groups/<group>.yaml`。专属素材归入 `data/resources/groups/<group>.yaml`。公共战斗界面、背景音乐、共享技能音效与原作技能特效库放在 `data/resources/shared/`。其中 `skill-sfx/` 和 `skill-vfx/` 按原作素材编号的两位前缀分文件，纯数字文件名的共享音效归入 `skill-sfx/numeric-ids.yaml`。

## 批量工具

在仓库根目录执行：

```sh
node scripts/content-structure.mjs inventory
node scripts/content-structure.mjs plan --out /tmp/content-plan.json
node scripts/content-structure.mjs apply --plan /tmp/content-plan.json --root packs/base
node --test scripts/content-structure.test.mjs
```

`inventory --out <file>` 保存完整资源图与候选，终端只显示摘要。`--effects <file>` 可输入当前原生目录的 Effect ID JSON 数组，检查效果引用；未提供时会明确报告未检查。输出文件必须不存在。

`plan` 不修改内容。`apply` 检查输入是否变化、目标是否冲突、路径是否越界，先写新文件，再切换 manifest，最后清理原文件。已有路径保持稳定，重复应用不会重复生成数据。

只有一个源文件的所有记录都明确归属时，工具才拆分该文件；有未确认记录的源文件保留。连续分组片段保留全局顺序，YAML 别名在需要跨文件拆分时展开，字段值和数组顺序必须相等。计划是一次操作的临时输入，不作为源码审计账本提交。

效果目录沿用 `content-groups.yaml` 的系列 ID。例如阿卡的水纹屏障在 `src/effects/groups/aka/`，多个系列都能引用它的效果 ID。按命中概率降低物防这样的通用效果在 `src/effects/shared/stat-stages/`，即使暂时只有一个技能使用，也可以直接复用。

`*.effect.ts` 是自动发现的注册入口。较大的机制由入口组合相邻的普通 TS 模块，各模块使用同一批印记原型和参数定义。移动实现时保留效果 ID、组依赖和组内注册顺序。

效果只在需要被技能、印记或其他内容按 ID 引用时注册。实现不同的效果可以通过普通 TypeScript 导入共享目标选择器、数值、条件和操作。比如体力低于最大体力的一半（阈值向下取整）时，威力翻倍可以写作 `multiplySkillPower(2, below(ownerPetValues.hp, ownerPetValues.maxHpTimes(0.5)))`；判断体力的条件也能用在回血或附加印记的效果中。

同一机制只有数字或目标变化时，用工厂创建完整效果。安可的四档空气消耗共用 `attackWithAirCost(cost)`，空气层数和存在条件也在 `groups/anke/air.ts` 定义。鲁鲁的沙分身和莫克的蒸馏水都使用 `spendStacksThen` 执行「层数足够才扣除，再执行后续动作」，各系列传入自己的印记、消耗量和后续动作。

## 当前范围

基础包随客户端和官方内容发版，创作 SDK 单独发版，流程见[版本与发行工作流](../VERSION_MANAGEMENT.md)。Node／Electron／CLI 宿主只加载获准的 [npm 内容包](npm-content.md)，网页读取服务器公开的目录与资源。文件整理不会自动重写 TypeScript 回调中的固定内容 ID，作者仍需逐项核对。

构建顺序为 battle、基础内容包和加载器、宿主。根构建命令与相关 CI、网页启动入口已包含基础包。开发监听会在代码变化后刷新相应构建身份。
