# Changelog

## [7.10.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/content-sdk-v7.10.1...content-sdk-v7.10.2) (2027-01-02)


### 🐛 Bug Fixes

* **battle:** 统一浏览器沙箱的目录初始化预算并在 Worker 测试中复用浏览器配置 ([924c6f7](https://github.com/arcadia-eternity/arcadia-eternity/commit/924c6f7f849e0bf0c4e276f0b259c26669cc66dc))

## [7.10.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/content-sdk-v7.10.0...content-sdk-v7.10.1) (2027-01-01)


### 🐛 Bug Fixes

* **expedition:** 按受影响精灵等级缩放星移等五项能力固定减值 ([9ae4da0](https://github.com/arcadia-eternity/arcadia-eternity/commit/9ae4da0fc0c4fe8f57ad681d9a337bb987850177))

## [7.10.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/content-sdk-v7.9.0...content-sdk-v7.10.0) (2026-12-31)


### ✨ Features

* **expedition:** score move synergies and script Ray’s event duels ([bc45418](https://github.com/arcadia-eternity/arcadia-eternity/commit/bc45418c6ceefb1aae42b95648cc2b658179b37b))
* **expedition:** 使用影灵的幻视社区发行包并按施术者结算暗影追踪 ([cabf3ce](https://github.com/arcadia-eternity/arcadia-eternity/commit/cabf3cefa2f7ac6d02b0631bef715f0bc173ac89))
* **expedition:** 加入观星者终章、星图邀战与剧本自选 ([a6d39e2](https://github.com/arcadia-eternity/arcadia-eternity/commit/a6d39e29043c4eb66f10bc400f7fe721fa32400c))


### 🐛 Bug Fixes

* **battle:** enforce decision deadlines, release phases and replay changing rosters ([baeb202](https://github.com/arcadia-eternity/arcadia-eternity/commit/baeb202e2d3a156298693cc7b96510affe8f8092))
* **battle:** 双打战败精灵和血条保留至替换，避免升位时闪回立绘 ([e96773c](https://github.com/arcadia-eternity/arcadia-eternity/commit/e96773c5c789a752db14ea0b90791a3f7bee3644))
* **content:** require compatible hosts and SDK for base effects ([1099fe6](https://github.com/arcadia-eternity/arcadia-eternity/commit/1099fe6bd31ab528b59f1c5744c45df4b5057854))
* **content:** validate and share prepared materials and bound authoring jobs ([b39bd41](https://github.com/arcadia-eternity/arcadia-eternity/commit/b39bd41bbb158d92f61d3708cc2bc3dd5676ffc5))
* **server:** protect restores, reconcile operations and bound room and account admission ([b4a00a6](https://github.com/arcadia-eternity/arcadia-eternity/commit/b4a00a6a174854d18158ab4d348ba1d0b56b237a))

## [7.9.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/content-sdk-v7.8.0...content-sdk-v7.9.0) (2026-12-28)


### ✨ Features

* **battle:** 支持双打场上合体和效果控制的共同行动、怒气与解体 ([eae1c7c](https://github.com/arcadia-eternity/arcadia-eternity/commit/eae1c7cd5850092b6442270c8db61be1d6c21841))
* **battle:** 支持环境双属性与效果驱动的合体、冻结和解体 ([bb4dfe9](https://github.com/arcadia-eternity/arcadia-eternity/commit/bb4dfe9d595c97fa8dc9418234284d3e51a05c80))
* **expedition:** 加入固定友军双打和「最后一盏灯」护送事件 ([aad5f41](https://github.com/arcadia-eternity/arcadia-eternity/commit/aad5f41db1bade8795bd6973e08a1fe939a2bbf8))
* **expedition:** 护送战允许六只精灵参战，全倒后首发以 1 HP 复活 ([5d0509a](https://github.com/arcadia-eternity/arcadia-eternity/commit/5d0509abaa115d90fb1b8f4112fbd160956a3eb6))
* **expedition:** 接入幻灵骑士团与伊鲁达的两场双打事件 ([2f4a9e5](https://github.com/arcadia-eternity/arcadia-eternity/commit/2f4a9e5db41d5309b8b2f2fc3ef8c6a38d937462))
* **expedition:** 普通野战支持双打、整队捕捉和三种花蜜诱饵 ([b1b6fb9](https://github.com/arcadia-eternity/arcadia-eternity/commit/b1b6fb9b72e5b4fe876a35ec473991b178ecb074))
* **web:** 支持本地对战临时附加内容包并提供独立训练沙包 ([bc3f28a](https://github.com/arcadia-eternity/arcadia-eternity/commit/bc3f28af54a105a45163053cf3952d08e0ce8aed))


### 🐛 Bug Fixes

* **content:** 限制合体基础包及配套环境的最低引擎和 SDK 版本 ([2b9d35c](https://github.com/arcadia-eternity/arcadia-eternity/commit/2b9d35c5712ce9b72ba4fa5304597bdcdce73074))
* 修复远征存档、护盾与学习力交互，清理开发期兼容逻辑 ([d54d42c](https://github.com/arcadia-eternity/arcadia-eternity/commit/d54d42c272c34534b00bb7c6d4b41d61563be391))


### ♻️ Code Refactoring

* **battle:** 由效果选择合体搭档，统一只占一个出战位 ([2b52585](https://github.com/arcadia-eternity/arcadia-eternity/commit/2b52585b4d5e369b113f9152a9ed42b20ed2b908))
* **battle:** 移除合体环境开关，由效果直接触发合体 ([dda926c](https://github.com/arcadia-eternity/arcadia-eternity/commit/dda926ce695ac7f638c854d835cb61d447fc964c))

## [7.8.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/content-sdk-v7.7.1...content-sdk-v7.8.0) (2026-12-26)


### ✨ Features

* **battle:** 支持公开印记计数和读取对手克制倍率 ([aea4c55](https://github.com/arcadia-eternity/arcadia-eternity/commit/aea4c55057732881d0e9fed8059469d3824ada7d))
* **battle:** 支持环境配置的本地与联机双打及主副位战斗界面 ([#487](https://github.com/arcadia-eternity/arcadia-eternity/issues/487)) ([a43d3e3](https://github.com/arcadia-eternity/arcadia-eternity/commit/a43d3e37f8a601081bdb03ef7228e49938b70db4))


### 🐛 Bug Fixes

* **battle:** 修正双打怒气的归属、目标与回合结算 ([fb1c655](https://github.com/arcadia-eternity/arcadia-eternity/commit/fb1c655f77bd37853927476a320c7dad25f71fa9))
* **battle:** 双打主位倒下后等技能结算结束再升位 ([bbdcd44](https://github.com/arcadia-eternity/arcadia-eternity/commit/bbdcd442a53c0d25c43f6da546c4031db16a1bca))
* **pack-loader:** 将原生能力清单上限提高到 5000 条 ([40f706d](https://github.com/arcadia-eternity/arcadia-eternity/commit/40f706d4df96420269c12ad93eb1f8190b774c11))


### 📚 Documentation

* 说明双打升位时机与追击目标规则 ([46763ae](https://github.com/arcadia-eternity/arcadia-eternity/commit/46763aefeea15cb032788b6b65b80a9c3c8cf4e6))

## [7.7.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/content-sdk-v7.7.0...content-sdk-v7.7.1) (2026-12-24)


### 🐛 Bug Fixes

* **base:** grant four Seed Energy stacks even on a miss ([2025903](https://github.com/arcadia-eternity/arcadia-eternity/commit/202590302fa56ee68e36b42682d5f1c7839207b2))
* **base:** increase incoming strike damage by 5% per water vapor stack ([8511b0a](https://github.com/arcadia-eternity/arcadia-eternity/commit/8511b0ad38cfe61750d5808ff28ff0581eb48ab6))
* **battle:** count consecutive skill copies and clear stale effects ([3d8096b](https://github.com/arcadia-eternity/arcadia-eternity/commit/3d8096b3bdb257c75800a780c64d2e9ec388c96d))

## [7.7.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/content-sdk-v7.6.4...content-sdk-v7.7.0) (2026-12-23)


### ✨ Features

* **expedition:** 调整传说和神话奖池并新增十件遗物及配套图标 ([682ddd9](https://github.com/arcadia-eternity/arcadia-eternity/commit/682ddd907fd5b766adc20f097d992729f0614b53))

## [7.6.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/content-sdk-v7.6.3...content-sdk-v7.6.4) (2026-12-23)


### 🐛 Bug Fixes

* **base:** 疯狂乱打每次未命中有 50% 概率强化物攻，每次使用限一次 ([545f88c](https://github.com/arcadia-eternity/arcadia-eternity/commit/545f88c79bbdd11a87fb285bd05aac4beb2d767b))
* **base:** 疯狂乱打每次未命中独立判定物攻强化，允许单次连击多次触发 ([b5645f1](https://github.com/arcadia-eternity/arcadia-eternity/commit/b5645f1f284530732bc8fed47d028d5abeeb80e1))

## [7.6.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/content-sdk-v7.6.2...content-sdk-v7.6.3) (2026-12-22)


### 🐛 Bug Fixes

* 同批发行基础包和环境，按 dependencies 选版并同步 stable ([eef046b](https://github.com/arcadia-eternity/arcadia-eternity/commit/eef046bd33ca90912d36ff69e8351cd00a2f7e10))

## [7.6.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/content-sdk-v7.6.1...content-sdk-v7.6.2) (2026-12-22)


### 🐛 Bug Fixes

* **base:** 修正心灵相通先手时一次获得五层闪避的问题 ([ce4eed5](https://github.com/arcadia-eternity/arcadia-eternity/commit/ce4eed57e56339a3b5fffb7d92a10920c50d00db))

## [7.6.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/content-sdk-v7.6.0...content-sdk-v7.6.1) (2026-12-22)


### 🐛 Bug Fixes

* 更新官方环境和远征社区包，按摘要保留历史配方归档 ([#442](https://github.com/arcadia-eternity/arcadia-eternity/issues/442)) ([b55d473](https://github.com/arcadia-eternity/arcadia-eternity/commit/b55d4737859fec5ec26f8eeaef75551c557534db))

## [7.6.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/content-sdk-v7.5.0...content-sdk-v7.6.0) (2026-12-22)


### ✨ Features

* **expedition:** 在基础包加入特米提、撒莱尔和梵尔尼并接入地区首领战 ([e14801f](https://github.com/arcadia-eternity/arcadia-eternity/commit/e14801fe62995f4d25973cf2a8d26e41c5808e77))
* **expedition:** 重构十只灵兽邀战的场地机制与主动选招并移除疾袭 ([e85c0db](https://github.com/arcadia-eternity/arcadia-eternity/commit/e85c0dbec69747155b5997d19793c8c4f039ad93))
* **expedition:** 重构撒旦与约瑟终局战并加入原生战斗求解器 ([7229e6d](https://github.com/arcadia-eternity/arcadia-eternity/commit/7229e6d6eab9e5182ee77ed6e8950fc575b40f1f))
* 独立发行客户端、SDK 和官方内容并校验正式组合 ([#435](https://github.com/arcadia-eternity/arcadia-eternity/issues/435)) ([4f704e6](https://github.com/arcadia-eternity/arcadia-eternity/commit/4f704e625054bfbffbd4e432fd750003ee2081ac))


### 🐛 Bug Fixes

* **base:** 按描述修正 13 个技能的条件效果、触发概率和使用次数判定 ([b5dd426](https://github.com/arcadia-eternity/arcadia-eternity/commit/b5dd426fa446d5373ffb699cf604a757b44ee600))
* **base:** 按描述修正 6 处不良与异常状态免疫判定 ([fbbd781](https://github.com/arcadia-eternity/arcadia-eternity/commit/fbbd7819db6e0aa81d9a419926948467a389a1a9))
* **base:** 按描述修正水墨等 11 个技能的弱化属性和触发概率 ([122bdaf](https://github.com/arcadia-eternity/arcadia-eternity/commit/122bdaff4142481bd509a50a5988ebbed46a22c3))
