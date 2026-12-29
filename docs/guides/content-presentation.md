# 内容表现与资源引用（v2）

一个内容包可以同时携带规则、表现、素材和多语言。源数据分开维护，工作台按对象 ID 组合展示。战斗规则产物 `dist/content.json` 不包含表现配置或素材位置。

## 技能与印记关联

图鉴与战斗技能提示共用 `effectMarkRelations`。基础包构建时，`collectEffectMarkRelations(catalog.skills)` 从[编译后的印记关联](effect-authoring.md#技能与印记关联)生成 `dist/catalog.json`。例如「蒸汽回收」会显示消耗水蒸气、添加蒸馏水。「感觉剥离」列出三种可能施加的印记，实际施加哪一种由战斗结算决定。

`SkillMarkRelationService.skillMarkRelations(skillId, filter)` 与引擎共用 `markId`、`operation`、`target` 筛选条件。图鉴按印记和操作去重，查询则保留各个目标。展示目录不提供可修改的参数地址、当前战斗的临时效果或触发记录。

完整目录按效果 ID 查找关联。`behaviors` 生成的效果按技能汇总，避免同一个行为模板的不同参数互相影响。联机、桌面与预览目录省略技能效果列表，生成时用 `skillMarkRelationKey(skillId)` 汇总每招的关联。协议 13 新增 `checks` 和 `modifies`，以及可选的 `target`。社区包作者可在持有已编译技能的构建流程中复用收集函数，通用安装和环境准备流程不会为提取关联而执行作者模块。

## 作者源文件

- `data/species/`、`data/skills/`、`data/marks/`：规则定义。
- `data/presentations/`：表现定义。`id` 是稳定的表现记录标识；`target.kind` 为 `species | skills | marks`，`target.id` 是本包对象 ID。同一对象最多一个表现定义。
- `data/resources/`：资源定义。`id` 是包内稳定标识，`kind` 为 `image | audio | swf | unity`（`unity` 用于模型和材质），`source` 为包根目录相对路径或 HTTP(S) URL，可选 `name` 为作者界面名称。可选 `tags` 中的 `background`、`music` 用于全局背景／音乐列表。
- `locales/<language>/<namespace>.yaml`：名称与 ICU 描述，通过内容 ID 关联。

以上分类内支持子目录、JSON/YAML、单记录和记录数组；不要求每个对象拆成三个文件。素材可以放在包内任意普通目录，`assets/` 是默认导入位置。禁止路径穿越、符号链接及依赖、构建、内部工作目录。

```yaml
# data/presentations/puni.yaml
id: puni-display
target: { kind: species, id: pet_puni }
icon: puni-icon
portrait: puni-portrait
battle:
  renderer: image
  source: puni-portrait
```

```yaml
# data/resources/puni.yaml
- id: puni-icon
  kind: image
  source: assets/puni/icon.png
- id: puni-portrait
  kind: image
  source: assets/puni/portrait.png
```

表现用途包含 `icon`、`portrait`、`cry`、`sfx`、`vfx`、`background`、`music`，以及战斗模型 `battle`。`battle.fallback` 引用图片。同一素材在资源表声明一次，任意多个对象、任意多个类型匹配的位置都可以引用它的 ID。例如头像和战斗备用图可以共用一张图片，多招技能也可以共用一个音效。跨包引用用 `{ namespace: other-pack, id: shared-icon }`，由安装后的 npm 依赖图验证可访问性。

### 普通精灵的战斗模型

默认表现和皮肤共用模型、动作、技能表现、缩放、偏移和锚点。普通精灵直接在 `data/presentations/` 声明，随数据包发布。皮肤只需填写要覆盖的字段。动作按动作名合并，技能按技能 ID 和字段合并。替换模型时，材质与模型一起切换。

在 `data/resources/models.yaml` 声明文件类型。两种 SWF 都用 `swf`。

```yaml
- { id: classic, kind: swf, source: assets/classic.swf }
- { id: legacy, kind: swf, source: assets/legacy.swf }
- { id: mesh, kind: unity, source: assets/mesh.bundle }
- { id: atlas, kind: unity, source: assets/materials.bundle }
```

在 `data/presentations/models.yaml` 指定播放器。`flash-timeline` 适用于赛尔号 1 的标签时间轴，`seer2-swf` 使用赛尔号 2 的战斗容器。赛尔号 1 的 Unity 动画统一用 `unity-mesh`，客户端读取包内对象自动识别 SWF 网格或 Spine 骨骼。需要共享材质的 SWF 网格可通过 `battle.materials` 引用材质包。下面的目标 ID 对应包内精灵。

```yaml
- id: classic-model
  target: { kind: species, id: pet_a }
  battle: { renderer: flash-timeline, source: classic }
  actions: { 物理攻击: attack }
- id: legacy-model
  target: { kind: species, id: pet_b }
  battle: { renderer: seer2-swf, source: legacy }
- id: mesh-model
  target: { kind: species, id: pet_c }
  battle: { renderer: unity-mesh, source: mesh, materials: atlas }
  scale: 0.9
  offset: [0, -12]
  anchor: [0.5, 1]
```

`skills` 中的本包技能可用局部 ID，跨包技能填写运行时完整 ID。每个条目可声明 `action`、`sfx`、`vfx`。工作台在「形象与声音」中选择战斗表现、素材和材质。关闭自定义皮肤时，默认模型及其动作仍然生效。

## 描述格式与检查

内容描述统一使用 ICU：变量写 `{power}`、`{stack}` 等扁平名称，支持 `plural` / `select`；不使用 `{{mark.stack}}`、点路径、HTML 属性或 `[93E312]文字[-]` 色码。允许的语义标签为 `markName`、`status`、`guaranteedHit`、`damage`、`heal`、`shield`、`buff`、`debuff`、`rage`、`strong`、`emphasis`，印记引用写 `<mark>namespace:id</mark>`。名称字段仍是普通文本。

描述中的普通印记名称用 `<markName>血红印记</markName>`（青色）；**不良／异常是印记中的同一个展示子类**，用 `<status>烧伤</status>`（橙色），不是所有印记都属于它。天气、护盾印记等名称仍使用普通印记样式；不能仅凭效果有负面影响就将其归为异常。`<mark>` 引用会读取目标现有的 `status` / `exceptional` 标签，共用这个子类的配色；其他标签及未分类目标使用普通印记样式。展示分类不修改战斗规则标签。

`markName` / `status` 是纯文字高亮，不猜测对象 ID；需要导航、图标和悬浮详情时使用 `<mark>` 引用。技能性质“必中”使用 `<guaranteedHit>必中</guaranteedHit>`；“获得必中印记”使用印记样式。恢复数值、怒气等继续使用各自语义标签。工作台、图鉴和战斗共用样式，并提供浅色／深色配色。

### 固定配色约定

**状态：已确定，2026-11-01。** 本节是内容描述的配色约定；工作台、图鉴、战斗以及面向外部 AI 的作者指引均遵循它。颜色表达展示类别，不充当对象身份或战斗规则。

| 展示类别           | 标签或引用                                                    | 浅色主题          | 深色主题          | 分类边界                                                             |
| ------------------ | ------------------------------------------------------------- | ----------------- | ----------------- | -------------------------------------------------------------------- |
| 普通印记名称       | `markName`；普通目标的 `mark` 引用                            | 青色 `cyan-700`   | 青色 `cyan-300`   | 包含未归入不良／异常子类的印记，如弱点记号、血红印记、天气和护盾印记 |
| 不良／异常印记名称 | `status`；带 `status` 或 `exceptional` 标签目标的 `mark` 引用 | 橙色 `orange-700` | 橙色 `orange-300` | 不良与异常合并成一个展示子类；不是所有印记，也不是所有负面效果       |
| 技能性质“必中”     | `guaranteedHit`                                               | 黄绿色 `lime-700` | 黄绿色 `lime-300` | “获得必中印记”仍使用印记名称样式；规则字段 `sureHit` 不是这个标签    |

现有数值与文字修饰继续使用下表，不用于反推印记类别：

| 用途                   | 标签                  | 当前色板／样式（两种主题共用）       |
| ---------------------- | --------------------- | ------------------------------------ |
| 伤害数值               | `damage`              | `orange-400`                         |
| 恢复数值               | `heal`                | `green-400`                          |
| 护盾数值或泛指护盾机制 | `shield`              | `cyan-400`                           |
| 增益表述               | `buff`                | `emerald-400`                        |
| 减益表述               | `debuff`              | `purple-400`；不等于“不良／异常印记” |
| 怒气数值               | `rage`                | `yellow-400`                         |
| 强调／语气             | `strong` / `emphasis` | 加粗／斜体，不替代对象类别           |

这些名称对应共享渲染器 `packages/web-ui/src/i18n/richDescription.ts` 的主题色板。内容作者写语义标签，不写十六进制颜色、HTML 属性或组件样式。页面不能自行覆盖普通／异常印记配色。主题可为可读性调整明度，但改变类别含义或色系必须显式修订本约定、作者指引和回归检查，不能在格式修复中顺带更改。

不要为了颜色添加或删除规则的 `tags`：这些标签可能参与战斗行为。元数据不完整时保留原记录，另行修正展示或数据问题。纯文字高亮不等于可解析的对象引用；同名、同色均不代表同一对象。

战斗界面用实例的真实 `{stack}`；工作台、图鉴等只有定义时保留 `{stack}` 占位，不把初始值当作当前战斗层数。非法语法或未支持的标签会显示诊断，包含当前未选中的 `plural` / `select` 分支。

运行 `pnpm --filter @arcadia-eternity/web-ui test:content-locales` 检查基础包及内置模板所有语言的描述，并验证工作台、游戏的实际渲染路径。浏览器 CI 自动执行此检查，失败信息包含源文件和对象 ID；基础包、模板或渲染代码变动都会触发。

基础包语言记录必须对应清单声明的精灵、技能或印记，CI 同时检查仅有名称的记录，避免删除对象后留下失效翻译。未绑定的独立资源不因此删除。所有描述来源共用 ICU 渲染，包含服务器记录上的默认文本；不再根据来源切换 Markdown／HTML 解析器。

### 描述引用的后续规范方向

**状态：待设计，未作为新协议实现。** 当前 `<mark>namespace:id</mark>` 引用、工作台的印记选择、跳转与悬浮详情继续可用。下一步要明确引用的统一表示、联想来源和检查规则；此处记录约束，不提前规定新的序列化语法。

1. **身份与显示分开。** 引用表达对象类型、所属命名空间和稳定 ID；存储不依赖翻译名、文件路径、颜色或列表位置。显示名随语言切换，文件移动不改变引用。跨包引用按实际依赖和可见内容解析，不能凭同名猜测目标。
2. **联想选择对象。** 人可以按名称、别名或 ID 搜索，候选显示类型、所属包和当前语言名称；确认后保存稳定引用。没有明确目标的纯文字仍是文字，不自动补成引用。精灵、技能、印记和资源能否共用一种写法，以及各自可用的展示用途，留待设计。
3. **统一解析与检查。** 编辑器、构建／CI、SDK 和 MCP 应共用同一套引用解析与诊断规则，避免各自维护正则。检查对象是否存在、类型是否正确、依赖是否可见，以及所有 ICU 分支中的引用。诊断应指出语言、描述所属对象、源文件和文本位置，并区分引用缺失与翻译回退；不静默删除或绑定到同名对象。
4. **变量也有明确契约。** 定义可公开变量的名称、类型和可用上下文，区分定义预览与战斗实例；联想只提供当前可用变量，检查未知变量、标签重名和 `plural` / `select` 类型要求。没有实例时不能编造动态值。
5. **人和 AI 使用相同事实。** 人看到候选名称、图标、解释与修复入口；AI 从 MCP／SDK 获得稳定 ID、类型、命名空间、可见依赖、变量契约及结构化诊断。当前焦点只是上下文，不是写入授权。说明文字中的引用只建立展示关系，不创建技能或印记的战斗行为。
6. **迁移可核对。** 正式方案应能识别现有 `<mark>` 引用并保留目标、名称回退、跳转和层数预览。草稿与外部文件版本保护继续生效；存在歧义时报告问题，不批量猜测迁移。

目前 CI 已覆盖 ICU 语法、受控标签、残留色码、分类样式和组件渲染。上述通用引用完整性检查、跨工具共享诊断和变量联想契约尚未完成，不能把当前“格式检查通过”当作“所有描述引用均有效”。

## 构建与加载

构建生成 `dist/presentation.json`，其 `version` 为 2，包含 `bindings`、`resources`、`locales`、`defaultLocale`。本地资源记录保留稳定 ID，并生成 source/SHA-256/bytes/MIME；远程资源只声明 URL，不下载、代理或缓存。未被引用的已声明素材也保留。

包清单的 `arcadia.presentation` 指向该产物；npm 的 `files` 必须包含产物和全部已声明的本地素材。基础包通过 `pack.json.presentation` 引用同格式的产物，由基础包构建生成。

加载器检查对象目标、重复关联、依赖可访问性、文件存在性和声明大小。浏览器获取服务器批准的表现目录，在 UI 边界解析资源 ID；实际图片、声音、SWF 和 Unity 素材由使用它的组件按需加载。固定环境保持自己的资源版本。

## 工作台与外部修改

对象页面的“形象与声音”修改独立表现草稿；资源导入复制文件并创建独立资源定义草稿。选择资源写入 ID。资源页面可查看反向引用并修改素材位置。

移动规则或资源定义文件时，ID 不变即可重新扫描定位。仅移动素材文件时会产生缺失诊断，作者在资源定义更新 `source` 后，原有对象关联继续有效。缺失引用保留，不猜测重绑。资源名、路径和内容哈希都不是身份。

表现、资源、规则和语言共用文件版本检查、改动核对、部分保存结果和 YAML 锚点保护。外部修改不会自动覆盖未保存输入。基础包在工作台只读。

## 皮肤

玩家在「创意工坊 → 皮肤库」安装 `.tgz` 归档，也可以在工坊按「皮肤」筛选发行版本。选中精灵后打开「外观」，可切换战斗模型、立绘与动作。切换队伍和保存共享成员沿用仓库的草稿与副本规则。战斗中的「皮肤」开关控制本机显示。卸载后保留队伍里的选择，再安装同名、同 ID 的皮肤即可恢复。

### 随包发行

| 发行方式   | package.json 声明                      | 生效范围                       |
| ---------- | -------------------------------------- | ------------------------------ |
| 独立皮肤包 | `arcadiaSkins`                         | 安装到本机皮肤库，可跨环境使用 |
| 数据包自带 | `arcadia` 和 `arcadiaSkins`            | 使用该数据包的已安装环境       |
| 环境自带   | `arcadiaEnvironment` 和 `arcadiaSkins` | 当前安装的环境                 |

三种方式都设置 `"arcadiaSkins": "skins.json"`。包名、版本和许可从 `package.json` 读取。混合发行沿用数据包或环境的工坊分类，安装和移除跟随环境。同名独立包优先，卸载独立包后恢复随环境安装的版本。

环境还可用 `arcadiaSkinDependencies` 引用独立皮肤包，既能单独使用该字段，也能和自带皮肤搭配。值为精确 npm 版本或项目中 `candidates/` 下的归档。下面是 `package.json` 片段。

```json
{
  "arcadiaSkinDependencies": {
    "@artist/spring": "1.2.0",
    "guest": "file:candidates/guest.tgz"
  }
}
```

打包会验证本地归档的身份与资源并带上原文件。安装环境时解析可选皮肤，离线缺包、撤销或校验失败时跳过该项。战斗依赖图、规则校验与 P2P 执行材料只使用战斗内容。联机各端按本机可用的皮肤解析队伍中的 `skinId`。

### 制作与发行

网页和 Electron 的「皮肤库」都能新建、打开、预览、安装和导出。选目标精灵或输入完整内容 ID，添加资源后将文件名去掉扩展名作为引用 ID，修改定义并点「校验并预览」。可在一个 `skins` 数组中加入多个变体。「导出皮肤包」生成可直接安装、重新编辑或通过 npm 发布的 .tgz 文件。

SDK 的 `arcadia-content` 命令可以创建独立源码项目。在仓库里用 `node packages/content-dev/bin/arcadia-content.mjs` 代替已安装的命令。

```sh
arcadia-content skin init my-skins
arcadia-content skin check my-skins
arcadia-content skin build my-skins
```

`init` 提供只覆盖缩放和位移的示例。已有的数据包或环境可直接添加上述声明和 `data/skins/main.yaml`。资源在 `data/resources/` 声明一次。默认表现和皮肤可共用同一个 ID，打包时共享文件只收录一次。下面是 `data/resources/spring.yaml`。

```yaml
- { id: leaf, kind: image, source: assets/leaf.png }
- { id: call, kind: audio, source: assets/call.ogg }
- { id: movie, kind: unity, source: assets/model.bundle }
- { id: mat, kind: unity, source: assets/materials.bundle }
```

`data/skins/` 下的 YAML 文件可分别维护，每个文件写一项皮肤或一组皮肤，ID 在包内唯一。`species` 和 `skills` 使用目标内容的完整 ID。皮肤专用资源只进入生成的 `skins.json`，与默认表现共用的资源也会进入 `dist/presentation.json`。

```yaml
- id: portrait
  species: pet_xiuluosi
  name: 春日
  portrait: leaf
  icon: leaf
  cry: call
  scale: 1.1
  anchor:
    - 0.5
    - 1
  offset:
    - 0
    - -12
- id: mesh
  species: garden:bud
  name: 新芽
  battle:
    renderer: unity-mesh
    source: movie
    materials: mat
    fallback: leaf
  actions:
    物理攻击: attack
  skills:
    garden:dash:
      action: sa
      sfx: call
```

数据包的 `files` 需包含引用的素材目录，例如 `assets`。`skin build` 可单独生成 `skins.json` 表现清单，`pack` 也会从源码自动构建。与内容包一样，`source` 可以是 `assets/` 下的文件或 HTTP(S) 地址。本地资源的文件路径、字节数、MIME 和 SHA-256 写入清单，`pack --release` 只打包引用的原文件并复验归档。远程资源保留 URL，可声明 SHA-256，按需加载。单包最多 4096 款皮肤、4096 项资源，客户端限定清单 32 MiB、解压后归档 256 MiB。预览通过后，可在项目目录执行以下发行步骤，将示例文件名换成打包命令输出的归档名。请仅分发自己拥有授权的素材，示例的 `UNLICENSED` 表示保留权利。

```sh
arcadia-content pack --release
npm publish ./my-arcadia-skins-1.0.0.tgz --ignore-scripts --access public
arcadia-content workshop declare . --npm --id artist.spring
arcadia-content workshop submit . --npm --id artist.spring --no-open
```

独立皮肤包的工坊声明类型为 `skin`，归档路径为 `projects/skins/<id>.json`。GitHub 来源使用现有 `release git` 流程发布带 `v<version>` 标签的发行分支。npm 来源复用工坊的精确版本归档下载和 SHA-512 校验。GitHub 来源通过 jsDelivr 读取指定提交或版本标签下的清单和文件。客户端检查撤销状态、项目身份和文件摘要后，原子替换本地安装。皮肤独立于环境锁、发布材料和代码执行策略。旧版工坊读取器会拒绝含未知项目类型的索引，部署新类型索引前应同步更新读取器。

SDK 从 `@arcadia-eternity/content-sdk` 导出 `defineSkinPackage`、`SkinPackageSchema`、`SkinReleaseSchema` 及相关类型。AI 工具以 `arcadia-content-mcp ./my-skins --skins` 打开项目，`skin_read` 返回源码、修订号和项目资源目录，`resource_save` 按文件版本新建或修改共享资源，`skin_save` 校验修订号，`skin_check` 输出预览清单，`skin_build` 写入发行文件，`skin_declare` 生成 npm 工坊声明。加 `--read-only` 或 `--published` 可关闭写操作。图形预览使用皮肤库的「打开草稿」载入打包后的 .tgz。

### 变身精灵

队伍只选一款皮肤。顶层 `species` 填编队时的精灵 ID，顶层表现用于初始形态。战斗变身后，客户端用当前 `speciesID` 精确查找 `forms` 下的完整物种 ID。变回原形时重新使用顶层表现。队伍编辑器和工坊可以切换预览已声明的形态。

下面摘录了基础包中撒旦的两种写法，完整声明见 [later.yaml](../../packs/base/data/skins/later.yaml)。

```yaml
- id: seer2-496-703
  species: pet_sadan
  name: 冥翼撒旦
  battle: { renderer: seer2-swf, source: seer2:battle:703, fallback: seer2:portrait:703 }
  forms:
    pet_baozousadan:
      inherit: true
- id: seer2-496-955
  species: pet_sadan
  name: 神迹撒旦
  battle: { renderer: seer2-swf, source: seer2:battle:955, fallback: seer2:portrait:955 }
  forms:
    pet_baozousadan:
      battle: { renderer: seer2-swf, source: seer2:battle:956, fallback: seer2:portrait:956 }
```

| 需要的效果     | 写法                                                          |
| -------------- | ------------------------------------------------------------- |
| 只换普通形态   | 只写顶层表现，变身后使用当前形态的默认外观                    |
| 只换变身形态   | 顶层只写 `id`、`name`、`species`，把表现写进 `forms`          |
| 各形态独立     | 每个形态单独声明，缺省项取该形态的默认表现                    |
| 全部或部分共用 | 在目标形态写 `inherit: true`，再写需要替换的字段              |
| 多阶段或分支   | 每个目标在 `forms` 下并列声明，未列出的目标显示自己的默认外观 |

`inherit` 始终从顶层皮肤继承。动作按动作名合并，技能按技能 ID 逐字段合并。覆盖 `battle` 时整组替换模型、材质和备用图。复制、合体等改变物种的机制也按当前物种匹配。皮肤只引用已有的物种和表现资源，变身条件与技能切换由战斗内容定义。

### 表现解析和动画适配

每个精灵的既有 v2 表现就是默认皮肤。队伍的可选 `skinId` 形如 `@artist/spring#portrait`，没有这个字段的旧队伍沿用默认值。安装表按完整 ID 和目标物种查找。资源 ID 只在所属皮肤包中解析。图标、立绘、声音、战斗模型、动作映射、每个技能的动作和声音各自回退。坐标基于 1600 × 900 舞台，`anchor` 是 310 × 310 参考框内归一化的缩放锚点，`offset` 为像素位移，右侧水平镜像。静态模式使用战斗静图、备用图或立绘。

| 渲染器           | 输入                                                    | 动作和特效                                                    |
| ---------------- | ------------------------------------------------------- | ------------------------------------------------------------- |
| `image`          | PNG、JPEG、静态 WebP                                    | 复用静态出招和受击效果                                        |
| `seer2-swf`      | 原有战斗容器支持的 SWF                                  | 原动作名，支持 `skills[技能 ID].vfx` 指向 SWF 特效            |
| `flash-timeline` | 带标签和嵌套 MovieClip 的 FWS/CWS，优先使用导出类 `pet` | 按原帧率播放，识别子片段 `hit = 1` 和帧标签 `hit`、`damage`   |
| `unity-mesh`     | UnityFS 内的 `SwfClipAsset` 或 `SkeletonDataAsset`      | Worker 识别和解码，PixiJS 或 Spine WebGL 播放，按动作标记回调 |

传统样本的 `attack`、`sa`、`cp`、`hited` 分别对应物理、特殊、属性和受击。缺少待机时取攻击首帧。Unity 样本 `ppets_1` 与共享材质包来自 Unity 2022.3 的资源目录。两类素材可用 `actions` 指定逻辑动作对应的标签，`skills[技能 ID].action` 优先。没有命中事件时等到动作完成。新格式通过 `services/animation/player.ts` 的加载、配置、动作、事件和销毁接口接入，静态回退由 `PetSprite` 管理。资源继续经过现有的来源登记、媒体读取、缓存、预加载与重试机制。

旧版工具中，[seer-player](https://github.com/plinian/seer-player) 可供核对 Flash 播放思路，[albi0](https://github.com/SeerAPI/albi0) 针对素材提取。运行时沿用项目已有的 [Ruffle](https://ruffle.rs/) 隔离播放器。Unity 使用 [seer-pet-viewer](https://github.com/Nattsu39/seer-pet-viewer) 的 SWF 和 Spine 解析器与播放器 0.3.2。Spine 样本 `pskilltimeline_spines_4000` 在同一个包里包含 4.0 骨骼和多页图集，配置 `battle: { renderer: unity-mesh, source: model }` 即可。Spine 运行时适用 [Spine Runtimes 许可](https://esotericsoftware.com/spine-runtimes-license)。解析器授权与美术素材的使用权独立。第三方样本由测试者在本机提供。

皮肤的 `scale` 是相对战斗布局的倍率，默认值为 1。赛尔号 1 的 Flash 时间轴和 Unity SWF 按 `@seer-pet-anim/battle-layout` 上游倍率的 1.17 倍绘制。跨场特效的位置写在动画里，双方以战场中心对称站立，间距按 5000 号双向命中估算为 600 个 Flash 像素，随模型等比缩放。两侧画布都向对方延伸到 2048 像素宽，战斗视口固定为 1600 × 900。Flash 每 100 像素对应一个世界单位，Unity Spine 按资源内的 `SkeletonDataAsset.scale` 换算世界单位。队伍和素材预览按各自的窗口适配。

### 联机与验证

可见成员的 `PetMessage` 可携带 `skinId`，已选皮肤的成员变身后同时携带可选的 `originalSpeciesID`。隐藏队员省略两者。旧端按当前物种匹配，旧服变身消息省略皮肤时客户端显示该形态的默认外观。主机用独立的快照字段保存选择，初始指纹、战斗对象的可枚举字段和环境资源清单保持原契约。客户端只按本机安装表解析标识。对端不能指示客户端下载媒体。回放、观战、P2P 和本地对战使用同一战斗视图。普通精灵的环境目录支持时间轴、Unity 模型、材质和技能表现。协议 6 客户端会拒绝这些目录，联机双方需使用协议 7。

```sh
pnpm build:package
pnpm --filter @arcadia-eternity/web-ui exec playwright test e2e/skins.spec.ts
```

设置 `ARCADIA_UNITY_CLIP` 和 `ARCADIA_UNITY_MATERIALS` 指向 Unity 网格包及共享材质。再将 `ARCADIA_UNITY_SPINE` 指向 4000 号骨骼包即可验证 Unity 双格式混战，将 `ARCADIA_FLASH_MOVIE` 指向 Flash 文件可验证 Flash 与 Unity 混战。缺少对应样本的用例会跳过。更新 `Timeline.as` 后使用 Apache Flex SDK 的 `mxmlc -static-link-runtime-shared-libraries=true -metadata.date=1970-01-01 packages/web-ui/src/services/swf/Timeline.as` 重新生成同名 SWF。

## 发行版媒体分发与预载

发行构建可以给带 SHA-256 的 HTTP 媒体指定分发策略。普通 Web 和桌面端按原始 URL 逐件下载和缓存。离线 Toy 使用 [toy-media-profile.json](../../packages/web-ui/scripts/toy-media-profile.json)，以 3 并发读取内置分片。`media/` 只允许 `index.json` 和以 SHA-256 命名的 `.bin`，打包时核对分片摘要。

单文件自动预载从 3 并发开始，超过 32 项时从 1 开始，上限 8。手动保存环境从 3 开始，上限 16。每成功下载当前并发数的文件就增加 1 个名额，遇到超时、断网或 HTTP 408、429、5xx 时并发减半，最低为 1。同一轮在途请求只触发一次降速。显式指定 `runtime.workers` 的后台预载保持固定并发。

混合发行版可以默认远程按需读取，把头像随包预载，把音乐随包按需读取，并预载远程背景。

```json
{
  "defaults": { "delivery": "remote", "preload": false },
  "rules": [
    { "match": { "pathPrefix": "/png/petIcon/" }, "delivery": "bundled", "preload": true },
    { "match": { "pathPrefix": "/music/" }, "delivery": "bundled" },
    { "match": { "pathPrefix": "/png/battleBackground/" }, "preload": true }
  ]
}
```

- 规则按顺序覆盖指定字段。`match` 支持资源 `id`、媒体 `kind` 和 URL 路径前缀 `pathPrefix`，多个条件须同时满足。同一原始哈希对应的来源和预载策略必须一致。
- `bundled` 随发行版打包，`remote` 使用原始资源加载链，`excluded` 禁止加载。排除动画时应同时提供静态形象，并设置 `runtime.staticRenderer`。关闭预载仍允许在使用资源时读取。
- 随包资源按 `group` 和 `preload` 分开生成 ZIP。进度按预载分片和环境中的远程预载文件计数。暂时不可用时，`runtime.autoRetry` 控制持续重试，`runtime.workers` 控制后台并发数。
- `runtime.unlisted` 指定未匹配哈希的外部资源行为，可选 `remote-preload`、`remote` 或 `excluded`。指定该字段时，未列入清单的本地文件仍可按需读取。

新增发行构建时，调用 [buildMediaDistribution](../../packages/web-ui/scripts/media-distribution.mjs)，传入空输出目录、资源记录、配置和负责校验原文件并返回打包字节的函数。将返回值序列化给 Vite 的 `define['import.meta.env.VITE_MEDIA_DISTRIBUTION']`，把输出目录发布到应用相对路径 `media/`。转码文件通过原始哈希查找，由分片哈希校验，不写入原始文件缓存。
