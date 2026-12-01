# 基础包印记前置关系

[完整索引](prerequisites-index.md)逐印记列出施加者、配装来源、所有具备对应效果的技能、读取或支付阶段、作用侧、原始操作及代码行。总表包含官方清单的全部印记，含永久印记、场地印记、特性和纹章。通用标签候选共享一张反查表。每个效果下的技能和印记挂载来自清单，读取阶段和关系来自 TypeScript。时钟迁移理由另见[前序审计](audit.md)。

| 关系           | 计入条件                                               | 核对要点                                                                                                                                                                                                                                                                                                                                                            |
| -------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 施加           | `addMark`、已绑定的原生参数、能力等级施加或配装        | 施加只是建立前置；同一技能可以既建立又读取或替换。施加侧、显式层数、显式期限和基础怒气列在索引。                                                                                                                                                                                                                                                                    |
| 有无／实例     | 命中实例选择、存在检查、条件分支或反条件               | `ownerHasMark` 和 `opponentHasMark` 直接检查列表，可能包含失活实例。`activeOwnerMarks`、`activeOpponentMarks` 额外检查 `isActive`。`targets.opponentMarks` 在直接技能上下文使用实际目标，其余时候回退到对方活动位。 [查询实现](../../packs/base/src/effects/mark-queries.ts#L11) · [引擎选择器](../../packages/battle/src/engine/content/authoring/runtime.ts#L361) |
| 层数、期限     | 数值、阈值、最后一期判定                               | 带条件的数值和无印记时的回退数值分别看实际公式。施加事件的 `stack` 或 `duration` 是入参，已存在实例的字段才是剩余量。                                                                                                                                                                                                                                               |
| 支付或状态变更 | 显式或自动扣层、移除、移转、刷新、替换、能力等级反转等 | 支付是否成功、发生在收益之前还是之后、能否被阻止，须按操作顺序核对。有些链只在临近事件发生时修改施加参数。                                                                                                                                                                                                                                                          |
| 挂载、附带收益 | 印记自身挂载的事件、绑定属性、防御、周期或到期效果     | 条件外的普遍增伤、承伤、回血和防御窗口列在挂载表。挂载效果又去读取另一印记时，同样出现在被读印记的反查里。                                                                                                                                                                                                                                                          |

基础怒气取技能 YAML，覆盖窗口取当前工作树的印记定义及施加覆盖。行动中读值发生在各自阶段，后手命中施加来不及影响更早的排序或检查。索引列出宠物动作绑定和全局回合起算策略。普通全局回合可在施加回合末扣减，`nextRound` 跳过施加回合扣减，需等待后续在场回合。场地、对手与后备路径单独给作用侧。标签候选是一组并集，多个条件之间的与、或、反条件、阈值及优先级以实现为准。 [基线事件顺序](audit.md) · [批次迁移](batch-migration.md)

## 重点组合

### 酒系

饮酒（10 怒）在 `AfterUseSkillCheck` 无酒时建立 3 回合微醉。升级分支要求活跃微醉且无活跃烂醉，只移除微醉，再给自身 2 回合烂醉。已有活跃烂醉时跳过两个分支。劝酒（20 怒）命中建立 2 回合美酒诱惑。美酒诱惑在最后一期且受到物理伤害时，给伤害来源烂醉并移除自身。纹章在 `OnBeforeAddMark` 将收到的烂醉改为 3 回合。烂醉自然到期触发 2 回合昏迷，显式移除走另一条生命周期。微醉和烂醉保留换场，争用同一兑现窗口。 [酒系实现](../../packs/base/src/effects/pangpang.effect.ts#L19) · [微醉索引](prerequisites-index.md#mark_weizui) · [烂醉索引](prerequisites-index.md#mark_lanzui) · [美酒诱惑索引](prerequisites-index.md#mark_meijiuyouhuo)

| 兑现技能／来源               | 阶段                  | 代价与收益                                                                                         |
| ---------------------------- | --------------------- | -------------------------------------------------------------------------------------------------- |
| 晕头转向、稀里糊涂、手舞足蹈 | `AfterUseSkillCheck`  | 微醉／烂醉分别是暴击率 +50/+95、威力 +50/+100、连击 2–3/3–5。保留酒状态。                          |
| 愤怒                         | `BeforeUseSkillCheck` | 35 基础怒气，微醉减 15、烂醉减 30，保留酒状态。                                                    |
| 满面红光、兴致高昂           | `BeforeHit`           | 各有无酒基础强化。烂醉额外给特攻／速度 1 级。                                                      |
| 醒酒、恶心                   | `AfterUseSkillCheck`  | 移除两种活跃酒状态，换 5 回合持续回复，或设置 95 命中并给双方 3 回合恶心。技能未命中仍可已经支付。 |
| 反胃、乏力                   | `BeforeHit`           | 确认命中后移除两种活跃酒状态，双方特防／速度各降 1 级。                                            |
| 胖胖系特性「醉酒」           | `TurnEnd`             | 持有人在场且任一酒状态活跃时回 5 怒。                                                              |

### N／B／NB 计划及东风

N 计划（10 怒）无条件移除活跃 B/NB 再施加 N，B 计划（15 怒）反向替换；两者永久、换场保留且不转移。NB 计划（25 怒）直接施加 3 回合 NB，动作没有移除 N 或 B。N、B 和 NB 因此可能共存。NB 的 +20% 攻击伤害和 −20% 承伤各检查对应单计划缺席，避免同侧重复增益。`BeforeSort` 和 `BeforeUseSkillCheck` 的收益取建立时序已经生效的计划，换下后保留使组合可跨换场。 [计划代码](../../packs/base/src/effects/nuoji.effect.ts#L28) · [N 索引](prerequisites-index.md#mark_nuoji_njihua) · [B 索引](prerequisites-index.md#mark_nuoji_bjihua) · [NB 索引](prerequisites-index.md#mark_nuoji_nbjihua)

| 兑现技能／来源     | 阶段                                             | 前置及收益                                                    |
| ------------------ | ------------------------------------------------ | ------------------------------------------------------------- |
| 强力扫尾           | `BeforeUseSkillCheck`                            | N 或 NB 加 40 威力，B 或 NB 必中。                            |
| 飞羽连突           | `BeforeSort`、`AfterUseSkillCheck`               | B 且无 NB 或有 NB 时先制 +1；N 且无 NB 连击 2，有 NB 连击 3。 |
| 飞羽压击、飞羽袭击 | `BeforeUseSkillCheck`、`OnBeforeCalculateDamage` | N 或 NB 必中；B 或 NB 分别加 80／65 固定伤害。                |
| 连续扫尾           | `BeforeSort`、`AfterUseSkillCheck`               | N 或 NB 先制 +1；B 或 NB 连击 2。                             |
| 计划破产           | `AfterUseSkillCheck`                             | 移除全部活跃计划并回复 150。回复分支无前置，空列表也执行。    |
| 计划弥补           | `BeforeHit`                                      | 攻击 +1；三个计划都没有时再加特攻 +1。                        |
| 飞翼连刺袭         | `OnBeforeCalculateDamage`                        | 任意活跃计划时，将合格攻击伤害下限设为 165。                  |
| 怪力扫尾           | `BeforeUseSkillCheck`、`OnHit`                   | N 或 NB 加 25 威力；B 或 NB 命中回 20 怒。                    |
| 诺基特性           | `TurnEnd`                                        | 持有人在场且有任一活跃计划时回 5 怒。                         |

东风自身是永久印记。东风技能或纹章倒计时自然结束可建立它，创建时提供速度 +50。万事俱备（20 怒）建立永久挂载，在持有人在场的 `TurnEnd` 移除活跃东风并建立永久待治疗印记。随后同队另一只原种族诺基博换入时，即使挂载者已在后备，`OnSwitchIn` 也给换入者回一半最大生命并移除挂载者的待治疗印记。倒计时、东风和待治疗是三个不同状态。 [创建及消费](../../packs/base/src/effects/nuoji.effect.ts#L59) · [后备兑现](../../packs/base/src/effects/nuoji.effect.ts#L214) · [全队事件分派](../../packages/battle/src/engine/battle.ts#L280) · [待治疗索引](prerequisites-index.md#mark_nuoji_dongfeng_heal)

### 破防

破防一击命中把 50 层破防给对手，实际施加宠物确定施加方，基础 5 个常规行动窗口。施加方同队成员重施共用一个实例，`max` 分别保留较大层数与期限。原施加者退场，己方窗口继续推进；持有人换场可保留印记。单个实例按层增加承伤。碎石突击、猛烈突击、碎裂突击、剧烈突击在 `AfterUseSkillCheck` 读取实际目标上共享实例的剩余窗口，每单位加 20 威力。施加者与读值者可以是不同宠物。裂石穿刺命中且对方活动位有破防时施加 40 流血，特性也继续读取对方破防。 [威力读取](../../packs/base/src/effects/skill-power.generated.effect.ts#L299) · [破防索引](prerequisites-index.md#mark_pofang)

### 沙鹤之力

沙鹤之光建立自身 5 个常规行动窗口的沙鹤之力，层上限 1，重施刷新，换场保留。沙尘风暴、致命沙漠、沙之海啸在 `AfterUseSkillCheck` 读取自身剩余期限，分别设连击次数、每单位加 25 暴击率、每单位加 25 命中率。挂载的 +35% 伤害独立作用于合格伤害事件。常规窗口中的技能数值先结算，再扣该窗口。 [连击](../../packs/base/src/effects/multihit.generated.effect.ts#L166) · [沙鹤索引](prerequisites-index.md#mark_shahezhili)

## 其他组合入口

| 家族                 | 要核对的前置及兑现边界                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 印记与能力等级       | 冰封记忆编码五项正等级，以层保存，恢复时读取当前五项负等级。普通升降、模板读取、清除、反转与转移覆盖不同能力子集。朝各印记的反查可找到完整技能集合。 [冰封记忆](prerequisites-index.md#mark_bingfengjiyi) · [速度正等级](prerequisites-index.md#stat_stage_spe_up)                                                                                                                                                                                                                                          |
| 心之印记与红心       | 共享标签的存在判定承认替代品，部分消费精确匹配原 ID。两条读取/支付谓词可以选择不同候选，检查同名文案下的替代关系。 [心之印记](prerequisites-index.md#mark_xinzhiyinji) · [血红印记](prerequisites-index.md#mark_xuehongyinji) · [红心印记](prerequisites-index.md#mark_hongxinyinji)                                                                                                                                                                                                                        |
| 对手状态与材料       | 音波、黑暗物质、弱点记号、慢性毒药、流血、三种感官丧失、通缉、拷问等按实际命中对象或对手活动位读取，有的只查资格、有的按层计算、有的移除或消耗。 [音波](prerequisites-index.md#mark_yinbo) · [黑暗物质](prerequisites-index.md#mark_heianwuzhi) · [弱点](prerequisites-index.md#mark_ruodianjihao) · [毒药](prerequisites-index.md#mark_manxingduyao) · [感官](prerequisites-index.md#mark_shiqutingjue)                                                                                                    |
| 自身蓄积与分支       | 顺流／逆流、水量、空气储量、武者／忍者之心、招财／进宝、喷嚏三级，分别有有无、按层、互斥、固有收益和抽取候选。储备箱的三个消费者都从第一个活跃实例读取层数，用于增伤门槛、每层怒气折扣和散射弹连击数。 [顺流](prerequisites-index.md#mark_shunliu) · [逆流](prerequisites-index.md#mark_niliu) · [空气](prerequisites-index.md#mark_kongqichuliang) · [招财](prerequisites-index.md#mark_zhaocai) · [超级喷嚏](prerequisites-index.md#mark_chaojipenti) · [储备箱](prerequisites-index.md#mark_chubeixiang) |
| 防御与层数资源       | 幻想、寒冰坚韧、沙之弹壳、蜂皇针、分身与水纹震击分别覆盖护盾支付、消费拦截、显式扣层和技能分支；达到阈值或扣层成功与单纯看到实例有区别。 [幻想](prerequisites-index.md#mark_huanxiang) · [寒冰坚韧](prerequisites-index.md#mark_hanbingjianren) · [沙之弹壳](prerequisites-index.md#mark_shazhidanke) · [蜂皇针](prerequisites-index.md#mark_fenghuangzhen) · [水纹震击](prerequisites-index.md#mark_shuiwenzhenji)                                                                                         |
| 领域、场地与换场标记 | 自身领域可按精确 ID 或 `area` 标签命中；全局场地从 `battle.marks` 查询。天气变化能替换场地资格，换入生成的标记另按换入事件触发。 [虫群](prerequisites-index.md#mark_global_chongqun) · [雨天](prerequisites-index.md#mark_global_yutian) · [沙暴领域](prerequisites-index.md#mark_shabaolingyu) · [换入首回合](prerequisites-index.md#mark_first_turn_after_switch)                                                                                                                                         |
| 事件型状态过渡       | 蓝波跨 3 层给暴走，暴走结束另移除蓝波。恐惧之念和戏法迷惑在 `OnStack` 读当前事件跨越 3／2 层，分别施加恐惧和混乱，并扣完挂载印记的层数。二者的阈值谓词没有限制叠层对象与挂载印记相同。音波另读事件完成后的层数是否达到 100。 [蓝波](prerequisites-index.md#mark_lanbo) · [暴走](prerequisites-index.md#mark_baozou) · [恐惧之念](prerequisites-index.md#mark_kongjuzhinian) · [戏法迷惑](prerequisites-index.md#mark_xifamihuo) · [音波](prerequisites-index.md#mark_yinbo)                                 |

## 间接路径与静态证据缺口

- 旧账本的反查以字面印记 ID 为主。冰封记忆的模板查找关联五项正和五项负能力等级；新索引复原十条技能消费关系，并给出存档、恢复和按实例移除的定位。前序差异表还保留其他新增关联。 [冰封记忆实现](../../packs/base/src/effects/niya.effect.ts#L80) · [前序差异表](prerequisites-index.md#前序审计未串出的直接消费)
- 沙暴领域条件含未定义的 `mark_shabaoLingyu`，数据中的 `mark_shabaolingyu` 不满足这次精确匹配。同一效果的 `mark_shazhilingyu` 分支有目录定义。索引保留缺失字面目标和原始链接。 [威力条件](../../packs/base/src/effects/skill-power.generated.effect.ts#L696) · [缺失项](prerequisites-index.md#目录缺失或大小写不符)
- 洗发灵石在 `BeforeSort` 抽选四个临时效果。三项在后续 `OnHit` 有印记施加候选，仍取各自条件。第四项也是 `BeforeSort`，该次队列已经收集。感官失效、招财／进宝和随机天气的候选来自闭合字面集合。诅咒在销毁时从即时目录的 `status` 标签集合抽样，扩展目录及抽样落点开放。 [洗发灵石](../../packs/base/src/effects/random-temporary-effect.effect.ts#L7) · [诅咒](../../packs/base/src/effects/curse-mark-application.effect.ts#L7)
- 原生参数行为按 `useId` 逐用法绑定。最大生命超额派生的印记边是施加，另两种定义的超额伤害／威力没有印记读取。命名或标签参数修饰器改参数；雨天特性的场地关系能解析到水纹屏障。只按技能标签、任意队列或动态参数匹配时，实际命中集合取决于运行时配置。 [原生行为](../../packs/base/src/effects/max-hp-excess.effect.ts#L15) · [参数名](../../packs/base/src/effects/named-parameters.effect.ts#L4) · [雨天屏障](../../packs/base/src/effects/rain-water-shield.effect.ts#L14)
- 选择器、应用前钩子和参数路径都有定位，实际触发仍取多段、驱散、护盾支付、提前过期、优先级、运行时替换和安装内容。通用挂载影响的技能随攻击类别、作用侧或技能标签而变，索引列出事件与条件定位。三处目录初始化访问未进入单效果遍历，均是生成组的 `context.marks` 绑定。 [开放筛选](prerequisites-index.md#标签筛选与开放候选) · [参数修饰](prerequisites-index.md#参数修饰路径) · [目录访问](prerequisites-index.md#未进入效果遍历的候选访问)

## 生成与核对

```sh
node docs/mark-clocks/prerequisites-generate.mjs
node docs/mark-clocks/prerequisites-generate.mjs --check
node docs/mark-clocks/prerequisites-generate.mjs --diagnose
```

Node 从隔离工作树读取清单、数据、中文本地化和整个 `packs/base/src/effects` 目录，使用仓库的 `typescript` 与 `yaml`。校验覆盖文件 SHA-256、全部技能及印记的效果引用、配置化行为用法、已识别操作点分类、跨文件和同文件 helper、标签候选及静态缺口。破防要求精确的消费技能集合。酒系、NB、沙鹤、后备、场地、参数化施加、继承招式和动态施加各有哨兵。`--check` 逐字比较生成索引，`--diagnose` 输出缺口和前序差异。覆盖统计使用文件、效果、技能、印记、物种和操作点各自的分母。 [覆盖统计](prerequisites-index.md#覆盖统计)
