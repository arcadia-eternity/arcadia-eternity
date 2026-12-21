# 基础包印记时钟批次迁移

基线为 `cd4429a36b75f6c3beba11e84079b028fd9c2403`。当前 136 个限时印记中，36 个按常规行动窗口、13 个从下一回合起算、44 个显式按普通全局回合、43 个沿用缺省全局回合。另有 438 个永久或缺省永久。逐项基线、当前配置和施加来源见[迁移账本](audit-marks.md)和[期限清单](compensation-ledger.md)。

## 常规行动窗口

`petAction` 随常规排定的行动窗口推进。等待、被禁招、怒气不足和落空都占用本来排定的窗口。主动换宠占该侧窗口，该窗口的宠物计时主体是换出前的在场宠物。追击等额外技能可以触发效果，无额外扣期。施加或重施跳过已在执行的绑定窗口。36 个常规窗口配置中，34 个绑定持有人，破防和削弱水泡绑定施加方。此前按实际技能尝试计数的差分只供历史对照。 [当前窗口实战](../../packages/battle/test/engine/mark-clocks.test.ts)

| 印记                                                                                     | 基线 → 当前 | 绑定与原效果                                                                                                                                                                                                                                                                          |
| ---------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 破防 `mark_pofang`                                                                       | 6 → 5       | `source`。破防一击命中施加 50 层。同侧施加者共享常规行动窗口与目标上的一个实例，重施以 `max` 分别取较大层数和期限。原施加者退场后继续随己方窗口倒数。                                                                                                                                 |
| 沙鹤之力 `mark_shahezhili`                                                               | 6 → 5       | `owner`。沙鹤之光命中自加。增伤 35%、剩余期连击及命中／暴击增量仍按原读点计算。                                                                                                                                                                                                       |
| 星之辉 `mark_xingzhihui`、迅捷 `mark_xunjie`、迟缓 `mark_chihuan`                        | 5 → 5       | `owner`。原来分别调整概率标签技能和宠物技能先制。施加时已排序的技能保留原排序。                                                                                                                                                                                                       |
| 穿梭未来 `mark_chuansuoweilai`                                                           | 2 → 1       | `owner`。先制增益覆盖后续一个常规行动窗口，等待也会消耗它。                                                                                                                                                                                                                           |
| 精神失控 `mark_jingshenshikong`、真实幻想 `mark_zhenshihuanxiang`                        | 4 → 3       | `owner`。原随机换招、双倍威力和拦截幻想支付仍按各自的触发阶段执行。                                                                                                                                                                                                                   |
| 必中 `mark_bizhong`、威力变化 `mark_weilibianhua`                                        | 5 → 5       | `owner`。海浪震炮、哞王震炮显式写 2，夜视仍写 10。威力变化 `extend` 保留层数和期限联动。                                                                                                                                                                                              |
| 光线锁定 `mark_guangxiansuoding`                                                         | 3 → 3       | `owner`。非属性技能检查才设必中，扣期取决于常规行动窗口。                                                                                                                                                                                                                             |
| 蓄电 `mark_xudian`                                                                       | 2 → 2       | `owner`。电系非属性技能仍获威力加成。                                                                                                                                                                                                                                                 |
| 浑浊水域 `mark_hunzhuoshuiyu`、虚弱水泡 `mark_xuruoshuipao`、失去味觉 `mark_shiquweijue` | 5 → 5       | `owner`。分别跟踪自身强化、被压低输出的目标、被标记的实际目标。虚弱水泡减持有人输出，原 `stack` 规则保留。削弱水泡 `mark_xueruoshuipao` 按施加方常规窗口 4，换宠和等待照扣，持有人在后备时暂停。保留每层承伤 +30 及两层上限。味觉仍与原属性技及感官读点相连。嗅觉、听觉仍显式全局 5。 |
| 征伐 `mark_zhengfa`                                                                      | 3 → 3       | `owner`。保留逐段增伤和逐段实伤回复。                                                                                                                                                                                                                                                 |
| 无力草 `mark_wulicao`                                                                    | 3 → 3       | `owner`。减益跟踪被削弱特攻的宠物。该宠物使用其他类别也扣期。                                                                                                                                                                                                                         |
| 恶心 `mark_exin`、失明 `mark_shiming`                                                    | 3 → 3       | `owner`。双方恶心各按接收宠物窗口计期。恶心显式 3、失明纹章显式 2、自施失明概率和接收侧均保留。R0 排队时已保存的命中不会重新取值，之后的常规窗口仍可扣期。                                                                                                                            |
| 星之力 `mark_xingzhili`                                                                  | 5 → 5       | `owner`。抑制自身带指定标签的效果；纹章继续显式写 10。                                                                                                                                                                                                                                |

破防在基础包只有 `effect_skill_add_mark_opponent_pofang_50` 一个施加入口。它随技能所有者运行，诅咒从 `status` 标签抽取，破防不在该组内。额外调用须提供真实宠物施加者，以确定施加方。目标方的行动窗口不扣破防。目标换场时可保留印记，在后备时暂停扣期。目标仍在场时，施加方的换宠窗口照常扣期，原施加者离场后由己方后续窗口接续。 [同侧施加实战](../../packages/battle/test/engine/official-action-clocks.test.ts)

承伤沿用原按层增幅，单个 50 层实例每次受伤加 50%。碎石突击、猛烈突击、碎裂突击、剧烈突击读取技能实际目标上的共享破防，按剩余窗口 ×20 加威。出招者可以是原施加者或其队友。裂石穿刺与破防特性的存在性检查仍读对方活动位。 [承伤效果](../../packs/base/src/effects/shared/damage/damage-modifiers/mark-modifiers.ts#L105) · [技能威力读取](../../packs/base/src/effects/shared/skills/skill-power/added-power.ts#L73)

### 技能检查完全禁招

以下 11 个印记挂载 `effect_mark_stun`，均为**持有人常规行动窗口 2**。魅惑 `mark_meihuo`、害怕 `mark_haipa`、瘫痪 `mark_tanhuan`、昏迷 `mark_hunmi`、睡眠 `mark_shuimian`、石化 `mark_shihua`、窒息 `mark_zhixi`、冰冻 `mark_bingdong`、逃避 `mark_taobi` 基线为 3。悬空 `mark_xuankong` 和力竭 `mark_lijie` 基线为 1，原 `extend` 可在重施时累加。等待和被禁招均推进排定窗口。伤后解除、暴击解除、纹章清除以及同期持有人出招必中、免伤和组合读点保留。烂醉到期后继仍显式写昏迷 2，按后继持有人常规窗口扣期，烂醉自身的到期触发不移位。

逃避的禁招与免伤共用两个持有人常规行动窗口。两次等待也会使印记到期。末个窗口之后的来袭可正常伤害，回合内先后顺序决定是否还有免伤。原规则允许主动清除，印记随持有人换出移除。 [逃避配置](../../packs/base/data/shared/marks.yaml#L139) · [伤害替换](../../packs/base/src/effects/shared/skills/context-controls.effect.ts#L33) · [快慢双方实战](../../packages/battle/test/engine/official-action-clocks.test.ts)

### 技能检查概率及类别禁招

麻痹 `mark_mabi` 挂载 `effect_mark_40probability_stun`，采用持有人常规行动窗口 5，每次技能检查仍以 40% 概率禁招。沉默 `mark_chenmo` 挂载 `effect_mark_taunt`，采用持有人常规行动窗口 3，仅禁属性技能。禁锢 `mark_jingu` 挂载 `effect_mark_physical_stun`，同样采用持有人常规行动窗口 3，仅禁物攻技能。禁锢、音之网等共用的 `effect_mark_cant_evasion` 在持有人是出招者时给该技能设必中优先级 1。三者均在 `BeforeUseSkillCheck` 检查。等待、未拦截的技能和被拦截的技能均消耗排定的常规窗口。 [禁招源码](../../packs/base/src/effects/shared/skills/skill-disabling.effect.ts#L9) · [必中源码](../../packs/base/src/effects/shared/skills/skill-outcomes/passive-hit-and-evasion.ts#L73) · [麻痹五回合／40%](https://news.7k7k.com/content/20120409/166253.html) · [沉默限属性技](https://news.7k7k.com/content/20120408/166154.html)

恐惧 `mark_kongju` 按持有人常规窗口 2，等待也扣期。技能检查仍随机换招，实际失血达到 100 或换出时提前解除。混乱 `mark_hunluan` 改技能目标，属性失效仅使属性技必失。眩晕 `mark_xuanyun` 减速 50，项目早期 `e907d3594` 已采用 5 回合，旧攻略的期限记述与项目不同，当前保留全局 5 和纹章的 6。 [早期眩晕攻略](https://news.4399.com/gonglue/seer2/xinde/201108-11-109185.html)

## 下一回合的时限与事件

下表的计时迁移均由全局 2 改为 `globalRound / nextRound` 1。R0 指施加回合。R0 已经挂载印记但不扣期。R1 指首个合资格的后续在场回合，等待也到期。印记有 R0 和 R1 分阶段效果的，按明确的回合资格分流。

| 印记与技能                                                               | R0                                    | R1                                                 |
| ------------------------------------------------------------------------ | ------------------------------------- | -------------------------------------------------- |
| 以守转攻 `mark_yishouzhuangong` · `skill_yishouzhuangong`                | 余下攻击承伤减半。                    | 造成攻击伤害增加 50%。                             |
| 美酒诱惑 `mark_meijiuyouhuo` · `skill_quanjiu`                           | 不给攻击者附加烂醉。                  | 受到物攻时给攻击者烂醉 2，随后消耗美酒诱惑。       |
| 仕切势 `mark_shiqieshi` · `skill_shiqieshi`                              | 无增伤。                              | 攻击伤害增加 40%。                                 |
| 特攻反弹 `mark_tefongfantan_atongtie` · `skill_ganghuatuji`              | 无反弹。                              | 反弹特攻实伤的一半，每次最多 182。                 |
| 物攻减半 `mark_wugongjianban_atongtie` · `skill_wajietuji`               | 无减伤。                              | 持有人造成的物理伤害减半。                         |
| 属性失效 `mark_shuxingshixiao_atongtie` · `skill_chenmentuji`            | 不改命中。                            | 持有人的属性技设为必失。                           |
| 左顾 `mark_zuogu`、右盼 `mark_youpan` · 各同名技能                       | 无组合加威。                          | 各给另一技能加威 35。                              |
| 瞻前 `mark_zhanqian`、仰后 `mark_yanghou` · 各同名技能                   | 无组合必中。                          | 各使另一技能必中。                                 |
| 疯狂稻草 `mark_fengkuangdaocao` · 田园狂欢曲 `skill_tianyuankuanghuanqu` | 无额外承伤。                          | 持有人所受攻击伤害增加 75%。                       |
| 安魂曲 `mark_anhunqu` · 霜后安魂曲 `skill_shuanghounhunqu`               | 施加时已过 `TurnStart`。              | `TurnStart` 清怒一次，换场失效。原阶段已负责延迟。 |
| 光辉之影 `mark_guanghuizhiying` · `skill_guanghuizhiying`                | 创建时绑定先制 −1，已结束的排序不变。 | 在场排序应用贡献，回合末到期。此项延续前序迁移。   |

逐一复核其他明示相邻回合或易混淆的事件。已延后的触发阶段按原时序执行。

| 条目                            | 当前行为                                                                                                                                                                                             |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 光武灵通 `mark_guangwulingtong` | 永久挂载。项目实现于 R0 受伤累计，R0 `TurnEnd` 转为光护盾供后续使用，再移除挂载。旧攻略支持下回合有护盾的结果，精确调度以项目实现为准。 [旧攻略](https://news.7k7k.com/content/20120331/165519.html) |
| 魅惑纹章 `mark_emblem_meihuo`   | 永久挂载在项目 `TurnEnd` 移除魅惑，使持有人进入下一回合时已解控。旧攻略支持次回合解控的结果，精确调度以项目实现为准。 [旧攻略](https://news.4399.com/gonglue/seer2/jlwz/201107-27-106344.html)       |
| 光之盾 `mark_guangzhidun`       | 文案是「本回合下一次攻击」。先手施加后响应合格受击，原全局 1 在 R0 末到期。                                                                                                                          |
| 烂醉、强力喷嚏、超级喷嚏等后继  | 旧效果在扣减遍历中的 `OnMarkDurationEnd` 直接生成后继。新后继本来就不在当次遍历中。没有再加一回合。                                                                                                  |
| 闪躲、起跳及其它「下一次」消费  | 分别保留同回合防御或合格事件消费。「下一次」按事件触发，保留各自超时和提前移除。                                                                                                                     |
| 使用次数与保留的回合文案        | 失去味觉的「5回合」、光辉之影的「下一次使用技能」等原文保留。当前计时单位和兑现差异由本账本记录。                                                                                                    |

43 个缺省全局配置均列于[待审清单](audit-unresolved.md)。历史 4／6 补偿读数和覆盖对照见[期限补偿](compensation.md)，本批当前值见[期限清单](compensation-ledger.md)。
