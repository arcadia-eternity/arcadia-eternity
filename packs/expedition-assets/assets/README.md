# 行程演出素材

原始文件取自项目维护者提供的 `seer2.61.com/res` 客户端。美术资源由 FFDec 22.0.2 导出为独立图片并转 WebP。未嵌入 SWF 脚本。它们与道具栏的胶囊在 `../resources.yaml` 声明为包资源。远征从独立素材包的媒体目录解析资源 ID，并使用 Web 媒体加载器缓存、校验和释放素材。

| 文件                                      | 原文件                                                              | 导出内容                                              |
| ----------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------- |
| kitchen, cavern, plaza                    | map/swf/10012_5, 10012_4, 10010                                     | 位图 38、6、130                                       |
| spring, valley, track                     | map/swf/10017_1, 10021_1, 10031                                     | 位图 13、6、6                                         |
| garden, lake, rift, temple                | map/swf/1210, 10079, 1080, 80008                                    | 位图 7、24、6、7                                      |
| tide, bazaar, altar                       | map/swf/88001, 10049, 101000                                        | 场景首帧                                              |
| aura-frames                               | map/swf/101000                                                      | 发光序列位图 233 至 287，间隔 6，120ms 一帧，重复两次 |
| chef, hunter, fisher, sleep, ray, soldier | npc/preview/314_0, 190_0, 313_0, 18_0, 477_0, 9_0                   | item 符号                                             |
| key, egg, sand, wish, oracle, shadow      | item/collection/icon/400076, 400069, 400219, 400225, 400341, 400407 | item 符号                                             |
| seahorse                                  | quest/npcTalk/7_0                                                   | 迷途的小海马 · DefineSprite 16 对话头像               |
| dish                                      | item/pet/icon/200570                                                | item 符号                                             |

场景宽 864 像素、质量 81。item 符号按 1.6 倍导出、质量 92。发光图将 10 帧排为一张静态图，由 CSS 以原有的帧速与循环次数播放。动画只在允许动态效果的设备上加载。所有选择按钮随文字一起显示，演出不占用战次，不需要确认。

残骸通道使用原客户端 map/swf/10019_2.swf 的位图 6。水脉通用背景取自原地图配置 map/config/192.xml 指定的战斗场景 100003.swf 首帧。

items/ 文件名是原版 ItemConfig 的道具 ID。图标从 res/item/pet/icon/<ID>.swf 导出的 item 符号以 2 倍渲染并无损转为 WebP。图标使用透明背景。原作魔能宝石配合远征效果徽记使用，远征独有的道具和选项使用独立矢量符号。

`capsules/` 是原客户端 `res/item/pet/icon/{200001,200002,200003,200004,200006}.swf` 经 FFDec 导出的 60 × 60 首帧，由道具栏、捕捉画面和奖励共用。导出前在 SWF 副本中移除舞台背景标签（`SetBackgroundColor`），保留胶囊图形的透明边缘。

新增原作图标来源如下。

| 原文件目录           | 道具 ID                                                        | 用途                                                                         |
| -------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| item/pet/icon        | 200207                                                         | 经验芯片                                                                     |
| item/pet/icon        | 200801、200806、200808、200810、200812、200818、200819、200820 | 魔能宝石底图                                                                 |
| item/pet/icon        | 201088、201089                                                 | 赛尔豆小包和大包                                                             |
| item/collection/icon | 400008、400236、400241、400348、400601、401038、401091、401300 | 蘑菇果实、黑集市入场券、许愿瓶、神沙漏、鱼饵、伊特王徽章、地球电池、爱神铃铛 |

性格药剂、抽券与幸运币分别使用原作的特化性格药剂（`item/pet/icon/201118.swf`）、精灵兑换券（`item/collection/icon/400154.swf`）及海盗金币（`item/collection/icon/401051.swf`）。

能量屏障、捕捉器、星图与星星碎片分别使用原作的五星之护盾（`item/equip/icon/100505.swf`）、捕捉绳（`item/collection/icon/400311.swf`）、极冰罗盘（`item/collection/icon/400386.swf`）和星屑·α（`item/collection/icon/401284.swf`）。其余远征专属遗物使用有填色和明暗的透明矢量插画。

标准远征的 23 种进化芯片使用原作 `item/pet/icon/<ID>.swf` 的独立 `item` 符号，从 ItemConfig 按芯片名匹配。对应形态和原始道具 ID 记录在 Web 端的 `itemArt.ts`。

通用纹章 `items/emblem.png` 原样取自 `seer2-resource/png/markImage/emblem.png`，与基础包的 `mark:default-emblem` 一致。
