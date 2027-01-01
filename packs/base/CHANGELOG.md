# Changelog

## [7.6.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v7.6.0...data-pack-base-v7.6.1) (2027-01-01)


### 🐛 Bug Fixes

* **base:** 技能伤害门槛和回合伤害比较计入溢出伤害 ([8c067ec](https://github.com/arcadia-eternity/arcadia-eternity/commit/8c067ec670cc099825881fe9f276126ad03df35f))

## [7.6.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v7.5.0...data-pack-base-v7.6.0) (2026-12-29)


### ✨ Features

* **expedition:** score move synergies and script Ray’s event duels ([bc45418](https://github.com/arcadia-eternity/arcadia-eternity/commit/bc45418c6ceefb1aae42b95648cc2b658179b37b))


### 🐛 Bug Fixes

* **content:** require compatible hosts and SDK for base effects ([1099fe6](https://github.com/arcadia-eternity/arcadia-eternity/commit/1099fe6bd31ab528b59f1c5744c45df4b5057854))

## [7.5.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v7.4.4...data-pack-base-v7.5.0) (2026-12-28)


### ✨ Features

* **base:** 加入伊达和伊鲁达并接入远征出发与蛋池 ([96897ea](https://github.com/arcadia-eternity/arcadia-eternity/commit/96897ea195e57631b8c2d14ad62721b934223b0d))
* **base:** 加入武装昔洛进化链和萨伦军火联动 ([9c8a6de](https://github.com/arcadia-eternity/arcadia-eternity/commit/9c8a6de29b46aacd5fc1271d4a054272bedb9fcc))
* **base:** 实现雷鸣炎破斩与雷伊、凯萨合体为凯伊的战斗规则 ([3621d4a](https://github.com/arcadia-eternity/arcadia-eternity/commit/3621d4a8c1acb8e73a966a599b1909865205d72e))
* **base:** 添加御三家工坊封面并在构建时生成缩略图 ([244f2ec](https://github.com/arcadia-eternity/arcadia-eternity/commit/244f2ec54fdcbce5d500e6fb754193f86612a706))
* **base:** 补齐地震和异空间的本系伤害加成 ([7a305cb](https://github.com/arcadia-eternity/arcadia-eternity/commit/7a305cb9a96d22cc5cfff2c6ae904efefeb7102b))
* **base:** 重做水伊特、火伊特和草伊特的单体技能与领域攻击 ([2dbf752](https://github.com/arcadia-eternity/arcadia-eternity/commit/2dbf7528a17e785bc2b8ff76e4fcc4fa7fc5d806))
* **battle:** 支持环境双属性与效果驱动的合体、冻结和解体 ([bb4dfe9](https://github.com/arcadia-eternity/arcadia-eternity/commit/bb4dfe9d595c97fa8dc9418234284d3e51a05c80))
* **battle:** 支持环境配置的本地与联机双打及主副位战斗界面 ([#487](https://github.com/arcadia-eternity/arcadia-eternity/issues/487)) ([a43d3e3](https://github.com/arcadia-eternity/arcadia-eternity/commit/a43d3e37f8a601081bdb03ef7228e49938b70db4))


### 🐛 Bug Fixes

* **base:** 双打按阵营判断敌方目标、伤害来源和击败奖励 ([b8fdcdd](https://github.com/arcadia-eternity/arcadia-eternity/commit/b8fdcdd34f147142224f5338274364163d48b133))
* **base:** 换场时为原持有者保留 123 项常规增益 ([f4113d1](https://github.com/arcadia-eternity/arcadia-eternity/commit/f4113d16b16afdcfe3039e145efdcc802727464f))
* **base:** 换场时保留多回合特殊增益和状态进度 ([e1a3830](https://github.com/arcadia-eternity/arcadia-eternity/commit/e1a3830cfa3a014e9ebd7176349283d68da5da6c))
* **base:** 移除地震、异空间和暴风雪增伤对使用者属性的限制 ([82eb024](https://github.com/arcadia-eternity/arcadia-eternity/commit/82eb024969056208b9e93c683f97a9b06b4cd224))
* **base:** 限制雷鸣炎破斩仅供原形雷伊、凯萨和合体凯伊使用 ([b15cbd9](https://github.com/arcadia-eternity/arcadia-eternity/commit/b15cbd9a7b0c7d5fac4ef859b24412262053e198))
* **battle:** 修正双打怒气的归属、目标与回合结算 ([fb1c655](https://github.com/arcadia-eternity/arcadia-eternity/commit/fb1c655f77bd37853927476a320c7dad25f71fa9))
* **battle:** 双打主位倒下后等技能结算结束再升位 ([bbdcd44](https://github.com/arcadia-eternity/arcadia-eternity/commit/bbdcd442a53c0d25c43f6da546c4031db16a1bca))
* **content:** 限制合体基础包及配套环境的最低引擎和 SDK 版本 ([2b9d35c](https://github.com/arcadia-eternity/arcadia-eternity/commit/2b9d35c5712ce9b72ba4fa5304597bdcdce73074))

## [7.4.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v7.4.3...data-pack-base-v7.4.4) (2026-12-24)


### 🐛 Bug Fixes

* **base:** grant four Seed Energy stacks even on a miss ([2025903](https://github.com/arcadia-eternity/arcadia-eternity/commit/202590302fa56ee68e36b42682d5f1c7839207b2))
* **base:** increase incoming strike damage by 5% per water vapor stack ([8511b0a](https://github.com/arcadia-eternity/arcadia-eternity/commit/8511b0ad38cfe61750d5808ff28ff0581eb48ab6))
* **battle:** count consecutive skill copies and clear stale effects ([3d8096b](https://github.com/arcadia-eternity/arcadia-eternity/commit/3d8096b3bdb257c75800a780c64d2e9ec388c96d))

## [7.4.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v7.4.2...data-pack-base-v7.4.3) (2026-12-23)


### 🐛 Bug Fixes

* **expedition:** 统一法拉入梦特性的描述和同行提示 ([3aa2c82](https://github.com/arcadia-eternity/arcadia-eternity/commit/3aa2c8250c0b369b7603f53eef89ab708594c0f9))

## [7.4.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v7.4.1...data-pack-base-v7.4.2) (2026-12-23)


### 🐛 Bug Fixes

* **base:** 疯狂乱打每次未命中有 50% 概率强化物攻，每次使用限一次 ([545f88c](https://github.com/arcadia-eternity/arcadia-eternity/commit/545f88c79bbdd11a87fb285bd05aac4beb2d767b))
* **base:** 疯狂乱打每次未命中独立判定物攻强化，允许单次连击多次触发 ([b5645f1](https://github.com/arcadia-eternity/arcadia-eternity/commit/b5645f1f284530732bc8fed47d028d5abeeb80e1))

## [7.4.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v7.4.0...data-pack-base-v7.4.1) (2026-12-22)


### 🐛 Bug Fixes

* **base:** 修正心灵相通先手时一次获得五层闪避的问题 ([ce4eed5](https://github.com/arcadia-eternity/arcadia-eternity/commit/ce4eed57e56339a3b5fffb7d92a10920c50d00db))

## [7.4.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v7.3.0...data-pack-base-v7.4.0) (2026-12-22)


### ✨ Features

* **expedition:** 在基础包加入特米提、撒莱尔和梵尔尼并接入地区首领战 ([e14801f](https://github.com/arcadia-eternity/arcadia-eternity/commit/e14801fe62995f4d25973cf2a8d26e41c5808e77))
* **expedition:** 重构撒旦与约瑟终局战并加入原生战斗求解器 ([7229e6d](https://github.com/arcadia-eternity/arcadia-eternity/commit/7229e6d6eab9e5182ee77ed6e8950fc575b40f1f))
* 独立发行客户端、SDK 和官方内容并校验正式组合 ([#435](https://github.com/arcadia-eternity/arcadia-eternity/issues/435)) ([4f704e6](https://github.com/arcadia-eternity/arcadia-eternity/commit/4f704e625054bfbffbd4e432fd750003ee2081ac))


### 🐛 Bug Fixes

* **base:** 按描述修正 13 个技能的条件效果、触发概率和使用次数判定 ([b5dd426](https://github.com/arcadia-eternity/arcadia-eternity/commit/b5dd426fa446d5373ffb699cf604a757b44ee600))
* **base:** 按描述修正 6 处不良与异常状态免疫判定 ([fbbd781](https://github.com/arcadia-eternity/arcadia-eternity/commit/fbbd7819db6e0aa81d9a419926948467a389a1a9))
* **base:** 按描述修正水墨等 11 个技能的弱化属性和触发概率 ([122bdaf](https://github.com/arcadia-eternity/arcadia-eternity/commit/122bdaff4142481bd509a50a5988ebbed46a22c3))

## [7.3.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v7.2.0...data-pack-base-v7.3.0) (2026-12-21)


### ✨ Features

* **expedition:** 加入精灵王解放与暴走冥王回怒、首击附伤 ([fccbe8f](https://github.com/arcadia-eternity/arcadia-eternity/commit/fccbe8fbc82a580e15b6ee305966c3b903ee1465))
* **expedition:** 按十只灵兽的技能结算与印记状态评分，保留双必杀轮换偏好 ([bca6f25](https://github.com/arcadia-eternity/arcadia-eternity/commit/bca6f2535fb636fc8ee6acffef5b0b161b119a49))
* **expedition:** 按阶段调整终局首领评分，限制血逆的出招窗口 ([05077df](https://github.com/arcadia-eternity/arcadia-eternity/commit/05077df61040e8e466b46a0947f72a497b33ec66))
* **expedition:** 显示四种试炼印记图标，按实际触发条件提示半血效果 ([cdaa5ae](https://github.com/arcadia-eternity/arcadia-eternity/commit/cdaa5ae8ba031cf6b7912c7e1ee8d97309d76b9a))
* **expedition:** 由控制器管理 Boss 配招，复用战斗评分并按可用必杀轮换 ([87e7bcc](https://github.com/arcadia-eternity/arcadia-eternity/commit/87e7bccb3f43a5a7f580f279b88f07a1d6839d21))
* **expedition:** 第三章开放灵兽试炼，新增四种试炼专属行为印记 ([3cccc44](https://github.com/arcadia-eternity/arcadia-eternity/commit/3cccc4443059db8e302673188e591b1682bc45c4))
* **expedition:** 约瑟与撒旦按战况评分选招，取消必杀蓄力和七罪轮换 ([99e86ae](https://github.com/arcadia-eternity/arcadia-eternity/commit/99e86aec0a5a4d016cf045148edcae85d119d218))


### 🐛 Bug Fixes

* **base:** 按描述修正浓缩水墨、撕碎和弱化打击的双防削弱 ([980c91b](https://github.com/arcadia-eternity/arcadia-eternity/commit/980c91b678377d0d982cc31d8a1020013b803f59))
* **expedition:** 合并约瑟王魄阶段，两招按相同规则评分 ([5b347c8](https://github.com/arcadia-eternity/arcadia-eternity/commit/5b347c8e70d8e913849784a5b5b12ec55e609741))


### ♻️ Code Refactoring

* **expedition:** 移除未发版的原魂兽六招存档兼容分支 ([e6d06b2](https://github.com/arcadia-eternity/arcadia-eternity/commit/e6d06b2d7240ec6abb131707d44ada051cf84b9a))

## [7.2.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v7.1.0...data-pack-base-v7.2.0) (2026-12-21)


### ✨ Features

* **expedition:** add legendary skill transfer device for teammate moves ([0d48393](https://github.com/arcadia-eternity/arcadia-eternity/commit/0d483936bca81623054cf39ee10d314506368ef2))

## [7.1.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v7.0.2...data-pack-base-v7.1.0) (2026-12-21)


### ✨ Features

* **base:** assign distinct colors to shield marks ([2ab05ff](https://github.com/arcadia-eternity/arcadia-eternity/commit/2ab05ff114503e1d1feb6b7e66fa138560ce0e14))
* **expedition:** add four rare move gems for power, accuracy, rage cost and refunds ([ef8ad67](https://github.com/arcadia-eternity/arcadia-eternity/commit/ef8ad67efc23833f2113ff25e4d1e54f14534198))


### 🐛 Bug Fixes

* **battle:** correct 水墨飞马's level 28 skill and remove unused SDK members and base effects ([c711afc](https://github.com/arcadia-eternity/arcadia-eternity/commit/c711afc57e73f2c78f64e9494ee54ae87b73c4df))
* **battle:** use current weight and height for skill bonuses and expedition damage ([06798c5](https://github.com/arcadia-eternity/arcadia-eternity/commit/06798c5246e547342f1670462f26ebe9c7dfb210))
* **battle:** use current weight for fat shields and weight comparisons ([0fb5801](https://github.com/arcadia-eternity/arcadia-eternity/commit/0fb5801fff0b6ce5585655d977fa2097c2324bed))

## [7.0.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v7.0.1...data-pack-base-v7.0.2) (2026-12-20)


### 🐛 Bug Fixes

* **content:** decouple engine compatibility from application releases ([a697b6e](https://github.com/arcadia-eternity/arcadia-eternity/commit/a697b6ecfd48f243e87b93db24b2760d59e721c7))

## [7.0.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v7.0.0...data-pack-base-v7.0.1) (2026-12-20)


### 🐛 Bug Fixes

* **content:** restore Arcadia 7 compatibility for official environments and bundled packs ([e5e6421](https://github.com/arcadia-eternity/arcadia-eternity/commit/e5e64215bc9cae5f4e5108c27f62b7be22a68d71))

## [7.0.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.13.1...data-pack-base-v7.0.0) (2026-12-20)


### ⚠ BREAKING CHANGES

* **pack-loader:** Packs no longer ship pack-lock.yaml. The loader no longer accepts enforceLockfile or exposes PackManager.verify or PackManager.resolve.

### ✨ Features

* add Seer 2 roster packs and effects ([d96dfc5](https://github.com/arcadia-eternity/arcadia-eternity/commit/d96dfc5b19ae6a3c976fbd56ccbb237f25dfcc58))
* **base:** add Maoguai and the grass and fire Yite evolutions ([ee2e726](https://github.com/arcadia-eternity/arcadia-eternity/commit/ee2e726940db206a4f7241a9eae9d6bf5cc9829d))
* **base:** add skill and switch selection restrictions ([788bf83](https://github.com/arcadia-eternity/arcadia-eternity/commit/788bf836bb78ab7b9a122528e2e276583c9c2ee5))
* **base:** complete the random battle roster and recommended builds ([d140c66](https://github.com/arcadia-eternity/arcadia-eternity/commit/d140c66b2ab7e037d65106409ae9e4e9ff15027c))
* **base:** recreate Seer 2 pets from entries 200 through 300 ([a436198](https://github.com/arcadia-eternity/arcadia-eternity/commit/a4361988d7e8c313e979dadb4249126e12958cb4))
* **base:** ship the random battle community roster in default and training environments ([5a592ac](https://github.com/arcadia-eternity/arcadia-eternity/commit/5a592ac5816b983321553aa750ba25fd6181f3ff))
* **base:** use dedicated ability and emblem icons ([f000932](https://github.com/arcadia-eternity/arcadia-eternity/commit/f000932c4237003c99a26e38b6165f7b454c448a))
* **battle:** add Chaoyite and three random battle builds ([4f4981d](https://github.com/arcadia-eternity/arcadia-eternity/commit/4f4981df2e656c2b0f151a678f9b127357d35368))
* **battle:** add original mechanics to the 120 IV environment ([3626446](https://github.com/arcadia-eternity/arcadia-eternity/commit/36264466ab75a04dbd236316481cc0e3f683f69a))
* **battle:** add percentage healing and damage reflection and refine stat stage matching ([ff4b3d1](https://github.com/arcadia-eternity/arcadia-eternity/commit/ff4b3d1ffd50e928896140164f4dcb7db07fcd39))
* **battle:** align control and damage marks with action windows ([7ac1347](https://github.com/arcadia-eternity/arcadia-eternity/commit/7ac13474c6552b135c97ed300dc457d497d73877))
* **battle:** apply continuous modifiers to matching skills and mark switch rules ([b0ccc3e](https://github.com/arcadia-eternity/arcadia-eternity/commit/b0ccc3e18075981aa02854c075d84ec402dc1ae1))
* **battle:** apply scoped event modifiers to marks, healing and damage ([c0e1fa4](https://github.com/arcadia-eternity/arcadia-eternity/commit/c0e1fa44b3698f8b385f2fbaae77065cb5225ac8))
* **battle:** balance random teams by defensive coverage and preset synergy ([af9c062](https://github.com/arcadia-eternity/arcadia-eternity/commit/af9c062d7e6707d9458bafd4a7c2bba0d94e0a05))
* **battle:** complete base effect operation metadata and apply experience modifiers ([08b997f](https://github.com/arcadia-eternity/arcadia-eternity/commit/08b997f4fc25ce3458f521d88430e5f9116d04b8))
* **battle:** derive skill mark relations from selectors and effect declarations ([1150a58](https://github.com/arcadia-eternity/arcadia-eternity/commit/1150a58e9677f41b802f0192b648c0ce67ce5a27))
* **battle:** expose skill parameters and tune mark gains and costs by mark ID ([dcbff95](https://github.com/arcadia-eternity/arcadia-eternity/commit/dcbff95bf3e0d8b81ab2421a4799d078e32a8c1e))
* **battle:** filter effect parameters and modifiers by operation ([24a4c53](https://github.com/arcadia-eternity/arcadia-eternity/commit/24a4c534b0cd0b8e8f1e4e05a565e4e9f7d4c5d3))
* **battle:** infer effect parameters and roles from numeric inputs ([362f818](https://github.com/arcadia-eternity/arcadia-eternity/commit/362f818ee188cc2ff7e9e14debf5a86a7860e94b))
* **battle:** match skill mark relations by category and complete base pack coverage ([22244ad](https://github.com/arcadia-eternity/arcadia-eternity/commit/22244adeb48355a71696699e86ed26d627dc6629))
* **battle:** match skill parameter modifiers by mark relation and role ([0650ee8](https://github.com/arcadia-eternity/arcadia-eternity/commit/0650ee87c9d4cde712d767b485e9e0a58f67f42c))
* **battle:** query authored operations on skills and marks and match modifiers ([38d8e46](https://github.com/arcadia-eternity/arcadia-eternity/commit/38d8e46267ffba9c3e169d80e811c0323c1169de))
* **battle:** resolve multihit strikes independently and align random battles with 120 rules ([e783a64](https://github.com/arcadia-eternity/arcadia-eternity/commit/e783a64fc95255ea9bdc7fdd742f281d62846229))
* **battle:** restore Satan and its battle-only berserk form ([1811540](https://github.com/arcadia-eternity/arcadia-eternity/commit/1811540e9b0d86e476e2b128a36b5104bf36b904))
* **battle:** scope effect parameters to skill instances and track mark appliers ([df6a31b](https://github.com/arcadia-eternity/arcadia-eternity/commit/df6a31bd48746f2989bdea7b6a5f7b6b08d85c8e))
* **battle:** settle discrete combat values as integers ([fc3ec61](https://github.com/arcadia-eternity/arcadia-eternity/commit/fc3ec6133780de51dc054f0284cf07e5b66086ae))
* **battle:** settle mark durations on logical action windows ([c654e96](https://github.com/arcadia-eternity/arcadia-eternity/commit/c654e96e2ab951c44f9c5887f543e555c1c41d5a))
* **battle:** ship an independent random battle environment and team build recommendations ([65635d0](https://github.com/arcadia-eternity/arcadia-eternity/commit/65635d0c5333ccd6d40134b0c3592c54a8c6fe09))
* **battle:** support follow-up skill casts for Forecast ([aed0d0a](https://github.com/arcadia-eternity/arcadia-eternity/commit/aed0d0a02ad315ac3059e5ece5a7710303da7681))
* **battle:** track mark transfers and require operator relation registration ([64a37c9](https://github.com/arcadia-eternity/arcadia-eternity/commit/64a37c9d2e8d0075a26d1a3b8cb09137a34ca100))
* **battle:** unify skill and mark parameter modifiers and enforce numeric bounds ([e2171f8](https://github.com/arcadia-eternity/arcadia-eternity/commit/e2171f85894eebf23a8c008c083dd6d10cbc0810))
* **battle:** validate damage prevention and signed stat stages ([ca363be](https://github.com/arcadia-eternity/arcadia-eternity/commit/ca363be1e5ba3fab84924c5d59569282334b3810))
* **content:** bundle three verified community releases with the official random battle environment ([82dc6d8](https://github.com/arcadia-eternity/arcadia-eternity/commit/82dc6d83407b04b9b383bc18c81347922a2fbe2c))
* **content:** derive skill mark hints from effect parameters for local and public catalogs ([5daba08](https://github.com/arcadia-eternity/arcadia-eternity/commit/5daba08f81e434a22aa54bf6bed04da1fa3d86cc))
* **dex:** browse installed environments and packages ([75be313](https://github.com/arcadia-eternity/arcadia-eternity/commit/75be313bd2351d9b24c13897b61754f0afafde7b))
* enforce integer contracts for TypeScript battle content ([5a509a6](https://github.com/arcadia-eternity/arcadia-eternity/commit/5a509a6059ebf8c811bf794fc24acd9cd1e58d60))
* **expedition:** add artwork for rewards and road choices ([fe26259](https://github.com/arcadia-eternity/arcadia-eternity/commit/fe26259ce4a8c130e9273be29e4895f62ab380e9))
* **expedition:** add continuous region music, encounter themes and UI sounds ([342901c](https://github.com/arcadia-eternity/arcadia-eternity/commit/342901cc0ac9fe77f01b54d02fc3f262f122f174))
* **expedition:** add dedicated artwork for the emblem sensor ([489054d](https://github.com/arcadia-eternity/arcadia-eternity/commit/489054d63e3b96fd749376ce4fcaf4e6f127fe28))
* **expedition:** add the item archive and original chip artwork ([ace6987](https://github.com/arcadia-eternity/arcadia-eternity/commit/ace698729df5b35fb8fe7dd8c36b82a4ba7aaaa1))
* **expedition:** refresh artwork for ten relics ([23a7f35](https://github.com/arcadia-eternity/arcadia-eternity/commit/23a7f35d230190d7294bdd363f174d072ebaecb5))
* **expedition:** restore original hidden skill unlock conditions ([f07abcf](https://github.com/arcadia-eternity/arcadia-eternity/commit/f07abcf77bf71c33449839a8539ce10b39524ac1))
* **expedition:** show matching emblem icons for bound rewards ([c47fbe3](https://github.com/arcadia-eternity/arcadia-eternity/commit/c47fbe335053d693038f8cd015e51efad8f836b6))
* **expedition:** show track titles and live spectrum at story milestones ([cb3dadc](https://github.com/arcadia-eternity/arcadia-eternity/commit/cb3dadc65028a7efd89d3ba80c85c8e00126f32a))
* **expedition:** trim gem pool and introduce directed skill gems from chapter three ([8ecd4bb](https://github.com/arcadia-eternity/arcadia-eternity/commit/8ecd4bb422cc69081a82440b6219bfb6646d1d6c))
* **expedition:** use client item artwork and add aptitude and effort fruits ([107304b](https://github.com/arcadia-eternity/arcadia-eternity/commit/107304b62a4936221819c45479adf4170ad97beb))
* **packs:** lock switch and move choices together in the official 120 IV environment ([ef95a17](https://github.com/arcadia-eternity/arcadia-eternity/commit/ef95a17e3b60b839d244fec7d1bbd1aeaa7d28a6))
* ship 269 official skins with grouped YAML declarations and shared media caching ([87d3bb1](https://github.com/arcadia-eternity/arcadia-eternity/commit/87d3bb193b2cdc288f37b157ad758f513bd9abbc))
* support form-specific skins and shared appearances across transformations ([a080796](https://github.com/arcadia-eternity/arcadia-eternity/commit/a080796d4aedeb2fdeab59c79592eeedb15024e9))


### 🐛 Bug Fixes

* **base:** align battle descriptions with repair-server text and implemented effects ([14ca5fd](https://github.com/arcadia-eternity/arcadia-eternity/commit/14ca5fdac5fadbadae0d7691c0cce33b250ed0b5))
* **base:** align judgment and poison healing reductions with descriptions ([2cf2f9f](https://github.com/arcadia-eternity/arcadia-eternity/commit/2cf2f9fd1c9cea42a760626095f08ec2cb59c943))
* **base:** apply flow marks before resolving the triggering hit ([cc03b88](https://github.com/arcadia-eternity/arcadia-eternity/commit/cc03b889d3771e973ac28d6a309531895a51351b))
* **base:** bind weakness speed penalty to the creating mark ([42cf5fa](https://github.com/arcadia-eternity/arcadia-eternity/commit/42cf5fab96488aea61c57fac7c41aa9cc4d74bb3))
* **base:** consolidate shared skill variants ([925d922](https://github.com/arcadia-eternity/arcadia-eternity/commit/925d922f87116ce5617b7328fe7e3b7c902bacfe))
* **base:** correct conditional mark ownership and sleep-triggered fear ([ecfb91f](https://github.com/arcadia-eternity/arcadia-eternity/commit/ecfb91f25756ecb185f374da3c820df61fc5341c))
* **base:** declare deferred nightmare fear operation metadata ([2cfb4ff](https://github.com/arcadia-eternity/arcadia-eternity/commit/2cfb4ff53e09ee8df92729a12842bd57401046d3))
* **base:** keep experimental selection restrictions in battle fixtures ([9c92c4f](https://github.com/arcadia-eternity/arcadia-eternity/commit/9c92c4f4178ba55a862ef246c86888c52d1675e4))
* **base:** keep 奥黛丽 and 赫本 on separate acquisition lines ([75cb342](https://github.com/arcadia-eternity/arcadia-eternity/commit/75cb342220da1519c7da04ad8e3ee27782c4ec1e))
* **base:** link specific marks in battle descriptions and reserve markName for generic terms ([0b0fab8](https://github.com/arcadia-eternity/arcadia-eternity/commit/0b0fab86bf1da87dfda5e2f3605d13d5a663112f))
* **base:** move weakness and status modifiers with transferred marks ([d5ce188](https://github.com/arcadia-eternity/arcadia-eternity/commit/d5ce1885600bc8351b68275c2d3b533d31f5a6fc))
* **base:** pin official community packs from npm across all shipped environments ([9e0314f](https://github.com/arcadia-eternity/arcadia-eternity/commit/9e0314ffecac7eabed707659219aca2bc2b41138))
* **base:** preserve prerequisite marks and accumulated stacks across switches ([6aa048a](https://github.com/arcadia-eternity/arcadia-eternity/commit/6aa048a966b344fa476a2fd9646d5dfc17893bfe))
* **base:** remove unused mark application helper after modifier migration ([42dae6c](https://github.com/arcadia-eternity/arcadia-eternity/commit/42dae6ca879ad53423829405890723706a3932bd))
* **base:** restore mark icons and descriptions and remove unused marks ([997526c](https://github.com/arcadia-eternity/arcadia-eternity/commit/997526c04524dd43ad971315ea309595d2073fca))
* **base:** restore missing sound effects for seven skills ([4e99549](https://github.com/arcadia-eternity/arcadia-eternity/commit/4e995496949a4aa82645d8f631b5d6120a7ea6be))
* **base:** scale secondary effect chances across multihit strikes ([91a8d4f](https://github.com/arcadia-eternity/arcadia-eternity/commit/91a8d4f37fbe722f0f0c9e440c733c720422b4b3))
* **base:** share abnormal immunity for 使命之火 and extend it with 针灸纹章 ([b77152d](https://github.com/arcadia-eternity/arcadia-eternity/commit/b77152d03ff050e6a0b7e44515546c272ea62651))
* **base:** ship golden zodiac 0.1.6 and record the seven purgatories release commit ([9355518](https://github.com/arcadia-eternity/arcadia-eternity/commit/9355518a6f9fcd7455a7ede1c627402878e2dc06))
* **base:** unify rich text and mark references in Chinese battle descriptions ([9ad3a0d](https://github.com/arcadia-eternity/arcadia-eternity/commit/9ad3a0d791ddd3950655e3e03dc566c9d4d6fa10))
* **base:** update all three shipped environments to 6.13.2 and share expedition packs ([720d150](https://github.com/arcadia-eternity/arcadia-eternity/commit/720d15026dab8e9d847ad273ad5ab87123b467c6))
* **battle:** award heart bonus to the transferred mark ([552fae5](https://github.com/arcadia-eternity/arcadia-eternity/commit/552fae547a1f39d73808db5378ae688b713398d9))
* **battle:** correct skill order and settle bonuses in the original event ([78dba21](https://github.com/arcadia-eternity/arcadia-eternity/commit/78dba21a2899eee63e8cc996b21d094569699b55))
* **battle:** enforce mark recipient rules on application and transfer ([33377e0](https://github.com/arcadia-eternity/arcadia-eternity/commit/33377e0bd3407be772c44f2255b13332b8919810))
* **battle:** ignore stat stages in effect formulas while preserving mark bonuses ([f8395a1](https://github.com/arcadia-eternity/arcadia-eternity/commit/f8395a1d9782195d535277f6899f24cb50bb383f))
* **battle:** separate default mark stacks from stack limits ([15528da](https://github.com/arcadia-eternity/arcadia-eternity/commit/15528da244ec005026dfa2c0901c11f5807b22cc))
* **battle:** separate skill recipients from hit targets and effect owners ([5b977a7](https://github.com/arcadia-eternity/arcadia-eternity/commit/5b977a7e8b94c8060071941803083aec13a4a7cf))
* complete mark descriptions and reuse the accuracy boost mark ([182e071](https://github.com/arcadia-eternity/arcadia-eternity/commit/182e071ae080f8679041d868a8aed86996c6c5a4))
* **content:** equip random battle emblems and upgrade bundled community packs ([80ce070](https://github.com/arcadia-eternity/arcadia-eternity/commit/80ce07053173db82306ec7bd66a26d38addef740))
* **content:** guarantee climax hits and update bundled battle and expedition packs ([b5b0673](https://github.com/arcadia-eternity/arcadia-eternity/commit/b5b0673b5a1e6b4a687a8844f573d7758a6dac9f))
* **content:** ship Golden Zodiac 0.1.5 in random battles ([55f1e8e](https://github.com/arcadia-eternity/arcadia-eternity/commit/55f1e8eaad8fe0498ff6a7b194f26dbf868473d1))
* **environment:** disable enhancement in 120 rules ([eda18c6](https://github.com/arcadia-eternity/arcadia-eternity/commit/eda18c6879342583cfa62c10075a3a54ca4fdff0))
* **environment:** remove base evasion from 120 ([fcce35f](https://github.com/arcadia-eternity/arcadia-eternity/commit/fcce35fd770d7dceb9a91de3809bdd5e3f61e065))
* **environment:** reserve one climax skill slot in official presets ([aaa0175](https://github.com/arcadia-eternity/arcadia-eternity/commit/aaa0175b84d3a26790a2b4e125b39f1124150aee))
* **expedition:** export capsule icons with transparent backgrounds ([d6d66ca](https://github.com/arcadia-eternity/arcadia-eternity/commit/d6d66ca7f86acb00b8692d77c71f603098aa0e11))
* **expedition:** group skill gems and describe partner gems in the archive ([3789652](https://github.com/arcadia-eternity/arcadia-eternity/commit/3789652ce62f1914f8e3fea625398d01aa73c3a2))
* **expedition:** pin Seven Purgatories 0.1.7 and load compiled evolution metadata ([3df013f](https://github.com/arcadia-eternity/arcadia-eternity/commit/3df013f808694f1399f270c1761f296aaac9ac4c))
* **expedition:** reuse base pack battle music and remove duplicate MP3s ([c721569](https://github.com/arcadia-eternity/arcadia-eternity/commit/c721569228146b8435467afd5a800c74979126ef))
* **expedition:** update level fruit and nature potion artwork ([bc6e2ec](https://github.com/arcadia-eternity/arcadia-eternity/commit/bc6e2ec795fb7c84be083c69f3c67fd8a9b45f04))
* **expedition:** use original pack evolution levels and restore the party after guardian victories ([57d4deb](https://github.com/arcadia-eternity/arcadia-eternity/commit/57d4debe362212159184c18163a04920fd4b6e18))
* **packs:** allow environments to use compatible base versions ([6e931ca](https://github.com/arcadia-eternity/arcadia-eternity/commit/6e931ca8cb60abd95b5ad1e2694a214f1ca1ed25))
* release official environment packages with the base pack ([4125a19](https://github.com/arcadia-eternity/arcadia-eternity/commit/4125a19c9ae6727a261d6e796adf7904f549eb6a))
* **release:** align official pack ranges with the client major ([ea13ca6](https://github.com/arcadia-eternity/arcadia-eternity/commit/ea13ca60ccad0f6f17773187cef851633378d87e))
* serve pinned Seer 1 skin assets through jsDelivr ([4d0f52d](https://github.com/arcadia-eternity/arcadia-eternity/commit/4d0f52da2fe719e5dd6d9615335731d99b94a973))
* **skins:** correct Seer 1 portraits, wire special moves and add five Ray skins ([0d008a5](https://github.com/arcadia-eternity/arcadia-eternity/commit/0d008a59a52f54f86d807306a0264b1b3c4ef16f))
* use supported content description tags ([d1710cd](https://github.com/arcadia-eternity/arcadia-eternity/commit/d1710cd63086c217565e48dd9248c648bbffe043))
* use the Seer 2 resource host for the ice fang mark ([debf4fe](https://github.com/arcadia-eternity/arcadia-eternity/commit/debf4fe25e4ef66490c80067ab5d65004fb499a0))
* **web-ui:** accept large environment catalogs and load Toy music from the resource CDN ([ef126b1](https://github.com/arcadia-eternity/arcadia-eternity/commit/ef126b1eaa5152b02c2ac554982018b5f53ac8df))


### 📚 Documentation

* **authoring:** guide effect reuse in content packs ([1201aca](https://github.com/arcadia-eternity/arcadia-eternity/commit/1201aca398304314af3c9dcc1b7d0e7b7627ce98))


### ♻️ Code Refactoring

* **base:** apply emblem bonuses to skill instances and distinguish mark recipients from appliers ([4ff544c](https://github.com/arcadia-eternity/arcadia-eternity/commit/4ff544ca36ff2a8caf272d5642fd423511606470))
* **base:** keep consecutive flying history on the ability instance ([dac1eb6](https://github.com/arcadia-eternity/arcadia-eternity/commit/dac1eb6bc65372ab04927dfed1061af9e88f2041))
* **base:** organize content by species family and share media resources ([839760e](https://github.com/arcadia-eternity/arcadia-eternity/commit/839760ee214c9e539cd8bdd0dc0bf03ef4ea074c))
* **base:** organize effects by series and share battle mechanics ([6a0bbd7](https://github.com/arcadia-eternity/arcadia-eternity/commit/6a0bbd7f48cbef1abf9314a1a8cc47703bea7d0c))
* **battle:** delegate player decisions to composable battle policies ([076609e](https://github.com/arcadia-eternity/arcadia-eternity/commit/076609ee46ae300d887894dc91e8b48b078ef4fd))
* **battle:** keep previous miss history on skill instances ([aae9e97](https://github.com/arcadia-eternity/arcadia-eternity/commit/aae9e974cf1c4abf2bde8b38c6c4c6c14fa7c707))
* **battle:** store consecutive skill uses on skill instances ([aca93dc](https://github.com/arcadia-eternity/arcadia-eternity/commit/aca93dcac4aad96de468eaa9f386f0dd5d909a52))
* **expedition:** derive gem eligibility from native effect metadata ([4eb3458](https://github.com/arcadia-eternity/arcadia-eternity/commit/4eb34586db78aa5640e7f4612875912b2f0f939c))
* **expedition:** package dedicated media and battle effects ([a08ba69](https://github.com/arcadia-eternity/arcadia-eternity/commit/a08ba693f616c103b36fb89f76375467b0b20e95))
* **pack-loader:** remove pack-lock.yaml support ([0854369](https://github.com/arcadia-eternity/arcadia-eternity/commit/0854369cdcbf5a3a2be8e2ffd7cb8a7029865de4))
* replace TypeBox with Zod across the workspace ([c6833d4](https://github.com/arcadia-eternity/arcadia-eternity/commit/c6833d4e7b95f6320f52d2b225ad5f764157f8c9))

## [6.13.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.13.0...data-pack-base-v6.13.1) (2026-12-17)


### 🐛 Bug Fixes

* **base:** align judgment and poison healing reductions with descriptions ([a831ad5](https://github.com/arcadia-eternity/arcadia-eternity/commit/a831ad5e5f93a91de911e4afde76d8b60ef71914))
* **base:** correct conditional mark ownership and sleep-triggered fear ([9c67401](https://github.com/arcadia-eternity/arcadia-eternity/commit/9c674016bad39dd9e5ea99dc0cff9cfa962d6433))
* **base:** declare deferred nightmare fear operation metadata ([4244f56](https://github.com/arcadia-eternity/arcadia-eternity/commit/4244f568c0bbd638dbed38d5a3174355b3417932))

## [6.13.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.12.0...data-pack-base-v6.13.0) (2026-12-16)


### ✨ Features

* **base:** ship the random battle community roster in default and training environments ([59a5122](https://github.com/arcadia-eternity/arcadia-eternity/commit/59a51225e6d96c6df80e7583e6f6405e7d111e9b))


### 🐛 Bug Fixes

* **base:** pin official community packs from npm across all shipped environments ([7120f0e](https://github.com/arcadia-eternity/arcadia-eternity/commit/7120f0e0bd15ed4009ba5999bf36f31ccd6c5e49))
* **base:** preserve prerequisite marks and accumulated stacks across switches ([fef92bf](https://github.com/arcadia-eternity/arcadia-eternity/commit/fef92bf738104f5df2fdaf1c4fed052f880a8e6c))
* **base:** ship golden zodiac 0.1.6 and record the seven purgatories release commit ([3feb450](https://github.com/arcadia-eternity/arcadia-eternity/commit/3feb450f278a97ff7b038f6d4b040544730f2744))

## [6.12.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.11.0...data-pack-base-v6.12.0) (2026-12-16)


### ✨ Features

* **battle:** add percentage healing and damage reflection and refine stat stage matching ([2950be5](https://github.com/arcadia-eternity/arcadia-eternity/commit/2950be5ff04de550668e5d602a8a044eae189f1f))
* **battle:** apply continuous modifiers to matching skills and mark switch rules ([d968044](https://github.com/arcadia-eternity/arcadia-eternity/commit/d96804486b983d0251cf57f38f0ad4b5fd61794a))
* **battle:** apply scoped event modifiers to marks, healing and damage ([3325082](https://github.com/arcadia-eternity/arcadia-eternity/commit/3325082d28dea0e18007890d1fdb710bc7d49da1))
* **battle:** complete base effect operation metadata and apply experience modifiers ([9750534](https://github.com/arcadia-eternity/arcadia-eternity/commit/9750534917c0a72606b82efac62c4224ff353b93))
* **battle:** derive skill mark relations from selectors and effect declarations ([1867bff](https://github.com/arcadia-eternity/arcadia-eternity/commit/1867bff9057f78f916a40d0993cfbd3e2709e20b))
* **battle:** expose skill parameters and tune mark gains and costs by mark ID ([d5654d4](https://github.com/arcadia-eternity/arcadia-eternity/commit/d5654d4408777656ffc587b0892d9271f4025b4b))
* **battle:** filter effect parameters and modifiers by operation ([e71acc9](https://github.com/arcadia-eternity/arcadia-eternity/commit/e71acc9b39fdc677702eaa974d1a29838b8dcd87))
* **battle:** infer effect parameters and roles from numeric inputs ([b31c44a](https://github.com/arcadia-eternity/arcadia-eternity/commit/b31c44afeefb767d181cec9d4d84da96dbee8843))
* **battle:** match skill mark relations by category and complete base pack coverage ([42d352a](https://github.com/arcadia-eternity/arcadia-eternity/commit/42d352af08e4203b7b20ec4ba23ba6cd566fa07b))
* **battle:** match skill parameter modifiers by mark relation and role ([b88048a](https://github.com/arcadia-eternity/arcadia-eternity/commit/b88048acd773e99b33f607388c5d618bbc2d655d))
* **battle:** query authored operations on skills and marks and match modifiers ([bfefc23](https://github.com/arcadia-eternity/arcadia-eternity/commit/bfefc23ec5c5af6e6b0701d943ec18af736b0c2d))
* **battle:** scope effect parameters to skill instances and track mark appliers ([3ae42d0](https://github.com/arcadia-eternity/arcadia-eternity/commit/3ae42d092a5ddfacea693ba3f0678316318bc2db))
* **battle:** track mark transfers and require operator relation registration ([50537ae](https://github.com/arcadia-eternity/arcadia-eternity/commit/50537aeeb80b15dfe6bd9b9939186daaea608472))
* **battle:** unify skill and mark parameter modifiers and enforce numeric bounds ([ee19b92](https://github.com/arcadia-eternity/arcadia-eternity/commit/ee19b921a7a4b24caa694f79a0a2a939d3fe6763))
* **content:** derive skill mark hints from effect parameters for local and public catalogs ([f91a2f8](https://github.com/arcadia-eternity/arcadia-eternity/commit/f91a2f88a84357cd5f4bc73a06e6f5cd217a755a))


### 🐛 Bug Fixes

* **base:** bind weakness speed penalty to the creating mark ([7454818](https://github.com/arcadia-eternity/arcadia-eternity/commit/745481888930f97933e75b2a9dc9edfc41db2ee7))
* **base:** move weakness and status modifiers with transferred marks ([68a739e](https://github.com/arcadia-eternity/arcadia-eternity/commit/68a739ec599b7942d3adec187cb3a7290990dc7a))
* **base:** remove unused mark application helper after modifier migration ([623a44a](https://github.com/arcadia-eternity/arcadia-eternity/commit/623a44a453c25d5f9a024a43c7cf822a9868053e))


### ♻️ Code Refactoring

* **base:** apply emblem bonuses to skill instances and distinguish mark recipients from appliers ([7fbb5fe](https://github.com/arcadia-eternity/arcadia-eternity/commit/7fbb5fe582c3a9f23e3a406713a307f85c4c96fe))
* **battle:** delegate player decisions to composable battle policies ([c4d93bc](https://github.com/arcadia-eternity/arcadia-eternity/commit/c4d93bc1dcbe817ee9d34da3a3a3616f05a67986))

## [6.11.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.10.0...data-pack-base-v6.11.0) (2026-12-14)


### ✨ Features

* **battle:** add Chaoyite and three random battle builds ([403353a](https://github.com/arcadia-eternity/arcadia-eternity/commit/403353a66cc69eeb214ee647080e3800b735a1f9))


### 🐛 Bug Fixes

* **base:** restore missing sound effects for seven skills ([93978b9](https://github.com/arcadia-eternity/arcadia-eternity/commit/93978b99b0b13952807f937ab2b4d860bec4873e))

## [6.10.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.9.2...data-pack-base-v6.10.0) (2026-12-14)


### ✨ Features

* **battle:** balance random teams by defensive coverage and preset synergy ([58d9885](https://github.com/arcadia-eternity/arcadia-eternity/commit/58d9885691cb78be8e99bd9ffe185af978027074))

## [6.9.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.9.1...data-pack-base-v6.9.2) (2026-12-13)


### 🐛 Bug Fixes

* **base:** scale secondary effect chances across multihit strikes ([4b09172](https://github.com/arcadia-eternity/arcadia-eternity/commit/4b09172f764c1aa600828d2b82b3f17525327a56))
* **content:** ship Golden Zodiac 0.1.5 in random battles ([7adb116](https://github.com/arcadia-eternity/arcadia-eternity/commit/7adb116c684ca0096b3571229f32c9da0a3d9101))

## [6.9.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.9.0...data-pack-base-v6.9.1) (2026-12-12)


### 🐛 Bug Fixes

* **content:** equip random battle emblems and upgrade bundled community packs ([8cffc9e](https://github.com/arcadia-eternity/arcadia-eternity/commit/8cffc9e4874cb65d6fe6d3aa104cbe5d42caa7ca))

## [6.9.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.8.0...data-pack-base-v6.9.0) (2026-12-12)


### ✨ Features

* **base:** add Maoguai and the grass and fire Yite evolutions ([b5ce6eb](https://github.com/arcadia-eternity/arcadia-eternity/commit/b5ce6eb24b0d64cb6b1650246b56d780fbd31bc7))
* **battle:** resolve multihit strikes independently and align random battles with 120 rules ([5a19baf](https://github.com/arcadia-eternity/arcadia-eternity/commit/5a19bafa5c1fbde26f2f9809c4d72be930f0d346))
* **content:** bundle three verified community releases with the official random battle environment ([d454751](https://github.com/arcadia-eternity/arcadia-eternity/commit/d4547519cd74ec051f8049ec3ffd1685c028a2a7))


### 🐛 Bug Fixes

* **base:** apply flow marks before resolving the triggering hit ([b848043](https://github.com/arcadia-eternity/arcadia-eternity/commit/b848043bdd6a368f96c3adcc4903e582290a0947))

## [6.8.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.7.1...data-pack-base-v6.8.0) (2026-12-12)


### ✨ Features

* **base:** complete the random battle roster and recommended builds ([d140c66](https://github.com/arcadia-eternity/arcadia-eternity/commit/d140c66b2ab7e037d65106409ae9e4e9ff15027c))
* **battle:** ship an independent random battle environment and team build recommendations ([65635d0](https://github.com/arcadia-eternity/arcadia-eternity/commit/65635d0c5333ccd6d40134b0c3592c54a8c6fe09))


### 🐛 Bug Fixes

* **battle:** ignore stat stages in effect formulas while preserving mark bonuses ([f8395a1](https://github.com/arcadia-eternity/arcadia-eternity/commit/f8395a1d9782195d535277f6899f24cb50bb383f))

## [6.7.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.7.0...data-pack-base-v6.7.1) (2026-12-11)


### 🐛 Bug Fixes

* **packs:** allow environments to use compatible base versions ([6e931ca](https://github.com/arcadia-eternity/arcadia-eternity/commit/6e931ca8cb60abd95b5ad1e2694a214f1ca1ed25))

## [6.7.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.6.2...data-pack-base-v6.7.0) (2026-12-11)


### ✨ Features

* **dex:** browse installed environments and packages ([75be313](https://github.com/arcadia-eternity/arcadia-eternity/commit/75be313bd2351d9b24c13897b61754f0afafde7b))

## [6.6.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.6.1...data-pack-base-v6.6.2) (2026-12-10)


### 🐛 Bug Fixes

* complete mark descriptions and reuse the accuracy boost mark ([182e071](https://github.com/arcadia-eternity/arcadia-eternity/commit/182e071ae080f8679041d868a8aed86996c6c5a4))
* use the Seer 2 resource host for the ice fang mark ([debf4fe](https://github.com/arcadia-eternity/arcadia-eternity/commit/debf4fe25e4ef66490c80067ab5d65004fb499a0))

## [6.6.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.6.0...data-pack-base-v6.6.1) (2026-12-10)


### 🐛 Bug Fixes

* release official environment packages with the base pack ([4125a19](https://github.com/arcadia-eternity/arcadia-eternity/commit/4125a19c9ae6727a261d6e796adf7904f549eb6a))

## [6.6.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.5.3...data-pack-base-v6.6.0) (2026-12-10)


### ✨ Features

* add Seer 2 roster packs and effects ([d96dfc5](https://github.com/arcadia-eternity/arcadia-eternity/commit/d96dfc5b19ae6a3c976fbd56ccbb237f25dfcc58))


### 🐛 Bug Fixes

* use supported content description tags ([d1710cd](https://github.com/arcadia-eternity/arcadia-eternity/commit/d1710cd63086c217565e48dd9248c648bbffe043))

## [6.5.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.5.2...data-pack-base-v6.5.3) (2026-12-09)


### 🐛 Bug Fixes

* **environment:** remove base evasion from 120 ([fcce35f](https://github.com/arcadia-eternity/arcadia-eternity/commit/fcce35fd770d7dceb9a91de3809bdd5e3f61e065))

## [6.5.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.5.1...data-pack-base-v6.5.2) (2026-12-08)


### 🐛 Bug Fixes

* **environment:** disable enhancement in 120 rules ([eda18c6](https://github.com/arcadia-eternity/arcadia-eternity/commit/eda18c6879342583cfa62c10075a3a54ca4fdff0))

## [6.5.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.5.0...data-pack-base-v6.5.1) (2026-12-06)


### 🐛 Bug Fixes

* **skins:** correct Seer 1 portraits, wire special moves and add five Ray skins ([0d008a5](https://github.com/arcadia-eternity/arcadia-eternity/commit/0d008a59a52f54f86d807306a0264b1b3c4ef16f))

## [6.5.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.4.1...data-pack-base-v6.5.0) (2026-12-06)


### ✨ Features

* ship 269 official skins with grouped YAML declarations and shared media caching ([87d3bb1](https://github.com/arcadia-eternity/arcadia-eternity/commit/87d3bb193b2cdc288f37b157ad758f513bd9abbc))
* support form-specific skins and shared appearances across transformations ([a080796](https://github.com/arcadia-eternity/arcadia-eternity/commit/a080796d4aedeb2fdeab59c79592eeedb15024e9))


### 🐛 Bug Fixes

* serve pinned Seer 1 skin assets through jsDelivr ([4d0f52d](https://github.com/arcadia-eternity/arcadia-eternity/commit/4d0f52da2fe719e5dd6d9615335731d99b94a973))

## [6.4.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.4.0...data-pack-base-v6.4.1) (2026-12-06)


### 🐛 Bug Fixes

* **base:** restore mark icons and descriptions and remove unused marks ([997526c](https://github.com/arcadia-eternity/arcadia-eternity/commit/997526c04524dd43ad971315ea309595d2073fca))
* **base:** share abnormal immunity for 使命之火 and extend it with 针灸纹章 ([b77152d](https://github.com/arcadia-eternity/arcadia-eternity/commit/b77152d03ff050e6a0b7e44515546c272ea62651))

## [6.4.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.3.0...data-pack-base-v6.4.0) (2026-12-06)


### ✨ Features

* **battle:** restore Satan and its battle-only berserk form ([1811540](https://github.com/arcadia-eternity/arcadia-eternity/commit/1811540e9b0d86e476e2b128a36b5104bf36b904))


### 🐛 Bug Fixes

* **base:** link specific marks in battle descriptions and reserve markName for generic terms ([0b0fab8](https://github.com/arcadia-eternity/arcadia-eternity/commit/0b0fab86bf1da87dfda5e2f3605d13d5a663112f))
* **base:** unify rich text and mark references in Chinese battle descriptions ([9ad3a0d](https://github.com/arcadia-eternity/arcadia-eternity/commit/9ad3a0d791ddd3950655e3e03dc566c9d4d6fa10))

## [6.3.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.2.1...data-pack-base-v6.3.0) (2026-12-06)


### ✨ Features

* **battle:** add original mechanics to the 120 IV environment ([3626446](https://github.com/arcadia-eternity/arcadia-eternity/commit/36264466ab75a04dbd236316481cc0e3f683f69a))
* **packs:** lock switch and move choices together in the official 120 IV environment ([ef95a17](https://github.com/arcadia-eternity/arcadia-eternity/commit/ef95a17e3b60b839d244fec7d1bbd1aeaa7d28a6))


### 🐛 Bug Fixes

* **battle:** separate skill recipients from hit targets and effect owners ([5b977a7](https://github.com/arcadia-eternity/arcadia-eternity/commit/5b977a7e8b94c8060071941803083aec13a4a7cf))

## [6.2.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.2.0...data-pack-base-v6.2.1) (2026-12-03)


### 📚 Documentation

* **authoring:** guide effect reuse in content packs ([1201aca](https://github.com/arcadia-eternity/arcadia-eternity/commit/1201aca398304314af3c9dcc1b7d0e7b7627ce98))

## [6.2.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.1.1...data-pack-base-v6.2.0) (2026-12-02)


### ✨ Features

* **base:** recreate Seer 2 pets from entries 200 through 300 ([a436198](https://github.com/arcadia-eternity/arcadia-eternity/commit/a4361988d7e8c313e979dadb4249126e12958cb4))
* **battle:** support follow-up skill casts for Forecast ([aed0d0a](https://github.com/arcadia-eternity/arcadia-eternity/commit/aed0d0a02ad315ac3059e5ece5a7710303da7681))


### 🐛 Bug Fixes

* **base:** align battle descriptions with repair-server text and implemented effects ([14ca5fd](https://github.com/arcadia-eternity/arcadia-eternity/commit/14ca5fdac5fadbadae0d7691c0cce33b250ed0b5))
* **base:** consolidate shared skill variants ([925d922](https://github.com/arcadia-eternity/arcadia-eternity/commit/925d922f87116ce5617b7328fe7e3b7c902bacfe))


### ♻️ Code Refactoring

* **base:** keep consecutive flying history on the ability instance ([dac1eb6](https://github.com/arcadia-eternity/arcadia-eternity/commit/dac1eb6bc65372ab04927dfed1061af9e88f2041))
* **base:** organize content by species family and share media resources ([839760e](https://github.com/arcadia-eternity/arcadia-eternity/commit/839760ee214c9e539cd8bdd0dc0bf03ef4ea074c))
* **base:** organize effects by series and share battle mechanics ([6a0bbd7](https://github.com/arcadia-eternity/arcadia-eternity/commit/6a0bbd7f48cbef1abf9314a1a8cc47703bea7d0c))
* **battle:** keep previous miss history on skill instances ([aae9e97](https://github.com/arcadia-eternity/arcadia-eternity/commit/aae9e974cf1c4abf2bde8b38c6c4c6c14fa7c707))
* **battle:** store consecutive skill uses on skill instances ([aca93dc](https://github.com/arcadia-eternity/arcadia-eternity/commit/aca93dcac4aad96de468eaa9f386f0dd5d909a52))

## [6.1.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.1.0...data-pack-base-v6.1.1) (2026-12-01)


### 🐛 Bug Fixes

* **battle:** enforce mark recipient rules on application and transfer ([33377e0](https://github.com/arcadia-eternity/arcadia-eternity/commit/33377e0bd3407be772c44f2255b13332b8919810))

## [6.1.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v6.0.0...data-pack-base-v6.1.0) (2026-12-01)


### ✨ Features

* **base:** add skill and switch selection restrictions ([788bf83](https://github.com/arcadia-eternity/arcadia-eternity/commit/788bf836bb78ab7b9a122528e2e276583c9c2ee5))


### 🐛 Bug Fixes

* **base:** keep experimental selection restrictions in battle fixtures ([9c92c4f](https://github.com/arcadia-eternity/arcadia-eternity/commit/9c92c4f4178ba55a862ef246c86888c52d1675e4))

## [6.0.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v5.2.1...data-pack-base-v6.0.0) (2026-12-01)


### ⚠ BREAKING CHANGES

* **pack-loader:** Packs no longer ship pack-lock.yaml. The loader no longer accepts enforceLockfile or exposes PackManager.verify or PackManager.resolve.

### ✨ Features

* **battle:** align control and damage marks with action windows ([7ac1347](https://github.com/arcadia-eternity/arcadia-eternity/commit/7ac13474c6552b135c97ed300dc457d497d73877))
* **battle:** settle discrete combat values as integers ([fc3ec61](https://github.com/arcadia-eternity/arcadia-eternity/commit/fc3ec6133780de51dc054f0284cf07e5b66086ae))
* **battle:** settle mark durations on logical action windows ([c654e96](https://github.com/arcadia-eternity/arcadia-eternity/commit/c654e96e2ab951c44f9c5887f543e555c1c41d5a))
* **battle:** validate damage prevention and signed stat stages ([ca363be](https://github.com/arcadia-eternity/arcadia-eternity/commit/ca363be1e5ba3fab84924c5d59569282334b3810))
* enforce integer contracts for TypeScript battle content ([5a509a6](https://github.com/arcadia-eternity/arcadia-eternity/commit/5a509a6059ebf8c811bf794fc24acd9cd1e58d60))


### 🐛 Bug Fixes

* **battle:** award heart bonus to the transferred mark ([552fae5](https://github.com/arcadia-eternity/arcadia-eternity/commit/552fae547a1f39d73808db5378ae688b713398d9))
* **battle:** separate default mark stacks from stack limits ([15528da](https://github.com/arcadia-eternity/arcadia-eternity/commit/15528da244ec005026dfa2c0901c11f5807b22cc))
* **release:** align official pack ranges with the client major ([ea13ca6](https://github.com/arcadia-eternity/arcadia-eternity/commit/ea13ca60ccad0f6f17773187cef851633378d87e))


### ♻️ Code Refactoring

* **pack-loader:** remove pack-lock.yaml support ([0854369](https://github.com/arcadia-eternity/arcadia-eternity/commit/0854369cdcbf5a3a2be8e2ffd7cb8a7029865de4))
* replace TypeBox with Zod across the workspace ([c6833d4](https://github.com/arcadia-eternity/arcadia-eternity/commit/c6833d4e7b95f6320f52d2b225ad5f764157f8c9))

## [5.2.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v5.2.0...data-pack-base-v5.2.1) (2026-12-01)


### 🐛 Bug Fixes

* **battle:** correct skill order and settle bonuses in the original event ([78dba21](https://github.com/arcadia-eternity/arcadia-eternity/commit/78dba21a2899eee63e8cc996b21d094569699b55))

## [5.2.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v5.1.0...data-pack-base-v5.2.0) (2026-11-29)


### ✨ Features

* **workshop:** Git release branches, plain index and installs across desktop, CLI and server ([#353](https://github.com/arcadia-eternity/arcadia-eternity/issues/353)) ([7c97c05](https://github.com/arcadia-eternity/arcadia-eternity/commit/7c97c0546febd17513ae452153433087db61de23))

## [5.1.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v5.0.3...data-pack-base-v5.1.0) (2026-11-26)


### ✨ Features

* play original skill VFX at the attacker's hit ([704b835](https://github.com/arcadia-eternity/arcadia-eternity/commit/704b835325397f9a4421aefdffdd6f4b25fdacc5))

## [5.0.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v5.0.2...data-pack-base-v5.0.3) (2026-11-24)


### 🐛 Bug Fixes

* **base:** apply fengwen to poison damage ([426b60a](https://github.com/arcadia-eternity/arcadia-eternity/commit/426b60a43729d16b47f7f6aaa7a45cfff1061d95))
* **base:** correct restored pet and emblem effects ([eeb7dd0](https://github.com/arcadia-eternity/arcadia-eternity/commit/eeb7dd0d4db748e52bd1b89a12f078796833f5f0))

## [5.0.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v5.0.1...data-pack-base-v5.0.2) (2026-11-24)


### 🐛 Bug Fixes

* **base:** bind missing mark icons ([0f6356f](https://github.com/arcadia-eternity/arcadia-eternity/commit/0f6356fa426b20737f761abd3a5abbb5d172d683))

## [5.0.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v5.0.0...data-pack-base-v5.0.1) (2026-11-24)


### 🐛 Bug Fixes

* align bundled content with Arcadia 5 ([45336d5](https://github.com/arcadia-eternity/arcadia-eternity/commit/45336d5b9e0b67c28bf4f26b0a7a84da1c576541))

## [5.0.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v4.14.2...data-pack-base-v5.0.0) (2026-11-24)


### ⚠ BREAKING CHANGES

* **battle:** route native effect mutations through ops
* **battle:** expose phase operations in the native effect SDK

### ♻️ Code Refactoring

* **base:** share pet effect logic across families ([263154e](https://github.com/arcadia-eternity/arcadia-eternity/commit/263154ef7fa0b40c97e762c1469e4e564f0d3002))
* **battle:** expose phase operations in the native effect SDK ([43d18b0](https://github.com/arcadia-eternity/arcadia-eternity/commit/43d18b0a8d18439d037bf23bd30b258e1e6a48d9))
* **battle:** move entity mutations into battle phases ([beb1e19](https://github.com/arcadia-eternity/arcadia-eternity/commit/beb1e198e91e926e1c782d2f22376324b0e32e95))
* **battle:** route native effect mutations through ops ([f3e23d6](https://github.com/arcadia-eternity/arcadia-eternity/commit/f3e23d6ca709a9b87c9e8b0a6e90cb88f29f0f6a))

## [4.14.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v4.14.1...data-pack-base-v4.14.2) (2026-11-24)


### 🐛 Bug Fixes

* **base:** reuse shared skills and resolve stat changes before damage ([6d831fe](https://github.com/arcadia-eternity/arcadia-eternity/commit/6d831feeecd7c5af1321dbbbd9b5c46654ee0f40))

## [4.14.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v4.14.0...data-pack-base-v4.14.1) (2026-11-23)


### 🐛 Bug Fixes

* **base:** correct mark lifetimes and battle triggers ([f823e5b](https://github.com/arcadia-eternity/arcadia-eternity/commit/f823e5beca1e7055e58f9b50924fc118b47842eb))
* **release:** group client and official content in one release PR ([30f4d26](https://github.com/arcadia-eternity/arcadia-eternity/commit/30f4d26cf41a698fff47cb1196fad6c5de2be546))

## [4.14.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v4.13.2...data-pack-base-v4.14.0) (2026-11-23)


### ✨ Features

* **base:** restore 27 original pet families and wire their battle effects ([14754cb](https://github.com/arcadia-eternity/arcadia-eternity/commit/14754cbb032103beb6eb60053ef5eb74a73c5568))

## [4.13.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v4.13.1...data-pack-base-v4.13.2) (2026-11-23)


### ♻️ Code Refactoring

* **battle:** resolve damage events and mark-held delayed strikes ([#328](https://github.com/arcadia-eternity/arcadia-eternity/issues/328)) ([180e66b](https://github.com/arcadia-eternity/arcadia-eternity/commit/180e66bf1b1153c0b1694ed13ce0a34bb31a533e))

## [4.13.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v4.13.0...data-pack-base-v4.13.1) (2026-11-22)


### 🐛 Bug Fixes

* **release:** isolate client and content release manifests ([#318](https://github.com/arcadia-eternity/arcadia-eternity/issues/318)) ([590b968](https://github.com/arcadia-eternity/arcadia-eternity/commit/590b96808847b4add0f80ca7b20fee238670bb64))

## [4.13.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v4.12.2...data-pack-base-v4.13.0) (2026-11-22)


### ✨ Features

* **base:** declare battle interface roles for pinned CDN assets ([14f4aca](https://github.com/arcadia-eternity/arcadia-eternity/commit/14f4acaafce3fc62418c4d0b7c7f339e8a4d3d67))
* **media:** preload environment assets and share battle resource reads ([c21d1a4](https://github.com/arcadia-eternity/arcadia-eternity/commit/c21d1a4b24ce372a004a2cdbfc6d1e750db8903c))

## [4.12.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v4.12.1...data-pack-base-v4.12.2) (2026-11-22)


### 🐛 Bug Fixes

* **content:** ship official environments as standalone npm packages ([c117029](https://github.com/arcadia-eternity/arcadia-eternity/commit/c117029e7f69a7c3ebebb337eb253dedaed75946))

## [4.12.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v4.12.0...data-pack-base-v4.12.1) (2026-11-21)


### 🐛 Bug Fixes

* **base:** watch the environment catalog and build staged base releases ([283a48e](https://github.com/arcadia-eternity/arcadia-eternity/commit/283a48e002310a800fedb8751a5bfebd69d3887c))

## [4.12.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/data-pack-base-v4.11.1...data-pack-base-v4.12.0) (2026-11-21)


### ✨ Features

* **base:** release official environment presets with their base pack ([03ffe1f](https://github.com/arcadia-eternity/arcadia-eternity/commit/03ffe1f7db8a6955048256342b1cf0daee927d3e))
* **updates:** release and update the official base pack independently ([6ee1c77](https://github.com/arcadia-eternity/arcadia-eternity/commit/6ee1c772703bb41bad71dd5f6de4878319a127ce))
