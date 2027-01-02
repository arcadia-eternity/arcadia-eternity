# Changelog

## [7.22.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.22.0...arcadia-eternity-v7.22.1) (2027-01-02)


### 🐛 Bug Fixes

* **toy:** 移除 Ruffle 帮助、报错页和菜单的站外跳转 ([3494973](https://github.com/arcadia-eternity/arcadia-eternity/commit/3494973125fd8f8b2ddfb1bdc86ca9d215e17dd0))

## [7.22.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.21.4...arcadia-eternity-v7.22.0) (2027-01-02)


### ✨ Features

* **toy:** 在手动预览中按需加载 CDN 动画并验证断网回退 ([d57fd76](https://github.com/arcadia-eternity/arcadia-eternity/commit/d57fd760f53f6a092d4b669ac82e6fec61bbc0c9))
* **toy:** 增加全 CDN 预览并验证重新进入时复用动画缓存 ([ac3112d](https://github.com/arcadia-eternity/arcadia-eternity/commit/ac3112d549843fecd4d5545a4696c03b9e64f8c5))


### 🐛 Bug Fixes

* **toy:** 主线和发行标签默认使用全 CDN 配置 ([bda0af7](https://github.com/arcadia-eternity/arcadia-eternity/commit/bda0af78a21a10f49ebcc26d1183451f96846d3e))
* **toy:** 动画预览按需加载背景音乐为本地播放器留出空间 ([62844d3](https://github.com/arcadia-eternity/arcadia-eternity/commit/62844d3eddeed13bb324208c1ed718e7d78ea808))
* **toy:** 离线资源就绪后后台预载 SWF 并单列进度 ([2d46b83](https://github.com/arcadia-eternity/arcadia-eternity/commit/2d46b83d465837ed14a65e6cba9d70561a0df1e6))


### 📚 Documentation

* 更新远征 Toy 发行和预览配置 ([449b27d](https://github.com/arcadia-eternity/arcadia-eternity/commit/449b27dbc7b1a1ee229945cd1e8045da1ec91c97))

## [7.21.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.21.3...arcadia-eternity-v7.21.4) (2027-01-01)


### 🐛 Bug Fixes

* **battle:** 统一浏览器沙箱的目录初始化预算并在 Worker 测试中复用浏览器配置 ([924c6f7](https://github.com/arcadia-eternity/arcadia-eternity/commit/924c6f7f849e0bf0c4e276f0b259c26669cc66dc))
* **expedition:** 修复触屏换招取消选择后技能卡仍高亮的问题 ([0f1600c](https://github.com/arcadia-eternity/arcadia-eternity/commit/0f1600cc24434012be0c977fb7dc9c25391e66cf))
* **web:** 检测长按振动支持并修复界面预览入口与 Toy 竖屏验收 ([1e0e336](https://github.com/arcadia-eternity/arcadia-eternity/commit/1e0e336beb506b9f39e004458b25b90dd5429e5c))
* **web:** 编码内嵌 SVG 图案引用，避免 Toy 误判资源缺失 ([5dd5481](https://github.com/arcadia-eternity/arcadia-eternity/commit/5dd5481be760c4229dca4d1f880559ede82e5b5e))


### ⚡ Performance Improvements

* **web:** 隔离与直连播放器优先使用 WebGL，保留 SwiftShader 的 Canvas 回退 ([8d7a9ad](https://github.com/arcadia-eternity/arcadia-eternity/commit/8d7a9adeb912ce4bc73f99f9de2c3bc0498b38eb))

## [7.21.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.21.2...arcadia-eternity-v7.21.3) (2027-01-01)


### 🐛 Bug Fixes

* **web-ui:** 修复远征竖屏战后捕捉时胶囊栏不可见的问题 ([96c4dae](https://github.com/arcadia-eternity/arcadia-eternity/commit/96c4daea81b9c75e1e14c4a5d8c54093970920b2))

## [7.21.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.21.1...arcadia-eternity-v7.21.2) (2027-01-01)


### 🐛 Bug Fixes

* **expedition:** 按受影响精灵等级缩放星移等五项能力固定减值 ([9ae4da0](https://github.com/arcadia-eternity/arcadia-eternity/commit/9ae4da0fc0c4fe8f57ad681d9a337bb987850177))


### 📚 Documentation

* 说明远征星移及固定能力减值的等级缩放规则 ([1dc4a98](https://github.com/arcadia-eternity/arcadia-eternity/commit/1dc4a98c94458d95f3db20c8e87d987e481f2fce))

## [7.21.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.21.0...arcadia-eternity-v7.21.1) (2027-01-01)


### 🐛 Bug Fixes

* **content:** 官方环境和远征同步伤害判定修复版社区包 ([5f50633](https://github.com/arcadia-eternity/arcadia-eternity/commit/5f506337f61e20cba045d5c37f087a96578ad69b))
* **expedition:** 将星之躯影出发费用下调至 8 费 ([9d4fe0d](https://github.com/arcadia-eternity/arcadia-eternity/commit/9d4fe0d854933b183ead68a23e634fc7c2599ef0))


### 📚 Documentation

* 说明伤害门槛与吸血的结算差异 ([c47baa0](https://github.com/arcadia-eternity/arcadia-eternity/commit/c47baa01adb22502821251ac6879c24ca2228cc5))

## [7.21.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.20.0...arcadia-eternity-v7.21.0) (2026-12-31)


### ✨ Features

* **expedition:** 移除六圣徒的远征入口并上调六星影出发费用 ([#500](https://github.com/arcadia-eternity/arcadia-eternity/issues/500)) ([c378921](https://github.com/arcadia-eternity/arcadia-eternity/commit/c378921130cc4e746da67b407e0354ff023f605b))

## [7.20.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.19.0...arcadia-eternity-v7.20.0) (2026-12-31)


### ✨ Features

* **expedition:** 使用影灵的幻视社区发行包并按施术者结算暗影追踪 ([cabf3ce](https://github.com/arcadia-eternity/arcadia-eternity/commit/cabf3cefa2f7ac6d02b0631bef715f0bc173ac89))
* **expedition:** 加入稀有事件「进化的尽头」并区分普通事件与保底邀约统计 ([4ce399d](https://github.com/arcadia-eternity/arcadia-eternity/commit/4ce399d0e1e6b5a31c91ab079ba4e233ba7725d1))
* **expedition:** 加入观星者终章、星图邀战与剧本自选 ([a6d39e2](https://github.com/arcadia-eternity/arcadia-eternity/commit/a6d39e29043c4eb66f10bc400f7fe721fa32400c))
* **expedition:** 按远征种子随机编排「进化的尽头」实验顺序 ([f978149](https://github.com/arcadia-eternity/arcadia-eternity/commit/f978149ef438ef1781e31cb4fcb29ca8e03fbb08))
* **expedition:** 支持设置击破奖励换宠与换宠时选招 ([0ab38b8](https://github.com/arcadia-eternity/arcadia-eternity/commit/0ab38b862f44401e271ebd78eb9bd152219f6c75))
* **expedition:** 新增按伊特家族数量加权的史诗遗物伊特王徽章 ([139be99](https://github.com/arcadia-eternity/arcadia-eternity/commit/139be996d575a33483ae8dc12cc10a86dd3a31b6))
* **expedition:** 永久解锁药剂性格，增加参战亲密度奖励和定向蛋培养倾向 ([dcea65e](https://github.com/arcadia-eternity/arcadia-eternity/commit/dcea65e7065bfd9ce35e41f6408b254a3a47aff0))
* **expedition:** 用首领选择弹窗展示终章头像和解锁条件 ([443c1be](https://github.com/arcadia-eternity/arcadia-eternity/commit/443c1be0f6a88e9721e934ed76a000479b4b521f))
* **expedition:** 补齐萨伦事件立绘、场景与战后表情切换 ([cad1f67](https://github.com/arcadia-eternity/arcadia-eternity/commit/cad1f67790da9608083723c109e8b9a57f961f24))
* **expedition:** 重做萨伦事件并接入武装昔洛与分支战后剧情 ([cd068c4](https://github.com/arcadia-eternity/arcadia-eternity/commit/cd068c46537bc1ebe09c9665b499a494550339a4))
* **web:** add live SWF resolution settings and adaptive scaling ([0e9634e](https://github.com/arcadia-eternity/arcadia-eternity/commit/0e9634e70db77b8ac527f08ac2f5bc3c29aee9ed))


### 🐛 Bug Fixes

* **desktop:** load bundled Ruffle runtime through the packaged client protocol ([3ef1057](https://github.com/arcadia-eternity/arcadia-eternity/commit/3ef105780f0660d3cbcdbc78a1662b34e7263f17))
* **expedition:** 合体时按双方实际资质取高值，保留进化的尽头加成 ([83b8808](https://github.com/arcadia-eternity/arcadia-eternity/commit/83b8808b025fc1d7f6dd9fd3882c1c7ea9b1a718))
* **expedition:** 将因卡斯特的初始出发费用上调至 4 费 ([d30d13d](https://github.com/arcadia-eternity/arcadia-eternity/commit/d30d13d06376be702870a1c9373c7580caa822d6))
* **expedition:** 让远征 AI 在换宠揭晓前锁定联合选招 ([db0aa75](https://github.com/arcadia-eternity/arcadia-eternity/commit/db0aa756204a6f90f29dc6d6345bd3d50d3b7ca1))
* **expedition:** 进化和芯片换形时更新「进化的尽头」长名中的物种名 ([48292a2](https://github.com/arcadia-eternity/arcadia-eternity/commit/48292a21b599034042493617c8288a57f7192180))
* **web:** preserve adaptive SWF resolution and backoff between battles ([72bbf0e](https://github.com/arcadia-eternity/arcadia-eternity/commit/72bbf0ebd760e7dd8f21724a35933dee1932795b))
* **web:** retry stalled expedition SWF playback and report player and cache diagnostics ([a6e4de0](https://github.com/arcadia-eternity/arcadia-eternity/commit/a6e4de0171e66c1a8ee977e5901462071b3dbac1))
* **web:** 为 Web 应用补充 findLast 所需的 ES2023.Array 类型声明 ([90aba72](https://github.com/arcadia-eternity/arcadia-eternity/commit/90aba7258c1b40c6d2b770aa4b2dfb4efeb34c08))
* **web:** 为服务端类型检查声明 Ruffle 运行时哈希表 ([b047339](https://github.com/arcadia-eternity/arcadia-eternity/commit/b047339453908e32585aeec8f25084351eb0f5ca))


### ⚡ Performance Improvements

* **web:** back off repeated SWF resolution upgrades after frame drops ([7da5f45](https://github.com/arcadia-eternity/arcadia-eternity/commit/7da5f45a59be2a5f0be9e4d3452e98a6cb17e50e))
* **web:** cap SWF rendering pixel ratio on mobile devices ([eeda51b](https://github.com/arcadia-eternity/arcadia-eternity/commit/eeda51b26dd283f330ef68f77d9e7716eb965ea2))


### 📚 Documentation

* 同步观星者终章接入状态与星海陨影远征配方 ([8255b2b](https://github.com/arcadia-eternity/arcadia-eternity/commit/8255b2bbfddb254414eb36dd0babaf10ecdef421))
* 更新影灵的幻视社区包安装来源 ([1995f07](https://github.com/arcadia-eternity/arcadia-eternity/commit/1995f07d57471bea0b315a2060fa271115dcff4a))
* 记录影灵的幻视社区包来源和远征兼容标识 ([8046f0c](https://github.com/arcadia-eternity/arcadia-eternity/commit/8046f0c2e530b6840bd1261d5afbc30b8aa46b8e))
* 记录观星者剧本、邀战规则与终章试战结果 ([fc4406e](https://github.com/arcadia-eternity/arcadia-eternity/commit/fc4406eef8a93565101c2b5c47179f1a037e3821))

## [7.19.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.18.0...arcadia-eternity-v7.19.0) (2026-12-30)


### ✨ Features

* **expedition:** 素环每层为全队固定增加 8 点体力上限 ([73ff5ee](https://github.com/arcadia-eternity/arcadia-eternity/commit/73ff5eeddc53c131175f52249b1aabd13260b815))


### 🐛 Bug Fixes

* **expedition:** 避免斗鸡场下场预告挤占底部操作按钮 ([d154e00](https://github.com/arcadia-eternity/arcadia-eternity/commit/d154e00963188448b113b9f4f198e6bcec00a0d2))

## [7.18.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.17.0...arcadia-eternity-v7.18.0) (2026-12-30)


### ✨ Features

* **expedition:** 为出发家族记录通关次数并展示首通角标 ([45761bc](https://github.com/arcadia-eternity/arcadia-eternity/commit/45761bcd478ea1218fc88f795090306d9e37e3c2))
* **expedition:** 开放斗鸡场限时公演，首次到访沙爪保底压轴赛 ([717f065](https://github.com/arcadia-eternity/arcadia-eternity/commit/717f065c555179cf6bd64026fc5eab05c8d82ee3))
* **expedition:** 斗鸡场「空中接力」改由埃鲁达克迎战 24 号航班 ([a5292d8](https://github.com/arcadia-eternity/arcadia-eternity/commit/a5292d889a5b3735615177fc8d33ecac0509ca42))
* **expedition:** 新增五场斗鸡场特别赛及配套演出音效 ([f9ef488](https://github.com/arcadia-eternity/arcadia-eternity/commit/f9ef488f43ffc2e030505d1c00413b4e00259b1d))
* **expedition:** 新增斗鸡场限时选手图鉴和三连中柜台彩蛋 ([1478f6e](https://github.com/arcadia-eternity/arcadia-eternity/commit/1478f6e662299ff81ce399413bf4bbddff4d0e75))
* **expedition:** 限定公演图鉴入口，为五场大演出增加保底和防重复机制 ([959fe52](https://github.com/arcadia-eternity/arcadia-eternity/commit/959fe529492fa1e5abc2b9bd9e408c30921dc921))


### 🐛 Bug Fixes

* **ci:** 更新 Toy 离线 SDK 摘要并复用已校验的缓存 ([c2cae0b](https://github.com/arcadia-eternity/arcadia-eternity/commit/c2cae0b1c4ea79add03d96fc0a1f91f428fae2bc))


### 📚 Documentation

* 说明远征通关奖章的计数和旧档兼容规则 ([9d30d92](https://github.com/arcadia-eternity/arcadia-eternity/commit/9d30d929365c4493c99bb46e54030acfd733b657))

## [7.17.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.16.0...arcadia-eternity-v7.17.0) (2026-12-30)


### ✨ Features

* **expedition:** 为斗鸡场加入哈基米与圆头耄耋对战和叮咚鸡与休咻接力赛 ([59a6ca2](https://github.com/arcadia-eternity/arcadia-eternity/commit/59a6ca2fb0779b3d131c074a0bf7cdfad2d7e96b))
* **expedition:** 为斗鸡场练习生的篮球命中加入鼓点 ([5c9817c](https://github.com/arcadia-eternity/arcadia-eternity/commit/5c9817c8e97a4aebdf1389146e43537fca5e4ca4))
* **expedition:** 为斗鸡场练习生的铁山靠加入音效 ([175a6ff](https://github.com/arcadia-eternity/arcadia-eternity/commit/175a6fff7f14e0e245e2bd73417dbafc2dec7a8c))
* **expedition:** 支持从剪贴板导入存档 ([8e9d8e1](https://github.com/arcadia-eternity/arcadia-eternity/commit/8e9d8e1598dd663f04753d0d73db2f9cebcb152b))


### ⚡ Performance Improvements

* **web:** compact doubles marks and share on-demand battle details ([da5e082](https://github.com/arcadia-eternity/arcadia-eternity/commit/da5e08235859cc5758f7918f18597ffe5a07c229))
* **web:** update battle logs incrementally and align dual element displays ([e0c6717](https://github.com/arcadia-eternity/arcadia-eternity/commit/e0c6717e716af671bb8492f3e7200d1f4718f4a5))

## [7.16.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.15.4...arcadia-eternity-v7.16.0) (2026-12-29)


### ✨ Features

* **expedition:** add the Sandclaw chicken arena with AI bouts and wagers ([e4cbb88](https://github.com/arcadia-eternity/arcadia-eternity/commit/e4cbb880ef767d87c95caf543e57708e13f2acf6))
* **expedition:** balance counters and signature combos for eight guardians and Satan ([427b945](https://github.com/arcadia-eternity/arcadia-eternity/commit/427b9454c50b8072fafcdc9bdc816dd51ee6bebb))
* **expedition:** coordinate doubles combos and tailor event challenge AI ([0c41088](https://github.com/arcadia-eternity/arcadia-eternity/commit/0c410888b1a9df5de56456ce4d1f5001eb4da07c))
* **expedition:** give SPT bosses level-aware tactics and signature combos ([9b4184a](https://github.com/arcadia-eternity/arcadia-eternity/commit/9b4184ad12bdc4c2f7762fc16963f584ce7c5c5a))
* **expedition:** let Joseph, Shadow, Claw and Wing weigh counters against combos ([363844c](https://github.com/arcadia-eternity/arcadia-eternity/commit/363844cd3c4a8b9887911918d5b72e91296e4656))
* **expedition:** let players continue after losing to Ray or Kaiser in sparring ([c454531](https://github.com/arcadia-eternity/arcadia-eternity/commit/c454531e12c6fc57775a82127f54ba68db28276d))
* **expedition:** save rage for stronger attacks and rework Kaiser's special moves ([ce6ef52](https://github.com/arcadia-eternity/arcadia-eternity/commit/ce6ef52573678c8bef9c34b5cdf2450fe5a6849b))
* **expedition:** score move synergies and script Ray’s event duels ([bc45418](https://github.com/arcadia-eternity/arcadia-eternity/commit/bc45418c6ceefb1aae42b95648cc2b658179b37b))
* **expedition:** start with an empty party and offer the last departure lineup ([1a2b6ed](https://github.com/arcadia-eternity/arcadia-eternity/commit/1a2b6ed9ade71e0b3cd4938658402fb56d3f6660))
* **expedition:** vary shop stock and refresh multi-battle rage potions ([f7c588d](https://github.com/arcadia-eternity/arcadia-eternity/commit/f7c588dcabfeb05a797f8cde520e7d2b1a42dda1))
* **web-ui:** support custom spectator actions and seamless battle transformations ([6ba63f3](https://github.com/arcadia-eternity/arcadia-eternity/commit/6ba63f3c294e83e8ef83644c6df43f0a299fdf7b))
* **web:** adapt media preload concurrency and validate Toy archive files ([e1e1019](https://github.com/arcadia-eternity/arcadia-eternity/commit/e1e10197a2d075179bcc2ee89d5bb6c687a50134))


### 🐛 Bug Fixes

* **content:** require compatible hosts and SDK for base effects ([1099fe6](https://github.com/arcadia-eternity/arcadia-eternity/commit/1099fe6bd31ab528b59f1c5744c45df4b5057854))
* **expedition:** align Ray's shout bubble with his face ([297f0e6](https://github.com/arcadia-eternity/arcadia-eternity/commit/297f0e60887abcb3ccacda30947d3d87004c0ceb))
* **expedition:** allow confirmed repair of damaged cloud save progress ([1e534d5](https://github.com/arcadia-eternity/arcadia-eternity/commit/1e534d5614d3fe065d0c8a1f291b933dd7625da1))
* **expedition:** highlight scanner readings above collection records ([4b9ab0f](https://github.com/arcadia-eternity/arcadia-eternity/commit/4b9ab0f57dae9678b67cb43e244e682865bcd127))
* **expedition:** preserve new move choices while spectating arena bouts ([423de5d](https://github.com/arcadia-eternity/arcadia-eternity/commit/423de5db0fa624311b7ab02a59c548654d0b8c64))
* **expedition:** recognize unchanged saves across cloud progress migrations ([781cf6b](https://github.com/arcadia-eternity/arcadia-eternity/commit/781cf6b46780ae2823bd3f4d37ee7e85f0cee53f))
* **expedition:** require level 60 to learn any climax move ([29ebae2](https://github.com/arcadia-eternity/arcadia-eternity/commit/29ebae23047c81174e556fa794ec6aa7fa98a28a))
* **expedition:** shorten the trainee act to three turns and recalibrate arena odds ([d435c55](https://github.com/arcadia-eternity/arcadia-eternity/commit/d435c55c213ed9320e9630ff139afd0729e659cd))


### 📚 Documentation

* clarify the track doubles encounter and Kaiyi climax requirement ([858868f](https://github.com/arcadia-eternity/arcadia-eternity/commit/858868f4bf762ca6be3147e1b36ddd8033bc8d90))
* describe SPT boss tactics and counterplay ([7c101e8](https://github.com/arcadia-eternity/arcadia-eternity/commit/7c101e8043504478f57e7b331d68f8f39c470706))
* describe the remaining guardians' and Satan's battle tactics ([ec77d41](https://github.com/arcadia-eternity/arcadia-eternity/commit/ec77d414b80b1edf49f41814032779a1644b899a))
* **expedition:** document modifier timing and retired save fields ([f213d55](https://github.com/arcadia-eternity/arcadia-eternity/commit/f213d553e08bba0cbaf3fbeb4343388571224b9a))
* explain expedition boss counterplay and signature combos ([6b1ad52](https://github.com/arcadia-eternity/arcadia-eternity/commit/6b1ad5201ca5569977df8da61bb87d701e661fd9))
* explain expedition cloud sync and recovery rules ([c459d54](https://github.com/arcadia-eternity/arcadia-eternity/commit/c459d54ee4925986e76266acb57f5c7253f02562))


### ♻️ Code Refactoring

* **expedition:** share three-way cloud save sync across Lamp and Toy ([706d589](https://github.com/arcadia-eternity/arcadia-eternity/commit/706d5897d54809cc3e30ce181221369252b5cf3b))
* **expedition:** unify encounter rules for events and bosses ([f4855ba](https://github.com/arcadia-eternity/arcadia-eternity/commit/f4855ba974c911f388ae5c9d3e6293cfa8d5d270))
* **expedition:** unify persistent modifiers and their lifecycle ([7ed7f5e](https://github.com/arcadia-eternity/arcadia-eternity/commit/7ed7f5e3bde582e5f371ca369b57776594e02bd0))

## [7.15.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.15.3...arcadia-eternity-v7.15.4) (2026-12-29)


### 🐛 Bug Fixes

* **battle:** enforce decision deadlines, release phases and replay changing rosters ([baeb202](https://github.com/arcadia-eternity/arcadia-eternity/commit/baeb202e2d3a156298693cc7b96510affe8f8092))
* **build:** retain verified upstream notices and flag distribution reviews ([9a18f2e](https://github.com/arcadia-eternity/arcadia-eternity/commit/9a18f2e366591ae3cf265c8c0010f75ee9bec6ee))
* **ci:** cover workspace regressions and promote only current verified images ([e0378dd](https://github.com/arcadia-eternity/arcadia-eternity/commit/e0378dd318d53898b166bf232c8c38a6ed201f1e))
* **content:** validate and share prepared materials and bound authoring jobs ([b39bd41](https://github.com/arcadia-eternity/arcadia-eternity/commit/b39bd41bbb158d92f61d3708cc2bc3dd5676ffc5))
* **deps:** respect minimatch expansion APIs and declare expedition metadata ([661651d](https://github.com/arcadia-eternity/arcadia-eternity/commit/661651d32f2009a73f665aba71517b7236ffaf7d))
* **desktop:** isolate management windows and release content leases and stale sessions ([e1a60c5](https://github.com/arcadia-eternity/arcadia-eternity/commit/e1a60c50567a246e0d4ea209394d787fe6dea9fb))
* **desktop:** verify mounted and installed signatures and wait for bundled content ([c1e0460](https://github.com/arcadia-eternity/arcadia-eternity/commit/c1e046084a7d0811b17737b8a43d2d403e23c0da))
* **expedition:** bound orphan shard retention when a Toy clock runs ahead ([816033d](https://github.com/arcadia-eternity/arcadia-eternity/commit/816033ddc610fbb6623a39b96e5f669eaad9091e))
* **expedition:** compare merged progress with the published Toy branch ([2a6f7c2](https://github.com/arcadia-eternity/arcadia-eternity/commit/2a6f7c26c67cbb51c66302f4ab3f119200ffde5a))
* **expedition:** coordinate Toy publishers before switching cloud generations ([c5d75f0](https://github.com/arcadia-eternity/arcadia-eternity/commit/c5d75f0a388d8b94f24b09ef8fcbf26bea30b675))
* **expedition:** protect restored saves, recover stalled battles and keep market offers ([45ad82e](https://github.com/arcadia-eternity/arcadia-eternity/commit/45ad82e0573c62ec5f488640f298b01ffb0b411a))
* **expedition:** 移除影灵的幻视及其他首领的出招预告 ([da3d8de](https://github.com/arcadia-eternity/arcadia-eternity/commit/da3d8de6a13b5ee1b8498fbebe9ba8cfd32db7f4))
* **multiplayer:** recover interrupted battles and enforce P2P lifecycle and timer limits ([f4feae9](https://github.com/arcadia-eternity/arcadia-eternity/commit/f4feae9dcabfc6e40a99343103701e873f30a0f5))
* **ops:** verify host deployment helper and support atomic upgrades ([3131c92](https://github.com/arcadia-eternity/arcadia-eternity/commit/3131c9260e10f663aeeb900795e0205e34b49b40))
* **p2p:** handle early ICE candidates and honor explicit room STUN settings ([d63de90](https://github.com/arcadia-eternity/arcadia-eternity/commit/d63de90a0452c35ad75712238b574f7e4155c61e))
* **p2p:** let the battle guard finish interrupted sessions without surrender ([591f160](https://github.com/arcadia-eternity/arcadia-eternity/commit/591f160c110b641ce49578b27698c8c5d3b8c4a9))
* **profile:** guard revisions across repairs and preserve exact backup bytes ([4b22eda](https://github.com/arcadia-eternity/arcadia-eternity/commit/4b22edaa7a54876f294c1c6128421c6a754190d4))
* **server:** protect restores, reconcile operations and bound room and account admission ([b4a00a6](https://github.com/arcadia-eternity/arcadia-eternity/commit/b4a00a6a174854d18158ab4d348ba1d0b56b237a))
* **ui:** preserve local drafts, reports and settings through cancellation and storage failures ([0f9a1b1](https://github.com/arcadia-eternity/arcadia-eternity/commit/0f9a1b18d662d2c908bf69401794d3ea679861f8))
* **web-ui:** 修正双打对方主副位头像朝向 ([8b0230b](https://github.com/arcadia-eternity/arcadia-eternity/commit/8b0230b7e5124224f17968f37eab14ec5e28385f))
* **web:** verify offline updates, deduplicate shipped packs and recover media caches ([3e7fb40](https://github.com/arcadia-eternity/arcadia-eternity/commit/3e7fb403827df150f79266d24036fbe19b349b04))


### ⚡ Performance Improvements

* **web:** parse startup and expedition displays in cancellable batches ([8aaed04](https://github.com/arcadia-eternity/arcadia-eternity/commit/8aaed04114acb4ca467554d47a3f7a87880b41a1))


### 📚 Documentation

* **expedition:** 同步守护兽选招与实战验收说明 ([f68cc48](https://github.com/arcadia-eternity/arcadia-eternity/commit/f68cc48a667b6c1dc5732a538e188c10de00626a))

## [7.15.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.15.2...arcadia-eternity-v7.15.3) (2026-12-28)


### 🐛 Bug Fixes

* **web-ui:** 联网优先加载最新网页，协议落后时提示更新客户端 ([07c90cc](https://github.com/arcadia-eternity/arcadia-eternity/commit/07c90cc2e910b60c2db7a8baa4db1a63df74e3c7))

## [7.15.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.15.1...arcadia-eternity-v7.15.2) (2026-12-28)


### 🐛 Bug Fixes

* **battle:** 双打战败精灵和血条保留至替换，避免升位时闪回立绘 ([e96773c](https://github.com/arcadia-eternity/arcadia-eternity/commit/e96773c5c789a752db14ea0b90791a3f7bee3644))
* **expedition:** 读档时保留额外字段，保存和导出时再清理 ([68468cb](https://github.com/arcadia-eternity/arcadia-eternity/commit/68468cb614f6f002b026a4188a83fee70f7c5518))

## [7.15.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.15.0...arcadia-eternity-v7.15.1) (2026-12-28)


### 🐛 Bug Fixes

* **content:** 更新三个官方环境和远征的社区包，带入双打修复 ([18f1f2b](https://github.com/arcadia-eternity/arcadia-eternity/commit/18f1f2ba99ac189244fb93b6b38db23d14dc81c4))
* **expedition:** 读档时忽略多余字段，保留各个槽位的远征进度 ([aa1bdc9](https://github.com/arcadia-eternity/arcadia-eternity/commit/aa1bdc929415fa755b2c872d984f35a7955dacbf))
* **web:** 恢复受击和必杀时整个战斗界面的震屏效果 ([a3f2ce0](https://github.com/arcadia-eternity/arcadia-eternity/commit/a3f2ce00c15a2990649205d3125f0b0f9f53b477))

## [7.15.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.14.3...arcadia-eternity-v7.15.0) (2026-12-28)


### ✨ Features

* **base:** 加入伊达和伊鲁达并接入远征出发与蛋池 ([96897ea](https://github.com/arcadia-eternity/arcadia-eternity/commit/96897ea195e57631b8c2d14ad62721b934223b0d))
* **base:** 添加御三家工坊封面并在构建时生成缩略图 ([244f2ec](https://github.com/arcadia-eternity/arcadia-eternity/commit/244f2ec54fdcbce5d500e6fb754193f86612a706))
* **battle:** 支持公开印记计数和读取对手克制倍率 ([aea4c55](https://github.com/arcadia-eternity/arcadia-eternity/commit/aea4c55057732881d0e9fed8059469d3824ada7d))
* **battle:** 支持双打场上合体和效果控制的共同行动、怒气与解体 ([eae1c7c](https://github.com/arcadia-eternity/arcadia-eternity/commit/eae1c7cd5850092b6442270c8db61be1d6c21841))
* **battle:** 支持环境双属性与效果驱动的合体、冻结和解体 ([bb4dfe9](https://github.com/arcadia-eternity/arcadia-eternity/commit/bb4dfe9d595c97fa8dc9418234284d3e51a05c80))
* **battle:** 支持环境配置的本地与联机双打及主副位战斗界面 ([#487](https://github.com/arcadia-eternity/arcadia-eternity/issues/487)) ([a43d3e3](https://github.com/arcadia-eternity/arcadia-eternity/commit/a43d3e37f8a601081bdb03ef7228e49938b70db4))
* **expedition:** add clipboard fallback for local save exports ([06e714d](https://github.com/arcadia-eternity/arcadia-eternity/commit/06e714d32b10dfb4cf84999bbd7fb5e600f0f4d4))
* **expedition:** lock quality rerolls for shelf offers ([8787682](https://github.com/arcadia-eternity/arcadia-eternity/commit/878768281bbc23c516d8410148426d9339ce8d6f))
* **expedition:** show party genders and let players select captured genders ([9fba6be](https://github.com/arcadia-eternity/arcadia-eternity/commit/9fba6be350492bcc35474b4f1464c92a1c177b16))
* **expedition:** 凯伊仅选已装备招式，个体值逐项取高并继承炎帝特性 ([2d714ff](https://github.com/arcadia-eternity/arcadia-eternity/commit/2d714ff648cf48e0e0b3e5864e9920e24e1bf78a))
* **expedition:** 凯伊自动同步换招、继承双纹章并完善合体展示 ([1aadde3](https://github.com/arcadia-eternity/arcadia-eternity/commit/1aadde3f8ae62ce2301448de450dab84d9305fac))
* **expedition:** 加入固定友军双打和「最后一盏灯」护送事件 ([aad5f41](https://github.com/arcadia-eternity/arcadia-eternity/commit/aad5f41db1bade8795bd6973e08a1fe939a2bbf8))
* **expedition:** 加入雷鸣炎破之战、凯伊合体配招与影灵兽重逢事件 ([dfff6bd](https://github.com/arcadia-eternity/arcadia-eternity/commit/dfff6bdb5fa6748931e7f8c87c92db627921181e))
* **expedition:** 地月氏族改用《寂灭序曲 战斗》 ([c8a91ed](https://github.com/arcadia-eternity/arcadia-eternity/commit/c8a91ed255dc2ae8ae6437dcb2c24de32f5dc4ff))
* **expedition:** 完善影灵兽试炼的影钩连招、追踪结算与战斗预告 ([6de8d29](https://github.com/arcadia-eternity/arcadia-eternity/commit/6de8d29bc6b417a6f0be56a728d1097a1b229b1c))
* **expedition:** 将双子之门改为限选两只精灵的双打挑战 ([7c7ca16](https://github.com/arcadia-eternity/arcadia-eternity/commit/7c7ca16439d213f82b7f00213d84ab6029703bf9))
* **expedition:** 将影灵兽移至暗影氏族试炼并兼容旧入侵委托 ([a8df5d3](https://github.com/arcadia-eternity/arcadia-eternity/commit/a8df5d3d23d3c5763c8084c2d9828e9e6455d4b2))
* **expedition:** 展示进化条件，修复图鉴与整备的印记悬浮和触屏详情 ([dceaf8d](https://github.com/arcadia-eternity/arcadia-eternity/commit/dceaf8db533b7f2b1d6287feae9e5cf4993fdd07))
* **expedition:** 护送战允许六只精灵参战，全倒后首发以 1 HP 复活 ([5d0509a](https://github.com/arcadia-eternity/arcadia-eternity/commit/5d0509abaa115d90fb1b8f4112fbd160956a3eb6))
* **expedition:** 按本场排序确定限员事件的出战精灵 ([20987c9](https://github.com/arcadia-eternity/arcadia-eternity/commit/20987c9c432a58d9be66d511b9a6f05973f3aa97))
* **expedition:** 按进化分支继承伊特隐技并调整精元权重 ([bb93d42](https://github.com/arcadia-eternity/arcadia-eternity/commit/bb93d42dabffb9c2209ee61338138af7989ab3d7))
* **expedition:** 接入幻灵骑士团与伊鲁达的两场双打事件 ([2f4a9e5](https://github.com/arcadia-eternity/arcadia-eternity/commit/2f4a9e5db41d5309b8b2f2fc3ef8c6a38d937462))
* **expedition:** 支持用家族糖果解锁普通和稀有隐技并展示糖果来源 ([9ee448f](https://github.com/arcadia-eternity/arcadia-eternity/commit/9ee448f255b34759a1989649d10933a8787e1f18))
* **expedition:** 普通野战支持双打、整队捕捉和三种花蜜诱饵 ([b1b6fb9](https://github.com/arcadia-eternity/arcadia-eternity/commit/b1b6fb9b72e5b4fe876a35ec473991b178ecb074))
* **expedition:** 水脉守卫战改为与耐普图隆并肩防守三回合 ([6449575](https://github.com/arcadia-eternity/arcadia-eternity/commit/6449575c9a8368fcc2cb16d2b9ae783993166a8f))
* **expedition:** 用事件累计五胜并解锁战伊特替代伊特大乱斗的终章条件 ([f4bba9e](https://github.com/arcadia-eternity/arcadia-eternity/commit/f4bba9e17a78d247a08db8ede55a93663f84c63e))
* **expedition:** 用独立名单控制基础包和社区包的可用精灵形态 ([2e3b91b](https://github.com/arcadia-eternity/arcadia-eternity/commit/2e3b91bc2bdcea59b06b90aa8961bd69f368d507))
* **expedition:** 第六章保底邀战解锁凯伊，随机复战奖励高级扭蛋券和糖果 ([4d628ea](https://github.com/arcadia-eternity/arcadia-eternity/commit/4d628eae38690386cf4540fce881fabd06144ee5))
* **expedition:** 补齐伊鲁达四个隐藏技能的解锁条件 ([ff9c5ef](https://github.com/arcadia-eternity/arcadia-eternity/commit/ff9c5ef337df0a1d58d7e5c46cee2ef97021139e))
* **expedition:** 补齐新增事件的场景、人物与道具美术 ([f34e473](https://github.com/arcadia-eternity/arcadia-eternity/commit/f34e473dbd718fa3028bfc9e3fd943f22442bcbc))
* **expedition:** 训练师掉落三主宠精元蛋，通关时给全队发放糖果 ([04ecfda](https://github.com/arcadia-eternity/arcadia-eternity/commit/04ecfda625f48508b9e95a7a6ee9fe914790af01))
* **web-ui:** 为灯泡和远征添加调试信息导出 ([8886181](https://github.com/arcadia-eternity/arcadia-eternity/commit/88861817888141c50a7634cd6747b55895e86c3b))
* **web:** 为灯泡和远征添加赞助入口与感谢名单 ([871c108](https://github.com/arcadia-eternity/arcadia-eternity/commit/871c108bd1e7adb457df0e4202078a5a022d9462))
* **web:** 在赞助弹窗添加财务公示账本链接 ([a3cfdc0](https://github.com/arcadia-eternity/arcadia-eternity/commit/a3cfdc0466132ee26eadd929c7bd3bd28a7cea31))
* **web:** 支持本地对战临时附加内容包并提供独立训练沙包 ([bc3f28a](https://github.com/arcadia-eternity/arcadia-eternity/commit/bc3f28af54a105a45163053cf3952d08e0ce8aed))
* **web:** 统一官网与远征 Toy 的浏览器最低版本和升级提示 ([5af0d74](https://github.com/arcadia-eternity/arcadia-eternity/commit/5af0d74a423870c8422a6e6faeac4017ac7f6f05))


### 🐛 Bug Fixes

* **ci:** 补齐基础包封面缩略图并避免过期任务更新发行 PR ([4b7c594](https://github.com/arcadia-eternity/arcadia-eternity/commit/4b7c5945b5fee561db8ede19625809b9e3229f4d))
* **content:** 限制合体基础包及配套环境的最低引擎和 SDK 版本 ([2b9d35c](https://github.com/arcadia-eternity/arcadia-eternity/commit/2b9d35c5712ce9b72ba4fa5304597bdcdce73074))
* **expedition:** preserve Lulu level evolution ([87ffc96](https://github.com/arcadia-eternity/arcadia-eternity/commit/87ffc9641e9db9660c05929cbf695871414dbed0))
* **expedition:** require a warm heart to recruit Lulu and clarify hourglass rewards ([9c6446f](https://github.com/arcadia-eternity/arcadia-eternity/commit/9c6446fee7ee2a5d9c6f61358971bbf7e479db40))
* **expedition:** 允许放弃招式改造和学习力分配 ([693c13c](https://github.com/arcadia-eternity/arcadia-eternity/commit/693c13c557f5e56f3796a2011de928de76dbd13c))
* **expedition:** 在图鉴中隐藏已获得终章首领的招募条件 ([4080d44](https://github.com/arcadia-eternity/arcadia-eternity/commit/4080d44fac0476b2414ec3d5c652519654457795))
* **expedition:** 将伊达和幽冥的初始出发费用上调至 4 费 ([c82735a](https://github.com/arcadia-eternity/arcadia-eternity/commit/c82735a2f1bbf4716278f0040d571d4644b869e4))
* **expedition:** 将存档合理性校验移到开发审计 ([bdb2153](https://github.com/arcadia-eternity/arcadia-eternity/commit/bdb21538cb8da79c8540bef75be10348aa49ddff))
* **expedition:** 将影灵的幻视的初始出发费用上调至 8 费 ([711838a](https://github.com/arcadia-eternity/arcadia-eternity/commit/711838a71f302f153602ddd36812517400e74681))
* **expedition:** 按实际效果修正遗物和宝石描述，保留商店预览中的使用限制 ([6fb1339](https://github.com/arcadia-eternity/arcadia-eternity/commit/6fb133979f406eadfe30aaed1dddde8d544ec173))
* **expedition:** 按家族配置显示远征图鉴中的进化顺序 ([1b888c9](https://github.com/arcadia-eternity/arcadia-eternity/commit/1b888c9c3b3dbd812fdfd76b4bb659411a56247d))
* **expedition:** 独立维护凯伊和合体必杀技，修复 Toy 预览资源显示 ([f2fea5c](https://github.com/arcadia-eternity/arcadia-eternity/commit/f2fea5c8578ebab1c8bbb9aca7e007a8a4f4bb64))
* **expedition:** 补齐暗影氏族试炼的影月林场景 ([6177a1d](https://github.com/arcadia-eternity/arcadia-eternity/commit/6177a1d82fea1ca5e2cd57ca0a2fb800549d3b37))
* **expedition:** 返回营地时同步退出已结算的战斗视图 ([cadd933](https://github.com/arcadia-eternity/arcadia-eternity/commit/cadd933962de79d5a2b0d960cb777db3d75ea45d))
* **toy:** 从赞助弹窗构建中移除网页收款配置 ([b9b8a8c](https://github.com/arcadia-eternity/arcadia-eternity/commit/b9b8a8c30bf48b605d1c89ab55190972a48bca5c))
* **web:** 在图鉴和战斗中补充社区技能描述引用的印记 ([b2cb998](https://github.com/arcadia-eternity/arcadia-eternity/commit/b2cb9988502f5461b706d46aba2a847e6f4f9d5b))
* **web:** 提醒赞助者付款时备注昵称或匿名 ([45437a1](https://github.com/arcadia-eternity/arcadia-eternity/commit/45437a124ed3e27b4cb747c6941e9d0d719f682e))
* 修复远征存档、护盾与学习力交互，清理开发期兼容逻辑 ([d54d42c](https://github.com/arcadia-eternity/arcadia-eternity/commit/d54d42c272c34534b00bb7c6d4b41d61563be391))


### 📚 Documentation

* describe Lulu recruitment and hourglass rewards ([28441d6](https://github.com/arcadia-eternity/arcadia-eternity/commit/28441d69b3087d1748bc14d0351b0b158775bcdc))
* **expedition:** 记录暗影氏族试炼和招募验收结果 ([459c55d](https://github.com/arcadia-eternity/arcadia-eternity/commit/459c55d907285a471c2cff84b3c5a044e0ae2015))
* **expedition:** 说明分支隐技继承和精元孵化规则 ([b303d51](https://github.com/arcadia-eternity/arcadia-eternity/commit/b303d512de8b688a5d326c9cf33a7ddd07bfb331))
* 区分 SDK 依赖跟进与社区包自身升版 ([ff5e903](https://github.com/arcadia-eternity/arcadia-eternity/commit/ff5e9037bbdde4a797178dd52ccf2c224f8591e4))
* 按实际依赖跟进 SDK 发布后的社区包测试 ([84fd0ad](https://github.com/arcadia-eternity/arcadia-eternity/commit/84fd0ad1ad6413be3fba1a8d4694112d15d045f4))
* 明确复刻精灵时己方增益的换场保留规则 ([fc1fcbc](https://github.com/arcadia-eternity/arcadia-eternity/commit/fc1fcbcb0a71dc52d7c41a97ff7d33fc98f2d04a))
* 明确社区包测试依赖和离线环境锁的检查方式 ([ea78b34](https://github.com/arcadia-eternity/arcadia-eternity/commit/ea78b34235329f21ce48a60fa153d1f2158d1fa8))
* 更新双子之门的出战和结算规则 ([d023ff9](https://github.com/arcadia-eternity/arcadia-eternity/commit/d023ff91c94c3f748f45570485edfd590f92f6e5))
* 更新合体搭档选择和双打补位规则 ([3e33ec3](https://github.com/arcadia-eternity/arcadia-eternity/commit/3e33ec345685c927ae885f3dd2e9e3fef90025f8))
* 更新水脉守卫战的友军双打和招募规则 ([3be2556](https://github.com/arcadia-eternity/arcadia-eternity/commit/3be255641d97b521ed4551bd9cc0610192af12e2))
* 更新远征存档恢复规则和开发说明 ([4bdd54e](https://github.com/arcadia-eternity/arcadia-eternity/commit/4bdd54eec21163504f244fad300d83849ccf83e9))
* 更新远征宝石列表和抽取权重，标明初版验收记录 ([64648fb](https://github.com/arcadia-eternity/arcadia-eternity/commit/64648fb0893e494f926db04a3c7e53049323e57d))
* 补充本地对战临时附加包和训练沙包用法 ([69a9cdb](https://github.com/arcadia-eternity/arcadia-eternity/commit/69a9cdb89b8d93d91cec73e94b4a968450589cf4))
* 记录伊鲁达与幻灵骑士团的剧情分支和双打规则 ([999b4fd](https://github.com/arcadia-eternity/arcadia-eternity/commit/999b4fdca23a87960424d38dd6d5ee67c74c8821))
* 记录影灵兽试炼的分章战绩、出招统计与招募验收 ([73e1ee7](https://github.com/arcadia-eternity/arcadia-eternity/commit/73e1ee7726bebf8c82c6adb8e82a793ddab6ba3a))
* 记录远征事件新增美术的原始出处和导出方式 ([3a8b016](https://github.com/arcadia-eternity/arcadia-eternity/commit/3a8b016467f696515a6c9bdd310bf556f1000774))
* 记录远征糖果来源和隐技兑换规则 ([e9e75db](https://github.com/arcadia-eternity/arcadia-eternity/commit/e9e75db1546981cb9014737d31e78edaccb56aa2))
* 说明 SDK 独立发行和依赖最小范围更新规则 ([ba65339](https://github.com/arcadia-eternity/arcadia-eternity/commit/ba653398e80199e7c2f8a0752e6c53bf1350f772))
* 说明印记公开计数和实例存储的用法 ([196e404](https://github.com/arcadia-eternity/arcadia-eternity/commit/196e4047ef5e382b1a56865b523ddcbe668d31a1))
* 说明双属性回退与合体、解体效果的编写方式 ([63c7560](https://github.com/arcadia-eternity/arcadia-eternity/commit/63c75601453f547434b7a2e356540319e3626e5b))
* 说明双打升位时机与追击目标规则 ([46763ae](https://github.com/arcadia-eternity/arcadia-eternity/commit/46763aefeea15cb032788b6b65b80a9c3c8cf4e6))
* 说明双打场上合体的选招、站位与怒气规则 ([7e2929a](https://github.com/arcadia-eternity/arcadia-eternity/commit/7e2929af7278d3b7d7b024f66c3b37961cd13970))
* 说明双打怒气效果的目标与计时规则 ([ed567be](https://github.com/arcadia-eternity/arcadia-eternity/commit/ed567be80d6bdee172b6f6630024118369c6ef24))
* 说明双打效果如何区分搭档和对手 ([87ebb1e](https://github.com/arcadia-eternity/arcadia-eternity/commit/87ebb1ea85ffd9364cd3f21e5d2df99c318c8c3c))
* 说明官方环境的单属性规则和合体触发方式 ([557c5b9](https://github.com/arcadia-eternity/arcadia-eternity/commit/557c5b9e17c3c648ab2fd8a6927208660d4d8e49))
* 说明护送战出战人数和全倒后的复活规则 ([1bfad13](https://github.com/arcadia-eternity/arcadia-eternity/commit/1bfad131588583bafb908836182692f3ecff9618))
* 说明标准远征独立开启双属性 ([56261f5](https://github.com/arcadia-eternity/arcadia-eternity/commit/56261f5817bc7eff908308fa5768421e36410ec8))
* 说明玩家存档与开发审计的边界 ([3475901](https://github.com/arcadia-eternity/arcadia-eternity/commit/3475901fed4158f916fad56fc389b6de2e5194b0))
* 说明远征专属数据和等级适配的维护范围 ([f74cb17](https://github.com/arcadia-eternity/arcadia-eternity/commit/f74cb17668151ae994c055d806c50bfed28a781e))
* 说明远征友军出战与护送事件结算规则 ([f2da33a](https://github.com/arcadia-eternity/arcadia-eternity/commit/f2da33a317fd0cbdadbb2989c6c55bf8e3fb371a))
* 说明远征训练师掉蛋与全队通关糖果规则 ([a32889b](https://github.com/arcadia-eternity/arcadia-eternity/commit/a32889b7e59617ce4a2f049ce6a83d1b31bcb604))
* 说明远征限员战斗的排序和出战规则 ([aeb335d](https://github.com/arcadia-eternity/arcadia-eternity/commit/aeb335da9e5a4514b4e5667a91d87aa98a6d14e4))


### ♻️ Code Refactoring

* **battle:** 由效果选择合体搭档，统一只占一个出战位 ([2b52585](https://github.com/arcadia-eternity/arcadia-eternity/commit/2b52585b4d5e369b113f9152a9ed42b20ed2b908))
* **battle:** 移除合体环境开关，由效果直接触发合体 ([dda926c](https://github.com/arcadia-eternity/arcadia-eternity/commit/dda926ce695ac7f638c854d835cb61d447fc964c))
* **expedition:** 抽象合体配招与双人挑战，将凯伊规则移入内容包 ([117f064](https://github.com/arcadia-eternity/arcadia-eternity/commit/117f064d0469a56b8783d99323590f8e0423ccdd))
* **expedition:** 精简两场护送事件的选项文案 ([033f60e](https://github.com/arcadia-eternity/arcadia-eternity/commit/033f60e62f17e9ee3dfdb810390534535e5f503a))
* **expedition:** 精简事件选项文案，避免提前透露后续剧情 ([ffa3b1c](https://github.com/arcadia-eternity/arcadia-eternity/commit/ffa3b1cc219d5ad544a90031d9bad9b7dc0c89bf))

## [7.14.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.14.2...arcadia-eternity-v7.14.3) (2026-12-25)


### 🐛 Bug Fixes

* **expedition:** omit archive history from cloud saves ([ed1bcb0](https://github.com/arcadia-eternity/arcadia-eternity/commit/ed1bcb0620df695208e35ad77ce9a6af0edb33b1))

## [7.14.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.14.1...arcadia-eternity-v7.14.2) (2026-12-25)


### 🐛 Bug Fixes

* **expedition:** shard Toy cloud saves ([494a4d0](https://github.com/arcadia-eternity/arcadia-eternity/commit/494a4d09e4e9417e8486a0cd9df89f4d7dbddfcf))
* **expedition:** surface Toy cloud write errors ([cedbc2d](https://github.com/arcadia-eternity/arcadia-eternity/commit/cedbc2d7e145f730e22eafc1dfb506c7a8b25434))
* **web:** apply service worker updates safely ([5135331](https://github.com/arcadia-eternity/arcadia-eternity/commit/51353311cf4c1c7287e95b4e0c26de0ad6e35bfe))

## [7.14.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.14.0...arcadia-eternity-v7.14.1) (2026-12-24)


### 🐛 Bug Fixes

* **expedition:** adapt event recruitment to mobile ([9cc3135](https://github.com/arcadia-eternity/arcadia-eternity/commit/9cc313530d1d99f40e2bd408e10acb9fd4e0c62f))
* **expedition:** offer chip evolution moves immediately ([499f8b9](https://github.com/arcadia-eternity/arcadia-eternity/commit/499f8b94ccf4e074dad957fb44540230bbaf3f71))
* **web:** show mark descriptions on touch ([c0a5cc6](https://github.com/arcadia-eternity/arcadia-eternity/commit/c0a5cc630939147644444f4ed44a7297c28f4fe4))

## [7.14.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.13.2...arcadia-eternity-v7.14.0) (2026-12-24)


### ✨ Features

* **expedition:** add type matchups to the field guide and battles ([fc419fe](https://github.com/arcadia-eternity/arcadia-eternity/commit/fc419fefadb5d81b8256e2e4f8ab46282239a01e))
* **expedition:** allow clan revisits and open regional crossings from chapter three ([e687319](https://github.com/arcadia-eternity/arcadia-eternity/commit/e687319f93fc97b1d544802d3b76735d6d133906))
* **expedition:** keep local Toy save history and merge compatible cloud branches ([a63847f](https://github.com/arcadia-eternity/arcadia-eternity/commit/a63847f49ac5017199774143f8f2e250564f0219))
* **expedition:** reorder equipped skills during team preparation ([970a465](https://github.com/arcadia-eternity/arcadia-eternity/commit/970a465c5215ae7ec9d99a281883d39156fcc722))
* **expedition:** show ability and emblem effects in team preparation ([91a48fd](https://github.com/arcadia-eternity/arcadia-eternity/commit/91a48fdc10990b7bf2f3af82653989e54c6eec8b))


### 🐛 Bug Fixes

* **expedition:** let players leave camp without taking an action ([085b2b9](https://github.com/arcadia-eternity/arcadia-eternity/commit/085b2b97afa7d7c22103b5d4aa74ae2f5dc29394))
* **expedition:** move team event handlers out of the Vue template to fix builds ([b5ff1ee](https://github.com/arcadia-eternity/arcadia-eternity/commit/b5ff1eee29da193109a22c022f0d2d316afc2697))
* **web:** prevent nested counterattacks from blocking the next turn ([2cb38dd](https://github.com/arcadia-eternity/arcadia-eternity/commit/2cb38dd8c15a87b5f1372186ad89005c47144fff))
* **web:** restore bundled expedition item icons in Electron ([e4f9c86](https://github.com/arcadia-eternity/arcadia-eternity/commit/e4f9c86905234822e1bed61fcdb46152c4796f5e))


### 📚 Documentation

* describe expedition clan crossings and return routes ([dc0205a](https://github.com/arcadia-eternity/arcadia-eternity/commit/dc0205ac2cfee2a9df37bff34d533ff01c1cf137))
* explain Toy save recovery and conflict handling ([690f0ac](https://github.com/arcadia-eternity/arcadia-eternity/commit/690f0ac036c395b082dad6cef692cea94b916540))

## [7.13.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.13.1...arcadia-eternity-v7.13.2) (2026-12-24)


### 🐛 Bug Fixes

* **web:** check expedition search terms with the Toy input safety SDK ([b330e3e](https://github.com/arcadia-eternity/arcadia-eternity/commit/b330e3eb685cdbf5f8472c4dd4e1bb9e85075d02))

## [7.13.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.13.0...arcadia-eternity-v7.13.1) (2026-12-24)


### 🐛 Bug Fixes

* **web:** keep the desktop SWF player out of browser precaching ([393c8d9](https://github.com/arcadia-eternity/arcadia-eternity/commit/393c8d9e1a5412c6478489c4dafcd3449a980cad))
* **web:** reuse unchanged offline assets with Workbox on web and Toy ([cee817f](https://github.com/arcadia-eternity/arcadia-eternity/commit/cee817fb9760756ab4dd9d59299a491282e5a1c3))

## [7.13.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.12.0...arcadia-eternity-v7.13.0) (2026-12-24)


### ✨ Features

* **web:** make Arcadia installable and cache the web and Toy clients for offline play ([511f1be](https://github.com/arcadia-eternity/arcadia-eternity/commit/511f1be2c0f761c9d5eb5e4f9fc002cf39a4feed))

## [7.12.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.11.7...arcadia-eternity-v7.12.0) (2026-12-23)


### ✨ Features

* **web:** configure media delivery and preloading independently for client builds ([e770107](https://github.com/arcadia-eternity/arcadia-eternity/commit/e770107cd4d1f34d2b194f8a84f3073b6ec2ad25))


### 📚 Documentation

* explain client media distribution profiles ([b89259f](https://github.com/arcadia-eternity/arcadia-eternity/commit/b89259fa49d4c63426dff58d2b8999cf4f2b9230))

## [7.11.7](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.11.6...arcadia-eternity-v7.11.7) (2026-12-23)


### 🐛 Bug Fixes

* **web:** keep battle animations and commands moving when browser frames stall ([2ecc3ec](https://github.com/arcadia-eternity/arcadia-eternity/commit/2ecc3ec2dcf591a87f88cdf2bc794d49b7c9f75a))

## [7.11.6](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.11.5...arcadia-eternity-v7.11.6) (2026-12-23)


### 🐛 Bug Fixes

* **web:** use abort signal ponyfills and enforce Chrome 100 compatibility in CI ([7f3fe9e](https://github.com/arcadia-eternity/arcadia-eternity/commit/7f3fe9e48dc034d82e8fb22a4876401c0a243b3f))

## [7.11.5](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.11.4...arcadia-eternity-v7.11.5) (2026-12-23)


### 🐛 Bug Fixes

* **web:** restore expedition startup and battle workers on older WebViews ([ca6eebb](https://github.com/arcadia-eternity/arcadia-eternity/commit/ca6eebbaf3ca8d48d1a7e62ad2ef1299b715419c))

## [7.11.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.11.3...arcadia-eternity-v7.11.4) (2026-12-23)


### 🐛 Bug Fixes

* **web:** target Chrome 100 for browser builds and battle workers ([5c407d4](https://github.com/arcadia-eternity/arcadia-eternity/commit/5c407d40fcb02b0aaab904eb11922ad2a09fa5af))

## [7.11.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.11.2...arcadia-eternity-v7.11.3) (2026-12-23)


### 🐛 Bug Fixes

* **expedition:** 兼容旧版 Toy WebView 并合并预载重试进度 ([8e87f43](https://github.com/arcadia-eternity/arcadia-eternity/commit/8e87f43ce580bddd0e535738d00b110b5047c196))

## [7.11.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.11.1...arcadia-eternity-v7.11.2) (2026-12-23)


### 🐛 Bug Fixes

* **ci:** Toy 自动提审不再设置可见性 ([fbf8127](https://github.com/arcadia-eternity/arcadia-eternity/commit/fbf812715238032780bfd3a450f0849f37cddccd))
* **ci:** 回查 Toy 提审状态并重试明确的上传网络故障 ([cf7edee](https://github.com/arcadia-eternity/arcadia-eternity/commit/cf7edee3b0a95e4fe95ba2838636c628515bd0c7))
* **expedition:** 离线包内置 Toy SDK 并适配手机预览安全区 ([bc154c5](https://github.com/arcadia-eternity/arcadia-eternity/commit/bc154c5f86d847faa6ec30b2ea787aa9d33c0a5a))

## [7.11.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.11.0...arcadia-eternity-v7.11.1) (2026-12-23)


### 🐛 Bug Fixes

* **expedition:** 首屏和弹窗同步适配 Toy 容器安全区 ([85937ab](https://github.com/arcadia-eternity/arcadia-eternity/commit/85937abc044c0148fbbe70d8dd4db3c2fb5d0b8a))

## [7.11.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.10.0...arcadia-eternity-v7.11.0) (2026-12-23)


### ✨ Features

* **expedition:** 为 Toy 内置离线媒体分包并切换预览构建 ([5a6bbf6](https://github.com/arcadia-eternity/arcadia-eternity/commit/5a6bbf6d5e2126a4b88705bb3c1cd945dc70f36f))


### 🐛 Bug Fixes

* **expedition:** 直达远征时恢复服务器登录并添加账号与返回入口 ([1081379](https://github.com/arcadia-eternity/arcadia-eternity/commit/10813799c6cfd1ae9eb9012e0c8b6e6ce6a0bf68))

## [7.10.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.9.0...arcadia-eternity-v7.10.0) (2026-12-23)


### ✨ Features

* **expedition:** 按等级进化事件对手并随波次调整事件权重 ([4fac437](https://github.com/arcadia-eternity/arcadia-eternity/commit/4fac437eee0464ab4c0a6b65033c2471bc1b7741))
* **expedition:** 调整传说和神话奖池并新增十件遗物及配套图标 ([682ddd9](https://github.com/arcadia-eternity/arcadia-eternity/commit/682ddd907fd5b766adc20f097d992729f0614b53))

## [7.9.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.8.0...arcadia-eternity-v7.9.0) (2026-12-23)


### ✨ Features

* **expedition:** 增加图鉴费用和属性筛选并优化手机组队与捕捉入队布局 ([60283f0](https://github.com/arcadia-eternity/arcadia-eternity/commit/60283f06dc124614686f4eecc71f5477820daaa1))
* **expedition:** 将普通野生精灵的双加成性格总概率下调至 1% ([1346a7a](https://github.com/arcadia-eternity/arcadia-eternity/commit/1346a7a50bf5deefe2f08e2a7a8c228b331459db))
* **expedition:** 将萨兰古尔的出发费用上调至 5 ([c24b4fd](https://github.com/arcadia-eternity/arcadia-eternity/commit/c24b4fdb8b28c33b44e62aec776abc9522e9b8cc))
* **expedition:** 支持手机端收起图鉴和组队详情并在图鉴展示费用与技能 ([ab62168](https://github.com/arcadia-eternity/arcadia-eternity/commit/ab621689ee70fb9b6d30913886f7e555cff6fd78))
* **expedition:** 支持调整队伍顺序并按队伍顺序确定首发 ([0adf347](https://github.com/arcadia-eternity/arcadia-eternity/commit/0adf347183355f320fe6ab9c70d5166cdf87b1ad))


### 🐛 Bug Fixes

* **expedition:** 统一法拉入梦特性的描述和同行提示 ([3aa2c82](https://github.com/arcadia-eternity/arcadia-eternity/commit/3aa2c8250c0b369b7603f53eef89ab708594c0f9))
* **expedition:** 让手机组队页的隐藏技能学习方式占满整行 ([c01aa9a](https://github.com/arcadia-eternity/arcadia-eternity/commit/c01aa9aa62914b8b4b10dccca7381723480a926c))
* **expedition:** 限时和保护目标未达成时仅扣除挑战奖励 ([e72a9ce](https://github.com/arcadia-eternity/arcadia-eternity/commit/e72a9ce8cfaa58f3fcd33bdad32f21ef8ec7c377))


### 📚 Documentation

* **expedition:** 更新祭台歌声的招募条件 ([32f5eb6](https://github.com/arcadia-eternity/arcadia-eternity/commit/32f5eb6d7288cbf7d5a7d165c79ffe9c7388e50c))

## [7.8.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.7.0...arcadia-eternity-v7.8.0) (2026-12-23)


### ✨ Features

* **expedition:** 使用性格药剂前显示属性加成和减益 ([d0dcf78](https://github.com/arcadia-eternity/arcadia-eternity/commit/d0dcf78977fa33b1646d35ba25fca88e9c255f20))
* **expedition:** 取消隐技学习形态限制并精简获取说明 ([7e8eab4](https://github.com/arcadia-eternity/arcadia-eternity/commit/7e8eab4f7cc7ba1501a0ca7fc7a53738d894f937))
* **expedition:** 按获取线配置出发费用并调整精灵定价 ([f066bca](https://github.com/arcadia-eternity/arcadia-eternity/commit/f066bca6219217a813a876945a2d3f670967f989))
* **expedition:** 按进化线配置精元蛋稀有度并支持首次收集后入池 ([3d280ff](https://github.com/arcadia-eternity/arcadia-eternity/commit/3d280ff350bcfe36d45433dbad6dac4dcf6228c5))
* **expedition:** 移除首领意图面板和出招预告 ([7ecdd7c](https://github.com/arcadia-eternity/arcadia-eternity/commit/7ecdd7ce2ad4ce639abd3f2882199f8d18eeaa45))
* **expedition:** 补充应战前剧情，精简灵兽和首领机制提示 ([40b17c7](https://github.com/arcadia-eternity/arcadia-eternity/commit/40b17c778aebe382a8a9b45478a5c224139abc91))
* **expedition:** 随存档记住出发配招和性格并在组队时展示属性加减与技能详情 ([fe8bc06](https://github.com/arcadia-eternity/arcadia-eternity/commit/fe8bc066fd087f504c81db34aa4432bb9888f75c))


### 🐛 Bug Fixes

* **expedition:** 支持在手机整备界面轻点查看印记详情 ([0cc0ee1](https://github.com/arcadia-eternity/arcadia-eternity/commit/0cc0ee1da97a34b17b8f46d68139dad42ac251d3))
* **expedition:** 首次成功回忆招式时才消耗回忆蘑菇 ([8f449d5](https://github.com/arcadia-eternity/arcadia-eternity/commit/8f449d5125cdb7ab79e7b0f34338f23fb9b95294))


### 📚 Documentation

* 更新远征终章首领孵化条件 ([a15e940](https://github.com/arcadia-eternity/arcadia-eternity/commit/a15e9404346e820a91a5fe10ec29c782d701c42e))

## [7.7.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.6.3...arcadia-eternity-v7.7.0) (2026-12-22)


### ✨ Features

* 新增远征统计、游玩计时和单局评分，将历程移入统计页 ([76e14b7](https://github.com/arcadia-eternity/arcadia-eternity/commit/76e14b71a70f439d34be5c5256c47ac6db779e34))


### 🐛 Bug Fixes

* 修复 Vite 从 public 导入 SWF 播放器页面的警告 ([b87d287](https://github.com/arcadia-eternity/arcadia-eternity/commit/b87d28780db08aac12c1fc851eb5b02d01d5e17b))
* 同批发行基础包和环境，按 dependencies 选版并同步 stable ([eef046b](https://github.com/arcadia-eternity/arcadia-eternity/commit/eef046bd33ca90912d36ff69e8351cd00a2f7e10))
* 等待训练面板允许调节怒气后再验证撒旦变身皮肤 ([9466fd9](https://github.com/arcadia-eternity/arcadia-eternity/commit/9466fd9059d67d278afd4f7671a0baca1325d7af))


### 📚 Documentation

* 简化发版指引并说明同批选版流程 ([37be1e4](https://github.com/arcadia-eternity/arcadia-eternity/commit/37be1e47cfaf367869f4a301bf16d1af554101dd))

## [7.6.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.6.2...arcadia-eternity-v7.6.3) (2026-12-22)


### 🐛 Bug Fixes

* 三个官方环境锁定基础包 7.4.1 并记录发版检查步骤 ([#450](https://github.com/arcadia-eternity/arcadia-eternity/issues/450)) ([c2041fe](https://github.com/arcadia-eternity/arcadia-eternity/commit/c2041fe6f919af978982fb683f52fd6453dcf61a))
* 客户端和服务端随附基础包与三个环境 7.4.1 ([#457](https://github.com/arcadia-eternity/arcadia-eternity/issues/457)) ([28e0a8a](https://github.com/arcadia-eternity/arcadia-eternity/commit/28e0a8a62e5181d409ad56e3d972dd0d355ceb24))

## [7.6.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.6.1...arcadia-eternity-v7.6.2) (2026-12-22)


### 🐛 Bug Fixes

* **expedition:** 在整备队伍弹窗内显示技能印记详情 ([9e25fdd](https://github.com/arcadia-eternity/arcadia-eternity/commit/9e25fdd4859b58bff25147cc87b57cbe22cd522f))

## [7.6.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.6.0...arcadia-eternity-v7.6.1) (2026-12-22)


### 🐛 Bug Fixes

* **web:** 重试后台缓存因同源连续失败而跳过的资源 ([5a16374](https://github.com/arcadia-eternity/arcadia-eternity/commit/5a16374c0c92f0a06dd66480affaf8b3297dc9af))

## [7.6.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.5.0...arcadia-eternity-v7.6.0) (2026-12-22)


### ✨ Features

* **battle-solver:** 为玩家策略加入基于承伤记录的行动收益判断 ([44bde75](https://github.com/arcadia-eternity/arcadia-eternity/commit/44bde75f6f8c09eba6353986a1fda512f53bb73c))
* **expedition:** 串联小海马护送、后花园星斑和预言残页的选择与后续 ([b28e49d](https://github.com/arcadia-eternity/arcadia-eternity/commit/b28e49d6ffca601134b8e2c7b128c804ee50e9c5))
* **expedition:** 串联花粉回信、冰沁热源与阿宝挂件的旅途选择 ([4570297](https://github.com/arcadia-eternity/arcadia-eternity/commit/4570297e3a5a2c0a5f73c591f969d5b4f430238b))
* **expedition:** 串联荆棘林与水仙溪口的友情事件并加入传说遗物花粉记号 ([6936051](https://github.com/arcadia-eternity/arcadia-eternity/commit/6936051fd2962c06b6ba13ccba5824e49b82dca0))
* **expedition:** 为飞翼信件、成长奇遇、垂钓和客串故事加入分支选择 ([5e2847f](https://github.com/arcadia-eternity/arcadia-eternity/commit/5e2847f19c0076d97ef9e459a22d9a4311f3a19d))
* **expedition:** 加入伊特大乱斗与临时队伍友谊赛结算 ([b3f8f8d](https://github.com/arcadia-eternity/arcadia-eternity/commit/b3f8f8da2836f9e838326888452101a8b63520eb))
* **expedition:** 动态抽取沿途事件并为满血队伍提供扭蛋券 ([0de4773](https://github.com/arcadia-eternity/arcadia-eternity/commit/0de4773e16a049a19c3256c87ef63c7a7f055862))
* **expedition:** 在基础包加入特米提、撒莱尔和梵尔尼并接入地区首领战 ([e14801f](https://github.com/arcadia-eternity/arcadia-eternity/commit/e14801fe62995f4d25973cf2a8d26e41c5808e77))
* **expedition:** 将法拉入梦移至夜间营地并补齐梦境场景 ([3a4b758](https://github.com/arcadia-eternity/arcadia-eternity/commit/3a4b75811479e03af2bd099a41684f740c1b4134))
* **expedition:** 扩展三八双雄连战、湖畔试炼与旅途奇遇并自动领取空投 ([364699c](https://github.com/arcadia-eternity/arcadia-eternity/commit/364699c5412e986e64e58319957ed66e176405c9))
* **expedition:** 扩展客串故事的对战、捕捉与同行分支 ([4ca19f0](https://github.com/arcadia-eternity/arcadia-eternity/commit/4ca19f092cd61e7a5d796f8b527f6ec5cd834872))
* **expedition:** 扩展战书、地区试炼与旅途回信的分支选择 ([7c3b8ff](https://github.com/arcadia-eternity/arcadia-eternity/commit/7c3b8ffc800162b8294cc3dc951abd657fd1fcee))
* **expedition:** 扩展雷伊救援、祭台歌声、赏金悬赏和四地试炼分支 ([60bc3b8](https://github.com/arcadia-eternity/arcadia-eternity/commit/60bc3b89aac7b6779b72b0ba410fbbc167e4a241))
* **expedition:** 支持切换性格译名、展示能力加成并提升双加成药剂稀有度 ([cd73e81](https://github.com/arcadia-eternity/arcadia-eternity/commit/cd73e81251c4f12045cbf11dfab3095df2bbc762))
* **expedition:** 支持切换性格译名、展示能力加成并提升双加成药剂稀有度 ([d26984b](https://github.com/arcadia-eternity/arcadia-eternity/commit/d26984b2d3c1142f8c759e52d6611261aa671aa9))
* **expedition:** 支持多阶段事件存档并接入凤凰杯、萨伦帝国和地月寻宝 ([b76571f](https://github.com/arcadia-eternity/arcadia-eternity/commit/b76571f7ebc44c546298946a05580a581f692b00))
* **expedition:** 独立安排灵兽与魂兽邀战并在选路时展示地区线索 ([e1f2b8d](https://github.com/arcadia-eternity/arcadia-eternity/commit/e1f2b8da50eb55f397b8c007506afc9ff596f2e7))
* **expedition:** 补齐行程地图与事件多人立绘并加入月下骰子再掷选择 ([71e06b6](https://github.com/arcadia-eternity/arcadia-eternity/commit/71e06b67e88fe75294e0cc8403403cf28e4bc820))
* **expedition:** 让阿宝的图纸和影灵兽倒钩触发可选剧情分支 ([73e6ac5](https://github.com/arcadia-eternity/arcadia-eternity/commit/73e6ac5f1718c35bdc480aa205944b038ca8746d))
* **expedition:** 重做两支兵团的六人挑战并统一伙伴入队、换人与自然进化 ([afd74c6](https://github.com/arcadia-eternity/arcadia-eternity/commit/afd74c6d64a685b9f1512b4490bb80e25c3114c9))
* **expedition:** 重做十只灵兽邀战的培养、主动选招与分段反击 ([d37bbe0](https://github.com/arcadia-eternity/arcadia-eternity/commit/d37bbe0f1a842bc1547880845c198adea7d23547))
* **expedition:** 重做十只灵兽邀战的培养、主动选招与分段反击 ([2d77665](https://github.com/arcadia-eternity/arcadia-eternity/commit/2d77665e30df4755d29d93e7e5f0de42c3ab96ba))
* **expedition:** 重构十只灵兽邀战的场地机制与主动选招并移除疾袭 ([e85c0db](https://github.com/arcadia-eternity/arcadia-eternity/commit/e85c0dbec69747155b5997d19793c8c4f039ad93))
* **expedition:** 重构撒旦与约瑟终局战并加入原生战斗求解器 ([7229e6d](https://github.com/arcadia-eternity/arcadia-eternity/commit/7229e6d6eab9e5182ee77ed6e8950fc575b40f1f))
* 独立发行客户端、SDK 和官方内容并校验正式组合 ([#435](https://github.com/arcadia-eternity/arcadia-eternity/issues/435)) ([4f704e6](https://github.com/arcadia-eternity/arcadia-eternity/commit/4f704e625054bfbffbd4e432fd750003ee2081ac))


### 🐛 Bug Fixes

* Clarify full-party event companion options ([1409dc8](https://github.com/arcadia-eternity/arcadia-eternity/commit/1409dc8a41facfdb1aa16a63f9621a8893ff9512))
* **expedition:** 为客串回信补齐缺少地区时的默认背景 ([fe420da](https://github.com/arcadia-eternity/arcadia-eternity/commit/fe420da36af9f852fbac9d69a048e7301f4be4ea))
* **expedition:** 从第三章起开放灵兽邀战并兼容已有线索 ([93adab5](https://github.com/arcadia-eternity/arcadia-eternity/commit/93adab56cea84be83a46f5d9a1713046139f75eb))
* 客户端和服务端随附官方基础包与三个环境 7.4.0 ([#445](https://github.com/arcadia-eternity/arcadia-eternity/issues/445)) ([8c79f89](https://github.com/arcadia-eternity/arcadia-eternity/commit/8c79f89124f7d32817f27d8c86f775c0fea04fbf))
* 更新官方环境和远征社区包，按摘要保留历史配方归档 ([#442](https://github.com/arcadia-eternity/arcadia-eternity/issues/442)) ([b55d473](https://github.com/arcadia-eternity/arcadia-eternity/commit/b55d4737859fec5ec26f8eeaef75551c557534db))

## [7.5.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.4.0...arcadia-eternity-v7.5.0) (2026-12-21)


### ✨ Features

* **expedition:** 加入精灵王解放与暴走冥王回怒、首击附伤 ([fccbe8f](https://github.com/arcadia-eternity/arcadia-eternity/commit/fccbe8fbc82a580e15b6ee305966c3b903ee1465))
* **expedition:** 按十只灵兽的技能结算与印记状态评分，保留双必杀轮换偏好 ([bca6f25](https://github.com/arcadia-eternity/arcadia-eternity/commit/bca6f2535fb636fc8ee6acffef5b0b161b119a49))
* **expedition:** 按阶段调整终局首领评分，限制血逆的出招窗口 ([05077df](https://github.com/arcadia-eternity/arcadia-eternity/commit/05077df61040e8e466b46a0947f72a497b33ec66))
* **expedition:** 显示四种试炼印记图标，按实际触发条件提示半血效果 ([cdaa5ae](https://github.com/arcadia-eternity/arcadia-eternity/commit/cdaa5ae8ba031cf6b7912c7e1ee8d97309d76b9a))
* **expedition:** 由控制器管理 Boss 配招，复用战斗评分并按可用必杀轮换 ([87e7bcc](https://github.com/arcadia-eternity/arcadia-eternity/commit/87e7bccb3f43a5a7f580f279b88f07a1d6839d21))
* **expedition:** 第三章开放灵兽试炼，新增四种试炼专属行为印记 ([3cccc44](https://github.com/arcadia-eternity/arcadia-eternity/commit/3cccc4443059db8e302673188e591b1682bc45c4))
* **expedition:** 约瑟与撒旦按战况评分选招，取消必杀蓄力和七罪轮换 ([99e86ae](https://github.com/arcadia-eternity/arcadia-eternity/commit/99e86aec0a5a4d016cf045148edcae85d119d218))


### 🐛 Bug Fixes

* **expedition:** 合并约瑟王魄阶段，两招按相同规则评分 ([5b347c8](https://github.com/arcadia-eternity/arcadia-eternity/commit/5b347c8e70d8e913849784a5b5b12ec55e609741))
* **web:** 约瑟四个行为阶段保留五格生命分段 ([bead9a9](https://github.com/arcadia-eternity/arcadia-eternity/commit/bead9a968aa051bcc3430aa3672089cc402d4c32))

## [7.4.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.3.0...arcadia-eternity-v7.4.0) (2026-12-21)


### ✨ Features

* **expedition:** add legendary skill transfer device for teammate moves ([0d48393](https://github.com/arcadia-eternity/arcadia-eternity/commit/0d483936bca81623054cf39ee10d314506368ef2))
* **expedition:** raise aptitude fruit tiers and roll additive IV gains ([e75d46d](https://github.com/arcadia-eternity/arcadia-eternity/commit/e75d46da9a0fdbf3fc4d8680a8368c1c7b7f2d11))
* **expedition:** replace gem duplication with tier refinement ([192090a](https://github.com/arcadia-eternity/arcadia-eternity/commit/192090a7065d1b21c9337211b992213958a07e68))


### 🐛 Bug Fixes

* **expedition:** offer nature potions in regular rewards and shops ([#432](https://github.com/arcadia-eternity/arcadia-eternity/issues/432)) ([f5ffee0](https://github.com/arcadia-eternity/arcadia-eternity/commit/f5ffee0510047f7f5078a50abecfb6413309ee2e))

## [7.3.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.2.3...arcadia-eternity-v7.3.0) (2026-12-21)


### ✨ Features

* **battle:** add HP loss limits, expedition boss segments and shield bars ([aea4d1e](https://github.com/arcadia-eternity/arcadia-eternity/commit/aea4d1edebf2b42b08dbef6b9461411045c2daf9))
* **battle:** render layered shield colors from mark presentations ([7868739](https://github.com/arcadia-eternity/arcadia-eternity/commit/786873941ac14af06f4ec70f0d041df62b144711))
* **expedition:** add four rare move gems for power, accuracy, rage cost and refunds ([ef8ad67](https://github.com/arcadia-eternity/arcadia-eternity/commit/ef8ad67efc23833f2113ff25e4d1e54f14534198))
* **expedition:** rebalance income, rerolls and recovery with a fixed supply shop ([8acca2a](https://github.com/arcadia-eternity/arcadia-eternity/commit/8acca2a3ae5f26848610b7bb462aeae3bac9a44e))
* **expedition:** sync cloud saves automatically and flag divergent progress ([806c6ca](https://github.com/arcadia-eternity/arcadia-eternity/commit/806c6caa8eebc073989adef2345747efd06d0473))


### 🐛 Bug Fixes

* **battle:** correct 水墨飞马's level 28 skill and remove unused SDK members and base effects ([c711afc](https://github.com/arcadia-eternity/arcadia-eternity/commit/c711afc57e73f2c78f64e9494ee54ae87b73c4df))
* **battle:** hide broken HP dividers immediately ([cbb8096](https://github.com/arcadia-eternity/arcadia-eternity/commit/cbb80969521e82540d8e51214a14bc35cd7bc231))
* **battle:** use current weight and height for skill bonuses and expedition damage ([06798c5](https://github.com/arcadia-eternity/arcadia-eternity/commit/06798c5246e547342f1670462f26ebe9c7dfb210))
* **battle:** use current weight for fat shields and weight comparisons ([0fb5801](https://github.com/arcadia-eternity/arcadia-eternity/commit/0fb5801fff0b6ce5585655d977fa2097c2324bed))
* **expedition:** give Satan five HP segments ([1c87d24](https://github.com/arcadia-eternity/arcadia-eternity/commit/1c87d24f9e4a3f6d4e3f63aa118c6e28aeccbcb8))
* **expedition:** migrate compatible saves and preserve eggs across content updates ([31b8f62](https://github.com/arcadia-eternity/arcadia-eternity/commit/31b8f62f682cba0ac6d3aaada7d709988344c213))


### 📚 Documentation

* **battle:** repair mark clock source links and remove obsolete startup comment ([ad29041](https://github.com/arcadia-eternity/arcadia-eternity/commit/ad290415dde1f265fc962862d9b21c20d9d309b2))

## [7.2.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.2.2...arcadia-eternity-v7.2.3) (2026-12-21)


### 🐛 Bug Fixes

* **expedition:** teach trial moves immediately and clear stale unlocks after peaceful events ([69638f8](https://github.com/arcadia-eternity/arcadia-eternity/commit/69638f8a769e3e2ff27aea404283468df0c9019a))

## [7.2.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.2.1...arcadia-eternity-v7.2.2) (2026-12-20)


### 🐛 Bug Fixes

* **web-ui:** align four-skill portrait battles and restore expedition scrolling ([f54bb2c](https://github.com/arcadia-eternity/arcadia-eternity/commit/f54bb2c69652ff899b755193bfbda6f344b8c214))

## [7.2.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.2.0...arcadia-eternity-v7.2.1) (2026-12-20)


### 🐛 Bug Fixes

* **web-ui:** keep portrait skill callouts and damage clear of battle status panels ([84e7496](https://github.com/arcadia-eternity/arcadia-eternity/commit/84e749672f87e146706dea3c1796ddbb7ffa1ae4))

## [7.2.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.1.0...arcadia-eternity-v7.2.0) (2026-12-20)


### ✨ Features

* **expedition:** show client version on the title screen ([a5e7c98](https://github.com/arcadia-eternity/arcadia-eternity/commit/a5e7c987e3168e189fe8d3dc178eb774c527c13a))
* **web-ui:** support portrait battles and compact battle summaries ([5ced911](https://github.com/arcadia-eternity/arcadia-eternity/commit/5ced911b057970dc7b46ef565f557096c3e1aec5))


### 🐛 Bug Fixes

* **ci:** forward the Toy session token to automatic release review ([85fb746](https://github.com/arcadia-eternity/arcadia-eternity/commit/85fb7462c98c5b56bf33c6e1ea853a801549bddd))
* **expedition:** restore effect tooltips in skill descriptions ([ee7a0d0](https://github.com/arcadia-eternity/arcadia-eternity/commit/ee7a0d0f463b748a6fa01c812ce23d6d2e319bac))
* **expedition:** use Toy container controls for landscape fullscreen in battle ([0e182ef](https://github.com/arcadia-eternity/arcadia-eternity/commit/0e182eff26b8a67d370cdaa10acdae8214ee9423))

## [7.1.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.0.1...arcadia-eternity-v7.1.0) (2026-12-20)


### ✨ Features

* **ci:** automatically submit BiliToy previews for release review ([8945c04](https://github.com/arcadia-eternity/arcadia-eternity/commit/8945c0410a80dba0e1a5286a87caf47c372d4dfa))


### 🐛 Bug Fixes

* **ci:** avoid false Toy submission failures when parsing review status ([82c6b6d](https://github.com/arcadia-eternity/arcadia-eternity/commit/82c6b6df789bedbae766bb43d01542486f82e528))
* **content:** decouple engine compatibility from application releases ([a697b6e](https://github.com/arcadia-eternity/arcadia-eternity/commit/a697b6ecfd48f243e87b93db24b2760d59e721c7))
* **expedition:** delay high-stat encounters and improve reserve growth ([d908c19](https://github.com/arcadia-eternity/arcadia-eternity/commit/d908c19c9d29c381d6bf58f5763cc21bfe3d9082))

## [7.0.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v7.0.0...arcadia-eternity-v7.0.1) (2026-12-20)


### 🐛 Bug Fixes

* **content:** restore Arcadia 7 compatibility for official environments and bundled packs ([e5e6421](https://github.com/arcadia-eternity/arcadia-eternity/commit/e5e64215bc9cae5f4e5108c27f62b7be22a68d71))

## [7.0.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.30.4...arcadia-eternity-v7.0.0) (2026-12-20)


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
* **battle:** allow surrender during team selection, playback and pending decisions ([df8b878](https://github.com/arcadia-eternity/arcadia-eternity/commit/df8b8781a1ccf7e073af9d653431c73c08682efa))
* **battle:** apply continuous modifiers to matching skills and mark switch rules ([b0ccc3e](https://github.com/arcadia-eternity/arcadia-eternity/commit/b0ccc3e18075981aa02854c075d84ec402dc1ae1))
* **battle:** apply scoped event modifiers to marks, healing and damage ([c0e1fa4](https://github.com/arcadia-eternity/arcadia-eternity/commit/c0e1fa44b3698f8b385f2fbaae77065cb5225ac8))
* **battle:** balance random teams by defensive coverage and preset synergy ([af9c062](https://github.com/arcadia-eternity/arcadia-eternity/commit/af9c062d7e6707d9458bafd4a7c2bba0d94e0a05))
* **battle:** complete base effect operation metadata and apply experience modifiers ([08b997f](https://github.com/arcadia-eternity/arcadia-eternity/commit/08b997f4fc25ce3458f521d88430e5f9116d04b8))
* **battle:** derive skill mark relations from selectors and effect declarations ([1150a58](https://github.com/arcadia-eternity/arcadia-eternity/commit/1150a58e9677f41b802f0192b648c0ce67ce5a27))
* **battle:** expose skill parameters and tune mark gains and costs by mark ID ([dcbff95](https://github.com/arcadia-eternity/arcadia-eternity/commit/dcbff95bf3e0d8b81ab2421a4799d078e32a8c1e))
* **battle:** filter effect parameters and modifiers by operation ([24a4c53](https://github.com/arcadia-eternity/arcadia-eternity/commit/24a4c534b0cd0b8e8f1e4e05a565e4e9f7d4c5d3))
* **battle:** infer effect parameters and roles from numeric inputs ([362f818](https://github.com/arcadia-eternity/arcadia-eternity/commit/362f818ee188cc2ff7e9e14debf5a86a7860e94b))
* **battle:** let effects declare a direct victory with ops.win() ([3a3d1d3](https://github.com/arcadia-eternity/arcadia-eternity/commit/3a3d1d38967d1e7bdd50104e4751593be5c994f0))
* **battle:** let effects restrict player selections ([72347d3](https://github.com/arcadia-eternity/arcadia-eternity/commit/72347d3578caaa72df5d56a80fee67b6a221ba13))
* **battle:** lock switches and skill choices together after a knockout ([f18b1a4](https://github.com/arcadia-eternity/arcadia-eternity/commit/f18b1a4c584ae757d822a56d5e7b1a6da2f6b13d))
* **battle:** match skill mark relations by category and complete base pack coverage ([22244ad](https://github.com/arcadia-eternity/arcadia-eternity/commit/22244adeb48355a71696699e86ed26d627dc6629))
* **battle:** match skill parameter modifiers by mark relation and role ([0650ee8](https://github.com/arcadia-eternity/arcadia-eternity/commit/0650ee87c9d4cde712d767b485e9e0a58f67f42c))
* **battle:** query authored operations on skills and marks and match modifiers ([38d8e46](https://github.com/arcadia-eternity/arcadia-eternity/commit/38d8e46267ffba9c3e169d80e811c0323c1169de))
* **battle:** resolve multihit strikes independently and align random battles with 120 rules ([e783a64](https://github.com/arcadia-eternity/arcadia-eternity/commit/e783a64fc95255ea9bdc7fdd742f281d62846229))
* **battle:** restore Satan and its battle-only berserk form ([1811540](https://github.com/arcadia-eternity/arcadia-eternity/commit/1811540e9b0d86e476e2b128a36b5104bf36b904))
* **battle:** scope effect parameters to skill instances and track mark appliers ([df6a31b](https://github.com/arcadia-eternity/arcadia-eternity/commit/df6a31bd48746f2989bdea7b6a5f7b6b08d85c8e))
* **battle:** scope registered turn actions and catalog extensions to their host ([2cec608](https://github.com/arcadia-eternity/arcadia-eternity/commit/2cec608b6b96fefcffa28368c75b0476f34c2058))
* **battle:** settle discrete combat values as integers ([fc3ec61](https://github.com/arcadia-eternity/arcadia-eternity/commit/fc3ec6133780de51dc054f0284cf07e5b66086ae))
* **battle:** settle mark costs and summarize skill damage ([88467db](https://github.com/arcadia-eternity/arcadia-eternity/commit/88467dbc2daaea5a1e88083d19b7ef50d4d4dff4))
* **battle:** settle mark durations on logical action windows ([c654e96](https://github.com/arcadia-eternity/arcadia-eternity/commit/c654e96e2ab951c44f9c5887f543e555c1c41d5a))
* **battle:** share host assembly and bind local native execution to built-in effect factories ([37092f2](https://github.com/arcadia-eternity/arcadia-eternity/commit/37092f29a4c939af10e5aefd7f3d6b03fa894702))
* **battle:** share permanent skill replacement and accept host-owned decision policies ([dacf8d5](https://github.com/arcadia-eternity/arcadia-eternity/commit/dacf8d576eb9b1edd6c65dda34af33c53d00e743))
* **battle:** share player actions across hosts and support registered turn choices ([55cc675](https://github.com/arcadia-eternity/arcadia-eternity/commit/55cc675881c952691dd55198d256765ff8984283))
* **battle:** ship an independent random battle environment and team build recommendations ([65635d0](https://github.com/arcadia-eternity/arcadia-eternity/commit/65635d0c5333ccd6d40134b0c3592c54a8c6fe09))
* **battle:** support follow-up skill casts for Forecast ([aed0d0a](https://github.com/arcadia-eternity/arcadia-eternity/commit/aed0d0a02ad315ac3059e5ece5a7710303da7681))
* **battle:** support player marks and configurable battle openings ([a47c9f7](https://github.com/arcadia-eternity/arcadia-eternity/commit/a47c9f7ad7e46732a843604252781b9204794b19))
* **battle:** support typed message subscriptions and optional battle history ([df1ae16](https://github.com/arcadia-eternity/arcadia-eternity/commit/df1ae1671c591430641cdab27700867f062b479c))
* **battle:** track mark transfers and require operator relation registration ([64a37c9](https://github.com/arcadia-eternity/arcadia-eternity/commit/64a37c9d2e8d0075a26d1a3b8cb09137a34ca100))
* **battle:** unify skill and mark parameter modifiers and enforce numeric bounds ([e2171f8](https://github.com/arcadia-eternity/arcadia-eternity/commit/e2171f85894eebf23a8c008c083dd6d10cbc0810))
* **battle:** validate actions across live and replayed decision windows ([05b007f](https://github.com/arcadia-eternity/arcadia-eternity/commit/05b007f398acc26390363ef0da0dde1db7fb7798))
* **battle:** validate damage prevention and signed stat stages ([ca363be](https://github.com/arcadia-eternity/arcadia-eternity/commit/ca363be1e5ba3fab84924c5d59569282334b3810))
* **content-dev:** bump published patch versions on manual releases ([5466ae5](https://github.com/arcadia-eternity/arcadia-eternity/commit/5466ae515fca85b43413aac74d38dd9170b2007e))
* **content:** bundle three verified community releases with the official random battle environment ([82dc6d8](https://github.com/arcadia-eternity/arcadia-eternity/commit/82dc6d83407b04b9b383bc18c81347922a2fbe2c))
* **content:** derive skill mark hints from effect parameters for local and public catalogs ([5daba08](https://github.com/arcadia-eternity/arcadia-eternity/commit/5daba08f81e434a22aa54bf6bed04da1fa3d86cc))
* **content:** install official environments from external packages ([b01b755](https://github.com/arcadia-eternity/arcadia-eternity/commit/b01b755ed8f10d7e98e5a310174b285af56467cf))
* **content:** preview environment and package updates and show installation progress ([7e1f950](https://github.com/arcadia-eternity/arcadia-eternity/commit/7e1f95044701a9f0cfd75a71e3bfe20232a41520))
* **content:** unify base package updates ([e07d132](https://github.com/arcadia-eternity/arcadia-eternity/commit/e07d13257d6771efcd46517c98f0f59721c12c9d))
* **desktop:** prefer Cloudflare R2 for desktop releases ([0e79cbb](https://github.com/arcadia-eternity/arcadia-eternity/commit/0e79cbb3c724a2c142972fc65abe8f628fadf809))
* **desktop:** ship macOS installers as DMG images ([09d9343](https://github.com/arcadia-eternity/arcadia-eternity/commit/09d9343d396ff1ee120391dfedb05fd8f17d1a9e))
* **desktop:** ship offline media and share cached resources ([ec8f1b8](https://github.com/arcadia-eternity/arcadia-eternity/commit/ec8f1b853b03e669ebda08191e0379cf141b7966))
* **desktop:** update selected workshop dependencies from personal environments ([b84d2fd](https://github.com/arcadia-eternity/arcadia-eternity/commit/b84d2fd522cc0438e59e315a77e33df59391f798))
* detect Spine and SWF Unity bundles and align Seer 1 battle animations ([665cd11](https://github.com/arcadia-eternity/arcadia-eternity/commit/665cd11f578f7e91a2f69e26fba271d86e9f4192))
* **dex:** browse installed environments and packages ([75be313](https://github.com/arcadia-eternity/arcadia-eternity/commit/75be313bd2351d9b24c13897b61754f0afafde7b))
* enforce integer contracts for TypeScript battle content ([5a509a6](https://github.com/arcadia-eternity/arcadia-eternity/commit/5a509a6059ebf8c811bf794fc24acd9cd1e58d60))
* **environment:** refresh published fingerprints after deployments ([a470c42](https://github.com/arcadia-eternity/arcadia-eternity/commit/a470c42263502e3cf81edffd05a9b558aa70b673))
* **environment:** restrict species participation by content package ([f6a80d6](https://github.com/arcadia-eternity/arcadia-eternity/commit/f6a80d6f79982d7b740581073a2c071549f8b6e2))
* **expedition:** add a development console ([7247f63](https://github.com/arcadia-eternity/arcadia-eternity/commit/7247f632bd8bf1d840da564ebd83be6d07dbbcdf))
* **expedition:** add artwork for rewards and road choices ([fe26259](https://github.com/arcadia-eternity/arcadia-eternity/commit/fe26259ce4a8c130e9273be29e4895f62ab380e9))
* **expedition:** add continuous region music, encounter themes and UI sounds ([342901c](https://github.com/arcadia-eternity/arcadia-eternity/commit/342901cc0ac9fe77f01b54d02fc3f262f122f174))
* **expedition:** add dedicated artwork for the emblem sensor ([489054d](https://github.com/arcadia-eternity/arcadia-eternity/commit/489054d63e3b96fd749376ce4fcaf4e6f127fe28))
* **expedition:** add regional recruitment events for egg-exclusive partners ([2df38ba](https://github.com/arcadia-eternity/arcadia-eternity/commit/2df38badfeefd9a622da12cb5d422995f49f12d1))
* **expedition:** add the item archive and original chip artwork ([ace6987](https://github.com/arcadia-eternity/arcadia-eternity/commit/ace698729df5b35fb8fe7dd8c36b82a4ba7aaaa1))
* **expedition:** arrange team preparation around four moves and a climax slot ([17b5e84](https://github.com/arcadia-eternity/arcadia-eternity/commit/17b5e84a5e1d937e147a416734bb4bbe67d3957d))
* **expedition:** award shared battle and capture experience and raise final bosses to level 105 ([4217b3c](https://github.com/arcadia-eternity/arcadia-eternity/commit/4217b3cb1d89440772eb1bc5c6a75fa534eb8739))
* **expedition:** back off on Toy quotas and verify real Electron battle restoration ([e5fc6b0](https://github.com/arcadia-eternity/arcadia-eternity/commit/e5fc6b05359ddb7528e5e0169c73293ac6adf8f5))
* **expedition:** bind directed gem choices and resolve move upgrades in native battle phases ([89bccb8](https://github.com/arcadia-eternity/arcadia-eternity/commit/89bccb8d7b37b682934732f546c02d81967bd0c6))
* **expedition:** bind skill gems to their owners through native opening marks ([a623ffe](https://github.com/arcadia-eternity/arcadia-eternity/commit/a623ffeefbe6fee3beea6d35ba009afe388d12aa))
* **expedition:** bind standard battles and direct SWF playback to verified release artifacts ([a77126a](https://github.com/arcadia-eternity/arcadia-eternity/commit/a77126a8ba86102364e13249dbd5e555b85d26dd))
* **expedition:** boost effort fruit gains and give them a separate reward pool ([af84aa4](https://github.com/arcadia-eternity/arcadia-eternity/commit/af84aa46826f5762095109e5fb8c42363b01b687))
* **expedition:** complete road events and refine journey rewards ([ad2cbfc](https://github.com/arcadia-eternity/arcadia-eternity/commit/ad2cbfcf09061b3d2123d46c1c404e6e65787280))
* **expedition:** compose relic bonuses and persist weighted reward and shop decisions ([144b1d2](https://github.com/arcadia-eternity/arcadia-eternity/commit/144b1d2c750115cd28ed52739bb12d525453523d))
* **expedition:** expand rewards and add flexible market rerolls ([b0e4503](https://github.com/arcadia-eternity/arcadia-eternity/commit/b0e4503b51aaaac40868dcc09cc0fd5f3ae624b4))
* **expedition:** expand road events and close commission lifecycle ([9671336](https://github.com/arcadia-eternity/arcadia-eternity/commit/967133657b22e5af82aa4b83fa7babd2ea1b910c))
* **expedition:** generate and verify seeded 60-battle journeys through both finales ([9015750](https://github.com/arcadia-eternity/arcadia-eternity/commit/9015750252adb3eafdd3fb4f79ab4e316dcc4997))
* **expedition:** hide enemy previews unless the team has the scanner relic ([723f0fa](https://github.com/arcadia-eternity/arcadia-eternity/commit/723f0fa0a6b6f51688950c0428df0ca4d4c10086))
* **expedition:** improve between-battle team preparation ([7ee510f](https://github.com/arcadia-eternity/arcadia-eternity/commit/7ee510f8b770bfd6e2c354fb8765ca7ecba12e45))
* **expedition:** improve egg draws and show incubation progress by remaining wins ([cce9ea7](https://github.com/arcadia-eternity/arcadia-eternity/commit/cce9ea7a7300c2c42d67c70db3f95fa097ed5ec5))
* **expedition:** improve recovery between battles ([915ea62](https://github.com/arcadia-eternity/arcadia-eternity/commit/915ea62ab2238665385a1757ad713c34f94538f1))
* **expedition:** integrate build rewards, guardian challenges and story events ([e64335a](https://github.com/arcadia-eternity/arcadia-eternity/commit/e64335ab1834594532330316b4800c823af0168c))
* **expedition:** launch and resume standard journeys in the native battle client ([8a7d26d](https://github.com/arcadia-eternity/arcadia-eternity/commit/8a7d26dfcf0ff17367659a950c57ee6f4540b49f))
* **expedition:** let players continue ordinary encounters without skipping decisions ([fb8c9b0](https://github.com/arcadia-eternity/arcadia-eternity/commit/fb8c9b0d79802cd54a6df14cfd2dc8c57d9724ba))
* **expedition:** mark previously captured opponents in battle ([f78ace4](https://github.com/arcadia-eternity/arcadia-eternity/commit/f78ace4eaea7eb527c4b5c57bee66cc21df54df8))
* **expedition:** move specialty stalls into a road event ([8a03477](https://github.com/arcadia-eternity/arcadia-eternity/commit/8a034770747574c214c6e801fc3fa799fef6a7b5))
* **expedition:** package the native journey for Toy with isolated local saves ([d3cec46](https://github.com/arcadia-eternity/arcadia-eternity/commit/d3cec46a9ed726f3a7fc82f266818f3d5a499566))
* **expedition:** persist native combat evidence and apply expedition relics and finishing bonuses ([ea43b7b](https://github.com/arcadia-eternity/arcadia-eternity/commit/ea43b7b30cf7b13cd95b1ba0a7271753e6e872f6))
* **expedition:** present road events as fullscreen dialogue ([8c43c13](https://github.com/arcadia-eternity/arcadia-eternity/commit/8c43c1330a3cb4944c23b85136a3d58576d31cd1))
* **expedition:** preserve and show victory growth, hatches and ticket grants ([de30049](https://github.com/arcadia-eternity/arcadia-eternity/commit/de30049867d167e69524ad892789244a0fbb874a))
* **expedition:** preserve final builds and derive a collection guide from the installed world ([32e1042](https://github.com/arcadia-eternity/arcadia-eternity/commit/32e1042953f5914bada70c588ac8f76d34973fc0))
* **expedition:** preserve reward tiers on reroll and carry single-use supplies into native battles ([1ba095d](https://github.com/arcadia-eternity/arcadia-eternity/commit/1ba095dc22bdd398299c3d253c3eff0db7a72f96))
* **expedition:** project threshold abilities in the standard effect catalog ([710d0d5](https://github.com/arcadia-eternity/arcadia-eternity/commit/710d0d54199968b424b74d412f84c7a971e827a1))
* **expedition:** refresh artwork for ten relics ([23a7f35](https://github.com/arcadia-eternity/arcadia-eternity/commit/23a7f35d230190d7294bdd363f174d072ebaecb5))
* **expedition:** register skill synergies and partner reactions through authored effects ([b1e3f35](https://github.com/arcadia-eternity/arcadia-eternity/commit/b1e3f35fadb319bce3dd3fe6717df0d43fb80c85))
* **expedition:** register starter families and implement the persistent egg hatchery ([2796a92](https://github.com/arcadia-eternity/arcadia-eternity/commit/2796a9281a84d3d9a2916aac85023a9a2391b686))
* **expedition:** replace home team preview with a save selection menu ([f73c5c8](https://github.com/arcadia-eternity/arcadia-eternity/commit/f73c5c80503f6e9a2a87b15f86a9d231de769310))
* **expedition:** resolve camp encounters, companion growth and telegraphed finales ([28d3199](https://github.com/arcadia-eternity/arcadia-eternity/commit/28d3199d50bb96f416cc0ecb700bdd22cc340acf))
* **expedition:** resolve fullscreen events in battle slots ([ab7ad67](https://github.com/arcadia-eternity/arcadia-eternity/commit/ab7ad67050db19d08fcfe472a4c8a16954268f93))
* **expedition:** resolve medicine and capture as turn actions with one shared inventory ([17c068b](https://github.com/arcadia-eternity/arcadia-eternity/commit/17c068b5f2d666b851d321d432591b79465ef493))
* **expedition:** resolve optional guardian ambushes in unreserved wild encounters ([8464a38](https://github.com/arcadia-eternity/arcadia-eternity/commit/8464a38ad85dc0b8db91d59e87e3a524348ec57b))
* **expedition:** resolve special skill trials from confirmed combat evidence ([7e1b65e](https://github.com/arcadia-eternity/arcadia-eternity/commit/7e1b65e6f667452152549393bd91c091d5b923b4))
* **expedition:** resolve the sand bottle event and persist seasonal reroll use ([8e3b305](https://github.com/arcadia-eternity/arcadia-eternity/commit/8e3b305bcb657330bb4dfb52103162a809dce735))
* **expedition:** restore original hidden skill unlock conditions ([f07abcf](https://github.com/arcadia-eternity/arcadia-eternity/commit/f07abcf77bf71c33449839a8539ce10b39524ac1))
* **expedition:** resume interrupted battles from the pre-battle save ([87e5291](https://github.com/arcadia-eternity/arcadia-eternity/commit/87e52919da5960feb174bbb6de20367ac5879555))
* **expedition:** roll single-stat IV boosts for aptitude fruits and machine eggs ([ebfea67](https://github.com/arcadia-eternity/arcadia-eternity/commit/ebfea671d2e3bd27818795ac2111875a0c135ff8))
* **expedition:** scale enemy teams and plan moves around mark prerequisites ([1c71a8e](https://github.com/arcadia-eternity/arcadia-eternity/commit/1c71a8e439651b1188b9938778acc8a47548fd82))
* **expedition:** scale potion and revive rewards by team health and chapter ([fcfe7aa](https://github.com/arcadia-eternity/arcadia-eternity/commit/fcfe7aadb09d325a05697c794c97d464c546b387))
* **expedition:** settle native battles into resumable runs and post-victory capture windows ([d5a7b5e](https://github.com/arcadia-eternity/arcadia-eternity/commit/d5a7b5e56bb80ef8c9478f2e31b59f4131168f16))
* **expedition:** show end-of-run results in the archive layout ([7ee2431](https://github.com/arcadia-eternity/arcadia-eternity/commit/7ee2431af60720dcfdd031ec8d84c26734bb08b3))
* **expedition:** show matching emblem icons for bound rewards ([c47fbe3](https://github.com/arcadia-eternity/arcadia-eternity/commit/c47fbe335053d693038f8cd015e51efad8f836b6))
* **expedition:** show startup progress as loading tasks complete ([299d47f](https://github.com/arcadia-eternity/arcadia-eternity/commit/299d47f317e6d74e12dd9ebba58f1cd87dd8ac07))
* **expedition:** show the original client capsule sprite in the native item tray ([85e5d94](https://github.com/arcadia-eternity/arcadia-eternity/commit/85e5d9402012d1738a9b58719a1e5303f5278a3d))
* **expedition:** show track titles and live spectrum at story milestones ([cb3dadc](https://github.com/arcadia-eternity/arcadia-eternity/commit/cb3dadc65028a7efd89d3ba80c85c8e00126f32a))
* **expedition:** stack partner gems across native casts and reward choices ([ae209cc](https://github.com/arcadia-eternity/arcadia-eternity/commit/ae209cc15df5025a93d52b376084a0b8b54720f3))
* **expedition:** support multiple exploration saves ([b07fc34](https://github.com/arcadia-eternity/arcadia-eternity/commit/b07fc3478cabe675e03217199f3a764a1048949c))
* **expedition:** sync account saves within Lamp or Toy with explicit conflict checks ([1cc1191](https://github.com/arcadia-eternity/arcadia-eternity/commit/1cc1191b20a4c7f71442d205f2df462fd3c3b266))
* **expedition:** trim gem pool and introduce directed skill gems from chapter three ([8ecd4bb](https://github.com/arcadia-eternity/arcadia-eternity/commit/8ecd4bb422cc69081a82440b6219bfb6646d1d6c))
* **expedition:** unify between-battle choices and restore original supplies ([b6863f5](https://github.com/arcadia-eternity/arcadia-eternity/commit/b6863f5faeacec139cce1369de6cc5e25b8c5b4a))
* **expedition:** unify party, skill and item selection in the expedition bag ([8c4107a](https://github.com/arcadia-eternity/arcadia-eternity/commit/8c4107a8c287208a7110d29ba21f528d2e219cdf))
* **expedition:** use boss health bars for SPT and elite encounters ([e839975](https://github.com/arcadia-eternity/arcadia-eternity/commit/e839975a24141c640fba0a2775d62d2be8e043de))
* **expedition:** use client item artwork and add aptitude and effort fruits ([107304b](https://github.com/arcadia-eternity/arcadia-eternity/commit/107304b62a4936221819c45479adf4170ad97beb))
* **expedition:** weight experience rewards by chapter and team levels ([3c07104](https://github.com/arcadia-eternity/arcadia-eternity/commit/3c07104f232db2437efbd55f3a45b3483219057f))
* manage official environments as packages ([00cac10](https://github.com/arcadia-eternity/arcadia-eternity/commit/00cac10e453c2e8cdd16c136721f8b1cc970f7ae))
* migrate shipped web environments to the browser workspace ([9f7dbb0](https://github.com/arcadia-eternity/arcadia-eternity/commit/9f7dbb0d8ce63af8f159f84e076f3f925510c751))
* **monitoring:** add Grafana server overview dashboard ([af774fe](https://github.com/arcadia-eternity/arcadia-eternity/commit/af774fe5d0a3dc63eedba1c58918ea70b9b98452))
* **packs:** lock switch and move choices together in the official 120 IV environment ([ef95a17](https://github.com/arcadia-eternity/arcadia-eternity/commit/ef95a17e3b60b839d244fec7d1bbd1aeaa7d28a6))
* **server:** export runtime metrics to Grafana Cloud ([002ad4a](https://github.com/arcadia-eternity/arcadia-eternity/commit/002ad4a6e04bfbd85fa057452d251a297046dfce))
* share personal environments through private rooms ([ccb32dc](https://github.com/arcadia-eternity/arcadia-eternity/commit/ccb32dca37de55ab7cd6196bcb1ce980bce7f08e))
* ship 269 official skins with grouped YAML declarations and shared media caching ([87d3bb1](https://github.com/arcadia-eternity/arcadia-eternity/commit/87d3bb193b2cdc288f37b157ad758f513bd9abbc))
* support form-specific skins and shared appearances across transformations ([a080796](https://github.com/arcadia-eternity/arcadia-eternity/commit/a080796d4aedeb2fdeab59c79592eeedb15024e9))
* **ugc:** unify environment editing and publishing and move the package library to environments ([0a6e2b7](https://github.com/arcadia-eternity/arcadia-eternity/commit/0a6e2b7d5029966d5b75dee00e50cdb0beb3de7f))
* unify species and skin animations and redesign the team builder ([4fe349f](https://github.com/arcadia-eternity/arcadia-eternity/commit/4fe349fd65dd2f4912c839ebd7578fe1b088bdc2))
* unify workshop environment updates ([a2aabe0](https://github.com/arcadia-eternity/arcadia-eternity/commit/a2aabe0397c717dd61ade681229e987d72525955))
* **web-ui:** add dedicated boss battle panels and segmented boss HP bars ([f2666e6](https://github.com/arcadia-eternity/arcadia-eternity/commit/f2666e6398151f399a30ef7ea561a213abee6839))
* **web-ui:** improve matchmaking and training presets ([6b06df5](https://github.com/arcadia-eternity/arcadia-eternity/commit/6b06df5a1a2261984d7db8e19bc51e229cca97a6))
* **web-ui:** manage environments installed in the browser ([283fbda](https://github.com/arcadia-eternity/arcadia-eternity/commit/283fbda1b8cfc74b1e851bc2fda99d3433b32fee))
* **web-ui:** preload expedition Toy resources and show progress on the home screen ([d3eda6b](https://github.com/arcadia-eternity/arcadia-eternity/commit/d3eda6b5559d63dc177a425af4d9d9a3cb2b3e62))
* **web-ui:** preview animated models and skins in the species dex ([67d2133](https://github.com/arcadia-eternity/arcadia-eternity/commit/67d21330a9d60a2473b103f51636eb01fdf09ffd))
* **web-ui:** redesign dex browsing and enrich species details ([d2d0698](https://github.com/arcadia-eternity/arcadia-eternity/commit/d2d06980a8764d8204740ef059e2c78cbb6eaece))
* **web-ui:** redesign the turn and global mark display and show expedition progress ([669405e](https://github.com/arcadia-eternity/arcadia-eternity/commit/669405e8d653bc1b366b4a5ab6c9881857050cef))
* **web-ui:** save finished battles as local reports ([97deffd](https://github.com/arcadia-eternity/arcadia-eternity/commit/97deffdbd2819ca66e4435703e0d256a3fd499e3))
* **web-ui:** share the environment workspace with browser installations ([454090f](https://github.com/arcadia-eternity/arcadia-eternity/commit/454090fe77b9988e9122c03d03e1b1eadc23873d))
* **web-ui:** update Arcadia Eternity and Expedition logos ([370f6f4](https://github.com/arcadia-eternity/arcadia-eternity/commit/370f6f4b427db010563c6f6661802a5cf1493ae8))
* **web:** browse collection sources and archived builds from camp and the road ([04f1809](https://github.com/arcadia-eternity/arcadia-eternity/commit/04f1809513c8184545cbdbfb25634c8d458492d4))
* **web:** integrate expedition scenes, responsive camp controls and durable turn prompts ([af6cc27](https://github.com/arcadia-eternity/arcadia-eternity/commit/af6cc27d7a2b96c2b93ffc0b80ae3280858e7a27))
* **web:** make expedition camp and large starter rosters full screen ([5752e30](https://github.com/arcadia-eternity/arcadia-eternity/commit/5752e3033a0f37df1328f6cf973349cb589a347b))
* **web:** match from the lobby using server-configured environment preferences ([fc2657b](https://github.com/arcadia-eternity/arcadia-eternity/commit/fc2657bb8367ab961d602c889cab565571a8b699))
* **web:** pace multihit feedback and play one skill sound per cast ([693ed74](https://github.com/arcadia-eternity/arcadia-eternity/commit/693ed7493c23eee50733e611d5451ef68ceb6ed5))
* **web:** play build-pinned SWF locally with verified Ruffle dependencies ([c3697ed](https://github.com/arcadia-eternity/arcadia-eternity/commit/c3697edde46a854d07b67f6001ba36085044a6fe))
* **web:** share battle command styling and resume expedition capsule throws in place ([725bcdc](https://github.com/arcadia-eternity/arcadia-eternity/commit/725bcdc82f4fbcb89ce33a9d6d935cc8ed57e840))
* **web:** share game settings across expedition and battle controls ([9b44960](https://github.com/arcadia-eternity/arcadia-eternity/commit/9b44960a14eb0ae082cc882b5c692c9c6a41f549))
* **web:** support environment transfers and a browser content package library ([52f9f93](https://github.com/arcadia-eternity/arcadia-eternity/commit/52f9f937610640e331e62785938e423df515b822))
* **web:** switch servers in place and clarify lobby, matchmaking and account status ([07ac478](https://github.com/arcadia-eternity/arcadia-eternity/commit/07ac478c7e8f91c476dce729137d40c4dc0fafcc))
* **workshop:** detect local Git and guide desktop users through setup ([2a3461a](https://github.com/arcadia-eternity/arcadia-eternity/commit/2a3461aee893d32f5f7686d39bf280dc879579b7))
* **workshop:** install and run workshop environments in the browser ([23fa7a8](https://github.com/arcadia-eternity/arcadia-eternity/commit/23fa7a88cabc89a70a06cbcad8f8c4703eedb731))
* **workshop:** install content packs into selected environments ([8af071f](https://github.com/arcadia-eternity/arcadia-eternity/commit/8af071f3b6e8bc185e86aa5faac7f16beb38f48e))
* **workshop:** let players switch between mirrors and direct sources ([35322c5](https://github.com/arcadia-eternity/arcadia-eternity/commit/35322c5783ef340dc752852735d1ec2991ecf9c2))
* **workshop:** replace browser WebContainer installer with UPM ([519cc37](https://github.com/arcadia-eternity/arcadia-eternity/commit/519cc37afff1c7026cfffbcab4f53bb02c24ce05))
* **workshop:** resolve npm dependencies in an isolated installer popup ([a4544a1](https://github.com/arcadia-eternity/arcadia-eternity/commit/a4544a126fffcfac7ce9c908b79c87f2ac40544e))
* **workshop:** support package mirrors and resolve Git releases without the GitHub API ([8c5aa9e](https://github.com/arcadia-eternity/arcadia-eternity/commit/8c5aa9e339e339830183fb8cf32d2fda7733b995))


### 🐛 Bug Fixes

* **auth:** restore web logins across tabs on paired cross-site deployments ([34a2e5d](https://github.com/arcadia-eternity/arcadia-eternity/commit/34a2e5d19fca2573d96f40d234ee4b55b9efbed6))
* avoid workspace update authorization deadlocks ([850d44f](https://github.com/arcadia-eternity/arcadia-eternity/commit/850d44fd8038dc597a8f9726909a17afdd3cbe3e))
* **base:** align battle descriptions with repair-server text and implemented effects ([14ca5fd](https://github.com/arcadia-eternity/arcadia-eternity/commit/14ca5fdac5fadbadae0d7691c0cce33b250ed0b5))
* **base:** align judgment and poison healing reductions with descriptions ([2cf2f9f](https://github.com/arcadia-eternity/arcadia-eternity/commit/2cf2f9fd1c9cea42a760626095f08ec2cb59c943))
* **base:** apply flow marks before resolving the triggering hit ([cc03b88](https://github.com/arcadia-eternity/arcadia-eternity/commit/cc03b889d3771e973ac28d6a309531895a51351b))
* **base:** bind weakness speed penalty to the creating mark ([42cf5fa](https://github.com/arcadia-eternity/arcadia-eternity/commit/42cf5fab96488aea61c57fac7c41aa9cc4d74bb3))
* **base:** consolidate shared skill variants ([925d922](https://github.com/arcadia-eternity/arcadia-eternity/commit/925d922f87116ce5617b7328fe7e3b7c902bacfe))
* **base:** correct conditional mark ownership and sleep-triggered fear ([ecfb91f](https://github.com/arcadia-eternity/arcadia-eternity/commit/ecfb91f25756ecb185f374da3c820df61fc5341c))
* **base:** keep experimental selection restrictions in battle fixtures ([9c92c4f](https://github.com/arcadia-eternity/arcadia-eternity/commit/9c92c4f4178ba55a862ef246c86888c52d1675e4))
* **base:** keep 奥黛丽 and 赫本 on separate acquisition lines ([75cb342](https://github.com/arcadia-eternity/arcadia-eternity/commit/75cb342220da1519c7da04ad8e3ee27782c4ec1e))
* **base:** link specific marks in battle descriptions and reserve markName for generic terms ([0b0fab8](https://github.com/arcadia-eternity/arcadia-eternity/commit/0b0fab86bf1da87dfda5e2f3605d13d5a663112f))
* **base:** move weakness and status modifiers with transferred marks ([d5ce188](https://github.com/arcadia-eternity/arcadia-eternity/commit/d5ce1885600bc8351b68275c2d3b533d31f5a6fc))
* **base:** pin official community packs from npm across all shipped environments ([9e0314f](https://github.com/arcadia-eternity/arcadia-eternity/commit/9e0314ffecac7eabed707659219aca2bc2b41138))
* **base:** preserve prerequisite marks and accumulated stacks across switches ([6aa048a](https://github.com/arcadia-eternity/arcadia-eternity/commit/6aa048a966b344fa476a2fd9646d5dfc17893bfe))
* **base:** remove unused mark application helper after modifier migration ([42dae6c](https://github.com/arcadia-eternity/arcadia-eternity/commit/42dae6ca879ad53423829405890723706a3932bd))
* **base:** restore mark icons and descriptions and remove unused marks ([997526c](https://github.com/arcadia-eternity/arcadia-eternity/commit/997526c04524dd43ad971315ea309595d2073fca))
* **base:** scale secondary effect chances across multihit strikes ([91a8d4f](https://github.com/arcadia-eternity/arcadia-eternity/commit/91a8d4f37fbe722f0f0c9e440c733c720422b4b3))
* **base:** share abnormal immunity for 使命之火 and extend it with 针灸纹章 ([b77152d](https://github.com/arcadia-eternity/arcadia-eternity/commit/b77152d03ff050e6a0b7e44515546c272ea62651))
* **base:** ship golden zodiac 0.1.6 and record the seven purgatories release commit ([9355518](https://github.com/arcadia-eternity/arcadia-eternity/commit/9355518a6f9fcd7455a7ede1c627402878e2dc06))
* **base:** unify rich text and mark references in Chinese battle descriptions ([9ad3a0d](https://github.com/arcadia-eternity/arcadia-eternity/commit/9ad3a0d791ddd3950655e3e03dc566c9d4d6fa10))
* **base:** update all three shipped environments to 6.13.2 and share expedition packs ([720d150](https://github.com/arcadia-eternity/arcadia-eternity/commit/720d15026dab8e9d847ad273ad5ab87123b467c6))
* **battle:** assemble pinned modules from the verified environment snapshot ([465776a](https://github.com/arcadia-eternity/arcadia-eternity/commit/465776a914816bcc606fae65ad8fda83bc663524))
* **battle:** award heart bonus to the transferred mark ([552fae5](https://github.com/arcadia-eternity/arcadia-eternity/commit/552fae547a1f39d73808db5378ae688b713398d9))
* **battle:** choose AI moves within projected rage after a knockout ([f7b15f8](https://github.com/arcadia-eternity/arcadia-eternity/commit/f7b15f86c2604f6edec421b4eee04d97e276220a))
* **battle:** correct skill order and settle bonuses in the original event ([78dba21](https://github.com/arcadia-eternity/arcadia-eternity/commit/78dba21a2899eee63e8cc996b21d094569699b55))
* **battle:** enforce mark recipient rules on application and transfer ([33377e0](https://github.com/arcadia-eternity/arcadia-eternity/commit/33377e0bd3407be772c44f2255b13332b8919810))
* **battle:** export selection context for the author SDK reference ([b2b2db5](https://github.com/arcadia-eternity/arcadia-eternity/commit/b2b2db5db850d2bcb9fece66e441708e477d5ccf))
* **battle:** fit health and rage bars to boss battle panels ([7fb4481](https://github.com/arcadia-eternity/arcadia-eternity/commit/7fb448164ea420eab00b893ab7ab09ee289a9325))
* **battle:** ignore stat stages in effect formulas while preserving mark bonuses ([f8395a1](https://github.com/arcadia-eternity/arcadia-eternity/commit/f8395a1d9782195d535277f6899f24cb50bb383f))
* **battle:** increase shared worker session capacity ([fe49373](https://github.com/arcadia-eternity/arcadia-eternity/commit/fe4937390cc2210c1da7f8161808e2f26c0d919b))
* **battle:** keep selection window helpers within the native pack boundary ([39133ed](https://github.com/arcadia-eternity/arcadia-eternity/commit/39133ed6cb9d19e565226585c225c144dfbf1c67))
* **battle:** prepare the local effect sandbox before enabling battle start ([876c4ee](https://github.com/arcadia-eternity/arcadia-eternity/commit/876c4ee64215b2cf5d218f040234a9504f459dd3))
* **battle:** preserve stacking and enforce mark exclusivity on transfer ([28d8543](https://github.com/arcadia-eternity/arcadia-eternity/commit/28d8543c9800d1ccf501007d521cbf1d701352e4))
* **battle:** recover ordered view updates and share spectator projections ([167281d](https://github.com/arcadia-eternity/arcadia-eternity/commit/167281dc806b4af9c7627dff0e1b54912a85cc4c))
* **battle:** release unused prewarm leases without terminating shared workers ([ab81eae](https://github.com/arcadia-eternity/arcadia-eternity/commit/ab81eae35aff13321ba54b1015eaf6b3be174bcb))
* **battle:** separate default mark stacks from stack limits ([15528da](https://github.com/arcadia-eternity/arcadia-eternity/commit/15528da244ec005026dfa2c0901c11f5807b22cc))
* **battle:** separate skill recipients from hit targets and effect owners ([5b977a7](https://github.com/arcadia-eternity/arcadia-eternity/commit/5b977a7e8b94c8060071941803083aec13a4a7cf))
* **battle:** settle grouped modifiers with exact decimal arithmetic ([0f3a7d4](https://github.com/arcadia-eternity/arcadia-eternity/commit/0f3a7d4525ab3bbeef35cf8d06b11730f63946c4))
* **battle:** share environment workers across sessions ([95e1104](https://github.com/arcadia-eternity/arcadia-eternity/commit/95e1104532b6cc7e02a2b13d28a6f218178aada8))
* bound Unity decoding and preserve optional skins across installs, rooms and playback ([c100d31](https://github.com/arcadia-eternity/arcadia-eternity/commit/c100d310a5232a4ede6199abcccddb2f74e1bec1))
* **ci:** parallelize regression checks and decouple desktop packaging ([49481b0](https://github.com/arcadia-eternity/arcadia-eternity/commit/49481b078d70a65ad5e46d2f021f240e03c207c8))
* **ci:** register the offline Electron builder as a Knip entry ([a5e59e3](https://github.com/arcadia-eternity/arcadia-eternity/commit/a5e59e3e203bd1e32a6d63f129a7d406a19e3b75))
* **ci:** scope SDK validation and decouple regression checks from pack data ([0fa50b3](https://github.com/arcadia-eternity/arcadia-eternity/commit/0fa50b3d44b8bac5d729bfc85907dd023f51c093))
* **ci:** stabilize environment release regression checks ([5421ac4](https://github.com/arcadia-eternity/arcadia-eternity/commit/5421ac462880ae2b5f55c08f74f28c929fba0648))
* **ci:** stabilize workshop startup and test current environment rules ([f9eda31](https://github.com/arcadia-eternity/arcadia-eternity/commit/f9eda3148032c49c823145e73b36589dbc97a392))
* **ci:** track expedition build entries and remove unused effect re-exports ([773ea34](https://github.com/arcadia-eternity/arcadia-eternity/commit/773ea34512374161909a59ba5a88c64b08642394))
* **client:** use the stable official battle server domain on web and desktop ([8f23e8b](https://github.com/arcadia-eternity/arcadia-eternity/commit/8f23e8b0672bbba4e947741b89c9f58873cb661f))
* complete mark descriptions and reuse the accuracy boost mark ([182e071](https://github.com/arcadia-eternity/arcadia-eternity/commit/182e071ae080f8679041d868a8aed86996c6c5a4))
* **content:** align shipped random battle preparation across web, CLI and server ([0da6265](https://github.com/arcadia-eternity/arcadia-eternity/commit/0da62656a0600ba1b553968d9fbe3c7a1ca9e25b))
* **content:** equip random battle emblems and upgrade bundled community packs ([80ce070](https://github.com/arcadia-eternity/arcadia-eternity/commit/80ce07053173db82306ec7bd66a26d38addef740))
* **content:** guarantee climax hits and update bundled battle and expedition packs ([b5b0673](https://github.com/arcadia-eternity/arcadia-eternity/commit/b5b0673b5a1e6b4a687a8844f573d7758a6dac9f))
* **content:** recover workspace ownership after Linux reuses a PID on reboot ([07f9140](https://github.com/arcadia-eternity/arcadia-eternity/commit/07f914064d5586019f5d688102d1292c9a8c735b))
* **content:** ship Golden Zodiac 0.1.5 in random battles ([55f1e8e](https://github.com/arcadia-eternity/arcadia-eternity/commit/55f1e8eaad8fe0498ff6a7b194f26dbf868473d1))
* **desktop:** ad-hoc sign macOS apps and verify the distributed bundle ([895ea24](https://github.com/arcadia-eternity/arcadia-eternity/commit/895ea24ed29deefdc73337c9cada2ac7872a3d55))
* **desktop:** bundle main process dependencies and verify release startup ([60cd08e](https://github.com/arcadia-eternity/arcadia-eternity/commit/60cd08eb1edc9d0b90737d2db04805db500f9a25))
* **desktop:** include workshop runtime module in packaged apps ([d6dee89](https://github.com/arcadia-eternity/arcadia-eternity/commit/d6dee8904e800f2c5d7aa7cf2a2f7df7c358b122))
* **desktop:** restore platform- and variant-aware client updates ([283ea0c](https://github.com/arcadia-eternity/arcadia-eternity/commit/283ea0c13f68398c0d1c1a563080b1681eee864e))
* **desktop:** reuse identical content packages on reinstall ([0d960c3](https://github.com/arcadia-eternity/arcadia-eternity/commit/0d960c3a3219d93ae78ede31aac32bd8ba59c1e0))
* **desktop:** share differential updates with offline media installs ([e8cccdf](https://github.com/arcadia-eternity/arcadia-eternity/commit/e8cccdf84c67b5aa6950194967bc0dff24f29fef))
* **docs:** fail on unresolved SDK imports and restore stat stage references ([3a15e1b](https://github.com/arcadia-eternity/arcadia-eternity/commit/3a15e1b96925b1fc639bbbee0b22e6670af58a7e))
* **docs:** resolve schema exports and build creator docs in CI ([01d3802](https://github.com/arcadia-eternity/arcadia-eternity/commit/01d38020665242e665fff24b81cc0aaab467e4b6))
* **environment:** remove base evasion from 120 ([fcce35f](https://github.com/arcadia-eternity/arcadia-eternity/commit/fcce35fd770d7dceb9a91de3809bdd5e3f61e065))
* **expedition:** allow discarding incompatible saves ([0f43811](https://github.com/arcadia-eternity/arcadia-eternity/commit/0f4381144eadaec44ea428720439b5a89cb9753c))
* **expedition:** apply gems when selecting a move ([e216700](https://github.com/arcadia-eternity/arcadia-eternity/commit/e2167005ae67880ecfa06b13a8d9f854e731fdf9))
* **expedition:** build workspace dependencies before packaging Toy ([5547ceb](https://github.com/arcadia-eternity/arcadia-eternity/commit/5547ceb801db8d9e45b4b3c6974956e42c7a8190))
* **expedition:** complete initial relic behavior and coverage ([8eac822](https://github.com/arcadia-eternity/arcadia-eternity/commit/8eac82228ebcca634253aa7e992d4be9d6d30484))
* **expedition:** contain reward layout and reveal details on demand ([e4543ce](https://github.com/arcadia-eternity/arcadia-eternity/commit/e4543ce5115071d7e394b2258dcdf9d6ff708313))
* **expedition:** delay early encounters and randomize gaps between linked battles ([df6d63a](https://github.com/arcadia-eternity/arcadia-eternity/commit/df6d63a877628c5d961fcd5ab246f0f699468fe3))
* **expedition:** dismiss resolved skill notifications ([f55fcc3](https://github.com/arcadia-eternity/arcadia-eternity/commit/f55fcc30f63d0656b2d987cc658915135559193a))
* **expedition:** fill empty climax slots after missed level unlocks ([2ca745d](https://github.com/arcadia-eternity/arcadia-eternity/commit/2ca745d156e42b7e11eebfe867be0f5f74c1ed70))
* **expedition:** fix the phantom icon ([3b2c85a](https://github.com/arcadia-eternity/arcadia-eternity/commit/3b2c85a4713b8fad3c5b3566bb3044cefc9c2bb1))
* **expedition:** fully restore teams between regions and trigger homebells at midpoints ([edde2a8](https://github.com/arcadia-eternity/arcadia-eternity/commit/edde2a8a9832304d34ac2e98c00c3162f6ea202a))
* **expedition:** grant family moves on non-egg recruits and verify collection routes ([7019bfc](https://github.com/arcadia-eternity/arcadia-eternity/commit/7019bfc9578e42f270c276facdaf6104dc1659ac))
* **expedition:** group skill gems and describe partner gems in the archive ([3789652](https://github.com/arcadia-eternity/arcadia-eternity/commit/3789652ce62f1914f8e3fea625398d01aa73c3a2))
* **expedition:** hide site navigation during battles ([077a544](https://github.com/arcadia-eternity/arcadia-eternity/commit/077a544a23f04ac0ca5456c107530aba3f8f9886))
* **expedition:** increase basic potion healing to 35 HP ([f527054](https://github.com/arcadia-eternity/arcadia-eternity/commit/f527054a623d96b4aec7a020615cc15ad4fc3db0))
* **expedition:** isolate Toy accounts and guard concurrent archive transfers ([889cff0](https://github.com/arcadia-eternity/arcadia-eternity/commit/889cff08ff404cb667dbb0f22373da52bc6d6f19))
* **expedition:** keep camp recall interactive ([6bfd6e4](https://github.com/arcadia-eternity/arcadia-eternity/commit/6bfd6e46a6688e65f4c1d54c80143cdb6bd6179e))
* **expedition:** keep fainted pets in the battle roster ([35517dd](https://github.com/arcadia-eternity/arcadia-eternity/commit/35517dd97a60281527fb74a6414e4331b417743b))
* **expedition:** keep medicines out of battle and restrict turn commands to capsule throws ([e4fc992](https://github.com/arcadia-eternity/arcadia-eternity/commit/e4fc9920662b68ccaddadaf31ce74c62c7f9d713))
* **expedition:** keep the road backdrop visible while battles load ([25a57fb](https://github.com/arcadia-eternity/arcadia-eternity/commit/25a57fbb38f82a7c70090daa37b47805e770709b))
* **expedition:** let allies equip newly learned moves ([757283f](https://github.com/arcadia-eternity/arcadia-eternity/commit/757283fa01be88b9bb4943dea588cd7bc229e159))
* **expedition:** let players choose the recall recipient ([9f4a932](https://github.com/arcadia-eternity/arcadia-eternity/commit/9f4a93270e0bce726b74343d59d8d869feef2ec5))
* **expedition:** limit aptitude fruits to one selected stat ([060890d](https://github.com/arcadia-eternity/arcadia-eternity/commit/060890dcd86b2aa53fc9ea8008e01d0c28f10d6a))
* **expedition:** limit post-battle capture and skip KO on catches ([028499a](https://github.com/arcadia-eternity/arcadia-eternity/commit/028499a63776e2e7d59ce67ff1a46983fea239bc))
* **expedition:** match guest dialogue backgrounds to encounter locations ([49bdee0](https://github.com/arcadia-eternity/arcadia-eternity/commit/49bdee0a52f1adec2458a9097ffe3ed6ee007e7c))
* **expedition:** max out the selected IV with supreme aptitude fruit ([d2a082e](https://github.com/arcadia-eternity/arcadia-eternity/commit/d2a082e68bcc36433f7103c5bb3d4cc25632753a))
* **expedition:** omit cleared contracts and blessings across checkpoint restores ([7e571e4](https://github.com/arcadia-eternity/arcadia-eternity/commit/7e571e4334ff5ab4f4cf1d9bc41bab7ba0388691))
* **expedition:** open road events without extra clicks ([5733b44](https://github.com/arcadia-eternity/arcadia-eternity/commit/5733b44addfafc2e690447856ccdfa9a51475d34))
* **expedition:** persist aptitude fruit gains in the family collection ([8305432](https://github.com/arcadia-eternity/arcadia-eternity/commit/83054323909fe16f62af0fa89075ef2d921b7071))
* **expedition:** pin Seven Purgatories 0.1.7 and load compiled evolution metadata ([3df013f](https://github.com/arcadia-eternity/arcadia-eternity/commit/3df013f808694f1399f270c1761f296aaac9ac4c))
* **expedition:** preserve the selected lead between battles ([2685664](https://github.com/arcadia-eternity/arcadia-eternity/commit/2685664c573f5e0843a443cb65a5071dc531195c))
* **expedition:** prevent repeat events and limit merchant visits to three random chapters ([954ac57](https://github.com/arcadia-eternity/arcadia-eternity/commit/954ac57539b4ec15c4900fd958fbed4142dc2413))
* **expedition:** preview and confirm effort item use ([727f360](https://github.com/arcadia-eternity/arcadia-eternity/commit/727f360eeb4e84c35408af07d188f2d80b99c896))
* **expedition:** recruit directly when the party has room ([1623879](https://github.com/arcadia-eternity/arcadia-eternity/commit/1623879e90e5853348204a57d6b4b2baa9a700c8))
* **expedition:** redesign the flywheel chip icon ([8a57960](https://github.com/arcadia-eternity/arcadia-eternity/commit/8a579608c987129f6776a4cc7b50364af6e12ce7))
* **expedition:** restore missing encounter backgrounds ([91e3545](https://github.com/arcadia-eternity/arcadia-eternity/commit/91e35451aaec8ec22926defda63057ce206e993a))
* **expedition:** retain the northern spirit sound using the verified original variant ([a9a0185](https://github.com/arcadia-eternity/arcadia-eternity/commit/a9a0185a7454e908899386165065641acd8fdfc2))
* **expedition:** return directly from notification skill editor ([3022560](https://github.com/arcadia-eternity/arcadia-eternity/commit/302256080d83d69dc0662e7c2c9d2a78589f0b06))
* **expedition:** reuse base pack battle music and remove duplicate MP3s ([c721569](https://github.com/arcadia-eternity/arcadia-eternity/commit/c721569228146b8435467afd5a800c74979126ef))
* **expedition:** show actual HP during preparation ([c4f9e7e](https://github.com/arcadia-eternity/arcadia-eternity/commit/c4f9e7e02558b9e3978fd2093f1098f132ae65b3))
* **expedition:** show dismissible growth notifications ([325c573](https://github.com/arcadia-eternity/arcadia-eternity/commit/325c573272cf7c43c3a5230f49bab10670335eae))
* **expedition:** show hidden skill unlock conditions ([4c050fa](https://github.com/arcadia-eternity/arcadia-eternity/commit/4c050faaa8bec34e63193542099258daf8ebf6ee))
* **expedition:** show shared relics at team level ([e36cc95](https://github.com/arcadia-eternity/arcadia-eternity/commit/e36cc952db07a5af8ed338b1c898c27e797cdac5))
* **expedition:** skip the battle loading screen ([5cef57c](https://github.com/arcadia-eternity/arcadia-eternity/commit/5cef57c406574d3abdb7d103ca1510eb38b6f8ff))
* **expedition:** teach hidden moves through form-specific trials without level gates ([6f344f1](https://github.com/arcadia-eternity/arcadia-eternity/commit/6f344f199cdbcda0d7211232f5ce03bf334a66b0))
* **expedition:** update level fruit and nature potion artwork ([bc6e2ec](https://github.com/arcadia-eternity/arcadia-eternity/commit/bc6e2ec795fb7c84be083c69f3c67fd8a9b45f04))
* **expedition:** use original pack evolution levels and restore the party after guardian victories ([57d4deb](https://github.com/arcadia-eternity/arcadia-eternity/commit/57d4debe362212159184c18163a04920fd4b6e18))
* **expedition:** use player and BiliToy nicknames in battle logs ([06c3589](https://github.com/arcadia-eternity/arcadia-eternity/commit/06c35896b0acddc1fc1997df23cb869ada95a7a3))
* **expedition:** use the five supplied capsule item icons throughout the journey ([0705049](https://github.com/arcadia-eternity/arcadia-eternity/commit/0705049c7aa4312ec1a89e6a3a88f2f1dc783454))
* honor Flash timeline hit flags and source frame rates ([2c7e712](https://github.com/arcadia-eternity/arcadia-eternity/commit/2c7e712589b4dd6c94dbb2d00705482bdd56183a))
* keep externally installed environments read-only ([bcf9eae](https://github.com/arcadia-eternity/arcadia-eternity/commit/bcf9eae43b35b23ae31c00f5e6366bfa4349c2b7))
* load bundled environment manifests from the desktop runtime ([2103759](https://github.com/arcadia-eternity/arcadia-eternity/commit/21037594d53194678cfc31fae5403c66be9a082a))
* make package update checks manual ([1bee36e](https://github.com/arcadia-eternity/arcadia-eternity/commit/1bee36e4f18fb9178ff9d6d883575bf1b4bda8a6))
* **matchmaking:** acknowledge queue before starting battle ([5b2a0a7](https://github.com/arcadia-eternity/arcadia-eternity/commit/5b2a0a7ed8cb0902d936b8c1314b9ff1e572bfcd))
* **matchmaking:** expire stalled battle startup ([65099a7](https://github.com/arcadia-eternity/arcadia-eternity/commit/65099a789db3016db49d13289f3681bddaf75a10))
* mirror pinned official resource assets ([196abb2](https://github.com/arcadia-eternity/arcadia-eternity/commit/196abb29e5a6feb4e13896dd60d51090d3fe01e7))
* **packs:** allow environments to use compatible base versions ([6e931ca](https://github.com/arcadia-eternity/arcadia-eternity/commit/6e931ca8cb60abd95b5ad1e2694a214f1ca1ed25))
* preserve AI and private room battle flows ([3672d54](https://github.com/arcadia-eternity/arcadia-eternity/commit/3672d54efb9a9f4209e50ab05c26ccaf4d39bb1d))
* preserve management state during session recovery ([5430820](https://github.com/arcadia-eternity/arcadia-eternity/commit/5430820e74102a6af97a3c5c7fb131b0795dfa21))
* publish the Flash cross-domain policy at the Fly website root ([ea79984](https://github.com/arcadia-eternity/arcadia-eternity/commit/ea79984648103ee2844a29e96635434968a513dd))
* refresh official environments before package updates ([1939bb3](https://github.com/arcadia-eternity/arcadia-eternity/commit/1939bb34b5c200c90b48628a4169fa7d3b7f7dc4))
* release official environment packages with the base pack ([4125a19](https://github.com/arcadia-eternity/arcadia-eternity/commit/4125a19c9ae6727a261d6e796adf7904f549eb6a))
* **release:** align official pack ranges with the client major ([ea13ca6](https://github.com/arcadia-eternity/arcadia-eternity/commit/ea13ca60ccad0f6f17773187cef851633378d87e))
* repair CI environment workflows ([b063ca9](https://github.com/arcadia-eternity/arcadia-eternity/commit/b063ca9bce5a8bf838c9e92ad4ce621b0ffb71c0))
* resolve shipped environment packages from releases ([fdc123d](https://github.com/arcadia-eternity/arcadia-eternity/commit/fdc123dc390ce001153d4964abdebf20cd0916ab))
* restore environment regression checks ([9c12c2c](https://github.com/arcadia-eternity/arcadia-eternity/commit/9c12c2c5a06a4e590d10b2c824868024e20c3596))
* serve pinned Seer 1 skin assets through jsDelivr ([4d0f52d](https://github.com/arcadia-eternity/arcadia-eternity/commit/4d0f52da2fe719e5dd6d9615335731d99b94a973))
* **server:** bound connection and metrics shutdown and finish workspace cleanup ([36e6577](https://github.com/arcadia-eternity/arcadia-eternity/commit/36e6577cfbdb653263a297c3ceb18dd5872ed4f2))
* **skins:** correct Seer 1 portraits, wire special moves and add five Ray skins ([0d008a5](https://github.com/arcadia-eternity/arcadia-eternity/commit/0d008a59a52f54f86d807306a0264b1b3c4ef16f))
* unify environment editing and dependency updates ([9b76ff8](https://github.com/arcadia-eternity/arcadia-eternity/commit/9b76ff8b1be7ef920e611056a15ddd98e71a7d96))
* **web-ui:** accept large environment catalogs and load Toy music from the resource CDN ([ef126b1](https://github.com/arcadia-eternity/arcadia-eternity/commit/ef126b1eaa5152b02c2ac554982018b5f53ac8df))
* **web-ui:** clarify mark timers and keep short marks bright ([1a57840](https://github.com/arcadia-eternity/arcadia-eternity/commit/1a5784044b4cd61350742d60f03c950858820f30))
* **web-ui:** clear pending actions between battles and isolate worker reuse test ([5d9d08f](https://github.com/arcadia-eternity/arcadia-eternity/commit/5d9d08f60665de675ec134615ddd66d546b883ae))
* **web-ui:** keep long replay logs within the battle dock ([a996e82](https://github.com/arcadia-eternity/arcadia-eternity/commit/a996e822f8e6c24118ca37e08be8f5356f31573b))
* **web-ui:** keep selected names visible in author preview ([3d5307d](https://github.com/arcadia-eternity/arcadia-eternity/commit/3d5307dd26e88239d0914a4c93a722277bf7df30))
* **web-ui:** keep turn actions locked until battle playback finishes ([f160a49](https://github.com/arcadia-eternity/arcadia-eternity/commit/f160a49c9567b51eaec858acd57776f3e2d3384c))
* **web-ui:** release a skill wait when its cast is replaced ([eb04470](https://github.com/arcadia-eternity/arcadia-eternity/commit/eb044704a7e582e1570b753fdeaa38f470421946))
* **web-ui:** return author preview battles to team setup ([ec9f255](https://github.com/arcadia-eternity/arcadia-eternity/commit/ec9f255ddd5c33d2f3bb86b5e70969b15fee3801))
* **web-ui:** serve expedition Toy archives and assets with allowed binary suffixes ([dcf2c7a](https://github.com/arcadia-eternity/arcadia-eternity/commit/dcf2c7a451cb4b9631b0e600fb55d2c5e5b06116))
* **web-ui:** skip absorb reactions on defeated pets ([a923982](https://github.com/arcadia-eternity/arcadia-eternity/commit/a9239821dbe793b5260cddb12adf2e5fafb3b70e))
* **web-ui:** wait for the active skill animation before recasting ([2f7a011](https://github.com/arcadia-eternity/arcadia-eternity/commit/2f7a0117227ca0adee5a960baff6fc1712e2da50))
* **web:** defer reserve portraits during local battle startup ([b510a03](https://github.com/arcadia-eternity/arcadia-eternity/commit/b510a03f74c0b484de4c46324f5fabf08461681f))
* **web:** disable skills that exceed projected rage after switching ([41b7923](https://github.com/arcadia-eternity/arcadia-eternity/commit/41b7923a8c475424c108f702d6ac01710a84d580))
* **web:** dismiss touch previews and keep battle controls clear ([39b1775](https://github.com/arcadia-eternity/arcadia-eternity/commit/39b1775c12cf0b270b8a69ffa5f37e5fc2899d29))
* **web:** exclude the legacy pet player from client bundles ([5dd168d](https://github.com/arcadia-eternity/arcadia-eternity/commit/5dd168de20e0ed1824462f6e0aeee79c210c570a))
* **web:** prepare incoming battle animations before pets slide in ([6931243](https://github.com/arcadia-eternity/arcadia-eternity/commit/6931243383ac701786f302be027930c56fb999b8))
* **web:** recover player and management sessions across server restarts ([5de7c39](https://github.com/arcadia-eternity/arcadia-eternity/commit/5de7c399ce08175bc7ca48c1fe9c1ec80c56c29c))
* **web:** refresh copied environment dependencies ([d6c0cb9](https://github.com/arcadia-eternity/arcadia-eternity/commit/d6c0cb94807a6720de4e5976f2098a601c4815c9))
* **web:** retry rate-limited room environment relay frames ([db544e4](https://github.com/arcadia-eternity/arcadia-eternity/commit/db544e4d2c8d6b675b2e063fa8e777d9b552d06a))
* **web:** unify room environment selection by version ([bbec8d7](https://github.com/arcadia-eternity/arcadia-eternity/commit/bbec8d7e90847be22fa886bd97190df018abc233))
* **web:** validate published presets in peer environments and refresh browser fixtures ([37860df](https://github.com/arcadia-eternity/arcadia-eternity/commit/37860df15b1c462894f8341941a6234f24f39958))
* **workshop:** follow source changes when updating environment dependencies ([f9e6a59](https://github.com/arcadia-eternity/arcadia-eternity/commit/f9e6a59b6c333b10825d91053ed40be977960421))
* **workshop:** support nested OPFS cache keys ([01d0851](https://github.com/arcadia-eternity/arcadia-eternity/commit/01d085199c912a948602fe78f0b50ade24d62c9c))


### ⚡ Performance Improvements

* **battle:** exclude unused QuickJS WASM variants from client builds ([e6e5ee8](https://github.com/arcadia-eternity/arcadia-eternity/commit/e6e5ee8c36ca86b6254ca1799fbcb231cd31d5a5))
* **server:** run trusted official package effects natively in battle workers ([c30adaa](https://github.com/arcadia-eternity/arcadia-eternity/commit/c30adaaa7d7a5fb9eb7c269edaa7415a5e085de6))
* **server:** validate identical official environment dependencies once per base selection ([5d1d7c2](https://github.com/arcadia-eternity/arcadia-eternity/commit/5d1d7c2bfc77c1acfcc3cd43bee49c479c40f0f2))
* smooth battle playback, preload mark icons and streamline desktop startup ([94eb120](https://github.com/arcadia-eternity/arcadia-eternity/commit/94eb120be2e97e6a290a979b1dc1933be26b257b))
* streamline environment delivery, client startup and battle media loading ([b2aae17](https://github.com/arcadia-eternity/arcadia-eternity/commit/b2aae17d7578f668db66afd4c28893bb7862dd99))
* **web-ui:** prefer hardware WebGPU for transparent SWF playback ([061cfe0](https://github.com/arcadia-eternity/arcadia-eternity/commit/061cfe04c3aae579033e82baaece7c80511ef67e))
* **web-ui:** serve bundled archives as binary assets and share battle worker code ([d9d52e8](https://github.com/arcadia-eternity/arcadia-eternity/commit/d9d52e8a9cb2a14e05eecd4d356774240f931229))
* **web-ui:** split desktop routes and trim offline stores and expedition metadata ([48aa572](https://github.com/arcadia-eternity/arcadia-eternity/commit/48aa572bc6aecc5de9d9e744d7a94ca19c78d409))
* **web-ui:** trim Git diff grammars and exclude online routes from static builds ([3cf29ce](https://github.com/arcadia-eternity/arcadia-eternity/commit/3cf29ceae98e910a142bd13e678fa7844b996e48))
* **web:** adapt media preloading to network quality and player activity ([574c527](https://github.com/arcadia-eternity/arcadia-eternity/commit/574c527ce17514c2e0a24136032c86c8242698e5))
* **web:** limit memory retained by disk-backed media downloads ([bc2273f](https://github.com/arcadia-eternity/arcadia-eternity/commit/bc2273f073908ca88fd77e85c0c2ec231d0ea0ef))
* **web:** reduce image, audio and animation memory use across clients ([aecb2d3](https://github.com/arcadia-eternity/arcadia-eternity/commit/aecb2d34f41b60461aaafcbd5533fbc6861fb816))
* **web:** warm local team media from disk even when offline ([037e7f5](https://github.com/arcadia-eternity/arcadia-eternity/commit/037e7f5416f7dcadd8561f74daf2d1022ca57eee))


### 📚 Documentation

* **authoring:** guide effect reuse in content packs ([1201aca](https://github.com/arcadia-eternity/arcadia-eternity/commit/1201aca398304314af3c9dcc1b7d0e7b7627ce98))
* **content-dev:** clarify stat stage handling in the Seer 2 recreation skill ([bc01f17](https://github.com/arcadia-eternity/arcadia-eternity/commit/bc01f17019319c6acf75563f6451a19391a8fb38))
* **expedition:** record release coverage and wire the existing checks into CI ([37ebe67](https://github.com/arcadia-eternity/arcadia-eternity/commit/37ebe67813b288623350b5f59ee9fd80d329896f))
* **expedition:** track individual release requirements and independent review findings ([3567f62](https://github.com/arcadia-eternity/arcadia-eternity/commit/3567f62d2c4b9fb8ce12bc21319888b11a9e4d33))
* remove obsolete mark prerequisites index ([d7c9d1c](https://github.com/arcadia-eternity/arcadia-eternity/commit/d7c9d1ca96445b17e031e0685c4bb8a7751435e5))
* **skill:** capture battle modifier and turn order lessons ([bdba501](https://github.com/arcadia-eternity/arcadia-eternity/commit/bdba50143d0a2eb57f1054a63cc69dd53a590c4a))


### ♻️ Code Refactoring

* **base:** apply emblem bonuses to skill instances and distinguish mark recipients from appliers ([4ff544c](https://github.com/arcadia-eternity/arcadia-eternity/commit/4ff544ca36ff2a8caf272d5642fd423511606470))
* **base:** keep consecutive flying history on the ability instance ([dac1eb6](https://github.com/arcadia-eternity/arcadia-eternity/commit/dac1eb6bc65372ab04927dfed1061af9e88f2041))
* **base:** organize content by species family and share media resources ([839760e](https://github.com/arcadia-eternity/arcadia-eternity/commit/839760ee214c9e539cd8bdd0dc0bf03ef4ea074c))
* **base:** organize effects by series and share battle mechanics ([6a0bbd7](https://github.com/arcadia-eternity/arcadia-eternity/commit/6a0bbd7f48cbef1abf9314a1a8cc47703bea7d0c))
* **battle:** delegate player decisions to composable battle policies ([076609e](https://github.com/arcadia-eternity/arcadia-eternity/commit/076609ee46ae300d887894dc91e8b48b078ef4fd))
* **battle:** keep previous miss history on skill instances ([aae9e97](https://github.com/arcadia-eternity/arcadia-eternity/commit/aae9e974cf1c4abf2bde8b38c6c4c6c14fa7c707))
* **battle:** share action windows across turn and switch decisions ([a070b42](https://github.com/arcadia-eternity/arcadia-eternity/commit/a070b428f3c540f7c9ba575b8b207e3a44ca5b88))
* **battle:** share attribute, config, modifier and state primitives outside combat ([4b80d26](https://github.com/arcadia-eternity/arcadia-eternity/commit/4b80d268b4d3ec8a2997f0b733da44dee8b2ebc8))
* **battle:** share phase execution and lifecycle across hosts ([8e4ed14](https://github.com/arcadia-eternity/arcadia-eternity/commit/8e4ed1446e160e1048b9f035683f32895626a359))
* **battle:** store consecutive skill uses on skill instances ([aca93dc](https://github.com/arcadia-eternity/arcadia-eternity/commit/aca93dcac4aad96de468eaa9f386f0dd5d909a52))
* **battle:** use action windows for team selection ([fbc5ba6](https://github.com/arcadia-eternity/arcadia-eternity/commit/fbc5ba66fe7081224f4f424841527a9a59bda241))
* **battle:** use policy objects and isolate decision RNG per seat ([45aa7f6](https://github.com/arcadia-eternity/arcadia-eternity/commit/45aa7f6c5e6364fbe0986a3af3eb32e1f69d6f1a))
* centralize official environment updates ([7bb9c3f](https://github.com/arcadia-eternity/arcadia-eternity/commit/7bb9c3f000097d934e0d1c8e39dd0c05cb61ca0e))
* **expedition:** assemble host mechanics and the read-only index from one definition ([3f3cce0](https://github.com/arcadia-eternity/arcadia-eternity/commit/3f3cce01ddc5263e055e3f711b7ae259d06a5ac0))
* **expedition:** derive gem eligibility from native effect metadata ([4eb3458](https://github.com/arcadia-eternity/arcadia-eternity/commit/4eb34586db78aa5640e7f4612875912b2f0f939c))
* **expedition:** package dedicated media and battle effects ([a08ba69](https://github.com/arcadia-eternity/arcadia-eternity/commit/a08ba693f616c103b36fb89f76375467b0b20e95))
* **pack-loader:** remove pack-lock.yaml support ([0854369](https://github.com/arcadia-eternity/arcadia-eternity/commit/0854369cdcbf5a3a2be8e2ffd7cb8a7029865de4))
* **protocol:** centralize online version and environment routes ([b4ef7fd](https://github.com/arcadia-eternity/arcadia-eternity/commit/b4ef7fd73594ced59f4ba1c7d28c259ad73bbb17))
* replace TypeBox with Zod across the workspace ([c6833d4](https://github.com/arcadia-eternity/arcadia-eternity/commit/c6833d4e7b95f6320f52d2b225ad5f764157f8c9))
* **web:** load effect metadata from environments ([c93a3e7](https://github.com/arcadia-eternity/arcadia-eternity/commit/c93a3e766454475a9bf087b4594704c4ce82ecdd))
* **web:** split battle page lifecycles and expose a post-battle slot ([9bb9960](https://github.com/arcadia-eternity/arcadia-eternity/commit/9bb9960c3fe9acdd20ed0726da2ef584d79f2b7a))
* **workshop:** remove standalone browser installer page ([f79ef13](https://github.com/arcadia-eternity/arcadia-eternity/commit/f79ef13223252a13d2dd02a2f4cf8ed43872f9e7))
* **workshop:** share lock graph reader ([fb45b78](https://github.com/arcadia-eternity/arcadia-eternity/commit/fb45b784d3fe4d8f3bcf9e0f2245fb5fdb047ab0))

## [6.30.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.30.3...arcadia-eternity-v6.30.4) (2026-12-18)


### 🐛 Bug Fixes

* **web-ui:** release a skill wait when its cast is replaced ([90ca454](https://github.com/arcadia-eternity/arcadia-eternity/commit/90ca454d4c7e162a62617d95eca40390906f38bd))

## [6.30.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.30.2...arcadia-eternity-v6.30.3) (2026-12-17)


### 🐛 Bug Fixes

* **base:** align judgment and poison healing reductions with descriptions ([a831ad5](https://github.com/arcadia-eternity/arcadia-eternity/commit/a831ad5e5f93a91de911e4afde76d8b60ef71914))
* **base:** correct conditional mark ownership and sleep-triggered fear ([9c67401](https://github.com/arcadia-eternity/arcadia-eternity/commit/9c674016bad39dd9e5ea99dc0cff9cfa962d6433))


### ⚡ Performance Improvements

* **server:** run trusted official package effects natively in battle workers ([e708910](https://github.com/arcadia-eternity/arcadia-eternity/commit/e708910f99a1de37051761c7e8130f7483ccab3c))

## [6.30.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.30.1...arcadia-eternity-v6.30.2) (2026-12-17)


### 🐛 Bug Fixes

* **battle:** keep selection window helpers within the native pack boundary ([f62f5f9](https://github.com/arcadia-eternity/arcadia-eternity/commit/f62f5f97d296962975e4a796d92c2b9f139a6da6))
* **client:** use the stable official battle server domain on web and desktop ([4d667e6](https://github.com/arcadia-eternity/arcadia-eternity/commit/4d667e6b599909aa91ddd8bcd8fc72cf0f49e0ed))

## [6.30.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.30.0...arcadia-eternity-v6.30.1) (2026-12-16)


### 🐛 Bug Fixes

* **workshop:** follow source changes when updating environment dependencies ([6f60807](https://github.com/arcadia-eternity/arcadia-eternity/commit/6f6080736ec91755f169450621cd2e94c46ab21d))

## [6.30.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.29.0...arcadia-eternity-v6.30.0) (2026-12-16)


### ✨ Features

* **base:** ship the random battle community roster in default and training environments ([59a5122](https://github.com/arcadia-eternity/arcadia-eternity/commit/59a51225e6d96c6df80e7583e6f6405e7d111e9b))


### 🐛 Bug Fixes

* **base:** pin official community packs from npm across all shipped environments ([7120f0e](https://github.com/arcadia-eternity/arcadia-eternity/commit/7120f0e0bd15ed4009ba5999bf36f31ccd6c5e49))
* **base:** preserve prerequisite marks and accumulated stacks across switches ([fef92bf](https://github.com/arcadia-eternity/arcadia-eternity/commit/fef92bf738104f5df2fdaf1c4fed052f880a8e6c))
* **base:** ship golden zodiac 0.1.6 and record the seven purgatories release commit ([3feb450](https://github.com/arcadia-eternity/arcadia-eternity/commit/3feb450f278a97ff7b038f6d4b040544730f2744))


### ⚡ Performance Improvements

* **server:** validate identical official environment dependencies once per base selection ([8adf793](https://github.com/arcadia-eternity/arcadia-eternity/commit/8adf7932e397ed7545abee6192cf8907fef9e597))

## [6.29.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.28.1...arcadia-eternity-v6.29.0) (2026-12-16)


### ✨ Features

* **battle:** add percentage healing and damage reflection and refine stat stage matching ([2950be5](https://github.com/arcadia-eternity/arcadia-eternity/commit/2950be5ff04de550668e5d602a8a044eae189f1f))
* **battle:** apply continuous modifiers to matching skills and mark switch rules ([d968044](https://github.com/arcadia-eternity/arcadia-eternity/commit/d96804486b983d0251cf57f38f0ad4b5fd61794a))
* **battle:** apply scoped event modifiers to marks, healing and damage ([3325082](https://github.com/arcadia-eternity/arcadia-eternity/commit/3325082d28dea0e18007890d1fdb710bc7d49da1))
* **battle:** complete base effect operation metadata and apply experience modifiers ([9750534](https://github.com/arcadia-eternity/arcadia-eternity/commit/9750534917c0a72606b82efac62c4224ff353b93))
* **battle:** derive skill mark relations from selectors and effect declarations ([1867bff](https://github.com/arcadia-eternity/arcadia-eternity/commit/1867bff9057f78f916a40d0993cfbd3e2709e20b))
* **battle:** expose skill parameters and tune mark gains and costs by mark ID ([d5654d4](https://github.com/arcadia-eternity/arcadia-eternity/commit/d5654d4408777656ffc587b0892d9271f4025b4b))
* **battle:** filter effect parameters and modifiers by operation ([e71acc9](https://github.com/arcadia-eternity/arcadia-eternity/commit/e71acc9b39fdc677702eaa974d1a29838b8dcd87))
* **battle:** infer effect parameters and roles from numeric inputs ([b31c44a](https://github.com/arcadia-eternity/arcadia-eternity/commit/b31c44afeefb767d181cec9d4d84da96dbee8843))
* **battle:** let effects declare a direct victory with ops.win() ([2815d61](https://github.com/arcadia-eternity/arcadia-eternity/commit/2815d61ecf6b3a12aec0b2530545e3195ba65059))
* **battle:** match skill mark relations by category and complete base pack coverage ([42d352a](https://github.com/arcadia-eternity/arcadia-eternity/commit/42d352af08e4203b7b20ec4ba23ba6cd566fa07b))
* **battle:** match skill parameter modifiers by mark relation and role ([b88048a](https://github.com/arcadia-eternity/arcadia-eternity/commit/b88048acd773e99b33f607388c5d618bbc2d655d))
* **battle:** query authored operations on skills and marks and match modifiers ([bfefc23](https://github.com/arcadia-eternity/arcadia-eternity/commit/bfefc23ec5c5af6e6b0701d943ec18af736b0c2d))
* **battle:** scope effect parameters to skill instances and track mark appliers ([3ae42d0](https://github.com/arcadia-eternity/arcadia-eternity/commit/3ae42d092a5ddfacea693ba3f0678316318bc2db))
* **battle:** support player marks and configurable battle openings ([1a1f04b](https://github.com/arcadia-eternity/arcadia-eternity/commit/1a1f04b9234c244cd4d498f29865c61569f1ac93))
* **battle:** support typed message subscriptions and optional battle history ([12357b6](https://github.com/arcadia-eternity/arcadia-eternity/commit/12357b6a2aa9642f7c9f3fa17d8e3d84cf842262))
* **battle:** track mark transfers and require operator relation registration ([50537ae](https://github.com/arcadia-eternity/arcadia-eternity/commit/50537aeeb80b15dfe6bd9b9939186daaea608472))
* **battle:** unify skill and mark parameter modifiers and enforce numeric bounds ([ee19b92](https://github.com/arcadia-eternity/arcadia-eternity/commit/ee19b921a7a4b24caa694f79a0a2a939d3fe6763))
* **content:** derive skill mark hints from effect parameters for local and public catalogs ([f91a2f8](https://github.com/arcadia-eternity/arcadia-eternity/commit/f91a2f88a84357cd5f4bc73a06e6f5cd217a755a))


### 🐛 Bug Fixes

* **base:** bind weakness speed penalty to the creating mark ([7454818](https://github.com/arcadia-eternity/arcadia-eternity/commit/745481888930f97933e75b2a9dc9edfc41db2ee7))
* **base:** move weakness and status modifiers with transferred marks ([68a739e](https://github.com/arcadia-eternity/arcadia-eternity/commit/68a739ec599b7942d3adec187cb3a7290990dc7a))
* **base:** remove unused mark application helper after modifier migration ([623a44a](https://github.com/arcadia-eternity/arcadia-eternity/commit/623a44a453c25d5f9a024a43c7cf822a9868053e))
* **battle:** preserve stacking and enforce mark exclusivity on transfer ([601e45e](https://github.com/arcadia-eternity/arcadia-eternity/commit/601e45ec8217cb96da61da74ccc2631388aa58b7))
* publish the Flash cross-domain policy at the Fly website root ([571e860](https://github.com/arcadia-eternity/arcadia-eternity/commit/571e860ecb987e75dd4a40382177cbb719c0732d))


### ♻️ Code Refactoring

* **base:** apply emblem bonuses to skill instances and distinguish mark recipients from appliers ([7fbb5fe](https://github.com/arcadia-eternity/arcadia-eternity/commit/7fbb5fe582c3a9f23e3a406713a307f85c4c96fe))
* **battle:** delegate player decisions to composable battle policies ([c4d93bc](https://github.com/arcadia-eternity/arcadia-eternity/commit/c4d93bc1dcbe817ee9d34da3a3a3616f05a67986))
* **battle:** share attribute, config, modifier and state primitives outside combat ([cbce692](https://github.com/arcadia-eternity/arcadia-eternity/commit/cbce692ffe713ca6b0f2ec49ef643f54b9347401))
* **battle:** use policy objects and isolate decision RNG per seat ([61897f5](https://github.com/arcadia-eternity/arcadia-eternity/commit/61897f5bb54acaf86444840cb107ceb2c59d40dc))

## [6.28.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.28.0...arcadia-eternity-v6.28.1) (2026-12-14)


### ⚡ Performance Improvements

* **web-ui:** prefer hardware WebGPU for transparent SWF playback ([b88ecb0](https://github.com/arcadia-eternity/arcadia-eternity/commit/b88ecb089c1bb31d8604b24bf2858a31feca07e6))

## [6.28.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.27.0...arcadia-eternity-v6.28.0) (2026-12-14)


### ✨ Features

* **battle:** add Chaoyite and three random battle builds ([403353a](https://github.com/arcadia-eternity/arcadia-eternity/commit/403353a66cc69eeb214ee647080e3800b735a1f9))


### 🐛 Bug Fixes

* **auth:** restore web logins across tabs on paired cross-site deployments ([dbdce40](https://github.com/arcadia-eternity/arcadia-eternity/commit/dbdce406c7d3b6474593c025b4b616e2d651276a))

## [6.27.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.26.5...arcadia-eternity-v6.27.0) (2026-12-14)


### ✨ Features

* **battle:** balance random teams by defensive coverage and preset synergy ([58d9885](https://github.com/arcadia-eternity/arcadia-eternity/commit/58d9885691cb78be8e99bd9ffe185af978027074))
* **ugc:** unify environment editing and publishing and move the package library to environments ([61474a4](https://github.com/arcadia-eternity/arcadia-eternity/commit/61474a4f2a4c68ec72a795860b48125dd4b23d33))

## [6.26.5](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.26.4...arcadia-eternity-v6.26.5) (2026-12-13)


### 🐛 Bug Fixes

* **web:** prepare incoming battle animations before pets slide in ([392c971](https://github.com/arcadia-eternity/arcadia-eternity/commit/392c97143b4b744fdeb74c0d22e0d9ffb3e4f835))

## [6.26.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.26.3...arcadia-eternity-v6.26.4) (2026-12-13)


### ⚡ Performance Improvements

* smooth battle playback, preload mark icons and streamline desktop startup ([6b12da5](https://github.com/arcadia-eternity/arcadia-eternity/commit/6b12da5edb3d9cb095fb23ee8885adc98bfa8ee1))
* streamline environment delivery, client startup and battle media loading ([f3b37fa](https://github.com/arcadia-eternity/arcadia-eternity/commit/f3b37fa0b8d646c951e71b353cfb86e743093955))
* **web:** adapt media preloading to network quality and player activity ([6ced5e3](https://github.com/arcadia-eternity/arcadia-eternity/commit/6ced5e3ec93eeb18586277aee9c006b499092c9b))
* **web:** limit memory retained by disk-backed media downloads ([dd62554](https://github.com/arcadia-eternity/arcadia-eternity/commit/dd6255447b245d9b1bbac535a89c4b7b78f6992e))
* **web:** reduce image, audio and animation memory use across clients ([5dc7af4](https://github.com/arcadia-eternity/arcadia-eternity/commit/5dc7af49b865a7108a5bc2bc2daa6b48988e278a))
* **web:** warm local team media from disk even when offline ([b10db70](https://github.com/arcadia-eternity/arcadia-eternity/commit/b10db70346fc19c51c1f5e8db8af9f15e9772a4c))

## [6.26.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.26.2...arcadia-eternity-v6.26.3) (2026-12-13)


### 🐛 Bug Fixes

* **base:** scale secondary effect chances across multihit strikes ([4b09172](https://github.com/arcadia-eternity/arcadia-eternity/commit/4b09172f764c1aa600828d2b82b3f17525327a56))
* **content:** recover workspace ownership after Linux reuses a PID on reboot ([5c1159a](https://github.com/arcadia-eternity/arcadia-eternity/commit/5c1159a71e802122afd963d07439fc953cdab053))
* **content:** ship Golden Zodiac 0.1.5 in random battles ([7adb116](https://github.com/arcadia-eternity/arcadia-eternity/commit/7adb116c684ca0096b3571229f32c9da0a3d9101))
* **server:** bound connection and metrics shutdown and finish workspace cleanup ([8f8de82](https://github.com/arcadia-eternity/arcadia-eternity/commit/8f8de82ea649376d47ef5a08fa1701fa973265e7))

## [6.26.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.26.1...arcadia-eternity-v6.26.2) (2026-12-13)


### 🐛 Bug Fixes

* **web:** exclude the legacy pet player from client bundles ([18f1cef](https://github.com/arcadia-eternity/arcadia-eternity/commit/18f1cef78f69e02703b7d47891a1c97ab7d69c8a))

## [6.26.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.26.0...arcadia-eternity-v6.26.1) (2026-12-12)


### 🐛 Bug Fixes

* **content:** equip random battle emblems and upgrade bundled community packs ([8cffc9e](https://github.com/arcadia-eternity/arcadia-eternity/commit/8cffc9e4874cb65d6fe6d3aa104cbe5d42caa7ca))

## [6.26.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.25.0...arcadia-eternity-v6.26.0) (2026-12-12)


### ✨ Features

* **base:** add Maoguai and the grass and fire Yite evolutions ([b5ce6eb](https://github.com/arcadia-eternity/arcadia-eternity/commit/b5ce6eb24b0d64cb6b1650246b56d780fbd31bc7))
* **battle:** resolve multihit strikes independently and align random battles with 120 rules ([5a19baf](https://github.com/arcadia-eternity/arcadia-eternity/commit/5a19bafa5c1fbde26f2f9809c4d72be930f0d346))
* **content:** bundle three verified community releases with the official random battle environment ([d454751](https://github.com/arcadia-eternity/arcadia-eternity/commit/d4547519cd74ec051f8049ec3ffd1685c028a2a7))
* **web:** match from the lobby using server-configured environment preferences ([68b2265](https://github.com/arcadia-eternity/arcadia-eternity/commit/68b2265c19690a8bf2ba7eb758bd57c06b046a7a))
* **web:** pace multihit feedback and play one skill sound per cast ([2e4d5c8](https://github.com/arcadia-eternity/arcadia-eternity/commit/2e4d5c81fe751af9280b2d54dabb19a933d1d785))


### 🐛 Bug Fixes

* **base:** apply flow marks before resolving the triggering hit ([b848043](https://github.com/arcadia-eternity/arcadia-eternity/commit/b848043bdd6a368f96c3adcc4903e582290a0947))
* **content:** align shipped random battle preparation across web, CLI and server ([1ac9f3f](https://github.com/arcadia-eternity/arcadia-eternity/commit/1ac9f3fbece29838f5280e928a77e542df816a3f))
* **web:** defer reserve portraits during local battle startup ([0029e5d](https://github.com/arcadia-eternity/arcadia-eternity/commit/0029e5d9db32f0a3b07396fd244647b9972306a2))
* **web:** validate published presets in peer environments and refresh browser fixtures ([37860df](https://github.com/arcadia-eternity/arcadia-eternity/commit/37860df15b1c462894f8341941a6234f24f39958))

## [6.25.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.24.0...arcadia-eternity-v6.25.0) (2026-12-12)


### ✨ Features

* **base:** complete the random battle roster and recommended builds ([d140c66](https://github.com/arcadia-eternity/arcadia-eternity/commit/d140c66b2ab7e037d65106409ae9e4e9ff15027c))
* **battle:** ship an independent random battle environment and team build recommendations ([65635d0](https://github.com/arcadia-eternity/arcadia-eternity/commit/65635d0c5333ccd6d40134b0c3592c54a8c6fe09))
* **web:** switch servers in place and clarify lobby, matchmaking and account status ([07ac478](https://github.com/arcadia-eternity/arcadia-eternity/commit/07ac478c7e8f91c476dce729137d40c4dc0fafcc))


### 🐛 Bug Fixes

* **battle:** ignore stat stages in effect formulas while preserving mark bonuses ([f8395a1](https://github.com/arcadia-eternity/arcadia-eternity/commit/f8395a1d9782195d535277f6899f24cb50bb383f))
* **web:** dismiss touch previews and keep battle controls clear ([39b1775](https://github.com/arcadia-eternity/arcadia-eternity/commit/39b1775c12cf0b270b8a69ffa5f37e5fc2899d29))
* **web:** recover player and management sessions across server restarts ([5de7c39](https://github.com/arcadia-eternity/arcadia-eternity/commit/5de7c399ce08175bc7ca48c1fe9c1ec80c56c29c))


### 📚 Documentation

* **content-dev:** clarify stat stage handling in the Seer 2 recreation skill ([bc01f17](https://github.com/arcadia-eternity/arcadia-eternity/commit/bc01f17019319c6acf75563f6451a19391a8fb38))

## [6.24.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.23.0...arcadia-eternity-v6.24.0) (2026-12-12)


### ✨ Features

* **web:** support environment transfers and a browser content package library ([52f9f93](https://github.com/arcadia-eternity/arcadia-eternity/commit/52f9f937610640e331e62785938e423df515b822))

## [6.23.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.22.0...arcadia-eternity-v6.23.0) (2026-12-12)


### ✨ Features

* **content:** preview environment and package updates and show installation progress ([7e1f950](https://github.com/arcadia-eternity/arcadia-eternity/commit/7e1f95044701a9f0cfd75a71e3bfe20232a41520))

## [6.22.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.21.2...arcadia-eternity-v6.22.0) (2026-12-11)


### ✨ Features

* **desktop:** prefer Cloudflare R2 for desktop releases ([0e79cbb](https://github.com/arcadia-eternity/arcadia-eternity/commit/0e79cbb3c724a2c142972fc65abe8f628fadf809))


### 🐛 Bug Fixes

* **desktop:** share differential updates with offline media installs ([e8cccdf](https://github.com/arcadia-eternity/arcadia-eternity/commit/e8cccdf84c67b5aa6950194967bc0dff24f29fef))

## [6.21.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.21.1...arcadia-eternity-v6.21.2) (2026-12-11)


### 🐛 Bug Fixes

* **desktop:** restore platform- and variant-aware client updates ([283ea0c](https://github.com/arcadia-eternity/arcadia-eternity/commit/283ea0c13f68398c0d1c1a563080b1681eee864e))

## [6.21.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.21.0...arcadia-eternity-v6.21.1) (2026-12-11)


### 🐛 Bug Fixes

* **ci:** stabilize environment release regression checks ([5421ac4](https://github.com/arcadia-eternity/arcadia-eternity/commit/5421ac462880ae2b5f55c08f74f28c929fba0648))
* **packs:** allow environments to use compatible base versions ([6e931ca](https://github.com/arcadia-eternity/arcadia-eternity/commit/6e931ca8cb60abd95b5ad1e2694a214f1ca1ed25))
* **web:** refresh copied environment dependencies ([d6c0cb9](https://github.com/arcadia-eternity/arcadia-eternity/commit/d6c0cb94807a6720de4e5976f2098a601c4815c9))

## [6.21.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.20.3...arcadia-eternity-v6.21.0) (2026-12-11)


### ✨ Features

* **desktop:** ship offline media and share cached resources ([ec8f1b8](https://github.com/arcadia-eternity/arcadia-eternity/commit/ec8f1b853b03e669ebda08191e0379cf141b7966))
* **dex:** browse installed environments and packages ([75be313](https://github.com/arcadia-eternity/arcadia-eternity/commit/75be313bd2351d9b24c13897b61754f0afafde7b))


### 🐛 Bug Fixes

* **ci:** register the offline Electron builder as a Knip entry ([a5e59e3](https://github.com/arcadia-eternity/arcadia-eternity/commit/a5e59e3e203bd1e32a6d63f129a7d406a19e3b75))

## [6.20.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.20.2...arcadia-eternity-v6.20.3) (2026-12-10)


### 🐛 Bug Fixes

* **matchmaking:** acknowledge queue before starting battle ([5b2a0a7](https://github.com/arcadia-eternity/arcadia-eternity/commit/5b2a0a7ed8cb0902d936b8c1314b9ff1e572bfcd))
* restore environment regression checks ([9c12c2c](https://github.com/arcadia-eternity/arcadia-eternity/commit/9c12c2c5a06a4e590d10b2c824868024e20c3596))
* unify environment editing and dependency updates ([9b76ff8](https://github.com/arcadia-eternity/arcadia-eternity/commit/9b76ff8b1be7ef920e611056a15ddd98e71a7d96))

## [6.20.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.20.1...arcadia-eternity-v6.20.2) (2026-12-10)


### 🐛 Bug Fixes

* complete mark descriptions and reuse the accuracy boost mark ([182e071](https://github.com/arcadia-eternity/arcadia-eternity/commit/182e071ae080f8679041d868a8aed86996c6c5a4))
* keep externally installed environments read-only ([bcf9eae](https://github.com/arcadia-eternity/arcadia-eternity/commit/bcf9eae43b35b23ae31c00f5e6366bfa4349c2b7))

## [6.20.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.20.0...arcadia-eternity-v6.20.1) (2026-12-10)


### 🐛 Bug Fixes

* release official environment packages with the base pack ([4125a19](https://github.com/arcadia-eternity/arcadia-eternity/commit/4125a19c9ae6727a261d6e796adf7904f549eb6a))

## [6.20.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.19.1...arcadia-eternity-v6.20.0) (2026-12-10)


### ✨ Features

* add Seer 2 roster packs and effects ([d96dfc5](https://github.com/arcadia-eternity/arcadia-eternity/commit/d96dfc5b19ae6a3c976fbd56ccbb237f25dfcc58))


### 🐛 Bug Fixes

* mirror pinned official resource assets ([196abb2](https://github.com/arcadia-eternity/arcadia-eternity/commit/196abb29e5a6feb4e13896dd60d51090d3fe01e7))

## [6.19.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.19.0...arcadia-eternity-v6.19.1) (2026-12-10)


### 🐛 Bug Fixes

* load bundled environment manifests from the desktop runtime ([2103759](https://github.com/arcadia-eternity/arcadia-eternity/commit/21037594d53194678cfc31fae5403c66be9a082a))
* preserve management state during session recovery ([5430820](https://github.com/arcadia-eternity/arcadia-eternity/commit/5430820e74102a6af97a3c5c7fb131b0795dfa21))

## [6.19.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.18.0...arcadia-eternity-v6.19.0) (2026-12-10)


### ✨ Features

* migrate shipped web environments to the browser workspace ([9f7dbb0](https://github.com/arcadia-eternity/arcadia-eternity/commit/9f7dbb0d8ce63af8f159f84e076f3f925510c751))

## [6.18.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.17.0...arcadia-eternity-v6.18.0) (2026-12-10)


### ✨ Features

* unify workshop environment updates ([a2aabe0](https://github.com/arcadia-eternity/arcadia-eternity/commit/a2aabe0397c717dd61ade681229e987d72525955))

## [6.17.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.16.0...arcadia-eternity-v6.17.0) (2026-12-09)


### ✨ Features

* **content:** install official environments from external packages ([b01b755](https://github.com/arcadia-eternity/arcadia-eternity/commit/b01b755ed8f10d7e98e5a310174b285af56467cf))
* **content:** unify base package updates ([e07d132](https://github.com/arcadia-eternity/arcadia-eternity/commit/e07d13257d6771efcd46517c98f0f59721c12c9d))
* manage official environments as packages ([00cac10](https://github.com/arcadia-eternity/arcadia-eternity/commit/00cac10e453c2e8cdd16c136721f8b1cc970f7ae))


### 🐛 Bug Fixes

* avoid workspace update authorization deadlocks ([850d44f](https://github.com/arcadia-eternity/arcadia-eternity/commit/850d44fd8038dc597a8f9726909a17afdd3cbe3e))
* make package update checks manual ([1bee36e](https://github.com/arcadia-eternity/arcadia-eternity/commit/1bee36e4f18fb9178ff9d6d883575bf1b4bda8a6))
* refresh official environments before package updates ([1939bb3](https://github.com/arcadia-eternity/arcadia-eternity/commit/1939bb34b5c200c90b48628a4169fa7d3b7f7dc4))
* repair CI environment workflows ([b063ca9](https://github.com/arcadia-eternity/arcadia-eternity/commit/b063ca9bce5a8bf838c9e92ad4ce621b0ffb71c0))
* resolve shipped environment packages from releases ([fdc123d](https://github.com/arcadia-eternity/arcadia-eternity/commit/fdc123dc390ce001153d4964abdebf20cd0916ab))


### ♻️ Code Refactoring

* centralize official environment updates ([7bb9c3f](https://github.com/arcadia-eternity/arcadia-eternity/commit/7bb9c3f000097d934e0d1c8e39dd0c05cb61ca0e))
* **web:** load effect metadata from environments ([c93a3e7](https://github.com/arcadia-eternity/arcadia-eternity/commit/c93a3e766454475a9bf087b4594704c4ce82ecdd))

## [6.16.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.15.0...arcadia-eternity-v6.16.0) (2026-12-09)


### ✨ Features

* **workshop:** let players switch between mirrors and direct sources ([35322c5](https://github.com/arcadia-eternity/arcadia-eternity/commit/35322c5783ef340dc752852735d1ec2991ecf9c2))
* **workshop:** replace browser WebContainer installer with UPM ([519cc37](https://github.com/arcadia-eternity/arcadia-eternity/commit/519cc37afff1c7026cfffbcab4f53bb02c24ce05))
* **workshop:** support package mirrors and resolve Git releases without the GitHub API ([8c5aa9e](https://github.com/arcadia-eternity/arcadia-eternity/commit/8c5aa9e339e339830183fb8cf32d2fda7733b995))


### 🐛 Bug Fixes

* **ci:** stabilize workshop startup and test current environment rules ([f9eda31](https://github.com/arcadia-eternity/arcadia-eternity/commit/f9eda3148032c49c823145e73b36589dbc97a392))
* **environment:** remove base evasion from 120 ([fcce35f](https://github.com/arcadia-eternity/arcadia-eternity/commit/fcce35fd770d7dceb9a91de3809bdd5e3f61e065))
* **workshop:** support nested OPFS cache keys ([01d0851](https://github.com/arcadia-eternity/arcadia-eternity/commit/01d085199c912a948602fe78f0b50ade24d62c9c))


### ♻️ Code Refactoring

* **workshop:** remove standalone browser installer page ([f79ef13](https://github.com/arcadia-eternity/arcadia-eternity/commit/f79ef13223252a13d2dd02a2f4cf8ed43872f9e7))
* **workshop:** share lock graph reader ([fb45b78](https://github.com/arcadia-eternity/arcadia-eternity/commit/fb45b784d3fe4d8f3bcf9e0f2245fb5fdb047ab0))

## [6.15.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.14.0...arcadia-eternity-v6.15.0) (2026-12-08)


### ✨ Features

* **monitoring:** add Grafana server overview dashboard ([af774fe](https://github.com/arcadia-eternity/arcadia-eternity/commit/af774fe5d0a3dc63eedba1c58918ea70b9b98452))
* **web-ui:** improve matchmaking and training presets ([6b06df5](https://github.com/arcadia-eternity/arcadia-eternity/commit/6b06df5a1a2261984d7db8e19bc51e229cca97a6))

## [6.14.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.13.1...arcadia-eternity-v6.14.0) (2026-12-08)


### ✨ Features

* **server:** export runtime metrics to Grafana Cloud ([002ad4a](https://github.com/arcadia-eternity/arcadia-eternity/commit/002ad4a6e04bfbd85fa057452d251a297046dfce))

## [6.13.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.13.0...arcadia-eternity-v6.13.1) (2026-12-07)


### 🐛 Bug Fixes

* **battle:** increase shared worker session capacity ([fe49373](https://github.com/arcadia-eternity/arcadia-eternity/commit/fe4937390cc2210c1da7f8161808e2f26c0d919b))
* **battle:** share environment workers across sessions ([95e1104](https://github.com/arcadia-eternity/arcadia-eternity/commit/95e1104532b6cc7e02a2b13d28a6f218178aada8))
* preserve AI and private room battle flows ([3672d54](https://github.com/arcadia-eternity/arcadia-eternity/commit/3672d54efb9a9f4209e50ab05c26ccaf4d39bb1d))

## [6.13.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.12.0...arcadia-eternity-v6.13.0) (2026-12-07)


### ✨ Features

* **battle:** allow surrender during team selection, playback and pending decisions ([df8b878](https://github.com/arcadia-eternity/arcadia-eternity/commit/df8b8781a1ccf7e073af9d653431c73c08682efa))


### 🐛 Bug Fixes

* **matchmaking:** expire stalled battle startup ([65099a7](https://github.com/arcadia-eternity/arcadia-eternity/commit/65099a789db3016db49d13289f3681bddaf75a10))


### 📚 Documentation

* remove obsolete mark prerequisites index ([d7c9d1c](https://github.com/arcadia-eternity/arcadia-eternity/commit/d7c9d1ca96445b17e031e0685c4bb8a7751435e5))

## [6.12.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.11.1...arcadia-eternity-v6.12.0) (2026-12-06)


### ✨ Features

* **web-ui:** preview animated models and skins in the species dex ([67d2133](https://github.com/arcadia-eternity/arcadia-eternity/commit/67d21330a9d60a2473b103f51636eb01fdf09ffd))

## [6.11.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.11.0...arcadia-eternity-v6.11.1) (2026-12-06)


### 🐛 Bug Fixes

* **docs:** fail on unresolved SDK imports and restore stat stage references ([3a15e1b](https://github.com/arcadia-eternity/arcadia-eternity/commit/3a15e1b96925b1fc639bbbee0b22e6670af58a7e))
* **docs:** resolve schema exports and build creator docs in CI ([01d3802](https://github.com/arcadia-eternity/arcadia-eternity/commit/01d38020665242e665fff24b81cc0aaab467e4b6))
* **skins:** correct Seer 1 portraits, wire special moves and add five Ray skins ([0d008a5](https://github.com/arcadia-eternity/arcadia-eternity/commit/0d008a59a52f54f86d807306a0264b1b3c4ef16f))

## [6.11.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.10.2...arcadia-eternity-v6.11.0) (2026-12-06)


### ✨ Features

* detect Spine and SWF Unity bundles and align Seer 1 battle animations ([665cd11](https://github.com/arcadia-eternity/arcadia-eternity/commit/665cd11f578f7e91a2f69e26fba271d86e9f4192))
* ship 269 official skins with grouped YAML declarations and shared media caching ([87d3bb1](https://github.com/arcadia-eternity/arcadia-eternity/commit/87d3bb193b2cdc288f37b157ad758f513bd9abbc))
* support form-specific skins and shared appearances across transformations ([a080796](https://github.com/arcadia-eternity/arcadia-eternity/commit/a080796d4aedeb2fdeab59c79592eeedb15024e9))
* unify species and skin animations and redesign the team builder ([4fe349f](https://github.com/arcadia-eternity/arcadia-eternity/commit/4fe349fd65dd2f4912c839ebd7578fe1b088bdc2))


### 🐛 Bug Fixes

* bound Unity decoding and preserve optional skins across installs, rooms and playback ([c100d31](https://github.com/arcadia-eternity/arcadia-eternity/commit/c100d310a5232a4ede6199abcccddb2f74e1bec1))
* honor Flash timeline hit flags and source frame rates ([2c7e712](https://github.com/arcadia-eternity/arcadia-eternity/commit/2c7e712589b4dd6c94dbb2d00705482bdd56183a))
* serve pinned Seer 1 skin assets through jsDelivr ([4d0f52d](https://github.com/arcadia-eternity/arcadia-eternity/commit/4d0f52da2fe719e5dd6d9615335731d99b94a973))

## [6.10.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.10.1...arcadia-eternity-v6.10.2) (2026-12-06)


### 🐛 Bug Fixes

* **base:** restore mark icons and descriptions and remove unused marks ([997526c](https://github.com/arcadia-eternity/arcadia-eternity/commit/997526c04524dd43ad971315ea309595d2073fca))
* **base:** share abnormal immunity for 使命之火 and extend it with 针灸纹章 ([b77152d](https://github.com/arcadia-eternity/arcadia-eternity/commit/b77152d03ff050e6a0b7e44515546c272ea62651))

## [6.10.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.10.0...arcadia-eternity-v6.10.1) (2026-12-06)


### 🐛 Bug Fixes

* **battle:** choose AI moves within projected rage after a knockout ([f7b15f8](https://github.com/arcadia-eternity/arcadia-eternity/commit/f7b15f86c2604f6edec421b4eee04d97e276220a))

## [6.10.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.9.0...arcadia-eternity-v6.10.0) (2026-12-06)


### ✨ Features

* **battle:** restore Satan and its battle-only berserk form ([1811540](https://github.com/arcadia-eternity/arcadia-eternity/commit/1811540e9b0d86e476e2b128a36b5104bf36b904))


### 🐛 Bug Fixes

* **base:** link specific marks in battle descriptions and reserve markName for generic terms ([0b0fab8](https://github.com/arcadia-eternity/arcadia-eternity/commit/0b0fab86bf1da87dfda5e2f3605d13d5a663112f))
* **base:** unify rich text and mark references in Chinese battle descriptions ([9ad3a0d](https://github.com/arcadia-eternity/arcadia-eternity/commit/9ad3a0d791ddd3950655e3e03dc566c9d4d6fa10))

## [6.9.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.8.0...arcadia-eternity-v6.9.0) (2026-12-06)


### ✨ Features

* **battle:** add original mechanics to the 120 IV environment ([3626446](https://github.com/arcadia-eternity/arcadia-eternity/commit/36264466ab75a04dbd236316481cc0e3f683f69a))
* **packs:** lock switch and move choices together in the official 120 IV environment ([ef95a17](https://github.com/arcadia-eternity/arcadia-eternity/commit/ef95a17e3b60b839d244fec7d1bbd1aeaa7d28a6))


### 🐛 Bug Fixes

* **battle:** separate skill recipients from hit targets and effect owners ([5b977a7](https://github.com/arcadia-eternity/arcadia-eternity/commit/5b977a7e8b94c8060071941803083aec13a4a7cf))

## [6.8.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.7.1...arcadia-eternity-v6.8.0) (2026-12-06)


### ✨ Features

* **battle:** lock switches and skill choices together after a knockout ([f18b1a4](https://github.com/arcadia-eternity/arcadia-eternity/commit/f18b1a4c584ae757d822a56d5e7b1a6da2f6b13d))
* **web-ui:** save finished battles as local reports ([97deffd](https://github.com/arcadia-eternity/arcadia-eternity/commit/97deffdbd2819ca66e4435703e0d256a3fd499e3))

## [6.7.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.7.0...arcadia-eternity-v6.7.1) (2026-12-03)


### 🐛 Bug Fixes

* **web-ui:** keep turn actions locked until battle playback finishes ([f160a49](https://github.com/arcadia-eternity/arcadia-eternity/commit/f160a49c9567b51eaec858acd57776f3e2d3384c))

## [6.7.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.6.0...arcadia-eternity-v6.7.0) (2026-12-03)


### ✨ Features

* share personal environments through private rooms ([ccb32dc](https://github.com/arcadia-eternity/arcadia-eternity/commit/ccb32dca37de55ab7cd6196bcb1ce980bce7f08e))


### 🐛 Bug Fixes

* **web:** retry rate-limited room environment relay frames ([db544e4](https://github.com/arcadia-eternity/arcadia-eternity/commit/db544e4d2c8d6b675b2e063fa8e777d9b552d06a))
* **web:** unify room environment selection by version ([bbec8d7](https://github.com/arcadia-eternity/arcadia-eternity/commit/bbec8d7e90847be22fa886bd97190df018abc233))


### 📚 Documentation

* **authoring:** guide effect reuse in content packs ([1201aca](https://github.com/arcadia-eternity/arcadia-eternity/commit/1201aca398304314af3c9dcc1b7d0e7b7627ce98))

## [6.6.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.5.0...arcadia-eternity-v6.6.0) (2026-12-02)


### ✨ Features

* **web-ui:** share the environment workspace with browser installations ([454090f](https://github.com/arcadia-eternity/arcadia-eternity/commit/454090fe77b9988e9122c03d03e1b1eadc23873d))

## [6.5.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.4.0...arcadia-eternity-v6.5.0) (2026-12-02)


### ✨ Features

* **environment:** refresh published fingerprints after deployments ([a470c42](https://github.com/arcadia-eternity/arcadia-eternity/commit/a470c42263502e3cf81edffd05a9b558aa70b673))
* **web-ui:** manage environments installed in the browser ([283fbda](https://github.com/arcadia-eternity/arcadia-eternity/commit/283fbda1b8cfc74b1e851bc2fda99d3433b32fee))

## [6.4.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.3.0...arcadia-eternity-v6.4.0) (2026-12-02)


### ✨ Features

* **content-dev:** bump published patch versions on manual releases ([5466ae5](https://github.com/arcadia-eternity/arcadia-eternity/commit/5466ae515fca85b43413aac74d38dd9170b2007e))
* **environment:** restrict species participation by content package ([f6a80d6](https://github.com/arcadia-eternity/arcadia-eternity/commit/f6a80d6f79982d7b740581073a2c071549f8b6e2))
* **web-ui:** redesign dex browsing and enrich species details ([d2d0698](https://github.com/arcadia-eternity/arcadia-eternity/commit/d2d06980a8764d8204740ef059e2c78cbb6eaece))
* **workshop:** install and run workshop environments in the browser ([23fa7a8](https://github.com/arcadia-eternity/arcadia-eternity/commit/23fa7a88cabc89a70a06cbcad8f8c4703eedb731))
* **workshop:** install content packs into selected environments ([8af071f](https://github.com/arcadia-eternity/arcadia-eternity/commit/8af071f3b6e8bc185e86aa5faac7f16beb38f48e))
* **workshop:** resolve npm dependencies in an isolated installer popup ([a4544a1](https://github.com/arcadia-eternity/arcadia-eternity/commit/a4544a126fffcfac7ce9c908b79c87f2ac40544e))


### 🐛 Bug Fixes

* **desktop:** reuse identical content packages on reinstall ([0d960c3](https://github.com/arcadia-eternity/arcadia-eternity/commit/0d960c3a3219d93ae78ede31aac32bd8ba59c1e0))
* **web-ui:** keep selected names visible in author preview ([3d5307d](https://github.com/arcadia-eternity/arcadia-eternity/commit/3d5307dd26e88239d0914a4c93a722277bf7df30))
* **web-ui:** return author preview battles to team setup ([ec9f255](https://github.com/arcadia-eternity/arcadia-eternity/commit/ec9f255ddd5c33d2f3bb86b5e70969b15fee3801))

## [6.3.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.2.0...arcadia-eternity-v6.3.0) (2026-12-02)


### ✨ Features

* **base:** recreate Seer 2 pets from entries 200 through 300 ([a436198](https://github.com/arcadia-eternity/arcadia-eternity/commit/a4361988d7e8c313e979dadb4249126e12958cb4))
* **battle:** support follow-up skill casts for Forecast ([aed0d0a](https://github.com/arcadia-eternity/arcadia-eternity/commit/aed0d0a02ad315ac3059e5ece5a7710303da7681))


### 🐛 Bug Fixes

* **base:** align battle descriptions with repair-server text and implemented effects ([14ca5fd](https://github.com/arcadia-eternity/arcadia-eternity/commit/14ca5fdac5fadbadae0d7691c0cce33b250ed0b5))
* **base:** consolidate shared skill variants ([925d922](https://github.com/arcadia-eternity/arcadia-eternity/commit/925d922f87116ce5617b7328fe7e3b7c902bacfe))
* **web-ui:** wait for the active skill animation before recasting ([2f7a011](https://github.com/arcadia-eternity/arcadia-eternity/commit/2f7a0117227ca0adee5a960baff6fc1712e2da50))


### ♻️ Code Refactoring

* **base:** keep consecutive flying history on the ability instance ([dac1eb6](https://github.com/arcadia-eternity/arcadia-eternity/commit/dac1eb6bc65372ab04927dfed1061af9e88f2041))
* **base:** organize content by species family and share media resources ([839760e](https://github.com/arcadia-eternity/arcadia-eternity/commit/839760ee214c9e539cd8bdd0dc0bf03ef4ea074c))
* **base:** organize effects by series and share battle mechanics ([6a0bbd7](https://github.com/arcadia-eternity/arcadia-eternity/commit/6a0bbd7f48cbef1abf9314a1a8cc47703bea7d0c))
* **battle:** keep previous miss history on skill instances ([aae9e97](https://github.com/arcadia-eternity/arcadia-eternity/commit/aae9e974cf1c4abf2bde8b38c6c4c6c14fa7c707))
* **battle:** store consecutive skill uses on skill instances ([aca93dc](https://github.com/arcadia-eternity/arcadia-eternity/commit/aca93dcac4aad96de468eaa9f386f0dd5d909a52))

## [6.2.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.1.0...arcadia-eternity-v6.2.0) (2026-12-01)


### ✨ Features

* **desktop:** update selected workshop dependencies from personal environments ([b84d2fd](https://github.com/arcadia-eternity/arcadia-eternity/commit/b84d2fd522cc0438e59e315a77e33df59391f798))


### 🐛 Bug Fixes

* **battle:** enforce mark recipient rules on application and transfer ([33377e0](https://github.com/arcadia-eternity/arcadia-eternity/commit/33377e0bd3407be772c44f2255b13332b8919810))


### ♻️ Code Refactoring

* **protocol:** centralize online version and environment routes ([b4ef7fd](https://github.com/arcadia-eternity/arcadia-eternity/commit/b4ef7fd73594ced59f4ba1c7d28c259ad73bbb17))

## [6.1.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v6.0.0...arcadia-eternity-v6.1.0) (2026-12-01)


### ✨ Features

* **base:** add skill and switch selection restrictions ([788bf83](https://github.com/arcadia-eternity/arcadia-eternity/commit/788bf836bb78ab7b9a122528e2e276583c9c2ee5))
* **battle:** let effects restrict player selections ([72347d3](https://github.com/arcadia-eternity/arcadia-eternity/commit/72347d3578caaa72df5d56a80fee67b6a221ba13))


### 🐛 Bug Fixes

* **base:** keep experimental selection restrictions in battle fixtures ([9c92c4f](https://github.com/arcadia-eternity/arcadia-eternity/commit/9c92c4f4178ba55a862ef246c86888c52d1675e4))
* **battle:** export selection context for the author SDK reference ([b2b2db5](https://github.com/arcadia-eternity/arcadia-eternity/commit/b2b2db5db850d2bcb9fece66e441708e477d5ccf))
* **web-ui:** clarify mark timers and keep short marks bright ([1a57840](https://github.com/arcadia-eternity/arcadia-eternity/commit/1a5784044b4cd61350742d60f03c950858820f30))

## [6.0.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v5.9.0...arcadia-eternity-v6.0.0) (2026-12-01)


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
* **battle:** settle grouped modifiers with exact decimal arithmetic ([0f3a7d4](https://github.com/arcadia-eternity/arcadia-eternity/commit/0f3a7d4525ab3bbeef35cf8d06b11730f63946c4))
* **ci:** parallelize regression checks and decouple desktop packaging ([49481b0](https://github.com/arcadia-eternity/arcadia-eternity/commit/49481b078d70a65ad5e46d2f021f240e03c207c8))
* **release:** align official pack ranges with the client major ([ea13ca6](https://github.com/arcadia-eternity/arcadia-eternity/commit/ea13ca60ccad0f6f17773187cef851633378d87e))


### ♻️ Code Refactoring

* **pack-loader:** remove pack-lock.yaml support ([0854369](https://github.com/arcadia-eternity/arcadia-eternity/commit/0854369cdcbf5a3a2be8e2ffd7cb8a7029865de4))
* replace TypeBox with Zod across the workspace ([c6833d4](https://github.com/arcadia-eternity/arcadia-eternity/commit/c6833d4e7b95f6320f52d2b225ad5f764157f8c9))

## [5.9.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v5.8.1...arcadia-eternity-v5.9.0) (2026-12-01)


### ✨ Features

* **battle:** settle mark costs and summarize skill damage ([88467db](https://github.com/arcadia-eternity/arcadia-eternity/commit/88467dbc2daaea5a1e88083d19b7ef50d4d4dff4))


### 🐛 Bug Fixes

* **battle:** correct skill order and settle bonuses in the original event ([78dba21](https://github.com/arcadia-eternity/arcadia-eternity/commit/78dba21a2899eee63e8cc996b21d094569699b55))
* **battle:** prepare the local effect sandbox before enabling battle start ([876c4ee](https://github.com/arcadia-eternity/arcadia-eternity/commit/876c4ee64215b2cf5d218f040234a9504f459dd3))
* **battle:** recover ordered view updates and share spectator projections ([167281d](https://github.com/arcadia-eternity/arcadia-eternity/commit/167281dc806b4af9c7627dff0e1b54912a85cc4c))
* **web-ui:** clear pending actions between battles and isolate worker reuse test ([5d9d08f](https://github.com/arcadia-eternity/arcadia-eternity/commit/5d9d08f60665de675ec134615ddd66d546b883ae))
* **web-ui:** keep long replay logs within the battle dock ([a996e82](https://github.com/arcadia-eternity/arcadia-eternity/commit/a996e822f8e6c24118ca37e08be8f5356f31573b))
* **web-ui:** skip absorb reactions on defeated pets ([a923982](https://github.com/arcadia-eternity/arcadia-eternity/commit/a9239821dbe793b5260cddb12adf2e5fafb3b70e))


### 📚 Documentation

* **skill:** capture battle modifier and turn order lessons ([bdba501](https://github.com/arcadia-eternity/arcadia-eternity/commit/bdba50143d0a2eb57f1054a63cc69dd53a590c4a))

## [5.8.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v5.8.0...arcadia-eternity-v5.8.1) (2026-11-30)


### 🐛 Bug Fixes

* **desktop:** ad-hoc sign macOS apps and verify the distributed bundle ([895ea24](https://github.com/arcadia-eternity/arcadia-eternity/commit/895ea24ed29deefdc73337c9cada2ac7872a3d55))

## [5.8.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v5.7.0...arcadia-eternity-v5.8.0) (2026-11-30)


### ✨ Features

* **desktop:** ship macOS installers as DMG images ([09d9343](https://github.com/arcadia-eternity/arcadia-eternity/commit/09d9343d396ff1ee120391dfedb05fd8f17d1a9e))
* **workshop:** detect local Git and guide desktop users through setup ([2a3461a](https://github.com/arcadia-eternity/arcadia-eternity/commit/2a3461aee893d32f5f7686d39bf280dc879579b7))


### 🐛 Bug Fixes

* **desktop:** bundle main process dependencies and verify release startup ([60cd08e](https://github.com/arcadia-eternity/arcadia-eternity/commit/60cd08eb1edc9d0b90737d2db04805db500f9a25))
* **desktop:** include workshop runtime module in packaged apps ([d6dee89](https://github.com/arcadia-eternity/arcadia-eternity/commit/d6dee8904e800f2c5d7aa7cf2a2f7df7c358b122))

## [5.7.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v5.6.0...arcadia-eternity-v5.7.0) (2026-11-30)


### ✨ Features

* **content-dev:** support grouped Workshop declarations and author workflows ([#364](https://github.com/arcadia-eternity/arcadia-eternity/issues/364)) ([3afe6a6](https://github.com/arcadia-eternity/arcadia-eternity/commit/3afe6a609ffa75175d1525e3948d816e232f62b6))
* **workshop:** add release-owned project covers ([#362](https://github.com/arcadia-eternity/arcadia-eternity/issues/362)) ([0d5b120](https://github.com/arcadia-eternity/arcadia-eternity/commit/0d5b120317749433c53124ad693e567aef1a7d36))

## [5.6.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v5.5.2...arcadia-eternity-v5.6.0) (2026-11-30)


### ✨ Features

* **workshop:** add project submission from the CLI and desktop workbench ([e05bc71](https://github.com/arcadia-eternity/arcadia-eternity/commit/e05bc7166032342e1d60ff094b854d2bc58f72e4))
* **workshop:** prefill editable submission issue titles ([0efd47c](https://github.com/arcadia-eternity/arcadia-eternity/commit/0efd47cb55c7c8105a12a6c919fc07209f726110))

## [5.5.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v5.5.1...arcadia-eternity-v5.5.2) (2026-11-29)


### 🐛 Bug Fixes

* **content-dev:** handle missing local release ref in shallow CI clones ([#357](https://github.com/arcadia-eternity/arcadia-eternity/issues/357)) ([c457bbf](https://github.com/arcadia-eternity/arcadia-eternity/commit/c457bbf7e2db4a8c984f8837532fd7dd5bd1b8e8))

## [5.5.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v5.5.0...arcadia-eternity-v5.5.1) (2026-11-29)


### 🐛 Bug Fixes

* **workshop:** harden git acquisition, offline preparation, and custom registry verification ([#355](https://github.com/arcadia-eternity/arcadia-eternity/issues/355)) ([bce1f4c](https://github.com/arcadia-eternity/arcadia-eternity/commit/bce1f4c4b3bc859de58804457489c25a9936ef13))

## [5.5.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v5.4.1...arcadia-eternity-v5.5.0) (2026-11-29)


### ✨ Features

* **workshop:** Git release branches, plain index and installs across desktop, CLI and server ([#353](https://github.com/arcadia-eternity/arcadia-eternity/issues/353)) ([7c97c05](https://github.com/arcadia-eternity/arcadia-eternity/commit/7c97c0546febd17513ae452153433087db61de23))

## [5.4.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v5.4.0...arcadia-eternity-v5.4.1) (2026-11-28)


### 🐛 Bug Fixes

* **content:** never reuse a published workshop snapshot version ([#351](https://github.com/arcadia-eternity/arcadia-eternity/issues/351)) ([a51f4f3](https://github.com/arcadia-eternity/arcadia-eternity/commit/a51f4f34385bfb6e629acea8c30d277ef5c77a0e))

## [5.4.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v5.3.0...arcadia-eternity-v5.4.0) (2026-11-27)


### ✨ Features

* **workshop:** add signed registry protocol and registry tooling ([#350](https://github.com/arcadia-eternity/arcadia-eternity/issues/350)) ([b950f9d](https://github.com/arcadia-eternity/arcadia-eternity/commit/b950f9d9d154017dc8080e2be569371c7f0e7e1f))


### 🐛 Bug Fixes

* **web-ui:** center the battle loader tip on its strip ([c4a941a](https://github.com/arcadia-eternity/arcadia-eternity/commit/c4a941a93d224c8babf8fb772d289cd95a163434))

## [5.3.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v5.2.0...arcadia-eternity-v5.3.0) (2026-11-27)


### ✨ Features

* **web-ui:** restore the original skill cards and smooth longer HUD meters ([2f3d74b](https://github.com/arcadia-eternity/arcadia-eternity/commit/2f3d74b8f33c395a87d19ff57eeebc0e8fdbf9ee))

## [5.2.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v5.1.0...arcadia-eternity-v5.2.0) (2026-11-27)


### ✨ Features

* **web-ui:** flash the loader on completion and play pets' own entrances ([23d886b](https://github.com/arcadia-eternity/arcadia-eternity/commit/23d886bca9aaaa94a2a341a7466c7a03b9138ab3))
* **web-ui:** keep the battle log visible and add a turn-grouped detail window ([c4c7d56](https://github.com/arcadia-eternity/arcadia-eternity/commit/c4c7d5613b7d315fc461a12e008fa2a0829ba2d9))
* **web-ui:** restore the original Seer 2 battle loader, HUD and skill dock ([da96f13](https://github.com/arcadia-eternity/arcadia-eternity/commit/da96f13c7398697c7d6846ce9616c3f0a318f3ef))

## [5.1.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v5.0.3...arcadia-eternity-v5.1.0) (2026-11-26)


### ✨ Features

* play original skill VFX at the attacker's hit ([704b835](https://github.com/arcadia-eternity/arcadia-eternity/commit/704b835325397f9a4421aefdffdd6f4b25fdacc5))


### 🐛 Bug Fixes

* **web:** prioritize battle-critical media and stop pet SWFs blocking battle entry ([18c2b26](https://github.com/arcadia-eternity/arcadia-eternity/commit/18c2b26d25ea369ecad57f0edbfd2008698f0de9))
* **web:** release desktop SWF instances through a single idempotent dispose ([f991625](https://github.com/arcadia-eternity/arcadia-eternity/commit/f991625e710f4d01d1f0bb2c39669c837d973e35))

## [5.0.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v5.0.2...arcadia-eternity-v5.0.3) (2026-11-24)


### 🐛 Bug Fixes

* **base:** apply fengwen to poison damage ([426b60a](https://github.com/arcadia-eternity/arcadia-eternity/commit/426b60a43729d16b47f7f6aaa7a45cfff1061d95))
* **base:** correct restored pet and emblem effects ([eeb7dd0](https://github.com/arcadia-eternity/arcadia-eternity/commit/eeb7dd0d4db748e52bd1b89a12f078796833f5f0))


### 📚 Documentation

* **skill:** preserve authored text and verify recreated effects ([69f1026](https://github.com/arcadia-eternity/arcadia-eternity/commit/69f10262768de78c57aade94cb3b1253c1c69c6e))

## [5.0.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v5.0.1...arcadia-eternity-v5.0.2) (2026-11-24)


### 🐛 Bug Fixes

* **base:** bind missing mark icons ([0f6356f](https://github.com/arcadia-eternity/arcadia-eternity/commit/0f6356fa426b20737f761abd3a5abbb5d172d683))

## [5.0.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v5.0.0...arcadia-eternity-v5.0.1) (2026-11-24)


### 🐛 Bug Fixes

* align bundled content with Arcadia 5 ([45336d5](https://github.com/arcadia-eternity/arcadia-eternity/commit/45336d5b9e0b67c28bf4f26b0a7a84da1c576541))

## [5.0.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.19.1...arcadia-eternity-v5.0.0) (2026-11-24)


### ⚠ BREAKING CHANGES

* **battle:** route native effect mutations through ops
* **battle:** expose phase operations in the native effect SDK

### ♻️ Code Refactoring

* **base:** share pet effect logic across families ([263154e](https://github.com/arcadia-eternity/arcadia-eternity/commit/263154ef7fa0b40c97e762c1469e4e564f0d3002))
* **battle:** expose phase operations in the native effect SDK ([43d18b0](https://github.com/arcadia-eternity/arcadia-eternity/commit/43d18b0a8d18439d037bf23bd30b258e1e6a48d9))
* **battle:** move entity mutations into battle phases ([beb1e19](https://github.com/arcadia-eternity/arcadia-eternity/commit/beb1e198e91e926e1c782d2f22376324b0e32e95))
* **battle:** resolve state changes in their owning phases ([4c2fa6d](https://github.com/arcadia-eternity/arcadia-eternity/commit/4c2fa6da745bc208b462a4ba41debbaf3985e1ae))
* **battle:** route native effect mutations through ops ([f3e23d6](https://github.com/arcadia-eternity/arcadia-eternity/commit/f3e23d6ca709a9b87c9e8b0a6e90cb88f29f0f6a))
* **battle:** simplify phase execution and remove redundant interfaces ([c375f02](https://github.com/arcadia-eternity/arcadia-eternity/commit/c375f021bcca1e01b817c0ad55c53955931fb40c))
* **desktop:** migrate Electron runtime and tests to TypeScript ([007bc41](https://github.com/arcadia-eternity/arcadia-eternity/commit/007bc41bcf1f10f864a321c3d6cc17e41c30e703))
* share desktop, content and transport logic ([39f478f](https://github.com/arcadia-eternity/arcadia-eternity/commit/39f478f5e499c84f0dac5c109ad8c0d5007e915b))

## [4.19.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.19.0...arcadia-eternity-v4.19.1) (2026-11-24)


### 🐛 Bug Fixes

* **desktop:** remove unused project entry binding ([ca3ccb9](https://github.com/arcadia-eternity/arcadia-eternity/commit/ca3ccb940953f213b123706b2a2ef5c4287b9a4b))
* **desktop:** reuse client environments for local hosting ([a82f72a](https://github.com/arcadia-eternity/arcadia-eternity/commit/a82f72a810d12f074fb5c03184e1399b662c7f13))

## [4.19.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.18.0...arcadia-eternity-v4.19.0) (2026-11-24)


### ✨ Features

* **web-ui:** show environment fingerprints and package previews ([981c33c](https://github.com/arcadia-eternity/arcadia-eternity/commit/981c33c14948a38b3f901b7171c22db9c19e6e38))


### 🐛 Bug Fixes

* **desktop:** skip legacy official content caches on startup ([7fd1128](https://github.com/arcadia-eternity/arcadia-eternity/commit/7fd1128382294ca03f1fd8f2974990e58acdfb97))


### ♻️ Code Refactoring

* **content:** load official environments from package manifests ([1d0f595](https://github.com/arcadia-eternity/arcadia-eternity/commit/1d0f595d8aca78a09216f44170ef657eb18fab32))

## [4.18.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.17.1...arcadia-eternity-v4.18.0) (2026-11-24)


### ✨ Features

* **web-ui:** make UGC creation and AI onboarding discoverable ([e6794f8](https://github.com/arcadia-eternity/arcadia-eternity/commit/e6794f86bf453b25294dae5d5935fc38469ff046))
* **web-ui:** show sources in the environment picker ([a365d31](https://github.com/arcadia-eternity/arcadia-eternity/commit/a365d316b65288c5dabb120a36fd767be4964a96))


### 🐛 Bug Fixes

* **base:** reuse shared skills and resolve stat changes before damage ([6d831fe](https://github.com/arcadia-eternity/arcadia-eternity/commit/6d831feeecd7c5af1321dbbbd9b5c46654ee0f40))
* **battle:** preserve sprite readiness across equivalent catalogs ([d72027f](https://github.com/arcadia-eternity/arcadia-eternity/commit/d72027f4522a796fa3a9855c49dfe590cf784b31))
* **battle:** raise Effect sandbox budgets ([4454e24](https://github.com/arcadia-eternity/arcadia-eternity/commit/4454e2459d56bab453fb37025e43e62e19abf8c4))
* **battle:** restore local training panel controls ([26db2db](https://github.com/arcadia-eternity/arcadia-eternity/commit/26db2dba77135e668b5b0aae3330d702e985767f))
* **ci:** cover slow P2P startup and static environment selection ([54b7d86](https://github.com/arcadia-eternity/arcadia-eternity/commit/54b7d8609dcac278d8dd1b30a90b6b5f4b5b979d))
* **ci:** restore battle regression checks ([897f1be](https://github.com/arcadia-eternity/arcadia-eternity/commit/897f1be970fe6fd7888c89201faf7aaf0de9fc54))
* **environments:** merge sources only for identical prepared versions ([ef02e9d](https://github.com/arcadia-eternity/arcadia-eternity/commit/ef02e9ddd0ad08206f5144a22a6b3e104ed17b82))
* **web-ui:** preserve local battles and retain environments with remaining sources ([e909a35](https://github.com/arcadia-eternity/arcadia-eternity/commit/e909a358633353784478e1f69e4350ce9d22b8d8))

## [4.17.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.17.0...arcadia-eternity-v4.17.1) (2026-11-23)


### 🐛 Bug Fixes

* **base:** correct mark lifetimes and battle triggers ([f823e5b](https://github.com/arcadia-eternity/arcadia-eternity/commit/f823e5beca1e7055e58f9b50924fc118b47842eb))
* **battle:** reduce effect selector overhead and allow for browser delays ([354426f](https://github.com/arcadia-eternity/arcadia-eternity/commit/354426fdffe885eb3059d17733324447d5ea57f4))
* **release:** group client and official content in one release PR ([30f4d26](https://github.com/arcadia-eternity/arcadia-eternity/commit/30f4d26cf41a698fff47cb1196fad6c5de2be546))

## [4.17.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.16.3...arcadia-eternity-v4.17.0) (2026-11-23)


### ✨ Features

* **base:** restore 27 original pet families and wire their battle effects ([14754cb](https://github.com/arcadia-eternity/arcadia-eternity/commit/14754cbb032103beb6eb60053ef5eb74a73c5568))


### 🐛 Bug Fixes

* **creator:** open creator documentation from the game lobby on its custom domain ([f4a321b](https://github.com/arcadia-eternity/arcadia-eternity/commit/f4a321b88d54e99a7f530eee3de4b2407865a56f))
* **web-ui:** keep heavy-hit background pans visible on square scenery ([93048cd](https://github.com/arcadia-eternity/arcadia-eternity/commit/93048cd1f4a85d5e2990a4ba0a85858564b50fdd))


### 📚 Documentation

* **creator:** keep legacy Pages links available alongside the custom domain ([2245803](https://github.com/arcadia-eternity/arcadia-eternity/commit/2245803ced9ff77e730730ca115897daacf90ee3))

## [4.16.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.16.2...arcadia-eternity-v4.16.3) (2026-11-23)


### 🐛 Bug Fixes

* **battle:** report overkill damage separately from HP loss ([395ea76](https://github.com/arcadia-eternity/arcadia-eternity/commit/395ea76cf9994c624b8f2bc5641476ceb70932d1))
* **web:** keep battle stats open after a touch ([a7adf95](https://github.com/arcadia-eternity/arcadia-eternity/commit/a7adf95112d7fa06ee44229944ee00afe05c4c49))

## [4.16.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.16.1...arcadia-eternity-v4.16.2) (2026-11-23)


### 🐛 Bug Fixes

* **web:** open active pet stats toward the battlefield ([1242b02](https://github.com/arcadia-eternity/arcadia-eternity/commit/1242b022ab39d737ce76374dc908341ae0d4d732))
* **web:** preserve local battle setup across rematches ([841142b](https://github.com/arcadia-eternity/arcadia-eternity/commit/841142b7d4c70ddb2e020fd3513bc848392df213))
* **web:** restore mobile battle tooltips and fullscreen prompt ([01a7c26](https://github.com/arcadia-eternity/arcadia-eternity/commit/01a7c264a0534f176a6e16bef9bfecab0829d5fd))

## [4.16.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.16.0...arcadia-eternity-v4.16.1) (2026-11-23)


### 🐛 Bug Fixes

* **creator:** link MCP handbook queries to the documentation site ([fb8f8d0](https://github.com/arcadia-eternity/arcadia-eternity/commit/fb8f8d0c449c831b4214cf8060cb933a972f3fcd))
* **docker:** include creator handbook in SDK build context ([a8539f6](https://github.com/arcadia-eternity/arcadia-eternity/commit/a8539f61e9319d600c5c161e36f5b8406754bcb6))
* **sdk:** read template examples with Windows line endings ([cd7e175](https://github.com/arcadia-eternity/arcadia-eternity/commit/cd7e175dd5b327ada88364ff4d53d30eb597ed77))

## [4.16.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.15.7...arcadia-eternity-v4.16.0) (2026-11-23)


### ✨ Features

* **creator:** connect frost strike docs, MCP references, and workbench ([f463b0d](https://github.com/arcadia-eternity/arcadia-eternity/commit/f463b0dba6b829d61c1dfe69eafacf54aa302ed5))
* **creator:** index the public effect SDK for docs and MCP ([f9ff4ea](https://github.com/arcadia-eternity/arcadia-eternity/commit/f9ff4ea06f1dd9864f142a25c50a65d5ff7ca572))


### 🐛 Bug Fixes

* **docs:** group SDK operations by whole words ([f516c2b](https://github.com/arcadia-eternity/arcadia-eternity/commit/f516c2bf25ffc2d0df5655a33bb6a9db72c256eb))
* **docs:** tokenize Chinese creator handbook searches ([585d171](https://github.com/arcadia-eternity/arcadia-eternity/commit/585d1711497bb6207ad33037720103d8d74fb29d))


### 📚 Documentation

* **creator:** organize author handbook from first battle through release ([e5199ec](https://github.com/arcadia-eternity/arcadia-eternity/commit/e5199ec6ff91a28477868bb7759bfb30d7fa6cfc))
* **creator:** record the standalone Pages install and build ([7ee8597](https://github.com/arcadia-eternity/arcadia-eternity/commit/7ee8597e7e09774bd4a3e5ec597132d1b2e841aa))
* **creator:** separate tutorial courses and SDK reference navigation ([5695177](https://github.com/arcadia-eternity/arcadia-eternity/commit/5695177ed198b18a6860b16463fd2d42db6e6136))

## [4.15.7](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.15.6...arcadia-eternity-v4.15.7) (2026-11-23)


### ♻️ Code Refactoring

* **battle:** remove unused phase scheduling and dependency tracking ([d348940](https://github.com/arcadia-eternity/arcadia-eternity/commit/d3489408247e684d89dbc10c19720ad0931f3ac5))
* **battle:** resolve damage events and mark-held delayed strikes ([#328](https://github.com/arcadia-eternity/arcadia-eternity/issues/328)) ([180e66b](https://github.com/arcadia-eternity/arcadia-eternity/commit/180e66bf1b1153c0b1694ed13ce0a34bb31a533e))

## [4.15.6](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.15.5...arcadia-eternity-v4.15.6) (2026-11-22)


### 🐛 Bug Fixes

* **web:** honor the selected environment in local battles ([960ab0d](https://github.com/arcadia-eternity/arcadia-eternity/commit/960ab0d0bac5313b50c901cc1caad31ea3829f47))

## [4.15.5](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.15.4...arcadia-eternity-v4.15.5) (2026-11-22)


### 🐛 Bug Fixes

* **web:** let Ruffle finish cold startup on slow connections ([7f90c76](https://github.com/arcadia-eternity/arcadia-eternity/commit/7f90c7610a7ee1edf0ee6bb809a60dcb00879b73))

## [4.15.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.15.3...arcadia-eternity-v4.15.4) (2026-11-22)


### 🐛 Bug Fixes

* **web:** activate switched-in pet animations before entry ([b76352c](https://github.com/arcadia-eternity/arcadia-eternity/commit/b76352c7777ea32577bd8cb0a12af07a33ad78e7))

## [4.15.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.15.2...arcadia-eternity-v4.15.3) (2026-11-22)


### 🐛 Bug Fixes

* **web:** preload active environment media across the app lifecycle ([3873bb8](https://github.com/arcadia-eternity/arcadia-eternity/commit/3873bb88563c995590994d32c984fc1c4cf11e1c))

## [4.15.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.15.1...arcadia-eternity-v4.15.2) (2026-11-22)


### 🐛 Bug Fixes

* **battle:** keep browser battles responsive after delayed actions ([6240c34](https://github.com/arcadia-eternity/arcadia-eternity/commit/6240c3486ef9c407182f9dd8c1c9594c174d3cf5))
* **web:** avoid Ruffle script URL warnings on battle entry ([2c03bb1](https://github.com/arcadia-eternity/arcadia-eternity/commit/2c03bb15b338f8fde5696af4cf548d0e8e7a86ef))

## [4.15.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.15.0...arcadia-eternity-v4.15.1) (2026-11-22)


### 🐛 Bug Fixes

* **web:** wait for battle media before entering combat ([717d8ec](https://github.com/arcadia-eternity/arcadia-eternity/commit/717d8ec331d23e804f05e32251c31f8a121f95fb))

## [4.15.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.14.0...arcadia-eternity-v4.15.0) (2026-11-22)


### ✨ Features

* **media:** persist verified assets and preload only missing objects ([6876b52](https://github.com/arcadia-eternity/arcadia-eternity/commit/6876b52ebd5f3810f6d473d70d801a5d34843c4e))
* **media:** preload environment assets and share battle resource reads ([c21d1a4](https://github.com/arcadia-eternity/arcadia-eternity/commit/c21d1a4b24ce372a004a2cdbfc6d1e750db8903c))
* **media:** share validated asset reads across preload, playback, and previews ([caa9848](https://github.com/arcadia-eternity/arcadia-eternity/commit/caa984806b4f151d6c5d18e378a95ce91fda0892))


### 🐛 Bug Fixes

* **auth:** remember web account logins across tabs and deployments ([8ea1cf1](https://github.com/arcadia-eternity/arcadia-eternity/commit/8ea1cf18de4700288075dc35cc988dd790ee7ff6))
* **media:** keep player dependencies out of environment preparation ([f95e7ef](https://github.com/arcadia-eternity/arcadia-eternity/commit/f95e7ef32187958a8b9d0b0901c1ace8094df734))
* **release:** isolate client and content release manifests ([#318](https://github.com/arcadia-eternity/arcadia-eternity/issues/318)) ([590b968](https://github.com/arcadia-eternity/arcadia-eternity/commit/590b96808847b4add0f80ca7b20fee238670bb64))
* **rooms:** select P2P environments and support spectating server hosts ([83a42a0](https://github.com/arcadia-eternity/arcadia-eternity/commit/83a42a04934b173398297a6fa7d87321ea8c03b0))

## [4.14.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.13.0...arcadia-eternity-v4.14.0) (2026-11-22)


### ✨ Features

* **authoring:** create, install and debug content packs and environments ([f968edb](https://github.com/arcadia-eternity/arcadia-eternity/commit/f968edbe8b5c60d390fc3ee8852eaee970dcda60))
* **desktop:** expose battle and server commands through the bundled CLI ([ef5dd19](https://github.com/arcadia-eternity/arcadia-eternity/commit/ef5dd1954ecd93df82a6dcaf0e710986e160dc27))
* **desktop:** expose the bundled author CLI and player library to terminal agents ([6fdfcc6](https://github.com/arcadia-eternity/arcadia-eternity/commit/6fdfcc6fe89d88c6a99f5e41c44df9c612d9dadb))


### 🐛 Bug Fixes

* **content:** ship official environments as standalone npm packages ([c117029](https://github.com/arcadia-eternity/arcadia-eternity/commit/c117029e7f69a7c3ebebb337eb253dedaed75946))
* **desktop:** offer copyable bundled CLI commands without PATH setup ([6c37967](https://github.com/arcadia-eternity/arcadia-eternity/commit/6c37967744a962b10d1b856c8b7107bf0d9d50fe))
* **web:** make the desktop preview bridge type visible to unused-code checks ([031b53e](https://github.com/arcadia-eternity/arcadia-eternity/commit/031b53ee758290d7fd0d2e955ab23d45cfaa1777))

## [4.13.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.12.0...arcadia-eternity-v4.13.0) (2026-11-21)


### ✨ Features

* **desktop:** automatically update the official base and environments ([f635ae0](https://github.com/arcadia-eternity/arcadia-eternity/commit/f635ae090e0f64c730e95582d29d1237790f6717))
* **server:** automatically update official environments without restarting ([c708a05](https://github.com/arcadia-eternity/arcadia-eternity/commit/c708a05e9b012f7bf065d9998ce23c0a865398ea))


### 🐛 Bug Fixes

* **desktop:** isolate the release icon tool from the ESM workspace ([e7dbd53](https://github.com/arcadia-eternity/arcadia-eternity/commit/e7dbd53d1ac005db35837d7d8cf7bf708d8c1b37))

## [4.12.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.11.1...arcadia-eternity-v4.12.0) (2026-11-21)


### ✨ Features

* **base:** release official environment presets with their base pack ([03ffe1f](https://github.com/arcadia-eternity/arcadia-eternity/commit/03ffe1f7db8a6955048256342b1cf0daee927d3e))
* **desktop:** use the web logo as the Electron app icon ([f35f2d0](https://github.com/arcadia-eternity/arcadia-eternity/commit/f35f2d0100ad7beed46ec0a68c8afbb7fb4c878c))
* **updates:** release and update the official base pack independently ([6ee1c77](https://github.com/arcadia-eternity/arcadia-eternity/commit/6ee1c772703bb41bad71dd5f6de4878319a127ce))


### 🐛 Bug Fixes

* **base:** watch the environment catalog and build staged base releases ([283a48e](https://github.com/arcadia-eternity/arcadia-eternity/commit/283a48e002310a800fedb8751a5bfebd69d3887c))
* **updates:** reproduce official archives and test client upgrades in CI ([a3508ee](https://github.com/arcadia-eternity/arcadia-eternity/commit/a3508ee454739bbc2aaddf59c57c34b4cdebfbb7))

## [4.11.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.11.0...arcadia-eternity-v4.11.1) (2026-11-21)


### 🐛 Bug Fixes

* **web:** match client downloads to desktop releases and device architecture ([f63b42a](https://github.com/arcadia-eternity/arcadia-eternity/commit/f63b42ad936538b2043a1868bd6b720678943ef0))

## [4.11.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.10.0...arcadia-eternity-v4.11.0) (2026-11-20)


### ✨ Features

* **environments:** configure battle timers and team selection with standalone rules ([fb152ab](https://github.com/arcadia-eternity/arcadia-eternity/commit/fb152ab1d846a8a87af2610ce2749483d879df86))


### 🐛 Bug Fixes

* **environments:** refresh shipped rules before loading installed builtins ([745014b](https://github.com/arcadia-eternity/arcadia-eternity/commit/745014bf0785ec4d223cedfbaca614b15771ddc7))

## [4.10.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.9.1...arcadia-eternity-v4.10.0) (2026-11-20)


### ✨ Features

* **environments:** unify the environment page and protect the base package ([5bec5fc](https://github.com/arcadia-eternity/arcadia-eternity/commit/5bec5fc6dd73115bc3695c917aab0e2109da332b))


### 🐛 Bug Fixes

* **web:** align rows in the environment list ([fb34d4e](https://github.com/arcadia-eternity/arcadia-eternity/commit/fb34d4e46fbf52431f75c2f98ef8709a03e55d10))

## [4.9.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.9.0...arcadia-eternity-v4.9.1) (2026-11-20)


### 🐛 Bug Fixes

* use shipped environment IDs across workspaces ([26ad5bd](https://github.com/arcadia-eternity/arcadia-eternity/commit/26ad5bd0d81ad89cae7582d2c9e56ff1360a95cb))

## [4.9.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.8.3...arcadia-eternity-v4.9.0) (2026-11-20)


### ✨ Features

* **team:** preserve missing species and moves in their slots ([7457a55](https://github.com/arcadia-eternity/arcadia-eternity/commit/7457a55064afcf306bbdee092fe5fe0c1bc62c70))
* **team:** scale individual values across environments ([e2d0fca](https://github.com/arcadia-eternity/arcadia-eternity/commit/e2d0fcae05f9f575db7f29b7c931a96a7b1ed98c))
* **web:** unify environments across sources by ID ([5616c4d](https://github.com/arcadia-eternity/arcadia-eternity/commit/5616c4d71ff1213197a22ffab371ea0dc0a172ea))

## [4.8.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.8.2...arcadia-eternity-v4.8.3) (2026-11-20)


### 🐛 Bug Fixes

* **team:** enable enhancement for all max-level pets in the 120 environment ([237deee](https://github.com/arcadia-eternity/arcadia-eternity/commit/237deee6a85515e976697415d8984cea1e34a385))

## [4.8.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.8.1...arcadia-eternity-v4.8.2) (2026-11-20)


### 🐛 Bug Fixes

* **web:** ship every built-in environment in the team editor ([5f6fc37](https://github.com/arcadia-eternity/arcadia-eternity/commit/5f6fc37665611a382c7e447a14b8d254265c1a1a))

## [4.8.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.8.0...arcadia-eternity-v4.8.1) (2026-11-20)


### 🐛 Bug Fixes

* **content:** publish distribution-defined built-in environments ([fa3a7a4](https://github.com/arcadia-eternity/arcadia-eternity/commit/fa3a7a41c0471862a546d0b7a70449984896aa66))

## [4.8.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.7.1...arcadia-eternity-v4.8.0) (2026-11-20)


### ✨ Features

* **content:** add packages to local environments from package details ([cc3b5ba](https://github.com/arcadia-eternity/arcadia-eternity/commit/cc3b5ba084f342f04ae21337c81f4ced5e8721b6))
* **content:** ship the 120 training environment ([bda6799](https://github.com/arcadia-eternity/arcadia-eternity/commit/bda6799c4d1b66da00c75e5b9b15e1f53466482e))

## [4.7.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.7.0...arcadia-eternity-v4.7.1) (2026-11-20)


### 🐛 Bug Fixes

* **authoring:** keep browsed packages and desktop metadata out of project lists ([7fd47cb](https://github.com/arcadia-eternity/arcadia-eternity/commit/7fd47cbbd763a3ece3b44245f78afd164a9d2491))
* **release:** publish compiled environment rules in the base pack ([fa5869f](https://github.com/arcadia-eternity/arcadia-eternity/commit/fa5869fc871beb3c8ffec622891db90ab90c51c3))

## [4.7.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.6.0...arcadia-eternity-v4.7.0) (2026-11-20)


### ✨ Features

* **authoring:** add Git and release skills for content packs ([c05352f](https://github.com/arcadia-eternity/arcadia-eternity/commit/c05352f5db4c20f8fe90df986cef88815de6d2fd))
* **authoring:** discover effect declarations for skill and mark references ([7c75a04](https://github.com/arcadia-eternity/arcadia-eternity/commit/7c75a042ae20047890cd7af9ffd5ccdf4ad6e20b))
* **authoring:** make AI assistant setup the project landing page ([aa947d8](https://github.com/arcadia-eternity/arcadia-eternity/commit/aa947d8decb8fbdb9f01716a35cfc160d2f08de5))
* **authoring:** separate Git sync and release workspaces with GitHub App support ([0e0289c](https://github.com/arcadia-eternity/arcadia-eternity/commit/0e0289cf6e78f68745defc8804d5006d4c7ae4a3))
* **authoring:** show a shareable install link after release ([4d23c9f](https://github.com/arcadia-eternity/arcadia-eternity/commit/4d23c9fcd1082270bca304e64ed8febdd4417539))
* **authoring:** suggest AI tasks and simplify the content pack name prompt ([1749ce4](https://github.com/arcadia-eternity/arcadia-eternity/commit/1749ce410011c7de03842fa104b763145a543aa9))
* **content:** integrate creator Git workspaces and verified package releases ([0f8785b](https://github.com/arcadia-eternity/arcadia-eternity/commit/0f8785b1885513048f0acf49719ac5631d0bd0ac))
* **desktop:** host all ready client environments in one click ([a5f53a9](https://github.com/arcadia-eternity/arcadia-eternity/commit/a5f53a9d16a15fad1e8232bd2ba4d6e9887cab74))
* implement versioned battle environments and shared team members ([5613af8](https://github.com/arcadia-eternity/arcadia-eternity/commit/5613af8d4a94a93d23f5b3e0eee0a2da47e2d384))
* **ugc:** configure package sources at startup and remove reference queries ([1fcdeee](https://github.com/arcadia-eternity/arcadia-eternity/commit/1fcdeee6a7fb43ceebba14557f0c90b671845ed1))
* **ugc:** share environments and manage Arcadia compatibility ranges ([54fae2c](https://github.com/arcadia-eternity/arcadia-eternity/commit/54fae2c7d8a4e786793f844708d8aace39d26ddf))
* **ugc:** support cross-pack references and require current builds ([693a821](https://github.com/arcadia-eternity/arcadia-eternity/commit/693a821787e29df71bb97a842cfb0e8a47b36699))
* **ugc:** unify environment export and check missing dependencies on import ([a30fea1](https://github.com/arcadia-eternity/arcadia-eternity/commit/a30fea177ffe24b6aa6ab698abaa0bc9a9aa21cb))
* **web:** improve form UX and environment editing ([b11a8ef](https://github.com/arcadia-eternity/arcadia-eternity/commit/b11a8efb6487057c8f7746ff65f0c566bdabbcea))


### 🐛 Bug Fixes

* align strict CLI battle fixture with the species learnset and drop unused type export ([33ba1c5](https://github.com/arcadia-eternity/arcadia-eternity/commit/33ba1c5af2072412e60c10c8eb2cb406fb92d4a9))
* **authoring:** create and bind a repository on first GitHub sync ([14a8fad](https://github.com/arcadia-eternity/arcadia-eternity/commit/14a8fad9a2b9e27c541b7bbf57e62a8aa396e8b8))
* **authoring:** migrate project registrations missing the published flag ([52563eb](https://github.com/arcadia-eternity/arcadia-eternity/commit/52563ebdfdf14b3bb3b23b30a2e2e5a170fa9b8a))
* **authoring:** separate project switching, settings and external tools ([ec65821](https://github.com/arcadia-eternity/arcadia-eternity/commit/ec65821c89a7276ddd27b395692eb8fa5843a589))
* **desktop:** connect after hosting and support LAN clients over HTTP ([eb74d7f](https://github.com/arcadia-eternity/arcadia-eternity/commit/eb74d7f53b8de20b35887b18c23fe968e78919c9))
* **desktop:** share the read-only default environment with local servers ([6eef4da](https://github.com/arcadia-eternity/arcadia-eternity/commit/6eef4da10fbae5dd65c5e9dba64d0cee5ef5fb5e))
* **environment:** align editor previews with effective battle rules ([ecc8d9f](https://github.com/arcadia-eternity/arcadia-eternity/commit/ecc8d9fca40d275701a4fd1be3d851a4c22899b2))
* **environment:** preserve pet stages when enhancements are disabled ([887e611](https://github.com/arcadia-eternity/arcadia-eternity/commit/887e611f2142c7766d4a1d1f8b2ce044ce3fe10f))
* **environment:** unify rule composition and team admission across hosts ([7bd44c2](https://github.com/arcadia-eternity/arcadia-eternity/commit/7bd44c294751500b21df4f63cf22a0344f73867f))
* **matchmaking:** open hosted queues by default and show availability ([c3202e7](https://github.com/arcadia-eternity/arcadia-eternity/commit/c3202e7fa0c130d2d2c3ee7a6cc27aba6581dcc4))
* **ugc:** complete environment handoff and allow added assets ([73f80ae](https://github.com/arcadia-eternity/arcadia-eternity/commit/73f80ae5f6465a76776b38611a9526da5992fb2f))
* **web:** preserve shared team drafts and clarify environment feedback ([fd5e7df](https://github.com/arcadia-eternity/arcadia-eternity/commit/fd5e7df500cf4e7f24af26218bbca361abc7c83a))
* **web:** preserve skill parameter group input handlers after formatting ([6f9f7a1](https://github.com/arcadia-eternity/arcadia-eternity/commit/6f9f7a1ff3758731ed0686c1ea8584dfa0cf5e7d))
* **web:** streamline inherited moves and environment editing ([fe68f61](https://github.com/arcadia-eternity/arcadia-eternity/commit/fe68f6142b4ad95f3c4ce0ce99dddb4b40afecd8))
* **web:** unify local and hosted environments on one page ([f4bbe39](https://github.com/arcadia-eternity/arcadia-eternity/commit/f4bbe3962fcf5db920788604f782d4b85e4c530a))


### ♻️ Code Refactoring

* **base:** separate environment rules from localized display data ([d8d9031](https://github.com/arcadia-eternity/arcadia-eternity/commit/d8d90310a939b9139e6f8b973f110febb54ffa7d))
* **web:** give local packages and authoring a dedicated page ([3904184](https://github.com/arcadia-eternity/arcadia-eternity/commit/39041840194084d79def2970d3646519226d3a33))
* **web:** group local packages and authoring on the environment page ([65665a6](https://github.com/arcadia-eternity/arcadia-eternity/commit/65665a62ef19d173ca584786b50028b234f40a37))
* **web:** separate creation and environment navigation ([bcccbf7](https://github.com/arcadia-eternity/arcadia-eternity/commit/bcccbf750447a639c087f3a2e6e23a7a0b7feb97))
* **web:** streamline team editing and environment switching ([93ef942](https://github.com/arcadia-eternity/arcadia-eternity/commit/93ef94279b5c3fe763338f7a7dcf3e461a13925e))

## [4.6.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.5.3...arcadia-eternity-v4.6.0) (2026-11-17)


### ✨ Features

* **web:** unify content and environment management ([fa062d3](https://github.com/arcadia-eternity/arcadia-eternity/commit/fa062d3502833774f1667a4d1c1166b2a3a8bbfe))


### 🐛 Bug Fixes

* **web:** select local content through named environments ([97f9510](https://github.com/arcadia-eternity/arcadia-eternity/commit/97f951007afe751af54f83ef41e0975f9d809567))


### ♻️ Code Refactoring

* **content:** separate UGC projects from environment dependencies ([c8eaf48](https://github.com/arcadia-eternity/arcadia-eternity/commit/c8eaf48d640630d6f1b4d3cd3b5cdf94112a053f))
* **content:** unify environment package add and remove operations ([8d8a222](https://github.com/arcadia-eternity/arcadia-eternity/commit/8d8a22227307e13b400f577f6f2e3d35dccd8e72))

## [4.5.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.5.2...arcadia-eternity-v4.5.3) (2026-11-16)


### 🐛 Bug Fixes

* prevent deletion of builtin environments ([5519fbd](https://github.com/arcadia-eternity/arcadia-eternity/commit/5519fbdc75d072c89c21c5b476a91567f01ef2dd))

## [4.5.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.5.1...arcadia-eternity-v4.5.2) (2026-11-16)


### 🐛 Bug Fixes

* **management:** prevent duplicate server environments ([a851df3](https://github.com/arcadia-eternity/arcadia-eternity/commit/a851df380dcf66e08a1a0c474c7932886d64f297))

## [4.5.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.5.0...arcadia-eternity-v4.5.1) (2026-11-16)


### 🐛 Bug Fixes

* **web:** add complete administrator preset and editable grants ([99666a2](https://github.com/arcadia-eternity/arcadia-eternity/commit/99666a2a9dd5bd884265351a698aee21e531c20f))

## [4.5.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.4.2...arcadia-eternity-v4.5.0) (2026-11-16)


### ✨ Features

* **profile:** add offline recovery and acceptance coverage ([8f809dc](https://github.com/arcadia-eternity/arcadia-eternity/commit/8f809dc5da9b8269f5840f4b718b919d1886fea1))


### 🐛 Bug Fixes

* **profile:** preserve starter teams and update CI persistence checks ([ecf4bfb](https://github.com/arcadia-eternity/arcadia-eternity/commit/ecf4bfb2106958b82ce73cd93b9f451422d42283))
* refresh environment acceptance selectors and knip entries ([24a6443](https://github.com/arcadia-eternity/arcadia-eternity/commit/24a6443f8c976e0b9a7730083f1272ccc45ffb57))


### 📚 Documentation

* move content loading boundaries out of README ([9bcbc50](https://github.com/arcadia-eternity/arcadia-eternity/commit/9bcbc50583e19eaec0c49ba49bb3ff758d76358f))


### ♻️ Code Refactoring

* **content:** replace environment snapshots with persistent npm projects ([0c22445](https://github.com/arcadia-eternity/arcadia-eternity/commit/0c22445e906816a51785a08785083e29daaff8ef))

## [4.4.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.4.1...arcadia-eternity-v4.4.2) (2026-11-11)


### 🐛 Bug Fixes

* **deps:** keep Vitest out of the production server graph ([d82a367](https://github.com/arcadia-eternity/arcadia-eternity/commit/d82a36771c0254b7846d47bc9a6e7b3bca7da5e2))
* **desktop:** derive the pinned npm from the workspace ([1799b37](https://github.com/arcadia-eternity/arcadia-eternity/commit/1799b373314495b2b14c9151eb5bc197a2f3c62d))
* **desktop:** resolve packaged base manifests ([22a0782](https://github.com/arcadia-eternity/arcadia-eternity/commit/22a0782df3963eb83d60a99d2e07ecb7794b7093))
* **desktop:** stage prebuilt SQLite for Electron ([55fa984](https://github.com/arcadia-eternity/arcadia-eternity/commit/55fa984516b018c33ca7ade1cc3a70dbb5252c41))
* **desktop:** support npm 12 package receipts ([0abdec7](https://github.com/arcadia-eternity/arcadia-eternity/commit/0abdec7088f4290348c929dc7829165e9698ba71))

## [4.4.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.4.0...arcadia-eternity-v4.4.1) (2026-11-11)


### 🐛 Bug Fixes

* **server:** refresh stale builtin content on startup ([28a364b](https://github.com/arcadia-eternity/arcadia-eternity/commit/28a364b2f85e52d0159523ac8736520579378465))


### ♻️ Code Refactoring

* **content-sdk:** derive document types from schemas ([af43994](https://github.com/arcadia-eternity/arcadia-eternity/commit/af439948fab4093b87acc9826336eaee21ff7ad0))

## [4.4.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.3.4...arcadia-eternity-v4.4.0) (2026-11-11)


### ✨ Features

* **content:** publish compiled read-only npm packs ([ecf99dc](https://github.com/arcadia-eternity/arcadia-eternity/commit/ecf99dcbfec5e121f39b5a83923f320923113f1a))


### 🐛 Bug Fixes

* **base:** remove bundled Bingchuantun images ([28c053d](https://github.com/arcadia-eternity/arcadia-eternity/commit/28c053db23718e53c687c888ae3773f583d6f95e))
* **ci:** support tsgo bridge in Docker and content SDK ([23f8689](https://github.com/arcadia-eternity/arcadia-eternity/commit/23f8689a692752cb528b5d129f6ec8ea53da5b69))
* **content-sdk:** prune unused migration exports ([20d6260](https://github.com/arcadia-eternity/arcadia-eternity/commit/20d62600eb3287d3da02dde0ece4ce71f82dfb72))
* **pack-loader:** separate source and published pack entries ([5843e61](https://github.com/arcadia-eternity/arcadia-eternity/commit/5843e61e5fcf57763f95d20f01e629a775954048))
* **server:** skip base asset copy when the pack ships none ([2798db2](https://github.com/arcadia-eternity/arcadia-eternity/commit/2798db214f884703c2759adbe6ef08c1ebd9b3e2))
* **web-ui:** read desktop resources from the prepared content session ([1355ae6](https://github.com/arcadia-eternity/arcadia-eternity/commit/1355ae6867f5190234adeac4408221e84b7bc63a))


### 📚 Documentation

* clarify editable workspace package read path ([d162329](https://github.com/arcadia-eternity/arcadia-eternity/commit/d1623295c4e7b626ecb314b330b00f9f79181972))
* document base and UGC content read paths ([54d5557](https://github.com/arcadia-eternity/arcadia-eternity/commit/54d55579709e26263656401c970ccc1ac9ac8dd7))


### ♻️ Code Refactoring

* **content-sdk:** enforce strict TypeScript and lint rules ([307eebf](https://github.com/arcadia-eternity/arcadia-eternity/commit/307eebfc68d3d14a55b8dc810c20e99bdb14b284))
* **content-sdk:** migrate implementation to TypeScript ([0ba41d9](https://github.com/arcadia-eternity/arcadia-eternity/commit/0ba41d979e4b43e47f2480c280fb79708dedb89b))
* remove legacy creator workspace and templates ([b59b788](https://github.com/arcadia-eternity/arcadia-eternity/commit/b59b788d8ce7d8c8acb544523c35e3c0e9d8a1ea))
* remove unused desktop pack template generators ([78704d7](https://github.com/arcadia-eternity/arcadia-eternity/commit/78704d7679d0653d3093da20f3e460426fe432df))
* **web-ui:** remove legacy desktop packs workspace ([aedf2cf](https://github.com/arcadia-eternity/arcadia-eternity/commit/aedf2cf86fe2c7685839e434ff8737d7835eac5e))

## [4.3.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.3.3...arcadia-eternity-v4.3.4) (2026-11-10)


### 🐛 Bug Fixes

* restore effect checks for desktop release and headless CI ([34d6d1e](https://github.com/arcadia-eternity/arcadia-eternity/commit/34d6d1eb0cced792145ab47229cbe23cc6d41a2a))

## [4.3.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.3.2...arcadia-eternity-v4.3.3) (2026-11-10)


### ♻️ Code Refactoring

* **battle:** move effect group authoring into the SDK ([7560044](https://github.com/arcadia-eternity/arcadia-eternity/commit/756004450f1f9d100dd00ffbf544052092fdc656))
* load effects through SDK decorators ([413b6db](https://github.com/arcadia-eternity/arcadia-eternity/commit/413b6db8ce8204cd9db202288d751cd2a3ce4480))

## [4.3.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.3.1...arcadia-eternity-v4.3.2) (2026-11-09)


### 🐛 Bug Fixes

* **web:** align browser acceptance with concise UI ([6c11773](https://github.com/arcadia-eternity/arcadia-eternity/commit/6c11773e6635651ea68aa3744df994354c47d5d0))


### 📚 Documentation

* add concise UI microcopy guidance ([06ae7c3](https://github.com/arcadia-eternity/arcadia-eternity/commit/06ae7c35ff74860834868e2bc9b8b4dc3e4ca846))


### ♻️ Code Refactoring

* **web:** simplify UI copy and update creator tests ([b189564](https://github.com/arcadia-eternity/arcadia-eternity/commit/b1895641b6f808ac20e12288674b73e0ba3eb990))

## [4.3.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.3.0...arcadia-eternity-v4.3.1) (2026-11-08)


### ♻️ Code Refactoring

* **web:** rebuild management console with Element Plus ([5ce71c8](https://github.com/arcadia-eternity/arcadia-eternity/commit/5ce71c8a03c5af454bc22a32cbb99a583bf7d94f))

## [4.3.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.2.0...arcadia-eternity-v4.3.0) (2026-11-08)


### ✨ Features

* **web:** make matchmaking easier to find ([f3ee232](https://github.com/arcadia-eternity/arcadia-eternity/commit/f3ee2327d664b063362c4791057fccf9a3e7ba49))

## [4.2.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.1.3...arcadia-eternity-v4.2.0) (2026-11-08)


### ✨ Features

* **ugc:** publish the unified content SDK to npm ([#283](https://github.com/arcadia-eternity/arcadia-eternity/issues/283)) ([485ea3e](https://github.com/arcadia-eternity/arcadia-eternity/commit/485ea3e3f550771b4f6cafc22be065448bcf31d3))
* **web:** keep matchmaking active across pages ([ced5106](https://github.com/arcadia-eternity/arcadia-eternity/commit/ced5106e6c15855f384af8da926eca384cee17fe))


### 🐛 Bug Fixes

* **web:** contain management console scrolling ([eb927dc](https://github.com/arcadia-eternity/arcadia-eternity/commit/eb927dc390fe4dba9dcfb891dbfd1b614f25bfe0))

## [4.1.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.1.2...arcadia-eternity-v4.1.3) (2026-11-08)


### 🐛 Bug Fixes

* preserve account logins across server restarts ([e907f90](https://github.com/arcadia-eternity/arcadia-eternity/commit/e907f90b5323b822f59ae9c63e473c11b6291fac))
* retain site navigation in management and explain incompatible environments ([75e5f3c](https://github.com/arcadia-eternity/arcadia-eternity/commit/75e5f3cc994576a7b319a91fdc4319247dddde8a))
* stop requiring matching engine build hashes for saved content ([3a10aa0](https://github.com/arcadia-eternity/arcadia-eternity/commit/3a10aa0d5fd5a4cb702cf636ec86ad0d40a978c7))

## [4.1.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.1.1...arcadia-eternity-v4.1.2) (2026-11-08)


### 🐛 Bug Fixes

* keep Electron CI installer in its owning workspace ([4a83db6](https://github.com/arcadia-eternity/arcadia-eternity/commit/4a83db646d012b8c0e76acc6037293617009906f))
* use verified mirror downloads for desktop CI ([cd4f309](https://github.com/arcadia-eternity/arcadia-eternity/commit/cd4f309cca0437d92d657b7032ae981a54a88378))

## [4.1.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.1.0...arcadia-eternity-v4.1.1) (2026-11-08)


### 🐛 Bug Fixes

* avoid management probes during anonymous offline play ([9998827](https://github.com/arcadia-eternity/arcadia-eternity/commit/9998827bfc347df316ea13308652adb302e8434a))
* rebuild SQLite in its owning workspace package ([fd3a577](https://github.com/arcadia-eternity/arcadia-eternity/commit/fd3a5774cfbd5ec4c9092c5793d85376c97649fc))
* serialize SQLite native build in production image ([f3d0f19](https://github.com/arcadia-eternity/arcadia-eternity/commit/f3d0f1930509dbefa018eab23744f7907c3d54fd))
* stabilize server image and SQLite CI builds ([4d6e32d](https://github.com/arcadia-eternity/arcadia-eternity/commit/4d6e32d81a70d8ec739bb62879f77a3a302b81eb))

## [4.1.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.0.1...arcadia-eternity-v4.1.0) (2026-11-08)


### ✨ Features

* streamline management access and add passkey sign-in ([236b5a8](https://github.com/arcadia-eternity/arcadia-eternity/commit/236b5a895f721ece442f84e844f7aba471b99f1e))


### 🐛 Bug Fixes

* align injected effect SDK types with sandbox capabilities ([52b5ee9](https://github.com/arcadia-eternity/arcadia-eternity/commit/52b5ee9a905b3f20df0f85b362950e074badf47a))


### ♻️ Code Refactoring

* normalize package layout and monorepo checks ([c6540e0](https://github.com/arcadia-eternity/arcadia-eternity/commit/c6540e0a5357d2aeab64489a2cf9dbb0011bb355))

## [4.0.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v4.0.0...arcadia-eternity-v4.0.1) (2026-11-08)


### 🐛 Bug Fixes

* **server:** make management TLS and cookie policies configurable ([6cf3868](https://github.com/arcadia-eternity/arcadia-eternity/commit/6cf38687c71e910ea58c35543788ffefc33c65ba))

## [4.0.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v3.4.2...arcadia-eternity-v4.0.0) (2026-11-07)


### ✨ Features

* add versioned project teams and shared battle environments ([b65f4c4](https://github.com/arcadia-eternity/arcadia-eternity/commit/b65f4c4cf4d8404ce36b671bbc2fa12bcc5c8e65))
* **auth:** integrate Better Auth verification providers ([#238](https://github.com/arcadia-eternity/arcadia-eternity/issues/238)) ([b674011](https://github.com/arcadia-eternity/arcadia-eternity/commit/b674011b5ad14349e1b1ba92ca923b3c09f040f4))
* **authoring:** separate resources and presentation in object workspace ([7d89e3a](https://github.com/arcadia-eternity/arcadia-eternity/commit/7d89e3a1e6bf8c58ee7fa54d4b32e97649cb4ffd))
* **authoring:** unify package workspace and expose live MCP context ([3258bcc](https://github.com/arcadia-eternity/arcadia-eternity/commit/3258bccc563db7f45c749fd282247dd4a00b89dc))
* **base:** recreate Kadundudu with heart mark synergy ([92babe7](https://github.com/arcadia-eternity/arcadia-eternity/commit/92babe7b8cb4fc0fdbfd06de17fbcaabd65ca874))
* **battle:** expose native APIs through the effect SDK ([21baa8a](https://github.com/arcadia-eternity/arcadia-eternity/commit/21baa8a78b3f06a9736fe5965ea03cb7616b69bb))
* **battle:** integrate TypeScript effects and native V4 hosts ([#230](https://github.com/arcadia-eternity/arcadia-eternity/issues/230)) ([7cb5f67](https://github.com/arcadia-eternity/arcadia-eternity/commit/7cb5f670a9354f1fd778cff5cb828154d6e60da6))
* **battle:** restore switch and team-selection wait checkpoints ([#231](https://github.com/arcadia-eternity/arcadia-eternity/issues/231)) ([d7b84eb](https://github.com/arcadia-eternity/arcadia-eternity/commit/d7b84ebaa20031be679e85071c55772ac92da9b3))
* **cli:** add offline simulation, replay and validation commands ([#232](https://github.com/arcadia-eternity/arcadia-eternity/issues/232)) ([c09d044](https://github.com/arcadia-eternity/arcadia-eternity/commit/c09d044d45b45160a16bc8e13609435496f28b31))
* configure battle worker capacity and cancellable admission queues ([8c1b511](https://github.com/arcadia-eternity/arcadia-eternity/commit/8c1b511ca7317cbcf6af4b0d307c1a5a9592fe9c))
* **content-dev:** centralize content pack author tooling ([8d8aaa6](https://github.com/arcadia-eternity/arcadia-eternity/commit/8d8aaa6972c681b126864a9464afbcd5a8002e96))
* **content-dev:** expand MCP authoring and sync live project views ([5474c81](https://github.com/arcadia-eternity/arcadia-eternity/commit/5474c81d5cfca077481e3f18d556429cc4f773ea))
* **desktop:** build local preview with incomplete notices ([3b71393](https://github.com/arcadia-eternity/arcadia-eternity/commit/3b71393851796ab912227a1a86f7fd774e3486d0))
* **desktop:** use managed content in local battles ([061efec](https://github.com/arcadia-eternity/arcadia-eternity/commit/061efecefe8ab4173a15eb952e724aeac4ab2f0e))
* **i18n:** standardize mark colors and document description conventions ([df56a5b](https://github.com/arcadia-eternity/arcadia-eternity/commit/df56a5b292ec656e89bdfc9a00fc8aef6867b22b))
* integrate Bingchuantun and ship recreation skill with author SDK ([f4e68eb](https://github.com/arcadia-eternity/arcadia-eternity/commit/f4e68eb7fa016906f72ff656e3dace1d48e9c4a3))
* **matchmaking:** restore ordinary server battles ([#247](https://github.com/arcadia-eternity/arcadia-eternity/issues/247)) ([08a621d](https://github.com/arcadia-eternity/arcadia-eternity/commit/08a621d20c2e9b08094b5d1dfcbb335ce1e850b3))
* recreate Paladin in native base content ([e535020](https://github.com/arcadia-eternity/arcadia-eternity/commit/e5350208134c96fd0050f9969224af04caa98d26))
* **sandbox:** run TypeScript effects with Arena and Comlink ([#218](https://github.com/arcadia-eternity/arcadia-eternity/issues/218)) ([473a819](https://github.com/arcadia-eternity/arcadia-eternity/commit/473a819d373a369cbf2772f94876639d0be5806f))
* **server:** configure default automatic client connection ([83dd9f4](https://github.com/arcadia-eternity/arcadia-eternity/commit/83dd9f426216dc68f011c2b1c09fe019be1e2ac0))
* **server:** single-process runtime and G3 account recovery ([#235](https://github.com/arcadia-eternity/arcadia-eternity/issues/235)) ([148ca3b](https://github.com/arcadia-eternity/arcadia-eternity/commit/148ca3b22650fc85087bb1f67d9f58c66a7d1b24))
* streamline project battle setup and team editing UX ([996eec9](https://github.com/arcadia-eternity/arcadia-eternity/commit/996eec997b6771e635aab8a7505ae26d342ad0bb))
* **ugc:** add isolated team-configurable debug windows ([675de98](https://github.com/arcadia-eternity/arcadia-eternity/commit/675de987de80e299220023783fe99b46a948a353))
* **ugc:** add local content package manager and preserve missing team content ([a5a5eb7](https://github.com/arcadia-eternity/arcadia-eternity/commit/a5a5eb79be267515884189047ffbd2c301c70794))
* **ugc:** add source-backed authoring workbench and tooling ([002ac5f](https://github.com/arcadia-eternity/arcadia-eternity/commit/002ac5fc06e72e1cd63c9308941c48c75bc1036e))
* **ugc:** add uncached media and localized rich descriptions ([41f4831](https://github.com/arcadia-eternity/arcadia-eternity/commit/41f4831e1cfcb3f1b4b99489de4625f8f138d9a3))
* **ugc:** automatically reconcile local content selections without restarting rooms ([93499ba](https://github.com/arcadia-eternity/arcadia-eternity/commit/93499bab8500aeccbc6432c5f9d0a0a5196d3541))
* **ugc:** connect source candidates to full battle previews ([#223](https://github.com/arcadia-eternity/arcadia-eternity/issues/223), [#244](https://github.com/arcadia-eternity/arcadia-eternity/issues/244)) ([3dbe385](https://github.com/arcadia-eternity/arcadia-eternity/commit/3dbe3853d4c42d9dcb9fd2e78f31125ffa42f53b))
* **ugc:** edit local development workspace with revision checks ([41fda13](https://github.com/arcadia-eternity/arcadia-eternity/commit/41fda13974d57e05440369e536effb63c4678f14))
* **ugc:** export projects and stage desktop runtime ([7db092d](https://github.com/arcadia-eternity/arcadia-eternity/commit/7db092d72640dadf7bfe5c6381049b93ed781cca))
* **ugc:** load approved npm content with native effect SDK ([f95c110](https://github.com/arcadia-eternity/arcadia-eternity/commit/f95c11076a9a34fe377cc326d3db512890797149))
* **ugc:** prepare isolated development preview candidates ([ed6f7b9](https://github.com/arcadia-eternity/arcadia-eternity/commit/ed6f7b949b3c4baea489b3d66702160b8cb0c6e9))
* **ugc:** release author SDK and base content through GitHub Packages ([8f0a386](https://github.com/arcadia-eternity/arcadia-eternity/commit/8f0a38654c558f56bd9a0f052afc24709e5267a6))
* **ugc:** select references from server environments ([be2d8f6](https://github.com/arcadia-eternity/arcadia-eternity/commit/be2d8f62bd8e4aa1d197c00a0d8a324c15394978))
* **ugc:** serve approved environments to rooms and creators ([33e7ef3](https://github.com/arcadia-eternity/arcadia-eternity/commit/33e7ef34e07688bf5887edff4622cfe522961011))
* **ugc:** stage local author SDK packages ([4dbc10f](https://github.com/arcadia-eternity/arcadia-eternity/commit/4dbc10f5ea9388e1a93ca73a037c5358f032506b))
* **ugc:** trusted effect templates and namespaced local works ([#245](https://github.com/arcadia-eternity/arcadia-eternity/issues/245)) ([3e3eafc](https://github.com/arcadia-eternity/arcadia-eternity/commit/3e3eafc8e2c713a9eb7b4f4a8bdadb09b9bb8edd))
* unify environment dependency lifecycle and installation tasks ([39dc62b](https://github.com/arcadia-eternity/arcadia-eternity/commit/39dc62beac55cc6785396f91d5e94db56099aed3))
* **web-ui:** make automatic server connection configurable ([b4eccbc](https://github.com/arcadia-eternity/arcadia-eternity/commit/b4eccbc2398814aa32802e505bff5913ab3aff5e))
* **web:** deliver standalone static AI battles ([#239](https://github.com/arcadia-eternity/arcadia-eternity/issues/239)) ([8a394dd](https://github.com/arcadia-eternity/arcadia-eternity/commit/8a394dd40ab47f7fa8aabcdd700feeaa2dcfac58))
* 统一服务器与内容工作区管理、持久化和私人环境约战 ([#275](https://github.com/arcadia-eternity/arcadia-eternity/issues/275)) ([073f9c8](https://github.com/arcadia-eternity/arcadia-eternity/commit/073f9c87670ca17c40b733e9e58ae6c0ad86659a))


### 🐛 Bug Fixes

* allow captured named previews in browser clients ([71dfa33](https://github.com/arcadia-eternity/arcadia-eternity/commit/71dfa338205ea2d792342b9c14793b7e4c1783cb))
* **authoring:** index catalog lookups and guard detached desktop logs ([d3817c5](https://github.com/arcadia-eternity/arcadia-eternity/commit/d3817c543af94e73ef695e9f20a90899b08269cd))
* **base:** include Dudu and Pala pre-evolutions ([e61a822](https://github.com/arcadia-eternity/arcadia-eternity/commit/e61a822f862c384456d3a08298aa2dda4a5cc27b))
* **build:** regenerate sandbox artifacts in base watch mode ([5d93581](https://github.com/arcadia-eternity/arcadia-eternity/commit/5d93581356e7831a5de3cefb8ef7720757833bee))
* **ci:** stabilize installed Electron identity checks ([777de71](https://github.com/arcadia-eternity/arcadia-eternity/commit/777de7129236dbe9c7ea0ef7b7f6210c4f0ba008))
* **ci:** wait for app bootstrap and budget full worker regressions ([bd1d028](https://github.com/arcadia-eternity/arcadia-eternity/commit/bd1d028b6f798e708f645e5ed73f05283fa075b2))
* **content:** show published server packages outside rooms ([c6f7626](https://github.com/arcadia-eternity/arcadia-eternity/commit/c6f7626bfa6de9d8c93515004dbdf4d8f0b9570d))
* **creator:** read bundled base from the installed npm environment ([8a2c765](https://github.com/arcadia-eternity/arcadia-eternity/commit/8a2c765f86a81b5769c0f0c9da341ed48c18b539))
* **desktop:** allow local builds with pending notices ([a3cc4a6](https://github.com/arcadia-eternity/arcadia-eternity/commit/a3cc4a66cd4933e633c8aa41057d93c2657ae157))
* **desktop:** recognize exact third-party license notices ([380df07](https://github.com/arcadia-eternity/arcadia-eternity/commit/380df07f1f69dc09021090a9a9a0c62cda4b3541))
* **desktop:** resolve the shipped catalog in relocated runtimes ([b522866](https://github.com/arcadia-eternity/arcadia-eternity/commit/b52286604d71f42ad2521f0a90f69cca96733c80))
* **host:** isolate initial checkpoint fingerprint data ([1f5c4c9](https://github.com/arcadia-eternity/arcadia-eternity/commit/1f5c4c979fd23537584735df9729fa088af92cbb))
* **i18n:** migrate content descriptions and add CI coverage ([6aadb4a](https://github.com/arcadia-eternity/arcadia-eternity/commit/6aadb4a2278565b657b9e90ec9918c5c55a6beae))
* integrate official V4 rollout fixes ([265627c](https://github.com/arcadia-eternity/arcadia-eternity/commit/265627c62053a42d322f1c4ce98aa04818bb14a9))
* keep built-in pet media portable and scope locale assertions ([71b46ac](https://github.com/arcadia-eternity/arcadia-eternity/commit/71b46ac97d58ac2d84848d73bc995bb363f47ce3))
* **p2p:** correct signal test types and remove obsolete battle tests ([b927b34](https://github.com/arcadia-eternity/arcadia-eternity/commit/b927b340ac71fc923f3063d9823fbec82b72a245))
* **pack-loader:** preserve local npm sources in captured environments ([98c3749](https://github.com/arcadia-eternity/arcadia-eternity/commit/98c37491b795192fa0ddc939f72591c7b33fef40))
* preserve author workflows across environment and team changes ([121b93b](https://github.com/arcadia-eternity/arcadia-eternity/commit/121b93b8c9e3fc2e447fb302b49d993502a1d934))
* **release:** pin V4 builds to the release tag ([a116be2](https://github.com/arcadia-eternity/arcadia-eternity/commit/a116be21b1ac555bd6d5d87ee69239e6a23f8362))
* resolve desktop environment actions from packaged runtime ([2f8a351](https://github.com/arcadia-eternity/arcadia-eternity/commit/2f8a351382ebf71535e5f16f9b8a54a24613840d))
* **sandbox:** pin checkpoints and preserve SDK capabilities in production builds ([1d4927a](https://github.com/arcadia-eternity/arcadia-eternity/commit/1d4927aedb09142e64e77366bf087020cd567d38))
* **sandbox:** preserve offline CLI and preview replacement capacity ([64896da](https://github.com/arcadia-eternity/arcadia-eternity/commit/64896da5f4143bd576ecf5d88a49cab11c98e046))
* **sandbox:** restore UGC checkpoints and replay through native host contracts ([c67e8a4](https://github.com/arcadia-eternity/arcadia-eternity/commit/c67e8a454136a8b15999155f67b23725ed216145))
* **ugc:** isolate room initialization and preserve display metadata ([989d10f](https://github.com/arcadia-eternity/arcadia-eternity/commit/989d10f18ed293100f0b45170812abc9a24e7452))
* **ugc:** preserve previews and share cancellation across author sessions ([3b44786](https://github.com/arcadia-eternity/arcadia-eternity/commit/3b44786c0c0880d9e4811bb54fa7163257776f3f))
* **ugc:** replace the run page with an editor output panel ([49eb0c5](https://github.com/arcadia-eternity/arcadia-eternity/commit/49eb0c5e5545316b0ea9ba0b8ab45c16c80d9df3))
* **ugc:** show latest output and keep a single desktop preview ([9e2a9d0](https://github.com/arcadia-eternity/arcadia-eternity/commit/9e2a9d04388f289ac00895c97f61f2832ff58f7b))
* **ugc:** tolerate concurrent author task history cleanup ([21ead88](https://github.com/arcadia-eternity/arcadia-eternity/commit/21ead887229b4522e929ca7ab2bf0394df1004c4))
* **ugc:** unify the debug launch action ([00b4eb0](https://github.com/arcadia-eternity/arcadia-eternity/commit/00b4eb058f5400d055be282c7235e7f834310451))
* unify creator trials with managed local battle sessions ([e5bd829](https://github.com/arcadia-eternity/arcadia-eternity/commit/e5bd829743b3bc2b2522cc1ab1745ae6135b07e9))
* **web-ui:** preserve modifier value types through battle displays ([5b8c1b4](https://github.com/arcadia-eternity/arcadia-eternity/commit/5b8c1b43db100ebca40aed01157880275cd4827e))
* **web-ui:** prevent blank team editor during startup and navigation ([c250c5b](https://github.com/arcadia-eternity/arcadia-eternity/commit/c250c5b6dd978b5e79cd17502bd6b80b5dd2c541))
* **web-ui:** reuse development workspace project type ([9adab4f](https://github.com/arcadia-eternity/arcadia-eternity/commit/9adab4f414ed3077ae494d3615d8351b10ce2878))
* **web-ui:** suppress battle tooltips while overlays are active ([555ced3](https://github.com/arcadia-eternity/arcadia-eternity/commit/555ced38ca9643c728a12283e75cdcf7b68688fe))
* **web:** open the content workspace from creator navigation ([18d52ce](https://github.com/arcadia-eternity/arcadia-eternity/commit/18d52ce4e2e6972603c91e0b22f785a2b9217dab))
* **web:** resolve declared official media in static builds ([217f8ed](https://github.com/arcadia-eternity/arcadia-eternity/commit/217f8edf5a8ea5b6bd485662c25d0e150d3f8449))


### ⚡ Performance Improvements

* **battle:** reuse effect runtimes across server battles ([dfff5fd](https://github.com/arcadia-eternity/arcadia-eternity/commit/dfff5fd295f932071eb6adaefde4a0b3e6667b90))
* **test:** speed up v4 battle regressions and scope CI checks ([#236](https://github.com/arcadia-eternity/arcadia-eternity/issues/236)) ([6f38392](https://github.com/arcadia-eternity/arcadia-eternity/commit/6f383928b5b24303567205ce9ed34bb5a3ec8a3c))
* **web:** compile base content for web distribution ([a1b83fe](https://github.com/arcadia-eternity/arcadia-eternity/commit/a1b83fecdce1f5dc1509ba6ae09602a657761f64))


### 📚 Documentation

* consolidate agent guidance in AGENTS.md ([c6b9aad](https://github.com/arcadia-eternity/arcadia-eternity/commit/c6b9aad1f8aeb79811c8298fe0a083856b3e6164))
* **ugc:** record source candidate preview acceptance ([1cd9a34](https://github.com/arcadia-eternity/arcadia-eternity/commit/1cd9a34804b1a812c4a6f59de2e6a3aecbc0ef9e))
* **v4:** remove obsolete guides and align current contracts ([d8865ac](https://github.com/arcadia-eternity/arcadia-eternity/commit/d8865ac26b7a46390a6e31be41adff3f96619b3e))


### ♻️ Code Refactoring

* **battle:** align authored effect terminology with native effects ([7e49ab5](https://github.com/arcadia-eternity/arcadia-eternity/commit/7e49ab5b4784dd5066decaa8e8d5341c29b82f35))
* **battle:** directly port complete original V1 engine for v4 ([#229](https://github.com/arcadia-eternity/arcadia-eternity/issues/229)) ([4f09282](https://github.com/arcadia-eternity/arcadia-eternity/commit/4f0928225a3f80cbafa2c7f497740c77718438c1))
* **content-dev:** simplify MCP image delivery ([829890d](https://github.com/arcadia-eternity/arcadia-eternity/commit/829890dbfa5b2b09af32fbcd9d4d330729883496))
* **content:** load default environments from npm dependencies ([33a7bc1](https://github.com/arcadia-eternity/arcadia-eternity/commit/33a7bc1435c04dad6c7351e6cb2b7263eed3e066))
* **content:** unify package environment delivery ([a624668](https://github.com/arcadia-eternity/arcadia-eternity/commit/a6246683b6e7a28072d0e98d8fe1657650800f0f))
* **effects:** migrate remaining official effects to authoring SDK ([ef66791](https://github.com/arcadia-eternity/arcadia-eternity/commit/ef667913251f157f7cda3e1467651db7d1a4dd61))
* **i18n:** remove legacy rendering and orphaned translations ([b69a1ad](https://github.com/arcadia-eternity/arcadia-eternity/commit/b69a1add6afeffa42f5449dbdd1ec27d353253ed))
* remove author preview compatibility paths and fix desktop rename ([b60095d](https://github.com/arcadia-eternity/arcadia-eternity/commit/b60095df3fc16bd1db7c0f14a0366c43ae3683fe))
* remove completed migration audits and hash verification ([84785a1](https://github.com/arcadia-eternity/arcadia-eternity/commit/84785a13de24e03cb255b29e89fd88bdb83558d6))
* remove legacy v2 battle and editor ([0a110f6](https://github.com/arcadia-eternity/arcadia-eternity/commit/0a110f6f65ee396537b7322156575254401867c9))
* remove retired DSL and unused legacy clients ([f1785ea](https://github.com/arcadia-eternity/arcadia-eternity/commit/f1785ea6a934b813f058e4ec39aaafc8cfd8ea14))
* **sandbox:** prepare content without validation VMs ([5eed031](https://github.com/arcadia-eternity/arcadia-eternity/commit/5eed0318ea335c4c38b895f56a4f5b92d2b6e15f))
* **sandbox:** prepare effect modules in hosts ([b2d5880](https://github.com/arcadia-eternity/arcadia-eternity/commit/b2d5880e45c6d879df84497b4a03f712ca330528))
* **ugc:** allow local code edits without digest admission ([1498f04](https://github.com/arcadia-eternity/arcadia-eternity/commit/1498f04be7692c36520b71864e07cb7bd1b47467))
* **ugc:** remove duplicate export manifests and obsolete compatibility paths ([44de0b7](https://github.com/arcadia-eternity/arcadia-eternity/commit/44de0b7a9d0adf7b36065be04d3e2fe76f667057))
* **ugc:** remove the data rule authoring runtime ([#246](https://github.com/arcadia-eternity/arcadia-eternity/issues/246)) ([0796213](https://github.com/arcadia-eternity/arcadia-eternity/commit/0796213a1fc346dfbd3a7a6ad9070ba1be547c16))
* **ui:** remove redundant content manager hints ([7105ca1](https://github.com/arcadia-eternity/arcadia-eternity/commit/7105ca1cc10768dc743ccad9b6d623531ade3163))

## [3.4.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v3.4.1...arcadia-eternity-v3.4.2) (2026-10-08)


### 🐛 Bug Fixes

* **web-ui:** fill mark bar across two rows before collapsing ([99998f4](https://github.com/arcadia-eternity/arcadia-eternity/commit/99998f49bb2e8fe9e9eac67a15b84a6c95af44a5))

## [3.4.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v3.4.0...arcadia-eternity-v3.4.1) (2026-10-08)


### 🐛 Bug Fixes

* **battle:** complete mark stack consumption lifecycle ([6eba7a6](https://github.com/arcadia-eternity/arcadia-eternity/commit/6eba7a6bedf9d0b514fb75e45a6bfd27c9406c1f))
* **web-ui:** balance damage frame size and pop animation ([f23c254](https://github.com/arcadia-eternity/arcadia-eternity/commit/f23c254a448e1815779395f5c86cb2bd859c3d48))
* **web-ui:** enlarge damage graphics and restore pop scaling ([9a2ff3a](https://github.com/arcadia-eternity/arcadia-eternity/commit/9a2ff3add6c481a1b12dee0dad1aa59c1657e0eb))
* **web-ui:** fence animation recovery and support image battles ([83ba3e3](https://github.com/arcadia-eternity/arcadia-eternity/commit/83ba3e3b98e6830df0fde2eb0b0028e5266d040e))
* **web-ui:** restore damage flight animation above pets ([1be6024](https://github.com/arcadia-eternity/arcadia-eternity/commit/1be602488327531db6252309c55cb8d82fe6f4ee))
* **web-ui:** wait for battle resources and renderer callbacks ([61ff881](https://github.com/arcadia-eternity/arcadia-eternity/commit/61ff881e95bd9e53e34b16929574cfddd25d4ea1))

## [3.4.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v3.3.0...arcadia-eternity-v3.4.0) (2026-10-07)


### ✨ Features

* **web-ui:** redesign battle visuals with unified canvas scaling ([f6bffd7](https://github.com/arcadia-eternity/arcadia-eternity/commit/f6bffd74260c3013748268f6ba6df7b282418f9b))
* **web-ui:** restore reference skill chrome and blue climax effects ([a69a708](https://github.com/arcadia-eternity/arcadia-eternity/commit/a69a70836b02396675449d25002a3f327510b03d))


### 🐛 Bug Fixes

* **deps:** update vulnerable dependencies ([4d18da6](https://github.com/arcadia-eternity/arcadia-eternity/commit/4d18da627c465665de4152785edd41fc0a184521))
* narrow unknown values and restore CI builds ([1e66f79](https://github.com/arcadia-eternity/arcadia-eternity/commit/1e66f7975464ac7157830425c3830a39a00155af))
* **web-ui:** restore bar numerals and synchronize health feedback ([3f290d1](https://github.com/arcadia-eternity/arcadia-eternity/commit/3f290d1a1d4de2ebfb68520eb0f3d7623cc46f82))
* **web-ui:** restore battle feedback and scaled effect layout ([b85417f](https://github.com/arcadia-eternity/arcadia-eternity/commit/b85417fee0b92942c13ae91078ba797bd91687b5))
* **web-ui:** restore battle impact motion and constrain log layout ([6e9cd0c](https://github.com/arcadia-eternity/arcadia-eternity/commit/6e9cd0cb270be81fa8c937adc163ef18a9a2907b))
* **web-ui:** smooth background recoil and preserve edge feedback ([3691179](https://github.com/arcadia-eternity/arcadia-eternity/commit/36911791ca6d8de847ac2338b2f8918657ad22c5))
* **web-ui:** unify roster and mark sizing and portal detail placement ([1bce98c](https://github.com/arcadia-eternity/arcadia-eternity/commit/1bce98c94012c187614bbe60e89096aec6a28c38))
* **web-ui:** validate Ruffle runtime readiness and retry failed loads ([ba1e5e1](https://github.com/arcadia-eternity/arcadia-eternity/commit/ba1e5e1617d0fb0545c96169e2dd08b3c11ec9e2))

## [3.3.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v3.2.8...arcadia-eternity-v3.3.0) (2026-10-07)


### ✨ Features

* add inferValueStates to SelectorValidator, enable selectorValue type checking ([8209fbb](https://github.com/arcadia-eternity/arcadia-eternity/commit/8209fbbf3bddeedc074652b2bc839e6b3f890f83))
* **effect-editor:** implement optional value support with YAML serialization filtering ([faded89](https://github.com/arcadia-eternity/arcadia-eternity/commit/faded89c46c3495d4b9650636935131005e545fb))
* **effect-editor:** pass nullable/clearable to optional operator fields ([ac74126](https://github.com/arcadia-eternity/arcadia-eternity/commit/ac741261345098278c2ec3994b3cf2d6258dcd60))
* **schema:** add requiredFields to effect typing metadata ([e7c735c](https://github.com/arcadia-eternity/arcadia-eternity/commit/e7c735c84318f767ce0109f124b914aa9fb3d8de))
* **web-ui:** add debounce and throttle to data editor undo/redo ([624ffbc](https://github.com/arcadia-eternity/arcadia-eternity/commit/624ffbc455bd1797d79b53a163056869cb159c9a))
* **web-ui:** add enum dropdown/autocomplete for evaluator values with context-aware ConditionNode ([719aff3](https://github.com/arcadia-eternity/arcadia-eternity/commit/719aff3e884ddbd0eab8ee15e3e243d56f9c31d2))
* **web-ui:** add evaluator/operator type constraints and context-aware extractor autocomplete ([a4782c2](https://github.com/arcadia-eternity/arcadia-eternity/commit/a4782c2609712f559d1b51fd169a068e5ebb94f9))
* **web-ui:** add extractor autocomplete with multi-level path suggestions in selector pipeline ([fda2eed](https://github.com/arcadia-eternity/arcadia-eternity/commit/fda2eed9c27bd832a959c6db1f7707b4ae2272ad))
* **web-ui:** add fieldRule type-matching validation for selector pipeline output ([52cd883](https://github.com/arcadia-eternity/arcadia-eternity/commit/52cd883028fbbdb7edbeebe978cb6fc754ae094a))
* **web-ui:** add selector type hints and tighten operator constraints ([0af75ad](https://github.com/arcadia-eternity/arcadia-eternity/commit/0af75ad1069b26f05ad50357bda7b4ad6fada9ad))
* **web-ui:** add string enum constraint system for effect editor value fields ([b8fe412](https://github.com/arcadia-eternity/arcadia-eternity/commit/b8fe412f0ba0047fea2f394a23e15d54f6890a75))
* **web-ui:** wire stringEnumOptions through evaluator value slots ([d119fd1](https://github.com/arcadia-eternity/arcadia-eternity/commit/d119fd1d42180da90dce376db94565d2ca7d5dc9))


### 🐛 Bug Fixes

* add delete file button to file management dropdown ([284c288](https://github.com/arcadia-eternity/arcadia-eternity/commit/284c288cc14579f35e229197a088a530db709387))
* **battle:** fire OnStack and OnBeforeConsumeStack triggers missing after refactor ([22826bf](https://github.com/arcadia-eternity/arcadia-eternity/commit/22826bfeb40731943bfa01d342c0fd9825944fbe))
* **battle:** singlify extractor attributes to system files and fix arg rendering for object-form extractors ([515c0d7](https://github.com/arcadia-eternity/arcadia-eternity/commit/515c0d7e24e5becc28643f2644f57aab57b5ca33))
* **battle:** tighten enum value types from [string,...string[]] to concrete enum arrays ([9914c61](https://github.com/arcadia-eternity/arcadia-eternity/commit/9914c619646a9777c8dd3c290f181f8d46058243))
* **ci:** migrate pnpm overrides to pnpm-workspace.yaml, pin pnpm@10 in Dockerfile ([86da3d3](https://github.com/arcadia-eternity/arcadia-eternity/commit/86da3d35e1cfdecabe435d941011d288b176f8fc))
* **data-editor:** multi-file search for doDelete and doBatchDelete ([474c54d](https://github.com/arcadia-eternity/arcadia-eternity/commit/474c54d534a99b46b3a06b0a485c5508ded6e216))
* **data-editor:** search all effect files when saving (not just effect_skill.yaml) ([5aeadac](https://github.com/arcadia-eternity/arcadia-eternity/commit/5aeadac7a18a86c7b7b3aaa3f27cc6b407e2e732))
* **data-editor:** task 4 - add logging, remove effects skip, isBase for delete ([318c0d1](https://github.com/arcadia-eternity/arcadia-eternity/commit/318c0d1e13cfb3d40e1981f73b2c0d16a6f9987c))
* **data-editor:** wave 1 - pack ID folder fix, enabledPacks init, effect YAML test ([ea2a893](https://github.com/arcadia-eternity/arcadia-eternity/commit/ea2a893ec451ab0cce911e8850d06ea198a14226))
* **effect-editor:** add anyOf evaluator support for baseMarkId fields ([0d49fea](https://github.com/arcadia-eternity/arcadia-eternity/commit/0d49fea357aa3b36d626211bc97b83b86414a966))
* **effect-editor:** add clear button to all DslNode kinds for unified optional support ([7079d84](https://github.com/arcadia-eternity/arcadia-eternity/commit/7079d84624229eef6e1b5a4491aa87884a9bce65))
* **effect-editor:** ensure recursive optional value fields work ([e23c6a8](https://github.com/arcadia-eternity/arcadia-eternity/commit/e23c6a82bf14236e03cdd0dc36bb24e8d6dfe54c))
* **effect-editor:** fix conditional operator condition kind and falseOperator nullable ([939ddd4](https://github.com/arcadia-eternity/arcadia-eternity/commit/939ddd46433b23640cf1e375f35e600bbe28d18e))
* **effect-editor:** handle undefined modelValue in ValueEditor ([af9cff8](https://github.com/arcadia-eternity/arcadia-eternity/commit/af9cff8d5df8af902d7f470ac3b370aa2d695722))
* enforce stringEnum validation and derive UI options from manifest ([3af61b4](https://github.com/arcadia-eternity/arcadia-eternity/commit/3af61b439c8e0a613a3273a1521567d6493bb579))
* file filter basename comparison + immediate watch on recordSourceFiles sync ([b49d21a](https://github.com/arcadia-eternity/arcadia-eternity/commit/b49d21a6d8db0ca3eeffdd899ec163e98f73b857))
* read manifest's data[kind] file list, iterate all files searching for the record, upsert in the correct file. ([5aeadac](https://github.com/arcadia-eternity/arcadia-eternity/commit/5aeadac7a18a86c7b7b3aaa3f27cc6b407e2e732))
* replace pseudo-enums and string literals with engine-backed const enums ([390ecd7](https://github.com/arcadia-eternity/arcadia-eternity/commit/390ecd7028d8b42c6b5fd719d688c05b2c5edc57))
* **schema:** allow scalar(undefined) for conditional falseOperator constraint ([fd81897](https://github.com/arcadia-eternity/arcadia-eternity/commit/fd81897dc4d4d00ae91d96024dbc9a3ee2b78545))
* source file editable + separate create target from filter ([09c8163](https://github.com/arcadia-eternity/arcadia-eternity/commit/09c81638c14fb73a6c354d0f81cbb6e5ae1c60de))
* Support string-enum metadata and field typing ([63c385f](https://github.com/arcadia-eternity/arcadia-eternity/commit/63c385f3fd5f654816a8c01c24bbd1f54e0d43cc))
* sync recordSourceFiles on load + add file selector dropdown ([468cd65](https://github.com/arcadia-eternity/arcadia-eternity/commit/468cd65b5ed7de648b00f93071542e318f3e48fc))
* unify effect validation - eliminate duplicate selector typing logic ([7e5ff7e](https://github.com/arcadia-eternity/arcadia-eternity/commit/7e5ff7e37d6f78188f51af04d998f2995c99f50b))
* **web-ui:** add #condition slots to all ValueEditors and fix [object Object] fallback ([7c9a223](https://github.com/arcadia-eternity/arcadia-eternity/commit/7c9a22359b897d27dba05b5f80b573d070b9db0c))
* **web-ui:** add missing DslNode import in ValueEditor.vue ([7d0dae7](https://github.com/arcadia-eternity/arcadia-eternity/commit/7d0dae7a494db7c36f27b773545a9c6728d51fed))
* **web-ui:** animation state machine with recovery, and DamageType enum case fix ([230fc9e](https://github.com/arcadia-eternity/arcadia-eternity/commit/230fc9e402f336bdd0e7799c04db85d86061b497))
* **web-ui:** detect structural fieldRules to avoid wrong evaluator type warnings ([90aa1ef](https://github.com/arcadia-eternity/arcadia-eternity/commit/90aa1efa613268d9b28825079bf97751f1ad8471))
* **web-ui:** evaluator now correctly narrows value types via pipeline fieldRule ([37498c2](https://github.com/arcadia-eternity/arcadia-eternity/commit/37498c2a8839f50c06b368cd4989b749d678260c))
* **web-ui:** fix OperatorEditor slot forwarding — use h()+useSlots() with reactive model prop ([8bc0ba4](https://github.com/arcadia-eternity/arcadia-eternity/commit/8bc0ba45521247a71844039d06470bd84d291039))
* **web-ui:** fix Volar type errors in OperatorFieldRenderer and PipelineCard ([4d50dc1](https://github.com/arcadia-eternity/arcadia-eternity/commit/4d50dc15f069a5471fb1cd0f058d7d888ab2de2e))
* **web-ui:** make slot forwarding reactive with ref+onBeforeUpdate ([13bdccd](https://github.com/arcadia-eternity/arcadia-eternity/commit/13bdccd99cd93b6718486697a72b1189bdc90df6))
* **web-ui:** narrow slot prop casts in PipelineCard/SelectorBuilder, fix ValueEditor defaults ([7858541](https://github.com/arcadia-eternity/arcadia-eternity/commit/7858541b933b266249218009a1852bc011c33d63))
* **web-ui:** narrow SlotSelectorValue emit type to Value, fix SlotConditionChain handler contravariance ([1b37707](https://github.com/arcadia-eternity/arcadia-eternity/commit/1b3770702e81a438917a8dba7f4a6e33ef3b1fb9))
* **web-ui:** pass parentSlots directly — remove buildForwardedSlots wrapper ([fe18df4](https://github.com/arcadia-eternity/arcadia-eternity/commit/fe18df4dd06bbe4da3259866e5edd84ef5c12cbc))
* **web-ui:** propagate target selector pipeline type to evaluate evaluator ([25ab54b](https://github.com/arcadia-eternity/arcadia-eternity/commit/25ab54b7bd45fe9115da594dfcf8deea57f124e8))
* **web-ui:** remove duplicate renderOperatorFieldWithConfig ([c117cc8](https://github.com/arcadia-eternity/arcadia-eternity/commit/c117cc8321ea49844f8420aaab39190d1f699d5c))
* **web-ui:** resolve Element Plus components in PipelineCard h() — import ElSelect/ElOption/ElInput instead of string tags ([041e035](https://github.com/arcadia-eternity/arcadia-eternity/commit/041e03526a837f01684ad644360b3ebd2dfb503f))
* **web-ui:** restore defineEmits/defineSlots in EvaluatorEditor and fix vue-tsc errors ([504f22d](https://github.com/arcadia-eternity/arcadia-eternity/commit/504f22df98a0acfb20bb41282e3dd064605acf45))
* **web-ui:** show bare-string extractor value in select step input ([9a6f79a](https://github.com/arcadia-eternity/arcadia-eternity/commit/9a6f79a9838ec617df6b3a26986f20b2114773b8))
* **web-ui:** use camelCase fieldHint prop in h() calls, not kebab-case ([9083c79](https://github.com/arcadia-eternity/arcadia-eternity/commit/9083c79c53d2ced5dcba1c4709e36cebb5ce28d0))


### ♻️ Code Refactoring

* **effect-editor:** use discriminated union for DslNode kind/modelValue type safety ([17cc3c7](https://github.com/arcadia-eternity/arcadia-eternity/commit/17cc3c7c6673dec50b7cc86a49d94c203916367c))
* unify selector type warnings, eliminate code duplication ([b3161c3](https://github.com/arcadia-eternity/arcadia-eternity/commit/b3161c36ebf1c6dd3af5ba888741656f41fa0300))
* **web-ui:** consolidate SelectorBuilder and PipelineCard into SelectorEditor + StepBodyContent ([269a73d](https://github.com/arcadia-eternity/arcadia-eternity/commit/269a73d5be08dc2f85dd150ac78adb3297980b72))
* **web-ui:** convert PipelineCard template to h() render function ([b07b855](https://github.com/arcadia-eternity/arcadia-eternity/commit/b07b8550dd38cf2c73f74ba4dbf56acba6f0209a))
* **web-ui:** eliminate ~600 lines of effect-editor code duplication ([c651c82](https://github.com/arcadia-eternity/arcadia-eternity/commit/c651c828a71d00f65d8c5988c44cc2f16ef1e542))
* **web-ui:** eliminate hardcoded configs, hard branches, and duplicate code in entity-properties ([ea56ddb](https://github.com/arcadia-eternity/arcadia-eternity/commit/ea56ddb74246d7f453b86fe8974aebaa758fec04))
* **web-ui:** extract PipelineCard step-body to functional component with h() ([2f63117](https://github.com/arcadia-eternity/arcadia-eternity/commit/2f631173b2739178c3ee146edcd0f46daadee6a7))
* **web-ui:** migrate useEffectValidation to v2, delete old effect-editor/ ([db92b60](https://github.com/arcadia-eternity/arcadia-eternity/commit/db92b609688086f6bbb581dd64c4a4f8ea90c1a9))
* **web-ui:** organize effect-editor components into domain-based subdirectories ([d8563b3](https://github.com/arcadia-eternity/arcadia-eternity/commit/d8563b3b211d4c613a8017059cf2ccc2be63c8a5))
* **web-ui:** remove as-unknown casts, use proper types instead ([77dcd51](https://github.com/arcadia-eternity/arcadia-eternity/commit/77dcd51dea00eedea0a19bdbd872e570837d6696))

## [3.2.8](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v3.2.7...arcadia-eternity-v3.2.8) (2026-05-05)


### 🐛 Bug Fixes

* **rules:** apply same dynamic provider resolution to GenderRestrictionRule ([306fd1f](https://github.com/arcadia-eternity/arcadia-eternity/commit/306fd1f7db4feb86f986d18f397038fc5ad4f8b6))

## [3.2.7](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v3.2.6...arcadia-eternity-v3.2.7) (2026-05-05)


### 🐛 Bug Fixes

* restore server species validation by plumbing learnable_skills through data pipeline ([339be83](https://github.com/arcadia-eternity/arcadia-eternity/commit/339be83d86a84af090ce277d270c44119b02f2ca))

## [3.2.6](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v3.2.5...arcadia-eternity-v3.2.6) (2026-05-05)


### 🐛 Bug Fixes

* **rules:** resolve species data provider dynamically instead of at construction time ([7c4e314](https://github.com/arcadia-eternity/arcadia-eternity/commit/7c4e3148d3d44720ed39e95552a0d9a6e60272bd))

## [3.2.5](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v3.2.4...arcadia-eternity-v3.2.5) (2026-05-05)


### 🐛 Bug Fixes

* prevent stack overflow in player getter caused by Pinia 3 state spread ([5250380](https://github.com/arcadia-eternity/arcadia-eternity/commit/52503801c8794961563882853b8b53e85175c55a))

## [3.2.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v3.2.3...arcadia-eternity-v3.2.4) (2026-05-05)


### 🐛 Bug Fixes

* remove unused PeerJS ExpressPeerServer to resolve socket.io WebSocket upgrade conflict ([c70076f](https://github.com/arcadia-eternity/arcadia-eternity/commit/c70076f77dc8c0a9dd2a5e3b4800a66cf773ef87))

## [3.2.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v3.2.2...arcadia-eternity-v3.2.3) (2026-05-05)


### 🐛 Bug Fixes

* remove path-to-regexp override to fix Express 4 compatibility ([698d98a](https://github.com/arcadia-eternity/arcadia-eternity/commit/698d98abc4f6d8c519025ca1a24d793273b89ae0))

## [3.2.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v3.2.1...arcadia-eternity-v3.2.2) (2026-05-05)


### 🐛 Bug Fixes

* add @oxc-project/runtime as production dependency to fix Fly.io deployment crash ([18337e1](https://github.com/arcadia-eternity/arcadia-eternity/commit/18337e19a2cd2a58a72341219dd6c139b1f82b91))

## [3.2.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v3.2.0...arcadia-eternity-v3.2.1) (2026-05-05)


### 🐛 Bug Fixes

* regenerate stale pack-lock.yaml, add pre-commit auto-regeneration ([e89a876](https://github.com/arcadia-eternity/arcadia-eternity/commit/e89a876cb9655eeeb628ba232ffa181eda1412b8))

## [3.2.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v3.1.4...arcadia-eternity-v3.2.0) (2026-05-05)


### ✨ Features

* Add UI metadata and inline editors ([8e4eaaa](https://github.com/arcadia-eternity/arcadia-eternity/commit/8e4eaaab8b566116888aaaa34ee137c0068a36ca))
* add VS Code extension and pack editor workbench ([cab7f0a](https://github.com/arcadia-eternity/arcadia-eternity/commit/cab7f0a90affd72763e8473c72b8f8491f08bf4c))
* **data-editor:** add × clear button to all nullable field types ([60c0b97](https://github.com/arcadia-eternity/arcadia-eternity/commit/60c0b97720e038881214d59178c45b5d89fa7eac))
* **data-editor:** add number-or-tuple editor for multihit union type ([493937f](https://github.com/arcadia-eternity/arcadia-eternity/commit/493937fde1c317a841220abd330485f5dd1101bb))
* **data-editor:** add species pet icon column to DataTable ([bfe9932](https://github.com/arcadia-eternity/arcadia-eternity/commit/bfe9932469fa6cc13abb9a59f84196b7babcaa78))
* **data-editor:** add visual effect editor with DSL-driven tree form ([247565a](https://github.com/arcadia-eternity/arcadia-eternity/commit/247565af1992c8cae3afbfa442f84ca83064b2f8))
* **data-editor:** new Directus-style data editor with rich field editors ([ab953c6](https://github.com/arcadia-eternity/arcadia-eternity/commit/ab953c62d60da12753638a5fec7e3f9d18991270))
* **data-editor:** nullable fields support clear + default value display ([b06d52c](https://github.com/arcadia-eternity/arcadia-eternity/commit/b06d52c08d565b702d01cbce788ffecf0247d801))
* move connection status to nav bar ([79ca5db](https://github.com/arcadia-eternity/arcadia-eternity/commit/79ca5dbc1b9fadfab12054cae150e6f15745abbf))
* separate local build (with checks) from production build ([e847341](https://github.com/arcadia-eternity/arcadia-eternity/commit/e847341b1455ff4210678bae9e99a1a983670521))


### 🐛 Bug Fixes

* 6 any remaining (Socket.IO EventsMap constraint) + 31 pre-existing build errors ([c571957](https://github.com/arcadia-eternity/arcadia-eternity/commit/c571957a8bcf588ce593c5ced8696c4621eb66ce))
* add tsconfigRootDir to ESLint parserOptions, configure VS Code ESLint workingDirectories ([d64c6a2](https://github.com/arcadia-eternity/arcadia-eternity/commit/d64c6a2b574f86524a51fd1fa8068772b4aec07e))
* align icons and text inline in nav bar tags ([4d297b8](https://github.com/arcadia-eternity/arcadia-eternity/commit/4d297b8a17ec35a020da39a6046ac3f6b80ba7e8))
* build 0, ESLint 0, any 0 — EventsMap from [@socket](https://github.com/socket).io/component-emitter, all interface mismatches resolved ([10d64a3](https://github.com/arcadia-eternity/arcadia-eternity/commit/10d64a32297e5ee38652406ec3fc5c2990b2b990))
* build 32→8 — all fixable errors resolved, 8 pre-existing interface/contravariance remain ([2bfc989](https://github.com/arcadia-eternity/arcadia-eternity/commit/2bfc9899506ec0e4f5892d6fc783b38143f51fbd))
* build 49→28 — import paths, JWTPayload fields, CrossInstanceAction optional fields, Record&lt;string,unknown&gt; for health info ([f948894](https://github.com/arcadia-eternity/arcadia-eternity/commit/f9488942c093836d28886d90f76fe37562fdc961))
* build 49→31, ESLint 6 any (Socket.IO EventsMap not exported) ([cad7e79](https://github.com/arcadia-eternity/arcadia-eternity/commit/cad7e79884a1bfb528179fd2c3e462b10c5e8a15))
* build errors reduced 86→60, all type-narrowing issues from unknown/EventsMap changes ([5cde15d](https://github.com/arcadia-eternity/arcadia-eternity/commit/5cde15d3a100be343e109a7a19e7cfaf6416d9e8))
* correct rolldown external filter for resolved absolute paths ([510c265](https://github.com/arcadia-eternity/arcadia-eternity/commit/510c265d3158cabc9169304998b7e383549c5f44))
* **data-editor:** prevent page scrollbar by using h-full instead of h-screen ([1b2b7ec](https://github.com/arcadia-eternity/arcadia-eternity/commit/1b2b7ec93259bed887046d2c6737b854d6da6cc6))
* **data-editor:** reliable save persistence via IPC-based data loading ([9574dae](https://github.com/arcadia-eternity/arcadia-eternity/commit/9574dae4035569b6dc6222e01fa7331d7dc6c1de))
* **data-editor:** skill power/accuracy/rage/priority fields showing 0 ([0720ef6](https://github.com/arcadia-eternity/arcadia-eternity/commit/0720ef611af13d0323b909a59c37c0860b6d2703))
* eliminate all ESLint errors across entire project (~1200→0) ([9da36ca](https://github.com/arcadia-eternity/arcadia-eternity/commit/9da36cacc9b0ae12d0b8f93387eae8d725fd2bdc))
* ESLint 0, any 0 — import EventsMap from socket.io/dist/typed-events ([1fea283](https://github.com/arcadia-eternity/arcadia-eternity/commit/1fea283488d4870bd6fc0fc95e0455e4eb146ce8))
* ESLint 0, build 0, any 0 — projectService+tsconfigRootDir, web-ui excluded (batch-mode known issue) ([d4704d3](https://github.com/arcadia-eternity/arcadia-eternity/commit/d4704d3a2464322c5945c69d22c3693e071cd82c))
* ESLint 0, no-explicit-any 0, Record&lt;string,unknown&gt;→specific types (CrossInstanceAction, ForwardActionData, HttpErrorLike, LoadDistribution) ([4014ec8](https://github.com/arcadia-eternity/arcadia-eternity/commit/4014ec8d257e0c093064a61b882f37e790b2a583))
* improve web-ui init flow — quiet console, shorten warmup timeout, hide disconnect until ready ([d54ed2b](https://github.com/arcadia-eternity/arcadia-eternity/commit/d54ed2b277efec5c9b0ee35fc2736fe1836bdc63))
* inline rolldown configs, remove shared helper broken by .dockerignore ([3a9848b](https://github.com/arcadia-eternity/arcadia-eternity/commit/3a9848b9dcf76aaf953284ddc90ac30be22c1d81))
* keep build fast for Docker, add separate check script ([a49dfb0](https://github.com/arcadia-eternity/arcadia-eternity/commit/a49dfb0788caa74e66f64e6e133c3c1c3f68d14c))
* make prepare script production-safe (husky is devDependency) ([d0d502d](https://github.com/arcadia-eternity/arcadia-eternity/commit/d0d502d408c21c86abc86eaedf9ebec841330339))
* Record&lt;string,unknown&gt;→HttpErrorLike,CrossInstanceAction,ForwardActionData; remaining fixes to authService, clusterManager, debug-battle-report ([d961bea](https://github.com/arcadia-eternity/arcadia-eternity/commit/d961beaa8a7d8f3caee150d8b45f07c7a2cc1a8d))
* remove battleE2e test code leaked into production ([33f400e](https://github.com/arcadia-eternity/arcadia-eternity/commit/33f400e3ddb796bd3d554273b5ca35080818d41b))
* remove erroneously committed .d.ts files from battle src/ ([58903a4](https://github.com/arcadia-eternity/arcadia-eternity/commit/58903a43d4eb09bd55e618217eec68f03ca0f2e4))
* reorder build to build packages before typecheck ([2e7222f](https://github.com/arcadia-eternity/arcadia-eternity/commit/2e7222f67b340376ba05d0c51abb2f367542a351))
* restore ESLint fixes + manual build corrections ([b915ac5](https://github.com/arcadia-eternity/arcadia-eternity/commit/b915ac504a5a2b95cb05a53730cfcf43fde2f156))
* revert server to stable state (b915ac50), keep rules+web-ui clean ([b0c0960](https://github.com/arcadia-eternity/arcadia-eternity/commit/b0c0960bb49bee909535b18206eae2b46c93b829))
* **rules:** 111 → 0 ESLint errors — all types cleaned ([c7e5691](https://github.com/arcadia-eternity/arcadia-eternity/commit/c7e569164a73302ef52e208957de10c87a6925ab))
* **rules:** 45→8 no-explicit-any resolved, 2 misc + 6 require remaining ([715e098](https://github.com/arcadia-eternity/arcadia-eternity/commit/715e0981d04f2ff3b142a7e656ae177ce1f38ea8))
* **rules:** Record&lt;string,any&gt;→Record&lt;string,unknown&gt;, fix TeamBuilderIntegration/SkillAvailabilityRule build errors ([2e5206e](https://github.com/arcadia-eternity/arcadia-eternity/commit/2e5206e4a95fd8fa89920ef26bf423b02f08acef))
* **rules:** remove 58 no-unused-vars errors (111→53) ([65cdb41](https://github.com/arcadia-eternity/arcadia-eternity/commit/65cdb412f16d651b5cde7e268920ec863e442f4b))
* **rules:** replace Record&lt;string, unknown&gt; with actual types ([688f92c](https://github.com/arcadia-eternity/arcadia-eternity/commit/688f92cb058fb45e82b85eec340936d4f08aff13))
* **server:** 10 mechanical errors fixed ([dd79e05](https://github.com/arcadia-eternity/arcadia-eternity/commit/dd79e05d8ed24a0b446c999898193b7314d24a87))
* **server:** 238 no-explicit-any removed — RPC, clusterBattleServer, privateRoomHandlers, container, interfaces ([8d3b71a](https://github.com/arcadia-eternity/arcadia-eternity/commit/8d3b71a74feb9502d8182f0b71a5778e4ee289cc))
* **server:** 459 no-explicit-any removed — types, auth, redis, routes, monitoring, matching ([abe8ee0](https://github.com/arcadia-eternity/arcadia-eternity/commit/abe8ee035ed937ede7ff0bc5d041e26afd0ac73c))
* **server:** 476→0 no-explicit-any — all ESLint rules clean, 86 build narrowing errors remaining ([933e4e0](https://github.com/arcadia-eternity/arcadia-eternity/commit/933e4e051a29e3ba8742f47707e4653875f14e96))
* **server:** 476→29 no-explicit-any — all interface types defined, remaining 29 are Socket.IO/Redis infra constraints ([ba8743f](https://github.com/arcadia-eternity/arcadia-eternity/commit/ba8743f57a2b496a86928e4e2c70eb71eec65657))
* use --ignore-scripts in Docker deps stage instead of hacky prepare script ([e4aa6b8](https://github.com/arcadia-eternity/arcadia-eternity/commit/e4aa6b87879acdbfc76b3b7d4fa564e630c7eed3))
* VS Code ESLint — useFlatConfig, explicit working directory, tsconfigRootDir ([f27dbab](https://github.com/arcadia-eternity/arcadia-eternity/commit/f27dbab47b73934e06aa4e2c370ce00159d1952f))


### 📚 Documentation

* data editor save & load architecture design ([98325a8](https://github.com/arcadia-eternity/arcadia-eternity/commit/98325a88c54c5b98eb9f6083278c8cd1efcb5ec6))


### ♻️ Code Refactoring

* **data-editor:** decouple from game-specific hardcoding with GameConfig system ([fb99adf](https://github.com/arcadia-eternity/arcadia-eternity/commit/fb99adf7bf69357a81b220eacbef754239d78f71))

## [3.1.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v3.1.3...arcadia-eternity-v3.1.4) (2026-03-17)

### 🐛 Bug Fixes

- **data:** trigger guangyinghuanxiang weather only on first hit ([b47378a](https://github.com/arcadia-eternity/arcadia-eternity/commit/b47378a7f871c2f2d1911867c3e587bab8e19e96))

## [3.1.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v3.1.2...arcadia-eternity-v3.1.3) (2026-03-17)

### 🐛 Bug Fixes

- **battle:** block heal on defeated targets and restore guangyinghuanxiang weather ([b11c4c8](https://github.com/arcadia-eternity/arcadia-eternity/commit/b11c4c84d3a73f1be804326699dd96b54079ba32))

## [3.1.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v3.1.1...arcadia-eternity-v3.1.2) (2026-03-17)

### 🐛 Bug Fixes

- **battle:** apply first-turn power modifiers in actual damage ([8fd6173](https://github.com/arcadia-eternity/arcadia-eternity/commit/8fd6173fd9e7e6c6278d526af00c9ae256e2eaec))

## [3.1.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v3.1.0...arcadia-eternity-v3.1.1) (2026-03-17)

### 🐛 Bug Fixes

- **web-ui:** harden ruffle asset path and cache headers ([e2be64c](https://github.com/arcadia-eternity/arcadia-eternity/commit/e2be64c1761c64a196ae2d7b2e1f0869035be9dc))

## [3.1.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v3.0.3...arcadia-eternity-v3.1.0) (2026-03-17)

### ✨ Features

- migrate desktop runtime from tauri to electron ([a881749](https://github.com/arcadia-eternity/arcadia-eternity/commit/a8817494942583252c6cba275c909f55db7ddc5f))
- migrate pack workspace, rebuild editor, and refresh dependencies ([7ab35fa](https://github.com/arcadia-eternity/arcadia-eternity/commit/7ab35faa63b8067365804accfb4b586e274783d8))

### 🐛 Bug Fixes

- align desktop dev host between vite and electron ([9b92ede](https://github.com/arcadia-eternity/arcadia-eternity/commit/9b92ede7593215cc74bcdc51a788497be6205d73))
- restore electron desktop bridge and sync ruffle lockfile ([0dd5b88](https://github.com/arcadia-eternity/arcadia-eternity/commit/0dd5b88f70c4d81a93145983bd46f98bea5bbf21))
- **security:** resolve dependabot npm alerts ([f008564](https://github.com/arcadia-eternity/arcadia-eternity/commit/f008564d98eef5a3f66cee6469c8dec77153af48))
- **web-ui:** load ruffle from bundled runtime asset ([6d88c83](https://github.com/arcadia-eternity/arcadia-eternity/commit/6d88c8368e309ed225a696829e4173b74edaf4ba))
- **web-ui:** recover stuck private-room p2p reconnect ([313250f](https://github.com/arcadia-eternity/arcadia-eternity/commit/313250f61f935ed514a0fd6ac34489540f93fe9a))

## [3.0.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v3.0.2...arcadia-eternity-v3.0.3) (2026-03-15)

### 🐛 Bug Fixes

- **data-pack:** add static stat-stage mark definitions ([a20fe13](https://github.com/arcadia-eternity/arcadia-eternity/commit/a20fe13ea712e6709c5d64125e7b6420916325a7))

## [3.0.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v3.0.1...arcadia-eternity-v3.0.2) (2026-03-15)

### 🐛 Bug Fixes

- **server:** use schema package exports for runtime imports ([132b8c7](https://github.com/arcadia-eternity/arcadia-eternity/commit/132b8c798c9d5878d2b3d55615500122961cb01d))
- **web-ui:** include pack-loader in workspace dependency graph ([2be0170](https://github.com/arcadia-eternity/arcadia-eternity/commit/2be01700422b8524c46d9960d55c9f668130530d))

## [3.0.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v3.0.0...arcadia-eternity-v3.0.1) (2026-03-15)

### 🐛 Bug Fixes

- **ci:** unblock workspace build after tsgo migration ([c5a51a3](https://github.com/arcadia-eternity/arcadia-eternity/commit/c5a51a3a9044dae7895c41950eccb10aa6e39415))

## [3.0.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.25.3...arcadia-eternity-v3.0.0) (2026-03-15)

### ⚠ BREAKING CHANGES

- force next release to 3.0.0.

### ✨ Features

- handle fly cold start with readiness probe ([4c2e4bb](https://github.com/arcadia-eternity/arcadia-eternity/commit/4c2e4bba24381c2793c9a9dae0d1ddfa8cd40251))
- trigger release-please major ([022391a](https://github.com/arcadia-eternity/arcadia-eternity/commit/022391acf53dbb2c939aaa2deadbe440e066ac0b))

### 🐛 Bug Fixes

- **ci:** guard nullable ICE candidate in WebRTC transport ([0a2fbc7](https://github.com/arcadia-eternity/arcadia-eternity/commit/0a2fbc732b7a20438f33281a97690da882b99968))
- **ci:** remove legacy data/locales copy from Docker image ([971b21f](https://github.com/arcadia-eternity/arcadia-eternity/commit/971b21f240bf5ca8e697cc95ffb21eb2366f1f20))

### ♻️ Code Refactoring

- **v2:** strict DSL typing, registries, and injectable compiler ([#175](https://github.com/arcadia-eternity/arcadia-eternity/issues/175)) ([aebb15c](https://github.com/arcadia-eternity/arcadia-eternity/commit/aebb15c35444ae0e96672494b2e75f376b6884f2))

## [2.25.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.25.2...arcadia-eternity-v2.25.3) (2026-02-08)

### 🐛 Bug Fixes

- resolve Supabase type errors in database and server packages ([2dcb87e](https://github.com/arcadia-eternity/arcadia-eternity/commit/2dcb87e4e1d6fc919397fc6e95aa2dd7dcff6a91))

### 📚 Documentation

- update readme ([39403dd](https://github.com/arcadia-eternity/arcadia-eternity/commit/39403dd5eb37335fd04b208f5e4ea3864450fe6c))

## [2.25.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.25.1...arcadia-eternity-v2.25.2) (2025-09-18)

### 🐛 Bug Fixes

- remove climax limit ([496056a](https://github.com/arcadia-eternity/arcadia-eternity/commit/496056abd17644b156439de0c4d6eeb59703e2fc))

## [2.25.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.25.0...arcadia-eternity-v2.25.1) (2025-09-05)

### 🐛 Bug Fixes

- mark_bileiyanshen image ([fb04185](https://github.com/arcadia-eternity/arcadia-eternity/commit/fb041853ea9d9e702d906df1315865bd4923a617))

### ♻️ Code Refactoring

- TurnPhase ([01a600e](https://github.com/arcadia-eternity/arcadia-eternity/commit/01a600e12221f4e6ff9a1e3a71e8b5dc9a46e971))

## [2.25.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.24.3...arcadia-eternity-v2.25.0) (2025-09-05)

### ✨ Features

- **newpet:** 浣狸 ([6dbffbe](https://github.com/arcadia-eternity/arcadia-eternity/commit/6dbffbeaf35e246b06cf08f7b3b32b39646026fd))
- **newpet:** 砂吉塔 ([c346678](https://github.com/arcadia-eternity/arcadia-eternity/commit/c34667811c8ca02cc30f209f7aad8d8571541983))
- **newpet:** 葛蕾芬、萨伯尔 ([4e44771](https://github.com/arcadia-eternity/arcadia-eternity/commit/4e44771f1a9beaf0a7ccbd766ae74139a102acdc))

## [2.24.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.24.2...arcadia-eternity-v2.24.3) (2025-09-05)

### 🐛 Bug Fixes

- idle state ([55b5e00](https://github.com/arcadia-eternity/arcadia-eternity/commit/55b5e0049b9c445ca2020cca40b829592aac43b0))

## [2.24.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.24.1...arcadia-eternity-v2.24.2) (2025-09-05)

### 🐛 Bug Fixes

- dead ([ea38b55](https://github.com/arcadia-eternity/arcadia-eternity/commit/ea38b557e66a4de841ea741e18f3e7845d4a73c7))

## [2.24.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.24.0...arcadia-eternity-v2.24.1) (2025-09-05)

### 🐛 Bug Fixes

- damageMessage ([655735f](https://github.com/arcadia-eternity/arcadia-eternity/commit/655735faa7275e6ad72df6451b6130fa5f4ce47d))

## [2.24.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.23.5...arcadia-eternity-v2.24.0) (2025-09-05)

### ✨ Features

- **netpet:** 埃卡维特 ([af33fd8](https://github.com/arcadia-eternity/arcadia-eternity/commit/af33fd84c237e95a2f8823de4ecba1a3f11b7125))

### 🐛 Bug Fixes

- action after check ([690fc5e](https://github.com/arcadia-eternity/arcadia-eternity/commit/690fc5e9706996a3cb34cfa19610b4da89b91ae5))

### ♻️ Code Refactoring

- action selector ([896d21a](https://github.com/arcadia-eternity/arcadia-eternity/commit/896d21a06c552e52fddae8b5ec13e81ca1784040))

## [2.23.5](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.23.4...arcadia-eternity-v2.23.5) (2025-09-03)

### ⚡ Performance Improvements

- rename local battle to ai battle ([71a1e14](https://github.com/arcadia-eternity/arcadia-eternity/commit/71a1e147f32895e6f86815ea5a97b2eae4a69930))

## [2.23.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.23.3...arcadia-eternity-v2.23.4) (2025-09-02)

### 🐛 Bug Fixes

- cleanup battle ([1eef8dd](https://github.com/arcadia-eternity/arcadia-eternity/commit/1eef8ddb36658147d99f58d2cf3e12a59f8d8c09))

## [2.23.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.23.2...arcadia-eternity-v2.23.3) (2025-09-01)

### 🐛 Bug Fixes

- add connect tip ([5d4c522](https://github.com/arcadia-eternity/arcadia-eternity/commit/5d4c522038039cf82580cd5e2541a01aada208e6))

## [2.23.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.23.1...arcadia-eternity-v2.23.2) (2025-08-30)

### ♻️ Code Refactoring

- dex ([c2a920c](https://github.com/arcadia-eternity/arcadia-eternity/commit/c2a920c885ab64ba9fb2ca6e2658ca1235eca2cd))

## [2.23.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.23.0...arcadia-eternity-v2.23.1) (2025-08-29)

### 🐛 Bug Fixes

- **balance:** transferOnSwitch ([b383bd1](https://github.com/arcadia-eternity/arcadia-eternity/commit/b383bd1cc82ea1f37e2d1ee8d4855f067d5e8d3e))

## [2.23.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.22.17...arcadia-eternity-v2.23.0) (2025-08-29)

### ✨ Features

- **newpet:** 战伊特 ([f6a03fa](https://github.com/arcadia-eternity/arcadia-eternity/commit/f6a03fab323d63a447f4de1e1367be51396e0804))

### ⚡ Performance Improvements

- battlePage disconnected tips ([8252134](https://github.com/arcadia-eternity/arcadia-eternity/commit/8252134afbc78af2ca5fb7684ea383cafa479352))

## [2.22.17](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.22.16...arcadia-eternity-v2.22.17) (2025-08-27)

### 🐛 Bug Fixes

- use cached actions ([39809e3](https://github.com/arcadia-eternity/arcadia-eternity/commit/39809e33496bb9b7a0ccf3f3937b7e3ec68fb856))

## [2.22.16](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.22.15...arcadia-eternity-v2.22.16) (2025-08-27)

### 🐛 Bug Fixes

- error on sendplayerSelection ([3d4523a](https://github.com/arcadia-eternity/arcadia-eternity/commit/3d4523a59a95599a63dad3963bbaab588d47d4fa))

## [2.22.15](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.22.14...arcadia-eternity-v2.22.15) (2025-08-27)

### ⚡ Performance Improvements

- disconnected ([4e7f13d](https://github.com/arcadia-eternity/arcadia-eternity/commit/4e7f13d1dd90635f9680295d3b536ab7e92f97d4))

## [2.22.14](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.22.13...arcadia-eternity-v2.22.14) (2025-08-27)

### 🐛 Bug Fixes

- types ([7817ae0](https://github.com/arcadia-eternity/arcadia-eternity/commit/7817ae0a03ec0d0dee52aaf3b4beea89b773f467))

## [2.22.13](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.22.12...arcadia-eternity-v2.22.13) (2025-08-27)

### 🐛 Bug Fixes

- DisconnectedPlayer ([95be745](https://github.com/arcadia-eternity/arcadia-eternity/commit/95be74514c04d3e0ff4f7a43158a66a4fce67cf9))

## [2.22.12](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.22.11...arcadia-eternity-v2.22.12) (2025-08-27)

### 🐛 Bug Fixes

- timer ([1a9ae99](https://github.com/arcadia-eternity/arcadia-eternity/commit/1a9ae991a354fe3e1fe0e2dff0ec56ad9534d854))

## [2.22.11](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.22.10...arcadia-eternity-v2.22.11) (2025-08-27)

### 🐛 Bug Fixes

- reconnect ([d39c320](https://github.com/arcadia-eternity/arcadia-eternity/commit/d39c3202b0c8de10ab72b2881043f33914ba0e64))

## [2.22.10](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.22.9...arcadia-eternity-v2.22.10) (2025-08-27)

### 🐛 Bug Fixes

- add battleEvent logs ([ff6f0b1](https://github.com/arcadia-eternity/arcadia-eternity/commit/ff6f0b1022f560a7330fd2747b18b3af1777aaa3))

## [2.22.9](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.22.8...arcadia-eternity-v2.22.9) (2025-08-27)

### 🐛 Bug Fixes

- reconnected ([6956aa8](https://github.com/arcadia-eternity/arcadia-eternity/commit/6956aa8f0174e698a5199ba2b409de2c806c7859))

## [2.22.8](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.22.7...arcadia-eternity-v2.22.8) (2025-08-27)

### 🐛 Bug Fixes

- teamSelector ([c8fefb0](https://github.com/arcadia-eternity/arcadia-eternity/commit/c8fefb0e25fa143a3e840e940a5c2aa516472b89))

## [2.22.7](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.22.6...arcadia-eternity-v2.22.7) (2025-08-27)

### 🐛 Bug Fixes

- client state ([4493d9e](https://github.com/arcadia-eternity/arcadia-eternity/commit/4493d9e92dd6a38dafcbab614fda692768a65749))

## [2.22.6](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.22.5...arcadia-eternity-v2.22.6) (2025-08-26)

### 🐛 Bug Fixes

- stat stage phase ([68c9059](https://github.com/arcadia-eternity/arcadia-eternity/commit/68c905975fc3960d91130dd23f6753f7c5c0b977))

## [2.22.5](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.22.4...arcadia-eternity-v2.22.5) (2025-08-26)

### 🐛 Bug Fixes

- find stat mark ([4edd1e5](https://github.com/arcadia-eternity/arcadia-eternity/commit/4edd1e5754237155e110fba12a598cf6c6c7ca6a))

## [2.22.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.22.3...arcadia-eternity-v2.22.4) (2025-08-26)

### 🐛 Bug Fixes

- statType ([5581094](https://github.com/arcadia-eternity/arcadia-eternity/commit/5581094b3f57be0129c539a13d0d37f6dd2d4bda))

## [2.22.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.22.2...arcadia-eternity-v2.22.3) (2025-08-26)

### ♻️ Code Refactoring

- migrate method to phase system ([a3e673a](https://github.com/arcadia-eternity/arcadia-eternity/commit/a3e673a0963dee725a0294b709fb70395034f441))

## [2.22.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.22.1...arcadia-eternity-v2.22.2) (2025-08-24)

### 🐛 Bug Fixes

- add zhongji option ([b6a4f10](https://github.com/arcadia-eternity/arcadia-eternity/commit/b6a4f10378e0bf75ddf57c0b68710e99b3d70e57))

## [2.22.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.22.0...arcadia-eternity-v2.22.1) (2025-08-23)

### ⚡ Performance Improvements

- **teambuilder:** set starter ([5a08f9b](https://github.com/arcadia-eternity/arcadia-eternity/commit/5a08f9ba5d65d0eaefc019b8cdc47ac59002bc1a))

## [2.22.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.21.0...arcadia-eternity-v2.22.0) (2025-08-23)

### ✨ Features

- **newpet:** 飞伊特,沙伊特,虫伊特 ([ce92014](https://github.com/arcadia-eternity/arcadia-eternity/commit/ce920144ba5fc2e470182ed6cff708c819e8a50b))

## [2.21.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.20.4...arcadia-eternity-v2.21.0) (2025-08-23)

### ✨ Features

- add sampleBetween ([eac536a](https://github.com/arcadia-eternity/arcadia-eternity/commit/eac536af318bb8336834305918e48981a466be37))
- **newpet:** 爆炸头 ([9f3d55d](https://github.com/arcadia-eternity/arcadia-eternity/commit/9f3d55dce49cfd216e8619422272b40382de1438))
- **newpet:** 皮皮格 ([dacf1ae](https://github.com/arcadia-eternity/arcadia-eternity/commit/dacf1aec7856593b5747e74bd7916618b179bb37))
- **newpet:** 皮皮格 ([ba24b89](https://github.com/arcadia-eternity/arcadia-eternity/commit/ba24b893c3259ad9d4842e650f158e5945019158))

### 🐛 Bug Fixes

- stackable ([279d67c](https://github.com/arcadia-eternity/arcadia-eternity/commit/279d67cccfe0908476ed5c2e41adb8f4cde0136b))

## [2.20.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.20.3...arcadia-eternity-v2.20.4) (2025-08-22)

### 🐛 Bug Fixes

- connectionStateRecovery ([65c09fa](https://github.com/arcadia-eternity/arcadia-eternity/commit/65c09fa810fd9639c568d899f32420a27f04dab9))
- Revert "fix: connectionStateRecovery" ([924159a](https://github.com/arcadia-eternity/arcadia-eternity/commit/924159aeb87d830f9549dd43b0e394196f6e4bfc))
- session state ([acc90ca](https://github.com/arcadia-eternity/arcadia-eternity/commit/acc90ca90cbc2bf1205c9514dc2e34e1a26624d4))

### ⚡ Performance Improvements

- loading background ([850c2d7](https://github.com/arcadia-eternity/arcadia-eternity/commit/850c2d7037bbb1191fc92ee72235719c5a174830))

## [2.20.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.20.2...arcadia-eternity-v2.20.3) (2025-08-21)

### 🐛 Bug Fixes

- message ([6664a62](https://github.com/arcadia-eternity/arcadia-eternity/commit/6664a6255290f8e74c2ff8d032af05ad1282524a))

## [2.20.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.20.1...arcadia-eternity-v2.20.2) (2025-08-21)

### 🐛 Bug Fixes

- log panel name ([a0e6300](https://github.com/arcadia-eternity/arcadia-eternity/commit/a0e6300fc75252117d49c5ea89e261ba2e978d66))

## [2.20.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.20.0...arcadia-eternity-v2.20.1) (2025-08-21)

### ⚡ Performance Improvements

- remove map ([68ddd89](https://github.com/arcadia-eternity/arcadia-eternity/commit/68ddd8955f3a2e52e303f6bf0368361e8b71f9f7))
- update cache ([8b2e15a](https://github.com/arcadia-eternity/arcadia-eternity/commit/8b2e15a59b3b4c85da47526c5ac9dd0b97c0304a))

## [2.20.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.19.1...arcadia-eternity-v2.20.0) (2025-08-21)

### ✨ Features

- **newpet:** 多普利 ([97fd170](https://github.com/arcadia-eternity/arcadia-eternity/commit/97fd170b44c78f968a9906fb88e632fa00e7508f))

## [2.19.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.19.0...arcadia-eternity-v2.19.1) (2025-08-21)

### 🐛 Bug Fixes

- **teambuilder:** Allow vertical scroll on locked team list ([400ded4](https://github.com/arcadia-eternity/arcadia-eternity/commit/400ded45dc098062adf1c315571fdef1f5b938be))
- **teambuilder:** Relax ultimate skill requirement for low-level pets ([6388fd3](https://github.com/arcadia-eternity/arcadia-eternity/commit/6388fd32903a57f51bda87f37a0a8caa30d6bead))

## [2.19.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.18.4...arcadia-eternity-v2.19.0) (2025-08-21)

### ✨ Features

- **netpet:** 🧊🐢寒冰龟 ([90fba1b](https://github.com/arcadia-eternity/arcadia-eternity/commit/90fba1bade9c366becdd8e55de8c006c4006976d))

## [2.18.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.18.3...arcadia-eternity-v2.18.4) (2025-08-20)

### 🐛 Bug Fixes

- **balance:** clear stage before hit ([d2c026f](https://github.com/arcadia-eternity/arcadia-eternity/commit/d2c026f20b448411cf9c011ac60a7de127c4f0b5))

### ♻️ Code Refactoring

- teamBuilder type ([1bbe620](https://github.com/arcadia-eternity/arcadia-eternity/commit/1bbe6207f1aa86ba175108380783d37601887100))

## [2.18.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.18.2...arcadia-eternity-v2.18.3) (2025-08-19)

### 🐛 Bug Fixes

- handleCombatEventMessage ([bfbcc72](https://github.com/arcadia-eternity/arcadia-eternity/commit/bfbcc7229d6976c7cd5c9595112d9ab07d6ee148))

## [2.18.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.18.1...arcadia-eternity-v2.18.2) (2025-08-19)

### 🐛 Bug Fixes

- applyStateDelta timing ([9f3be07](https://github.com/arcadia-eternity/arcadia-eternity/commit/9f3be07b07701e39ad0f887abb44c3d4bb32c5c3))

## [2.18.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.18.0...arcadia-eternity-v2.18.1) (2025-08-19)

### 🐛 Bug Fixes

- isapplied ([8e74414](https://github.com/arcadia-eternity/arcadia-eternity/commit/8e744142b20c54a15a445a9e2b50b01d25e1d7ea))

## [2.18.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.17.2...arcadia-eternity-v2.18.0) (2025-08-19)

### ✨ Features

- **newpet:** 凯萨 ([0c6c3c2](https://github.com/arcadia-eternity/arcadia-eternity/commit/0c6c3c253fc3994ca54b653578bc114191c334a1))

### 🐛 Bug Fixes

- clear global tracking ([926ea84](https://github.com/arcadia-eternity/arcadia-eternity/commit/926ea84d3458c310a984701646d3d42f9abc736c))

## [2.17.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.17.1...arcadia-eternity-v2.17.2) (2025-08-14)

### ⚡ Performance Improvements

- check GlobalCircularDependencies ([dddea01](https://github.com/arcadia-eternity/arcadia-eternity/commit/dddea01f6248bf170d2c0656d95827d5bbf482f6))

## [2.17.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.17.0...arcadia-eternity-v2.17.1) (2025-08-14)

### 🐛 Bug Fixes

- Skill id ([c28a81e](https://github.com/arcadia-eternity/arcadia-eternity/commit/c28a81ec353dbd59cf7206fbc8806eab6e3b9899))

## [2.17.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.16.5...arcadia-eternity-v2.17.0) (2025-08-14)

### ✨ Features

- **newpet:** 雷伊 ([24eebb5](https://github.com/arcadia-eternity/arcadia-eternity/commit/24eebb543981d547ef115f8f458810499272bcd0))

## [2.16.5](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.16.4...arcadia-eternity-v2.16.5) (2025-08-11)

### ♻️ Code Refactoring

- **balance:** 羽突百八式 ([6e78025](https://github.com/arcadia-eternity/arcadia-eternity/commit/6e78025c1e296d62458ff9daa9c8a11c7ca2b7b0))

## [2.16.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.16.3...arcadia-eternity-v2.16.4) (2025-08-11)

### 🐛 Bug Fixes

- gameData type ([3d06b2c](https://github.com/arcadia-eternity/arcadia-eternity/commit/3d06b2cb82bf1e972ed7c0fb78cd423a8e0358ab))

## [2.16.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.16.2...arcadia-eternity-v2.16.3) (2025-08-11)

### 🐛 Bug Fixes

- type ([0d35621](https://github.com/arcadia-eternity/arcadia-eternity/commit/0d35621ce29ca462158c5043bcfde57c60a70d34))

## [2.16.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.16.1...arcadia-eternity-v2.16.2) (2025-08-11)

### 🐛 Bug Fixes

- gameDataLoaded ([b07f4b4](https://github.com/arcadia-eternity/arcadia-eternity/commit/b07f4b44d320988a407e13fa29ac06514d3bd3c4))

## [2.16.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.16.0...arcadia-eternity-v2.16.1) (2025-08-11)

### ⚡ Performance Improvements

- **web-ui:** init ([dae8e29](https://github.com/arcadia-eternity/arcadia-eternity/commit/dae8e290b0acc0ed0315056ee608d82365d393a6))

## [2.16.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.15.23...arcadia-eternity-v2.16.0) (2025-08-11)

### ✨ Features

- **newpet:** 耐普图隆 ([4afc68a](https://github.com/arcadia-eternity/arcadia-eternity/commit/4afc68a025169cd76a0b93fcc7f75af449b03ea4))

## [2.15.23](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.15.22...arcadia-eternity-v2.15.23) (2025-08-11)

### 🐛 Bug Fixes

- anying ([b8e631a](https://github.com/arcadia-eternity/arcadia-eternity/commit/b8e631a8092184534f65dc3ffb13331fa763f2e7))

## [2.15.22](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.15.21...arcadia-eternity-v2.15.22) (2025-08-09)

### 🐛 Bug Fixes

- reset client state ([77719a6](https://github.com/arcadia-eternity/arcadia-eternity/commit/77719a620a385c6f5fa4e144042c1e493b3615d6))

## [2.15.21](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.15.20...arcadia-eternity-v2.15.21) (2025-08-09)

### ♻️ Code Refactoring

- leaveSpectateBattle ([e4ef83f](https://github.com/arcadia-eternity/arcadia-eternity/commit/e4ef83fc13ba3de6bf58d6b297da1e3b426e5d84))

## [2.15.20](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.15.19...arcadia-eternity-v2.15.20) (2025-08-09)

### 🐛 Bug Fixes

- spectatorMode ui ([310e5b6](https://github.com/arcadia-eternity/arcadia-eternity/commit/310e5b6955162171f0f9ae5410a8fab80684215e))

## [2.15.19](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.15.18...arcadia-eternity-v2.15.19) (2025-08-09)

### 🐛 Bug Fixes

- unwatch init ([1196e8b](https://github.com/arcadia-eternity/arcadia-eternity/commit/1196e8b7aa92cfda3d18c5e76896f3115221503a))

## [2.15.18](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.15.17...arcadia-eternity-v2.15.18) (2025-08-09)

### 🐛 Bug Fixes

- privateRoom spectator ([ec7d378](https://github.com/arcadia-eternity/arcadia-eternity/commit/ec7d3787e9c9dbf54b7c1979fcfac10c800e7f84))

## [2.15.17](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.15.16...arcadia-eternity-v2.15.17) (2025-08-09)

### 🐛 Bug Fixes

- spectator prop ([781240e](https://github.com/arcadia-eternity/arcadia-eternity/commit/781240ec6ded3591df6db661c97e666460de4cdc))

## [2.15.16](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.15.15...arcadia-eternity-v2.15.16) (2025-08-09)

### 🐛 Bug Fixes

- remove preferredView ([568e2fa](https://github.com/arcadia-eternity/arcadia-eternity/commit/568e2fa8bd03f5b7ed0fad1418902138624aa704))

## [2.15.15](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.15.14...arcadia-eternity-v2.15.15) (2025-08-09)

### ♻️ Code Refactoring

- remove spectator view settings, default to global spectator mode ([6dce314](https://github.com/arcadia-eternity/arcadia-eternity/commit/6dce314b0a5a256ba573a69d23ee4b370525e75a))
- spectator mode ui ([b537cd5](https://github.com/arcadia-eternity/arcadia-eternity/commit/b537cd53de61d1b2d392ed91ab108718a046c919))

## [2.15.14](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.15.13...arcadia-eternity-v2.15.14) (2025-08-08)

### 🐛 Bug Fixes

- switch role button ([4b4cf9c](https://github.com/arcadia-eternity/arcadia-eternity/commit/4b4cf9c9c99b5403195c9c02cc16522fef1e42a2))

## [2.15.13](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.15.12...arcadia-eternity-v2.15.13) (2025-08-08)

### 🐛 Bug Fixes

- spectators delete ([cbbb91f](https://github.com/arcadia-eternity/arcadia-eternity/commit/cbbb91fa2bd02e4ade195587f2f5ec5897d85ea6))

## [2.15.12](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.15.11...arcadia-eternity-v2.15.12) (2025-08-08)

### 🐛 Bug Fixes

- remove perf ([ac7e33e](https://github.com/arcadia-eternity/arcadia-eternity/commit/ac7e33ee2b0d0caade3431b6f52109d8567c30b3))

## [2.15.11](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.15.10...arcadia-eternity-v2.15.11) (2025-08-08)

### ⚡ Performance Improvements

- spectators and battle listener ([871e673](https://github.com/arcadia-eternity/arcadia-eternity/commit/871e673a62656017085c6bc3b02ff5c5a097a3af))

## [2.15.10](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.15.9...arcadia-eternity-v2.15.10) (2025-08-08)

### 🐛 Bug Fixes

- init spectators ([d451391](https://github.com/arcadia-eternity/arcadia-eternity/commit/d4513915bdd30003a80477c0ad6de6b57ce0907e))

## [2.15.9](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.15.8...arcadia-eternity-v2.15.9) (2025-08-08)

### 🐛 Bug Fixes

- spectator broadcast ([ca0d3dd](https://github.com/arcadia-eternity/arcadia-eternity/commit/ca0d3dd3842c3f39d1ee14d9d01c7362fc8e72e6))

## [2.15.8](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.15.7...arcadia-eternity-v2.15.8) (2025-08-07)

### 🐛 Bug Fixes

- session room mapping ([82027b2](https://github.com/arcadia-eternity/arcadia-eternity/commit/82027b257d4ff9325a076842ba582948a0bc3736))

## [2.15.7](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.15.6...arcadia-eternity-v2.15.7) (2025-08-07)

### 🐛 Bug Fixes

- get player room ([49ab44c](https://github.com/arcadia-eternity/arcadia-eternity/commit/49ab44c72a75a2d2bd213643fa197e59cd8e6a30))

## [2.15.6](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.15.5...arcadia-eternity-v2.15.6) (2025-08-07)

### 🐛 Bug Fixes

- spectator ready ([3242a37](https://github.com/arcadia-eternity/arcadia-eternity/commit/3242a3744c518bd330271bd12f46aba1e7270379))

## [2.15.5](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.15.4...arcadia-eternity-v2.15.5) (2025-08-07)

### 🐛 Bug Fixes

- import REDIS_KEYS ([9f2cd26](https://github.com/arcadia-eternity/arcadia-eternity/commit/9f2cd26a114426d24b49ed3fae006ffff2e3983d))

## [2.15.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.15.3...arcadia-eternity-v2.15.4) (2025-08-07)

### 🐛 Bug Fixes

- session room mapping ([1a24b24](https://github.com/arcadia-eternity/arcadia-eternity/commit/1a24b24dcbbc396dde5751dec910f39663df47cb))

## [2.15.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.15.2...arcadia-eternity-v2.15.3) (2025-08-07)

### 🐛 Bug Fixes

- add isSpectator ([6b087a3](https://github.com/arcadia-eternity/arcadia-eternity/commit/6b087a35750aa80b1bb3bfc6b11ac6293801dde7))

## [2.15.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.15.1...arcadia-eternity-v2.15.2) (2025-08-07)

### 🐛 Bug Fixes

- spectator disconnect ([90d180a](https://github.com/arcadia-eternity/arcadia-eternity/commit/90d180a6a1479873443cbff2b0b3701664f26e11))

### ♻️ Code Refactoring

- spectator bordcast ([21d8bb1](https://github.com/arcadia-eternity/arcadia-eternity/commit/21d8bb16edb01ef58822d7e5117cd509bc3f3655))

## [2.15.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.15.0...arcadia-eternity-v2.15.1) (2025-08-07)

### 🐛 Bug Fixes

- wait player ready ([3dc8ca0](https://github.com/arcadia-eternity/arcadia-eternity/commit/3dc8ca01c9014bfcc6c4d37d9addbbefb8da48df))

## [2.15.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.14.1...arcadia-eternity-v2.15.0) (2025-08-07)

### ✨ Features

- spectators ([6cbe4c0](https://github.com/arcadia-eternity/arcadia-eternity/commit/6cbe4c042e9a9d026a1bc62408cdd407814c4415))

## [2.14.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.14.0...arcadia-eternity-v2.14.1) (2025-08-04)

### 🐛 Bug Fixes

- download page ([5509b1e](https://github.com/arcadia-eternity/arcadia-eternity/commit/5509b1ed19b17e6a5dac4830e5829a8d91cd9579))

## [2.14.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.13.8...arcadia-eternity-v2.14.0) (2025-08-04)

### ✨ Features

- room url ([0e9675d](https://github.com/arcadia-eternity/arcadia-eternity/commit/0e9675dbd6440b3e6f5effe14498eae95516c6c1))

## [2.13.8](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.13.7...arcadia-eternity-v2.13.8) (2025-08-04)

### 🐛 Bug Fixes

- add max buffer size ([af2c74c](https://github.com/arcadia-eternity/arcadia-eternity/commit/af2c74ca306229c68cbacaf860f2b55ba8517150))

## [2.13.7](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.13.6...arcadia-eternity-v2.13.7) (2025-08-04)

### ♻️ Code Refactoring

- remove check icon ([fdb7b5e](https://github.com/arcadia-eternity/arcadia-eternity/commit/fdb7b5e3874b2948ef93bc0711eed7809422a729))

## [2.13.6](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.13.5...arcadia-eternity-v2.13.6) (2025-08-04)

### ♻️ Code Refactoring

- update description ([618233c](https://github.com/arcadia-eternity/arcadia-eternity/commit/618233c59bf09986f58f434d2f4893d2d6cecebe))

## [2.13.5](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.13.4...arcadia-eternity-v2.13.5) (2025-08-04)

### ♻️ Code Refactoring

- add move and delete button to pet setting card ([7156b9d](https://github.com/arcadia-eternity/arcadia-eternity/commit/7156b9d79e8c3e420a07d1ebcb668eb6264cd6c3))
- add teambuilder help info ([8bb9d55](https://github.com/arcadia-eternity/arcadia-eternity/commit/8bb9d553e6bb27328c553247f7e3424d61fad4cb))

## [2.13.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.13.3...arcadia-eternity-v2.13.4) (2025-08-03)

### ♻️ Code Refactoring

- add source to addMark Context ([14cc3f1](https://github.com/arcadia-eternity/arcadia-eternity/commit/14cc3f16f407b75b1e28d3fedc957b2a51ee5f9b))

## [2.13.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.13.2...arcadia-eternity-v2.13.3) (2025-07-30)

### 🐛 Bug Fixes

- accidentally code ([092fa37](https://github.com/arcadia-eternity/arcadia-eternity/commit/092fa379a0999799436a15485aaaba687025f476))

## [2.13.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.13.1...arcadia-eternity-v2.13.2) (2025-07-30)

### 🐛 Bug Fixes

- import ([0c20b80](https://github.com/arcadia-eternity/arcadia-eternity/commit/0c20b80ca910a70ce17753c1c3ea83a5ebd65fab))

## [2.13.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.13.0...arcadia-eternity-v2.13.1) (2025-07-30)

### 🐛 Bug Fixes

- temporary remove self ai ([6402ce5](https://github.com/arcadia-eternity/arcadia-eternity/commit/6402ce5d88ce50e7e650b52c5da718d32c7e1983))

## [2.13.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.12.4...arcadia-eternity-v2.13.0) (2025-07-30)

### ✨ Features

- Add AI control option for Player 1 in local battle ([4aa79c8](https://github.com/arcadia-eternity/arcadia-eternity/commit/4aa79c844feb6fbd2574319fa4ca342a76c3293b))
- Add kick player feature to private rooms ([6232396](https://github.com/arcadia-eternity/arcadia-eternity/commit/62323964812c08473d588cdb46552fe0f1f32126))
- Add private room config update API and event ([260721c](https://github.com/arcadia-eternity/arcadia-eternity/commit/260721c6dd5427254cc8784b4f1cf73289e2cb6d))
- Add private room host transfer feature ([de3b4e7](https://github.com/arcadia-eternity/arcadia-eternity/commit/de3b4e7fa0c6b884d36b24612c153796ef18cdb9))
- Refactor player and spectator layout in PrivateRoomPage ([52f31a2](https://github.com/arcadia-eternity/arcadia-eternity/commit/52f31a235b092ce22a80960bcff86216af412991))
- room ([dbf6436](https://github.com/arcadia-eternity/arcadia-eternity/commit/dbf64368db15dcbe404eea4e7a6fbf3253844ac5))
- Show 'Return to Room' button if already in a room ([c1e1dbc](https://github.com/arcadia-eternity/arcadia-eternity/commit/c1e1dbcd748a3b309637b3f0bfb7d94b22bf3fc6))

### 🐛 Bug Fixes

- matchmaking button disabled logic ([ba1ad65](https://github.com/arcadia-eternity/arcadia-eternity/commit/ba1ad659b94b16dbfd7971824dc1dde4e6ec74ff))
- Refactor private room team and ruleset management ([fc28f60](https://github.com/arcadia-eternity/arcadia-eternity/commit/fc28f608450a1b5321b58d73c8fc69b8154fba89))
- Refactor spectator logic in private rooms ([9665353](https://github.com/arcadia-eternity/arcadia-eternity/commit/9665353c720ea3385057808f0840d49a371d697f))
- Remove private room reset functionality ([e50bcb8](https://github.com/arcadia-eternity/arcadia-eternity/commit/e50bcb88a430dc37bb9fcdf101e77f0584e18fbe))
- Remove spectator options from room creation ([7ac2e8d](https://github.com/arcadia-eternity/arcadia-eternity/commit/7ac2e8d6ae326ff9dc90c0a2673e99abc78f2459))
- Skip ELO updates for private room battles ([62d6ca3](https://github.com/arcadia-eternity/arcadia-eternity/commit/62d6ca3ef14020da8b87d27f8e5f57b136ba94bb))

### ⚡ Performance Improvements

- setup room event once ([825234f](https://github.com/arcadia-eternity/arcadia-eternity/commit/825234f52504425fea7adcff16d16b32328ba610))

### ♻️ Code Refactoring

- Add connection status tracking for private room players ([b4b0c72](https://github.com/arcadia-eternity/arcadia-eternity/commit/b4b0c720e897803bc53729633d131c4b354391ed))
- Refactor room join and spectator logic in UI ([6af0192](https://github.com/arcadia-eternity/arcadia-eternity/commit/6af01928738744a3126dbe3d3cecdaaf5fa3f0cd))
- Refactor team selection with TeamSelector component ([dcaa1b6](https://github.com/arcadia-eternity/arcadia-eternity/commit/dcaa1b6d3e7804cbabe28a7045988c446b506dfb))
- Simplify battle result UI in PrivateRoomPage ([e9f637c](https://github.com/arcadia-eternity/arcadia-eternity/commit/e9f637ce14a9ef7073640b761cc3813849489de2))

## [2.12.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.12.3...arcadia-eternity-v2.12.4) (2025-07-27)

### 🐛 Bug Fixes

- Restore last matchmaking config in lobby and store ([240fc49](https://github.com/arcadia-eternity/arcadia-eternity/commit/240fc494b4680ffdcdf9ea857eba9228d135e416))

## [2.12.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.12.2...arcadia-eternity-v2.12.3) (2025-07-26)

### ⚡ Performance Improvements

- Integrate Ruffle for Flash support in web UI ([bc3bd9d](https://github.com/arcadia-eternity/arcadia-eternity/commit/bc3bd9db2d7d2a5332edab97a24fface1e5b828f))

## [2.12.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.12.1...arcadia-eternity-v2.12.2) (2025-07-26)

### 🐛 Bug Fixes

- Refactor player name sync and update validation message ([625a9ac](https://github.com/arcadia-eternity/arcadia-eternity/commit/625a9acbaa35d7eddffef68ae0a6ccc593a85956))

## [2.12.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.12.0...arcadia-eternity-v2.12.1) (2025-07-26)

### ♻️ Code Refactoring

- Refactor rule set logic and add RuleSetTooltip component ([27f28a2](https://github.com/arcadia-eternity/arcadia-eternity/commit/27f28a2c8034ec6e7a1a85c2b97b4d99a8b4d6fc))

## [2.12.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.11.0...arcadia-eternity-v2.12.0) (2025-07-26)

### ✨ Features

- Add type-safe gRPC interfaces and proto codegen ([1edbecc](https://github.com/arcadia-eternity/arcadia-eternity/commit/1edbecc5610f6ba7a53dd8c3ad288b7a0d26f144))
- team selection ([ec805c7](https://github.com/arcadia-eternity/arcadia-eternity/commit/ec805c7dfecb8ebd4af9148b2151c9a511ef22b7))

### 🐛 Bug Fixes

- Hide action buttons in VIEW_ONLY mode ([7389927](https://github.com/arcadia-eternity/arcadia-eternity/commit/7389927ae0582c8b3fa792d7293aadd36e5fb1ab))
- Refactor battle service types and remove unused env files ([02001de](https://github.com/arcadia-eternity/arcadia-eternity/commit/02001deb7b4790a7bb72ddf6c0bbc461f32e8fd9))
- Update pet selection logic in TeamSelectionPanel ([c29f6d6](https://github.com/arcadia-eternity/arcadia-eternity/commit/c29f6d6fee49d169db992b642ad9b7659ad2c686))

### ♻️ Code Refactoring

- Add surrender option to all battle phases ([53fd204](https://github.com/arcadia-eternity/arcadia-eternity/commit/53fd204349535df07dd471a5d447d0d2fb274c19))
- Add team selection rule integration and config support ([e8d46e8](https://github.com/arcadia-eternity/arcadia-eternity/commit/e8d46e8e6ae992cf089854dbacd3d122864bc12d))
- Refactor AI team selection logic for multiple modes ([2ba92d5](https://github.com/arcadia-eternity/arcadia-eternity/commit/2ba92d5854fdaac4c4d727cef23dc6833d55a480))
- Refactor team selection to use TeamInfo structure ([0288ea3](https://github.com/arcadia-eternity/arcadia-eternity/commit/0288ea306f28be8ad3ab64bccd2a2e4b3e065e52))
- Refactor team selection UI and improve localization ([3f77b81](https://github.com/arcadia-eternity/arcadia-eternity/commit/3f77b8146becab385b0a38b61e1c2d1572c01bd7))

## [2.11.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.10.3...arcadia-eternity-v2.11.0) (2025-07-24)

### ✨ Features

- Add ELO rating support to lobby and battle flow ([916af53](https://github.com/arcadia-eternity/arcadia-eternity/commit/916af532d561c48a4b970b1501e61e492804cbab))
- Implement ELO leaderboard with ruleset support ([86e4729](https://github.com/arcadia-eternity/arcadia-eternity/commit/86e472991d3922eed36e9a47baa51c1af57c76d1))
- Integrate ELO rating and matching system ([41d8633](https://github.com/arcadia-eternity/arcadia-eternity/commit/41d86331ac1dc1f5b86d83f30804b0a550ff3afd))

### ♻️ Code Refactoring

- Improve server state broadcasting and add indicator component ([188f10f](https://github.com/arcadia-eternity/arcadia-eternity/commit/188f10f92360e31ace7f780f3b44c3a9ea1c30ce))
- unify cluster battle room creation logic ([fa6bd7c](https://github.com/arcadia-eternity/arcadia-eternity/commit/fa6bd7c8280d770fc7fdf8d60ba3d7a6009a4159))

## [2.10.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.10.2...arcadia-eternity-v2.10.3) (2025-07-23)

### ♻️ Code Refactoring

- Refactor battle and matchmaking logic into services ([ba0751d](https://github.com/arcadia-eternity/arcadia-eternity/commit/ba0751d906f0868235b5074d4343173e5c1b5a68))
- Refactor battle service to use DI with Inversify ([79af962](https://github.com/arcadia-eternity/arcadia-eternity/commit/79af962736d80ccec5072b7d376859cf8337c518))

## [2.10.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.10.1...arcadia-eternity-v2.10.2) (2025-07-23)

### 🐛 Bug Fixes

- Add petIsActive condition to effect ability ([01d4588](https://github.com/arcadia-eternity/arcadia-eternity/commit/01d4588f244403b39498fab4b4b33af2ea00d3de))

## [2.10.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.10.0...arcadia-eternity-v2.10.1) (2025-07-23)

### ♻️ Code Refactoring

- Refactor team header for responsive layout ([83d66ef](https://github.com/arcadia-eternity/arcadia-eternity/commit/83d66efd492e07b03c8144370bca6fe447871640))

## [2.10.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.9.0...arcadia-eternity-v2.10.0) (2025-07-23)

### ✨ Features

- Add gender restriction rule and integrate with team builder ([ad0c1dd](https://github.com/arcadia-eternity/arcadia-eternity/commit/ad0c1dd8637ed5e2650fe35f05b85c0dc6d5cd85))

### 🐛 Bug Fixes

- Update gender ratios for two species entries ([caef297](https://github.com/arcadia-eternity/arcadia-eternity/commit/caef29730efc5a1d828646e8e810c2874ce792f0))

## [2.9.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.8.0...arcadia-eternity-v2.9.0) (2025-07-23)

### ✨ Features

- **netpet:** 卡特琳娜 ([ef6bb4c](https://github.com/arcadia-eternity/arcadia-eternity/commit/ef6bb4c17029ece9dad392f5d6ff49eca4af0396))

### ⚡ Performance Improvements

- Add timeout fallback for pet entry animation ([c35c581](https://github.com/arcadia-eternity/arcadia-eternity/commit/c35c5810a88070d4eec1d7f93269019ec50772ef))

### ♻️ Code Refactoring

- Refactor initialPetEntryAnimation for cleaner logic ([b9b1e4c](https://github.com/arcadia-eternity/arcadia-eternity/commit/b9b1e4cddd95f9b0ec9369391ca2ef724e9aea9c))

## [2.8.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.7.1...arcadia-eternity-v2.8.0) (2025-07-22)

### ✨ Features

- **netpet:** 艾丽希斯 ([ac94c2e](https://github.com/arcadia-eternity/arcadia-eternity/commit/ac94c2e3af0c38e59b8d127b16d1512ae9f882db))

### 🐛 Bug Fixes

- **balance:** Add effect to reduce Light Climax skill rage cost by 5 ([c5585f0](https://github.com/arcadia-eternity/arcadia-eternity/commit/c5585f01315d3582b668c21f929a6ca21252be60))

## [2.7.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.7.0...arcadia-eternity-v2.7.1) (2025-07-21)

### 🐛 Bug Fixes

- Use instance random generator in shuffle method ([29faf33](https://github.com/arcadia-eternity/arcadia-eternity/commit/29faf332026dcb746186445eff33365c5efcde1f))

## [2.7.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.6.0...arcadia-eternity-v2.7.0) (2025-07-20)

### ✨ Features

- **newpet:** 乌达 ([2e49750](https://github.com/arcadia-eternity/arcadia-eternity/commit/2e49750fbb582d22e34a6157cd134450d51eb1d9))
- **newpet:** 达克拉尔 ([1ec1b4e](https://github.com/arcadia-eternity/arcadia-eternity/commit/1ec1b4e98517e6cb7235987497df36b1aace3724))

## [2.6.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.5.0...arcadia-eternity-v2.6.0) (2025-07-20)

### ✨ Features

- **newpet:** 牛顿 ([1bb35fb](https://github.com/arcadia-eternity/arcadia-eternity/commit/1bb35fbd56a1caf07cc62ddde8865ea591f571ba))

### 🐛 Bug Fixes

- shiguangzhongcai element ([d58e773](https://github.com/arcadia-eternity/arcadia-eternity/commit/d58e7734fdf7d0a67b0a588ba34fe631cf5a9ea0))

## [2.5.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.4.0...arcadia-eternity-v2.5.0) (2025-07-18)

### ✨ Features

- **newpet:** 泰姆尔 ([d405d1d](https://github.com/arcadia-eternity/arcadia-eternity/commit/d405d1d82b0af678e18db9bb3765e8392c9d7a87))

### 🐛 Bug Fixes

- **battle:** resolve stat level mark stacking and cleanup issues ([00e147f](https://github.com/arcadia-eternity/arcadia-eternity/commit/00e147f91abf0c7dd0296871608598cbf4b2bdd1))

## [2.4.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.3.0...arcadia-eternity-v2.4.0) (2025-07-16)

### ✨ Features

- **netpet:** 萨兰古尔 ([26a3d26](https://github.com/arcadia-eternity/arcadia-eternity/commit/26a3d26f6c6667b7a2cc064ae09847270bea413c))

## [2.3.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.2.0...arcadia-eternity-v2.3.0) (2025-07-15)

### ✨ Features

- **teamBuilder:** add sort lock to prevent mobile drag conflicts ([f22335f](https://github.com/arcadia-eternity/arcadia-eternity/commit/f22335fdbcf761ed6f71194d7662f32870fe2642))

### 🐛 Bug Fixes

- TimestampedBattleMessage ([9d9dda9](https://github.com/arcadia-eternity/arcadia-eternity/commit/9d9dda96ae0ae6f2a852545b4a41d644f916a47d))

### ♻️ Code Refactoring

- replayMode ([5f7c41f](https://github.com/arcadia-eternity/arcadia-eternity/commit/5f7c41f58da66a6fbea7f07765774f9a47b34b62))

## [2.2.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.1.0...arcadia-eternity-v2.2.0) (2025-07-14)

### ✨ Features

- add skill-mark relationship display system ([096de84](https://github.com/arcadia-eternity/arcadia-eternity/commit/096de84c389518cf94ba3888b161bda99eaf9cfe))

### ⚡ Performance Improvements

- Add SWF file download via Rust backend in Tauri ([3dbff2f](https://github.com/arcadia-eternity/arcadia-eternity/commit/3dbff2f7d0b8dbf0b0009b07146663a383ff41bc))
- Adjust tooltip position to prevent viewport overflow ([129d5b1](https://github.com/arcadia-eternity/arcadia-eternity/commit/129d5b1dbf8731916ff6dcfc69b7586292b81600))

## [2.1.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.0.4...arcadia-eternity-v2.1.0) (2025-07-14)

### ✨ Features

- Add smart load balancing and monitoring features ([42bb412](https://github.com/arcadia-eternity/arcadia-eternity/commit/42bb412f347b21893c05bd5d37ab509304effac8))

### 🐛 Bug Fixes

- Refactor nature translations to use i18n ([867dd1d](https://github.com/arcadia-eternity/arcadia-eternity/commit/867dd1dbc88b9bc7976b4b3540858be42e7a0915))

### ♻️ Code Refactoring

- Refactor server structure and update imports ([a29e621](https://github.com/arcadia-eternity/arcadia-eternity/commit/a29e62105eb2c80a37a4c8291076c9b00a6ea35f))

## [2.0.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.0.3...arcadia-eternity-v2.0.4) (2025-07-14)

### 🐛 Bug Fixes

- Increase API timeout and update message type ([2397e07](https://github.com/arcadia-eternity/arcadia-eternity/commit/2397e07f0424810abf2599a86ded8911314c796c))

## [2.0.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.0.2...arcadia-eternity-v2.0.3) (2025-07-12)

### 🐛 Bug Fixes

- Enhance team validation feedback in lobby page ([7c35b86](https://github.com/arcadia-eternity/arcadia-eternity/commit/7c35b86b12486848662f9e3a97013323da5e5654))

### ⚡ Performance Improvements

- Add team ruleset selection and validation UI ([ccee338](https://github.com/arcadia-eternity/arcadia-eternity/commit/ccee3389e24036f455959e5668fd4ab86df9eadc))

## [2.0.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.0.1...arcadia-eternity-v2.0.2) (2025-07-12)

### 🐛 Bug Fixes

- Handle missing pet storage data with defaults ([a80b3ec](https://github.com/arcadia-eternity/arcadia-eternity/commit/a80b3ec997aaefc7da968f7e4b2e2be404d72475))

## [2.0.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v2.0.0...arcadia-eternity-v2.0.1) (2025-07-12)

### 🐛 Bug Fixes

- Migrate team gameMode to ruleSetId and update creation ([59682f6](https://github.com/arcadia-eternity/arcadia-eternity/commit/59682f630beb883605c6a69cd5fafd63d480d006))

## [2.0.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.10.4...arcadia-eternity-v2.0.0) (2025-07-12)

### ✨ Features

- **newpet:** 呆目齿轮鹰 ([6c6a81d](https://github.com/arcadia-eternity/arcadia-eternity/commit/6c6a81d8908a825a2d41c665d6e605a469b81fa4))
- rule ([2a69279](https://github.com/arcadia-eternity/arcadia-eternity/commit/2a6927957ce52945afc3d72d361c05796b7a82ec))
- rule ([2a69279](https://github.com/arcadia-eternity/arcadia-eternity/commit/2a6927957ce52945afc3d72d361c05796b7a82ec))

### 🔧 Miscellaneous Chores

- release 2.0.0 ([df26f7e](https://github.com/arcadia-eternity/arcadia-eternity/commit/df26f7e0c8952cd4addb3857f1ebdbb7dbbd59e0))

## [1.10.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.10.3...arcadia-eternity-v1.10.4) (2025-07-10)

### 🐛 Bug Fixes

- Add data validation and clear-all functionality to pet storage ([ed64943](https://github.com/arcadia-eternity/arcadia-eternity/commit/ed64943a86037b0cea9a8d587dfc84f19fc8f0d0))

## [1.10.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.10.2...arcadia-eternity-v1.10.3) (2025-07-10)

### 🐛 Bug Fixes

- **skill:** 流星盾,大气流 ([669d79a](https://github.com/arcadia-eternity/arcadia-eternity/commit/669d79abb5c8be825356170615486635d51c55d1))

## [1.10.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.10.1...arcadia-eternity-v1.10.2) (2025-07-10)

### 🐛 Bug Fixes

- migrate zod to v4 ([f91d84b](https://github.com/arcadia-eternity/arcadia-eternity/commit/f91d84ba236091c0045291a5e36f08ed0cc7f7c8))

## [1.10.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.10.0...arcadia-eternity-v1.10.1) (2025-07-10)

### 🐛 Bug Fixes

- Add self-use condition to healing skill ([d4be68e](https://github.com/arcadia-eternity/arcadia-eternity/commit/d4be68e1f326b4cdf28c04f08f97e1823f021c54))

### ♻️ Code Refactoring

- Refactor mark condition checks to simplified types ([9fe81ba](https://github.com/arcadia-eternity/arcadia-eternity/commit/9fe81ba1d34f91b9e00dc35c31adee5315b63b02))
- Refactor mark condition checks to use selfHasMark ([f04df1f](https://github.com/arcadia-eternity/arcadia-eternity/commit/f04df1f78392a8a1eedf9419ee186044df43502f))

## [1.10.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.9.2...arcadia-eternity-v1.10.0) (2025-07-09)

### ✨ Features

- **effect:** Add avg operator to SelectorChain for average calculation ([b5b09a6](https://github.com/arcadia-eternity/arcadia-eternity/commit/b5b09a691d7d47ac2af1526d56d2264fb417a0ea))

### 🐛 Bug Fixes

- Refine conditions for mark effects to require opponent skills ([f2701ea](https://github.com/arcadia-eternity/arcadia-eternity/commit/f2701eabbd79cedfff747debfbd2e1bdfd72ce52))

### ⚡ Performance Improvements

- Update battle view scaling and transform style ([da5fc69](https://github.com/arcadia-eternity/arcadia-eternity/commit/da5fc69ba0074a7e2a8d367f9c686429755ebd42))

## [1.9.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.9.1...arcadia-eternity-v1.9.2) (2025-07-09)

### 🐛 Bug Fixes

- Update Dockerfile ownership to joseph user ([033b40e](https://github.com/arcadia-eternity/arcadia-eternity/commit/033b40e83c56d75dd10f1baacc83567bffee267b))

## [1.9.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.9.0...arcadia-eternity-v1.9.1) (2025-07-09)

### 🐛 Bug Fixes

- Change non-root user from arcadia to joseph in Dockerfile ([15d230d](https://github.com/arcadia-eternity/arcadia-eternity/commit/15d230d717b6e474fe96a6efa1842ddd8b40ebbe))

## [1.9.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.8.4...arcadia-eternity-v1.9.0) (2025-07-09)

### ✨ Features

- **netpet:** 阿财 ([b60a203](https://github.com/arcadia-eternity/arcadia-eternity/commit/b60a203f1d30f69758a6d64d61ee54344fef454c))

### 🐛 Bug Fixes

- Refine mark removal logic in AddMarkPhase ([ab01e2b](https://github.com/arcadia-eternity/arcadia-eternity/commit/ab01e2becd404923721b441034a3e20150002301))

## [1.8.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.8.3...arcadia-eternity-v1.8.4) (2025-07-08)

### ⚡ Performance Improvements

- Add combo damage tracking and effects to battle animations ([49250b4](https://github.com/arcadia-eternity/arcadia-eternity/commit/49250b432654524f771a7a26eca1284a20f62078))

## [1.8.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.8.2...arcadia-eternity-v1.8.3) (2025-07-08)

### 🐛 Bug Fixes

- Await updateComplete before fetching pet states ([e3a4a06](https://github.com/arcadia-eternity/arcadia-eternity/commit/e3a4a06501e6dbd87098766d2b44dca880e2d03a))

## [1.8.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.8.1...arcadia-eternity-v1.8.2) (2025-07-08)

### 🐛 Bug Fixes

- Add context tracking for skill and switch operations ([cf73675](https://github.com/arcadia-eternity/arcadia-eternity/commit/cf73675c7065b650d2c2d54b0228e0fdac91f782))
- Quote REDIS_KEY_PREFIX value in docker-compose.yml ([dbd8f65](https://github.com/arcadia-eternity/arcadia-eternity/commit/dbd8f65d7cb219e976f40801b78adc62ccc0a9fe))

## [1.8.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.8.0...arcadia-eternity-v1.8.1) (2025-07-07)

### 🐛 Bug Fixes

- Remove deprecated Pet.damage method and update usage ([2a3ef99](https://github.com/arcadia-eternity/arcadia-eternity/commit/2a3ef99a3486ede5416d7ca571a09ee0b9b8feb6))

## [1.8.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.7.5...arcadia-eternity-v1.8.0) (2025-07-07)

### ✨ Features

- Add set strategy for stat stage buff operator ([1b387d3](https://github.com/arcadia-eternity/arcadia-eternity/commit/1b387d34980fb85f5330d675f57bd7dcd6982ce8))
- **netpet:** 三眼石蝎 ([5d6fb3a](https://github.com/arcadia-eternity/arcadia-eternity/commit/5d6fb3a122de8cf2aa60bc9014162d3931d4bb90))
- **netpet:** 伊露辛 ([fdb32d9](https://github.com/arcadia-eternity/arcadia-eternity/commit/fdb32d98e821f63a524871a388985fd7a4d47645))

## [1.7.5](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.7.4...arcadia-eternity-v1.7.5) (2025-07-05)

### 🐛 Bug Fixes

- Add opponent mark check to Yinbo skill conditions ([f245224](https://github.com/arcadia-eternity/arcadia-eternity/commit/f2452243e4e04dbc499f7c9fc6f458ddcaf39e66))

## [1.7.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.7.3...arcadia-eternity-v1.7.4) (2025-07-03)

### 🐛 Bug Fixes

- Reorder addMark and consumeStacks actions in effect_mark.yaml ([e72f782](https://github.com/arcadia-eternity/arcadia-eternity/commit/e72f78269959c7c80b098e6fa02c5938e29afcb1))
- Reorder consumeStacks and dealDamage actions ([04e42a1](https://github.com/arcadia-eternity/arcadia-eternity/commit/04e42a13312d15c53e13e1fc3ff5b17eef365edc))

## [1.7.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.7.2...arcadia-eternity-v1.7.3) (2025-07-03)

### 🐛 Bug Fixes

- Add timestamp to battle log messages ([721585e](https://github.com/arcadia-eternity/arcadia-eternity/commit/721585ef1645cc8828dd2b3ca9e5beecddb88a06))
- overridehp ([cd9aa29](https://github.com/arcadia-eternity/arcadia-eternity/commit/cd9aa29a6b557064b84129987ff30954b8016d32))

## [1.7.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.7.1...arcadia-eternity-v1.7.2) (2025-07-02)

### ⚡ Performance Improvements

- Refactor AttributeSystem phase change and cleanup logic ([d1bd985](https://github.com/arcadia-eternity/arcadia-eternity/commit/d1bd985eef1edc211e197353eeb98485b3541dc8))

## [1.7.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.7.0...arcadia-eternity-v1.7.1) (2025-07-02)

### ⚡ Performance Improvements

- Enhance AttributeSystem cleanup and memory leak detection ([da57fd9](https://github.com/arcadia-eternity/arcadia-eternity/commit/da57fd9e3819927738650d7cee91d9136f1be99f))

## [1.7.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.6.0...arcadia-eternity-v1.7.0) (2025-07-02)

### ✨ Features

- **netpet:** 巴图 ([781c582](https://github.com/arcadia-eternity/arcadia-eternity/commit/781c582fd17dc61093290e9b502d5d30fe90b0b2))

### 🐛 Bug Fixes

- Add SkillUseEnd to TriggerContextMap ([2e24a93](https://github.com/arcadia-eternity/arcadia-eternity/commit/2e24a938e8dcad125ae1fa9a5f34df3040390d12))

## [1.6.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.5.4...arcadia-eternity-v1.6.0) (2025-07-01)

### ✨ Features

- Add delayed and reactive AI decision timing support ([295c3a2](https://github.com/arcadia-eternity/arcadia-eternity/commit/295c3a26a2b8bf9b7c9284f7abb8279872750edc))

### ⚡ Performance Improvements

- setSelection and cancle Selection ([d5f49ff](https://github.com/arcadia-eternity/arcadia-eternity/commit/d5f49ff772660ede145d96d15eca93fd98cf41d7))

## [1.5.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.5.3...arcadia-eternity-v1.5.4) (2025-06-29)

### 🐛 Bug Fixes

- Deprecate direct state methods in favor of phases ([0775684](https://github.com/arcadia-eternity/arcadia-eternity/commit/07756841c748b2f485a89b309d34381723ce86e2))

## [1.5.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.5.2...arcadia-eternity-v1.5.3) (2025-06-29)

### ⚡ Performance Improvements

- Handle pet selection during faint switch phase ([4a0a647](https://github.com/arcadia-eternity/arcadia-eternity/commit/4a0a647d38b0948afdddee95f1a5105f316b1848))
- Redesign battle log panel toggle UI ([5e9ba2a](https://github.com/arcadia-eternity/arcadia-eternity/commit/5e9ba2a64233d23eaa39ea1927b43a4397710258))

## [1.5.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.5.1...arcadia-eternity-v1.5.2) (2025-06-29)

### 🐛 Bug Fixes

- Refactor pet sprite preloading with petResourceCache ([61dc57b](https://github.com/arcadia-eternity/arcadia-eternity/commit/61dc57b2a0a4468eac57c9426a554dd6c89874b9))

## [1.5.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.5.0...arcadia-eternity-v1.5.1) (2025-06-29)

### 🐛 Bug Fixes

- Update import path for resourceLoadingManager ([20913ba](https://github.com/arcadia-eternity/arcadia-eternity/commit/20913ba1b9e218d75869d1f5a734be3362ad31fd))

## [1.5.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.4.3...arcadia-eternity-v1.5.0) (2025-06-29)

### ✨ Features

- Add async resource loading manager and status API ([c086289](https://github.com/arcadia-eternity/arcadia-eternity/commit/c086289812885e7a4903b181e2b8989e201452b8))
- Add draggable order tip to team builder page ([e621f07](https://github.com/arcadia-eternity/arcadia-eternity/commit/e621f07a9ca3e958709e80337fc5579ede5db126))

## [1.4.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.4.2...arcadia-eternity-v1.4.3) (2025-06-29)

### 🐛 Bug Fixes

- set dragDropEnabled to fix SortableJS ([14f8178](https://github.com/arcadia-eternity/arcadia-eternity/commit/14f8178cb66c774e76f350b66e18c8445ea3972a))

## [1.4.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.4.1...arcadia-eternity-v1.4.2) (2025-06-29)

### 🐛 Bug Fixes

- Improve event handler cleanup and prevent duplicate listeners ([1572b85](https://github.com/arcadia-eternity/arcadia-eternity/commit/1572b856f509290f68e54f9f988e530331c24fc9))

## [1.4.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.4.0...arcadia-eternity-v1.4.1) (2025-06-29)

### 🐛 Bug Fixes

- Add reconnectTest event to ServerToClientEvents ([a04c65a](https://github.com/arcadia-eternity/arcadia-eternity/commit/a04c65a84a15697e8d245fa72506421bf9b33e43))

## [1.4.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.3.1...arcadia-eternity-v1.4.0) (2025-06-29)

### ✨ Features

- Add auto-update check for Tauri desktop app ([4442f78](https://github.com/arcadia-eternity/arcadia-eternity/commit/4442f7880f75257c0d3be7fc3abe06bc55bf2669))
- Add ConnectionStatus component and improve connection handling ([33bb1c8](https://github.com/arcadia-eternity/arcadia-eternity/commit/33bb1c89043a1cc08769b1c79670a4a88b232596))
- reconnect ([6a07b2c](https://github.com/arcadia-eternity/arcadia-eternity/commit/6a07b2c47cf75aaafcc7347eb0fe32ee7ab73b1e))

### ⚡ Performance Improvements

- reconnect ([5384c78](https://github.com/arcadia-eternity/arcadia-eternity/commit/5384c785f1670a245c4ad2887905fc46b09cef3b))

## [1.3.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.3.0...arcadia-eternity-v1.3.1) (2025-06-28)

### 🐛 Bug Fixes

- Show download page only in web builds ([0454d97](https://github.com/arcadia-eternity/arcadia-eternity/commit/0454d97552c7dfc91466c7cbd0bfa464cf1e5bc2))

### 📚 Documentation

- Update download descriptions for Windows MSI and macOS ([0665fe1](https://github.com/arcadia-eternity/arcadia-eternity/commit/0665fe1f313a76da3ee41caaa503f7a996bf55d6))

## [1.3.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.2.8...arcadia-eternity-v1.3.0) (2025-06-28)

### ✨ Features

- download page ([dcfd9cf](https://github.com/arcadia-eternity/arcadia-eternity/commit/dcfd9cf99ab9c8496ba219892cbec9ea5cd363f4))

### 🐛 Bug Fixes

- Remove app updater link from lobby page ([167ad00](https://github.com/arcadia-eternity/arcadia-eternity/commit/167ad00f0845d53f419f2eae84ed109b355ed843))

## [1.2.8](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.2.7...arcadia-eternity-v1.2.8) (2025-06-28)

### ♻️ Code Refactoring

- Remove Tauri updater feature and related components ([95d4709](https://github.com/arcadia-eternity/arcadia-eternity/commit/95d4709aaa5a9d2a264ecae164cc5ddbba1ebf80))

## [1.2.7](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.2.6...arcadia-eternity-v1.2.7) (2025-06-28)

### 🐛 Bug Fixes

- Enhance version info ([c8b71cb](https://github.com/arcadia-eternity/arcadia-eternity/commit/c8b71cb371e5a8ae073669a2b6923d334a4a4c28))

## [1.2.6](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.2.5...arcadia-eternity-v1.2.6) (2025-06-28)

### 🐛 Bug Fixes

- Improve updater dialog and add robust restart handling ([5261219](https://github.com/arcadia-eternity/arcadia-eternity/commit/5261219060497dabce9df9f1d472c5de065f7670))
- Resolve version conflict in tauri.conf.json ([72c0cf4](https://github.com/arcadia-eternity/arcadia-eternity/commit/72c0cf402031bdb4e1015eda49dc160dae75d56f))

## [1.2.5](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity-v1.2.4...arcadia-eternity-v1.2.5) (2025-06-28)

### 🐛 Bug Fixes

- cl ([4d33294](https://github.com/arcadia-eternity/arcadia-eternity/commit/4d3329476c030fcb36354de69820d1381233bf03))

## [1.2.4](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity/v1.2.3...arcadia-eternity-v1.2.4) (2025-06-28)

### 🐛 Bug Fixes

- create a empty commit ([96e8e04](https://github.com/arcadia-eternity/arcadia-eternity/commit/96e8e04f31f61525aec4085742c4fc34e3ff9b7c))

## [1.2.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity/v1.2.2...arcadia-eternity/v1.2.3) (2025-06-28)

### 🐛 Bug Fixes

- create a empty commit ([4bab2cc](https://github.com/arcadia-eternity/arcadia-eternity/commit/4bab2ccdb0f7861284c9141bbb82aae605012768))

## [1.2.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity/v1.2.1...arcadia-eternity/v1.2.2) (2025-06-28)

### 📚 Documentation

- Update alert messages for improved readability ([d032406](https://github.com/arcadia-eternity/arcadia-eternity/commit/d03240619bf28ec03d67c9e535604e8842e1ce63))

## [1.2.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity/v1.2.0...arcadia-eternity/v1.2.1) (2025-06-27)

### 🐛 Bug Fixes

- correct Fly.io deployment workflow for workflow_run trigger ([59b5d72](https://github.com/arcadia-eternity/arcadia-eternity/commit/59b5d722f8d88f53f5462bcb84278f611beee88c))
- make Deploy Development Environment depend on Docker build ([90a21e5](https://github.com/arcadia-eternity/arcadia-eternity/commit/90a21e59592a3bb6fa2dcfb60221163019251b68))

## [1.2.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity/v1.1.3...arcadia-eternity/v1.2.0) (2025-06-27)

### ✨ Features

- use repository_dispatch to trigger production workflows ([c75f13d](https://github.com/arcadia-eternity/arcadia-eternity/commit/c75f13d9498359be59d743b23a2a99f517ae800a))

## [1.1.3](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity/v1.1.2...arcadia-eternity/v1.1.3) (2025-06-27)

### 🐛 Bug Fixes

- remove manual workflow triggers, rely on release event ([88e6d24](https://github.com/arcadia-eternity/arcadia-eternity/commit/88e6d2495fa30c568c14481ae0a756708be7d7bd))

## [1.1.2](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity/v1.1.1...arcadia-eternity/v1.1.2) (2025-06-27)

### 🐛 Bug Fixes

- use release event instead of production branch push ([1504ecd](https://github.com/arcadia-eternity/arcadia-eternity/commit/1504ecd642e0cac0f86eed66d1f4bc519713c20e))

## [1.1.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity/v1.1.0...arcadia-eternity/v1.1.1) (2025-06-27)

### 🐛 Bug Fixes

- Add Transform message types to icon and name maps ([8401b94](https://github.com/arcadia-eternity/arcadia-eternity/commit/8401b94a237469ab758f43a9400aa72a135dd451))

## [1.1.0](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity/v1.0.1...arcadia-eternity/v1.1.0) (2025-06-27)

### ✨ Features

- integrate Tauri releases with release-please ([99e9e34](https://github.com/arcadia-eternity/arcadia-eternity/commit/99e9e34d53bdbb39674433946b5937322cdca81a))
- trigger production deployments on production branch push ([a3e64fe](https://github.com/arcadia-eternity/arcadia-eternity/commit/a3e64febec909c13a7fe3b7f550a3ac38f42efa4))

### 🐛 Bug Fixes

- add explicit bash shell for cross-platform compatibility ([7c28019](https://github.com/arcadia-eternity/arcadia-eternity/commit/7c280194ad79f31f3790124c91d5ac0c894ce3f9))
- get version from package.json when triggered by production branch push ([4c28024](https://github.com/arcadia-eternity/arcadia-eternity/commit/4c28024533f9176c5dba1142388059fd92b70188))

### ♻️ Code Refactoring

- improve production deployment workflow ([ae31f02](https://github.com/arcadia-eternity/arcadia-eternity/commit/ae31f02de470c5d659730b90d54a430bcbfeba59))

## [1.0.1](https://github.com/arcadia-eternity/arcadia-eternity/compare/arcadia-eternity/v1.0.0...arcadia-eternity/v1.0.1) (2025-06-27)

### 🐛 Bug Fixes

- remove complex condition from docker metadata tags ([37ff8a4](https://github.com/arcadia-eternity/arcadia-eternity/commit/37ff8a41bc6383f289523e1ebada012880e7be16))

## 1.0.0 (2025-06-27)

### ✨ Features

- account ([bd09a4e](https://github.com/arcadia-eternity/arcadia-eternity/commit/bd09a4e935d9183dc1e3be942d5688f97a373a3b))
- add donothing highlight ([ae959ab](https://github.com/arcadia-eternity/arcadia-eternity/commit/ae959abaa759e92cda94f6caf1317b5d4b1f17d2))
- add donothing particles ([161d182](https://github.com/arcadia-eternity/arcadia-eternity/commit/161d1828227ab68424d0403a47d094c4723ec98e))
- add end message ([683a712](https://github.com/arcadia-eternity/arcadia-eternity/commit/683a7123b8f65aec028f22d74c21f4eb690cbc21))
- add mulithit message ([d49efd7](https://github.com/arcadia-eternity/arcadia-eternity/commit/d49efd760279b68f3f91d02e9b93a7d582cceacf))
- add new pet ([18cc894](https://github.com/arcadia-eternity/arcadia-eternity/commit/18cc894a7a1801fd44de0c030b64f6cb2924b1a8))
- add pet sprite event ([dccf9fc](https://github.com/arcadia-eternity/arcadia-eternity/commit/dccf9fce3fb85d2f6b6ff744f74702bd0fdf46dc))
- add team management tips ([f125965](https://github.com/arcadia-eternity/arcadia-eternity/commit/f125965049b1c2c524ccc2db4518eb195be9ece4))
- add team selection in local battle ([b6193e0](https://github.com/arcadia-eternity/arcadia-eternity/commit/b6193e0cbb836136144a32c7b5767d3f061422e4))
- add useskill animate ([c52d4ff](https://github.com/arcadia-eternity/arcadia-eternity/commit/c52d4ff22990a70674e025b073fba0689481d922))
- audio and setting ([0943108](https://github.com/arcadia-eternity/arcadia-eternity/commit/094310818e8d956071a312f44d0009f197bddb6d))
- auto clean battle record ([80c1d06](https://github.com/arcadia-eternity/arcadia-eternity/commit/80c1d069dd1eb98b271a6c2f7d85aac35d903b91))
- auto select emblem ([333138c](https://github.com/arcadia-eternity/arcadia-eternity/commit/333138c2f6289445c0472e0a74aa26844c586a12))
- auto update ([1d0e829](https://github.com/arcadia-eternity/arcadia-eternity/commit/1d0e829947048e9e8ee5a2dc643642d57bbe906b))
- batch message ([528b4d5](https://github.com/arcadia-eternity/arcadia-eternity/commit/528b4d5b79a246676b54de1def28f24d0e3e7a47))
- battleMobile beta ([4b9b4e6](https://github.com/arcadia-eternity/arcadia-eternity/commit/4b9b4e6830a971629ebb90d212350ea2311940bb))
- battleStore use interface ([0e2736d](https://github.com/arcadia-eternity/arcadia-eternity/commit/0e2736d69bb3d51be445732976ac346d481282fd))
- climax effect ([ee552aa](https://github.com/arcadia-eternity/arcadia-eternity/commit/ee552aa7841111426800701ae88dd9b935bdd6bb))
- config modifier and phase modifier ([eb72399](https://github.com/arcadia-eternity/arcadia-eternity/commit/eb723995cc8346e8e827285795b0ea53207da44b))
- connectState ([8c9bda6](https://github.com/arcadia-eternity/arcadia-eternity/commit/8c9bda63655b197e3f40ef7ef66bc89b3b10671d))
- continuous useskill times ([a4b51e3](https://github.com/arcadia-eternity/arcadia-eternity/commit/a4b51e3ffb9d8a4f00dfa751d6241b1b043ea3be))
- developer mode refresh availableSelection ([e8a36af](https://github.com/arcadia-eternity/arcadia-eternity/commit/e8a36af2a9426da14ab68cf3434cc7de12f31958))
- developer panel ([f903fb7](https://github.com/arcadia-eternity/arcadia-eternity/commit/f903fb72ba780f1d39b718b3f810607124620248))
- dex ([45cc3fd](https://github.com/arcadia-eternity/arcadia-eternity/commit/45cc3fd34dc50792de505c648aa1b7f5d1a5a7e3))
- diffpatch with state ([f367f54](https://github.com/arcadia-eternity/arcadia-eternity/commit/f367f54d07701fa544a0a7d23792f63e7ac0059a))
- effect queue with parent context ([7d2031f](https://github.com/arcadia-eternity/arcadia-eternity/commit/7d2031f559d99d20d3fec45f88bbfdcecb202459))
- **effectDSL:** selector value ([5d4c985](https://github.com/arcadia-eternity/arcadia-eternity/commit/5d4c985f42f4001ad498f1cdcd2cf97c33da1f53))
- element tips ([a49708e](https://github.com/arcadia-eternity/arcadia-eternity/commit/a49708e7853306f6654742ce847e7c80cb95e7f7))
- heal message display ([96a9668](https://github.com/arcadia-eternity/arcadia-eternity/commit/96a9668d81dd0324af56394e8b58f971be71e8ee))
- implement dual-branch version management system ([df1a2e5](https://github.com/arcadia-eternity/arcadia-eternity/commit/df1a2e51a91c296aadbf14bb96de88107b4a263b))
- loading ([9d0d218](https://github.com/arcadia-eternity/arcadia-eternity/commit/9d0d2189a3aef2d0374bd028118d1ebabffd358b))
- local battle on web ([dfab5b5](https://github.com/arcadia-eternity/arcadia-eternity/commit/dfab5b5d34c69168db5fd7ec398a79d97d88d8a2))
- local battle test ([1ddd0cd](https://github.com/arcadia-eternity/arcadia-eternity/commit/1ddd0cd7ea706221ea2f660b0306facc4ad1e6c7))
- local battlereport ([1e165c1](https://github.com/arcadia-eternity/arcadia-eternity/commit/1e165c1dedc2878e9b031b533334c4d5953e2177))
- log hidding ([c8841e1](https://github.com/arcadia-eternity/arcadia-eternity/commit/c8841e19f2e10fb6265e4d5791cc07365940732f))
- mark and emblem image ([50ae21f](https://github.com/arcadia-eternity/arcadia-eternity/commit/50ae21ffa4e458bca3dc460f9f02b96d6c286416))
- matched tip ([84132e9](https://github.com/arcadia-eternity/arcadia-eternity/commit/84132e9ae6b0cb5a0ca9fe8fa220a5e036eb627b))
- mobile adaptation except battle ([62b9e86](https://github.com/arcadia-eternity/arcadia-eternity/commit/62b9e86713f0fcfc04d61378f25f3bab43b12ac0))
- more log text ([5c506f8](https://github.com/arcadia-eternity/arcadia-eternity/commit/5c506f8247a851160c3dfda320645d057175422f))
- more message in pet button ([a504f20](https://github.com/arcadia-eternity/arcadia-eternity/commit/a504f201e8f91ff4cdfcdbbbe1caf0093f13fc01))
- move to storage with pet ([212227d](https://github.com/arcadia-eternity/arcadia-eternity/commit/212227d310947ca004916a3be0f4a99928f2e0d5))
- new pet(布鲁托) ([12ad89b](https://github.com/arcadia-eternity/arcadia-eternity/commit/12ad89baa0a5ede062fcbea6551e0aaa74e9ade1))
- new pet(笑笑葵) ([38f6450](https://github.com/arcadia-eternity/arcadia-eternity/commit/38f64504b496f08c7150de1281545737668aaf11))
- onlinePlayers ([40cf3b9](https://github.com/arcadia-eternity/arcadia-eternity/commit/40cf3b90a4461b2bd8f0d5d92c5f5501ce8bb047))
- pet animation!!! ([22c3496](https://github.com/arcadia-eternity/arcadia-eternity/commit/22c34965127590e6f10271788c52628efe7370b6))
- preload sprite ([79664e1](https://github.com/arcadia-eternity/arcadia-eternity/commit/79664e19a8c5a62441f2b211ada01b08174ee886))
- preload sprite ([b084719](https://github.com/arcadia-eternity/arcadia-eternity/commit/b084719d40c7065eaee2e9293710b75ffa3ed00c))
- present animate ([ef4cce3](https://github.com/arcadia-eternity/arcadia-eternity/commit/ef4cce3f73761c52be319773894c9a773ba83440))
- report ([7302046](https://github.com/arcadia-eternity/arcadia-eternity/commit/7302046fefbdf3eb907179f9fa3461fc8230b48c))
- scale in small window ([d733d2f](https://github.com/arcadia-eternity/arcadia-eternity/commit/d733d2f411dda8121849bc3ec259f1b1373205d8))
- setAccuracy ([fb79619](https://github.com/arcadia-eternity/arcadia-eternity/commit/fb79619d38a0e0b85be065dad0bf5b5a2b136f9a))
- setting persistence ([1c24e52](https://github.com/arcadia-eternity/arcadia-eternity/commit/1c24e5244d67b1f296ef300752ff194f61f9ff6d))
- share record ([720168f](https://github.com/arcadia-eternity/arcadia-eternity/commit/720168f3ac97f63292736f1b321922601bbbdfc1))
- skill animate ([ded7949](https://github.com/arcadia-eternity/arcadia-eternity/commit/ded794953086f5b570b432c85c014b68108cd6d1))
- skill effectiveness color ([4f51396](https://github.com/arcadia-eternity/arcadia-eternity/commit/4f51396f04aaba177f9c9f3aded7f34f5ab65e75))
- skill modifier ([3b3c917](https://github.com/arcadia-eternity/arcadia-eternity/commit/3b3c917812f0f5af3e1a3c4637296006aa237208))
- skill selection ([e02d481](https://github.com/arcadia-eternity/arcadia-eternity/commit/e02d481dab9b94aa4e368ff7b551ad166411dc3a))
- skillMessage with baseSkillId ([5782a99](https://github.com/arcadia-eternity/arcadia-eternity/commit/5782a9969efd2f9564025fa5eba92e01c19344bc))
- start Music after loading ([a31c22c](https://github.com/arcadia-eternity/arcadia-eternity/commit/a31c22ce27aa2afdba44d5571c164375666e9c34))
- stats tip with status ([235f7fa](https://github.com/arcadia-eternity/arcadia-eternity/commit/235f7faa3c8e1b933261cb52a06a6a3e7624ecce))
- **storage:** storage import&export ([f9cf887](https://github.com/arcadia-eternity/arcadia-eternity/commit/f9cf887241a9d8befccda6f9f6a37e3065519df4))
- surrender after confirm ([#9](https://github.com/arcadia-eternity/arcadia-eternity/issues/9)) ([3653f4b](https://github.com/arcadia-eternity/arcadia-eternity/commit/3653f4b3b984306d86b76925ad3e333d8e016399))
- switch pet animate ([b01a840](https://github.com/arcadia-eternity/arcadia-eternity/commit/b01a840eab16e2098f25c2bdf218a463558b85aa))
- tag value ([9f4cdea](https://github.com/arcadia-eternity/arcadia-eternity/commit/9f4cdea3efbd8ad53340d3c7a79ce89e63b6ecec))
- team pet message ([6112965](https://github.com/arcadia-eternity/arcadia-eternity/commit/6112965d735f941e5fbd1133d3c09815147bbd4f))
- teambuilder add description ([d743cd3](https://github.com/arcadia-eternity/arcadia-eternity/commit/d743cd3129604768905c0dca523794293f11b865))
- teambuilder add power and element ([694ef94](https://github.com/arcadia-eternity/arcadia-eternity/commit/694ef948b3db27ce59c149157c574f557825c981))
- timer ([f28e7c7](https://github.com/arcadia-eternity/arcadia-eternity/commit/f28e7c7cf34cd0f9486a5a86d6615901686e4d42))
- trainingPanel ([54bff58](https://github.com/arcadia-eternity/arcadia-eternity/commit/54bff58212fe7551a85254589c84c5cf3c841c04))
- updater ([eac4d0b](https://github.com/arcadia-eternity/arcadia-eternity/commit/eac4d0b34a240225b556f244d749eef10ab48df8))
- waiting tips ([3f7dd0c](https://github.com/arcadia-eternity/arcadia-eternity/commit/3f7dd0cc888ed062a178656036b8be7fcc1914ba))
- win animate ([e2e8cb3](https://github.com/arcadia-eternity/arcadia-eternity/commit/e2e8cb31bb710d003d1030bd14ba19e8241e862e))

### 🐛 Bug Fixes

- @test-battle/local-adapter for webui ([0118918](https://github.com/arcadia-eternity/arcadia-eternity/commit/0118918ae2717fb1136673900b0fc6d2f2ffe518))
- action ([3309539](https://github.com/arcadia-eternity/arcadia-eternity/commit/3309539e96ecfd511dded6702f733450fdc62c4c))
- add CritRate ([ad04604](https://github.com/arcadia-eternity/arcadia-eternity/commit/ad046046b08d7031bf5c2cddb747bd3530056b58))
- add issues:write permission and re-enable labeling ([07afda1](https://github.com/arcadia-eternity/arcadia-eternity/commit/07afda1ebb50bc9bbd45905af46615922ae5fa3d))
- add loop wait ([05d344a](https://github.com/arcadia-eternity/arcadia-eternity/commit/05d344a8ba317ccff280af4c13b20f042944cab0))
- add mark (恶心) ([cf84229](https://github.com/arcadia-eternity/arcadia-eternity/commit/cf842291508b1c9b31773c0c6b02879785a570ff))
- animation zindex ([fa7c26f](https://github.com/arcadia-eternity/arcadia-eternity/commit/fa7c26f73c6ed187c5c7d956b02513b065809d14))
- api and preload sprite ([7530a71](https://github.com/arcadia-eternity/arcadia-eternity/commit/7530a71eae42847b3e8fc4659c16ad359b4f4582))
- apply removeMark effect before destory ([370f412](https://github.com/arcadia-eternity/arcadia-eternity/commit/370f4120cab54ca063c9a2a8fed01d2eaaa6a5fc))
- auth ([034608e](https://github.com/arcadia-eternity/arcadia-eternity/commit/034608e6561ff7bed5ab3917b1ac7ed8ec5fba9d))
- background load ([76485f9](https://github.com/arcadia-eternity/arcadia-eternity/commit/76485f90e2d6c1d0728cd70b6844c08f7232dd9b))
- battle client init ([96dc82b](https://github.com/arcadia-eternity/arcadia-eternity/commit/96dc82b68602f204d75b3832a688bd8dd0533438))
- battle store map ([d99df08](https://github.com/arcadia-eternity/arcadia-eternity/commit/d99df08931c867c09e442bd1401dfcf768ca8d01))
- battlepage background ([1a3b562](https://github.com/arcadia-eternity/arcadia-eternity/commit/1a3b562b82f9531e5a86da0e43a764b8ca2954bd))
- battlepage overflow ([3634132](https://github.com/arcadia-eternity/arcadia-eternity/commit/3634132d5d026bf2c2ab6ebaa05164f400ab162a))
- bin file ([922bc1e](https://github.com/arcadia-eternity/arcadia-eternity/commit/922bc1eec9b6a9183655ebe135c7bddf6aa97a2b))
- build ([f2ea5f5](https://github.com/arcadia-eternity/arcadia-eternity/commit/f2ea5f55a33294ba2c310b69510e1a86e636c731))
- change animate state after ready ([87a9610](https://github.com/arcadia-eternity/arcadia-eternity/commit/87a9610d72ccf9167e2e41d13cc60550ade3311e))
- check ([b052642](https://github.com/arcadia-eternity/arcadia-eternity/commit/b05264226986e216bcc4fcea2ba83f4a4f92e954))
- check ([00783f7](https://github.com/arcadia-eternity/arcadia-eternity/commit/00783f75ee464654495831faa97fdfe3f0d3175d))
- clearStatStage ([f885ecb](https://github.com/arcadia-eternity/arcadia-eternity/commit/f885ecbe3c6099a908019600fdc942459b24215b))
- cli ([09f088d](https://github.com/arcadia-eternity/arcadia-eternity/commit/09f088d0d93fe77b8a08c2b7edc84932d83f2b6b))
- cli tsconfig ([a997aae](https://github.com/arcadia-eternity/arcadia-eternity/commit/a997aae06cd8dc505c05ec36a202ad9192479528))
- cli-vaildator tsconfig ([c53df2d](https://github.com/arcadia-eternity/arcadia-eternity/commit/c53df2d18f0cd771c8fe8ed55132bcfa77f4c61f))
- cli-validator config ([f0a8e83](https://github.com/arcadia-eternity/arcadia-eternity/commit/f0a8e83874fe648e537d32f02ba17ea2a2852261))
- client ([c5b7d70](https://github.com/arcadia-eternity/arcadia-eternity/commit/c5b7d709bc82d4e4513d7efec77a7726991418d5))
- combination animate ([64c4ba3](https://github.com/arcadia-eternity/arcadia-eternity/commit/64c4ba3e597d10bcf6a1369e12ced9047facf9f3))
- condition ([8df83a0](https://github.com/arcadia-eternity/arcadia-eternity/commit/8df83a0d255bbc0432cdfcf41cdc8f93413cfb7f))
- copyteam ([c169a73](https://github.com/arcadia-eternity/arcadia-eternity/commit/c169a73647c52661249bb218d8eaa00d8d5095b2))
- crit rate ([9f70a8f](https://github.com/arcadia-eternity/arcadia-eternity/commit/9f70a8f37250098e08058cd3696a5a261e30aed0))
- customElement compilerOptions ([1e3bf2b](https://github.com/arcadia-eternity/arcadia-eternity/commit/1e3bf2bfc5136e6e8ff84cdbea98d07cefa80d13))
- database build ([12b1442](https://github.com/arcadia-eternity/arcadia-eternity/commit/12b1442228cf26161d5a395c30e4b852476defcf))
- database build ([8e928e1](https://github.com/arcadia-eternity/arcadia-eternity/commit/8e928e10d77693163083f999bd7acf19615198e6))
- database package build ([ed546cb](https://github.com/arcadia-eternity/arcadia-eternity/commit/ed546cbfd54ac4a80bb4013895f10d3bf94ebb8d))
- database package build ([7d547be](https://github.com/arcadia-eternity/arcadia-eternity/commit/7d547bed7f306011b900343c2c2a4b6560082572))
- delete team ([70e1edb](https://github.com/arcadia-eternity/arcadia-eternity/commit/70e1edb424f637601ae446daca984da46663577f))
- dependencies ([2af1e4e](https://github.com/arcadia-eternity/arcadia-eternity/commit/2af1e4eca0fac43c257e7831ef663db5c94a39db))
- disable labeling in release-please to avoid permission issues ([7d05318](https://github.com/arcadia-eternity/arcadia-eternity/commit/7d053181709cb5e3a01cf8e18860238f651d534d))
- do-nothing button ([a22e054](https://github.com/arcadia-eternity/arcadia-eternity/commit/a22e0544fccf920e54a894eaac2387eb5fa84f6f))
- dockerfile ([6cf5d14](https://github.com/arcadia-eternity/arcadia-eternity/commit/6cf5d14d464f7c6e82529d106dc9ced231610fae))
- dump dockerfile node version to 23 ([91f4ff5](https://github.com/arcadia-eternity/arcadia-eternity/commit/91f4ff5e864b82a76df21c34ed0e8f32ec643019))
- effect name ([601268a](https://github.com/arcadia-eternity/arcadia-eternity/commit/601268ab3c249e4e5c4be4ead3bdfd537d84cb1c))
- effecttrigger timing ([b0b48b0](https://github.com/arcadia-eternity/arcadia-eternity/commit/b0b48b06f969261d7eab6bfea650befed7b40a8a))
- element ([be905b0](https://github.com/arcadia-eternity/arcadia-eternity/commit/be905b029f5a041196ddacabcf226571e762f144))
- emblem increase weight ([2e720fb](https://github.com/arcadia-eternity/arcadia-eternity/commit/2e720fb60cccf81c0cf62d66e4db07286379f1a4))
- env ([2fc1c96](https://github.com/arcadia-eternity/arcadia-eternity/commit/2fc1c963ecd9484e3ac054e257e6c522e9ba618f))
- evade ([005cff7](https://github.com/arcadia-eternity/arcadia-eternity/commit/005cff76fff30da88a36a4d0d30759774e8934c1))
- evade target ([6a08aee](https://github.com/arcadia-eternity/arcadia-eternity/commit/6a08aee0dc2374320a16c357a231c2aba8522b1c))
- executePhase ([975daae](https://github.com/arcadia-eternity/arcadia-eternity/commit/975daaec40b80610423858ac2e3aa0e8a20d9772))
- Fix mark image condition in Mark.vue ([f022c82](https://github.com/arcadia-eternity/arcadia-eternity/commit/f022c8255399a3d3b3159d73ba3c5c45472f7fc3))
- Fix stat field name in effect_skill.yaml ([5bd69b3](https://github.com/arcadia-eternity/arcadia-eternity/commit/5bd69b31238af2be802e80c53cafd57c6b89a400))
- force switch ([500e86b](https://github.com/arcadia-eternity/arcadia-eternity/commit/500e86bbd2cb02717065c3cc9a11990914369b72))
- generate new id for copy pet ([29e6230](https://github.com/arcadia-eternity/arcadia-eternity/commit/29e6230fffb0af25b340f682e56ca1106d09f3ff))
- grpc server ([22af3f3](https://github.com/arcadia-eternity/arcadia-eternity/commit/22af3f3c266c133d827ba2eef35af989b05ee430))
- haipa locales ([ca16c89](https://github.com/arcadia-eternity/arcadia-eternity/commit/ca16c893bf696f221c9acb2492a6b0a9b4e18d4c))
- height and width with default pet ([817b2ee](https://github.com/arcadia-eternity/arcadia-eternity/commit/817b2eee4552ede65d2737459e7f635d2c3ea45a))
- hide type effectiveness for status skills ([9249309](https://github.com/arcadia-eternity/arcadia-eternity/commit/92493096e1dac6aad657c1a2a8f9340e327e3fbb))
- hide type effectiveness for status skills ([52b34a9](https://github.com/arcadia-eternity/arcadia-eternity/commit/52b34a9436be68841dc164c2f4edf976f599a143))
- hit rage ([6ea2286](https://github.com/arcadia-eternity/arcadia-eternity/commit/6ea228622351df8fbcbf4f9fb63daa8bbecf05e2))
- HitResult ([15d373e](https://github.com/arcadia-eternity/arcadia-eternity/commit/15d373ee3ddf4a67a5e65d147bbebfa1c0840f95))
- houkongfan image ([2190729](https://github.com/arcadia-eternity/arcadia-eternity/commit/21907297a24336b29cf204881c4c24bf3a58d27a))
- houkongfan image ([e12c796](https://github.com/arcadia-eternity/arcadia-eternity/commit/e12c796bfaa7946f7730e0bf92a134180afade8a))
- huifu locale ([f3642ea](https://github.com/arcadia-eternity/arcadia-eternity/commit/f3642ea3eb3ad6eb4b87a179385bf8cb8a5a3589))
- huoqiulianshe id ([c1e547d](https://github.com/arcadia-eternity/arcadia-eternity/commit/c1e547d5fdd6858ad8c67df3e4f44beaac778cfd))
- huoxing and qianggong ([872a350](https://github.com/arcadia-eternity/arcadia-eternity/commit/872a350c59c0b16a05d7699760740ebe0819861a))
- import ([17fc553](https://github.com/arcadia-eternity/arcadia-eternity/commit/17fc5538b76092068dcec66bea018a6c2b8fa8d6))
- import ([bf09caa](https://github.com/arcadia-eternity/arcadia-eternity/commit/bf09caad1120e33f395edd3358f3b800171430e0))
- important message ([b1036be](https://github.com/arcadia-eternity/arcadia-eternity/commit/b1036be784960231a74016e04aaf1d14ab3ff98d))
- inline assets ([46a6ba8](https://github.com/arcadia-eternity/arcadia-eternity/commit/46a6ba873bfc1f2009425ea8ebb45ae6695977e1))
- jieli effect ([2ca9f90](https://github.com/arcadia-eternity/arcadia-eternity/commit/2ca9f9076a04f1f5d819b693cc4ea4f8f02806b4))
- jishengzhadan locale ([c2112ab](https://github.com/arcadia-eternity/arcadia-eternity/commit/c2112ab5a69c96fe58063492e1ce1b2d4519fe6a))
- kuqilu element ([18254bb](https://github.com/arcadia-eternity/arcadia-eternity/commit/18254bb8ac56673809ac7c0fccaefe75107e654a))
- local battle guard ([3b0dc2c](https://github.com/arcadia-eternity/arcadia-eternity/commit/3b0dc2c7bdcdff4463e6466965d0600704b90c4f))
- locale ([8044e08](https://github.com/arcadia-eternity/arcadia-eternity/commit/8044e085caaa33258296b895d8697ff19b6bb8e3))
- lockfile ([8899ddb](https://github.com/arcadia-eternity/arcadia-eternity/commit/8899ddb64290e0516f202c480be0c2abe88912cc))
- longPress context menu ([51de2e8](https://github.com/arcadia-eternity/arcadia-eternity/commit/51de2e870d9284c3efeec1c216dc57f29705a5cf))
- mac sign ([541631b](https://github.com/arcadia-eternity/arcadia-eternity/commit/541631b434f6626dcc5d88ca0e9cd35953d65a75))
- mark image ([2fd2a7a](https://github.com/arcadia-eternity/arcadia-eternity/commit/2fd2a7ab8fc0877f931b78fd072d365c3e6251e4))
- mark image ([bab683c](https://github.com/arcadia-eternity/arcadia-eternity/commit/bab683cd6476d6d2a6c821474bf6589bc9f46301))
- mark locale ([d4a4b1e](https://github.com/arcadia-eternity/arcadia-eternity/commit/d4a4b1e6210bc75d9af9f8008ac2bc30ebedc37c))
- mark stack ([cdd8ca4](https://github.com/arcadia-eternity/arcadia-eternity/commit/cdd8ca4b6719ea10e8eb7738ee2375aff6629218))
- mark without tags ([19840c0](https://github.com/arcadia-eternity/arcadia-eternity/commit/19840c052ea8f05dae7c40743f2be63bf909567b))
- mark_shanghaizengjia ([22f34e4](https://github.com/arcadia-eternity/arcadia-eternity/commit/22f34e40df6641427c1212cf862ceb8f9608966c))
- matching ([754eee5](https://github.com/arcadia-eternity/arcadia-eternity/commit/754eee57d038408c38ce1a082d139f75d77e15a6))
- matching ([ce09182](https://github.com/arcadia-eternity/arcadia-eternity/commit/ce091828e3bdd7da4d1f95a528679028ae581798))
- matching ([4091750](https://github.com/arcadia-eternity/arcadia-eternity/commit/40917507978f2d7a39621bcdfcdca63c48b246d1))
- message ([3973142](https://github.com/arcadia-eternity/arcadia-eternity/commit/39731421c903edf358b70099159e8915d63d9ac0))
- message ([98dcabd](https://github.com/arcadia-eternity/arcadia-eternity/commit/98dcabdfda1d3e7d421bb67eb447d8de8f4a266d))
- message time ([28d4ae5](https://github.com/arcadia-eternity/arcadia-eternity/commit/28d4ae50bab8982e05815cdbc6ee977be077a3e5))
- mingzhongxiajiang maxStack ([e296c71](https://github.com/arcadia-eternity/arcadia-eternity/commit/e296c71728091c7c9b8ae63950a2ec236cab52dd))
- mingzhongxiajiang stackStrategy ([61c21a8](https://github.com/arcadia-eternity/arcadia-eternity/commit/61c21a8ec0ed22acee37220a7d6c28365e1fa6c7))
- miss message ([ecb670c](https://github.com/arcadia-eternity/arcadia-eternity/commit/ecb670cb3f3dcce062676a05a7decf8675a5968a))
- misspell code ([f6092b1](https://github.com/arcadia-eternity/arcadia-eternity/commit/f6092b1f61f09860140e688a18c938e1bbce4a07))
- move demo web to dev page ([57c5106](https://github.com/arcadia-eternity/arcadia-eternity/commit/57c5106347f05a290a10b87f4838ee2e8735f26a))
- move demo web to dev page ([14f1e61](https://github.com/arcadia-eternity/arcadia-eternity/commit/14f1e619a8bc5d193d1b96df566f6a3f1e15602d))
- nishui ([c37eddc](https://github.com/arcadia-eternity/arcadia-eternity/commit/c37eddc0286bd2663d7daa0de16c880482c43d03))
- onBattleStartTrigger ([7dde754](https://github.com/arcadia-eternity/arcadia-eternity/commit/7dde754e57f13364df5ded7d94c060e3e5fac900))
- online number update ([dfd6744](https://github.com/arcadia-eternity/arcadia-eternity/commit/dfd674489573acfe164e8358cb641e4a511fa83b))
- online number update ([2f6ff88](https://github.com/arcadia-eternity/arcadia-eternity/commit/2f6ff88f4ed61f8bdc2c082ed10f96e6a5af0148))
- pass server ts lib check ([aa02013](https://github.com/arcadia-eternity/arcadia-eternity/commit/aa020134413c91b234aea4c6bdc91631bdc695c0))
- pet gender ratio ([2ec2f5d](https://github.com/arcadia-eternity/arcadia-eternity/commit/2ec2f5d308132d1ddab9dff2872f28448db7d9df))
- pet scale ([29c2f70](https://github.com/arcadia-eternity/arcadia-eternity/commit/29c2f70b2b9d3ee11f0a981238c6230a98e2b53c))
- petsprite element bounding ([3472c60](https://github.com/arcadia-eternity/arcadia-eternity/commit/3472c6081ad05198503b3fa2dd9a61e26be53a38))
- petsprite load ([a3e82ba](https://github.com/arcadia-eternity/arcadia-eternity/commit/a3e82bac28ab3292799ddbe2d9b6a669213b3c45))
- player init ([25c69b9](https://github.com/arcadia-eternity/arcadia-eternity/commit/25c69b941dda5d85b7e2008525d90aac577f2a76))
- player rename ([878eb6d](https://github.com/arcadia-eternity/arcadia-eternity/commit/878eb6de5e17fa61bf91f0aff729afffd30a1262))
- player with network error ([ffe505b](https://github.com/arcadia-eternity/arcadia-eternity/commit/ffe505b519152d57a55dfebb115ffc741e8f6775))
- pointer event with tooltip ([9a18f40](https://github.com/arcadia-eternity/arcadia-eternity/commit/9a18f40f203e91f2df09ee264fa498b75863bdb7))
- priority effect ([6d2c7d0](https://github.com/arcadia-eternity/arcadia-eternity/commit/6d2c7d033eab986e954a673a6e8de6e3a7c866b6))
- promise timeout ([dfc39b1](https://github.com/arcadia-eternity/arcadia-eternity/commit/dfc39b1260fb5caf4c5dc8678dd5c444e6e4ed01))
- re-enable labeling now that issues:write permission is added ([984b411](https://github.com/arcadia-eternity/arcadia-eternity/commit/984b411c2b1246203a449d4eeb44118cd55ffc84))
- Reduce stack value for mark_shoudaoshanghaijianshao ([fac9688](https://github.com/arcadia-eternity/arcadia-eternity/commit/fac9688b9d9865a104ebfa7caa1a95e7322a26fb))
- release ([0febc96](https://github.com/arcadia-eternity/arcadia-eternity/commit/0febc96c9a2a1636aeacfd674cd3c086adbbd94c))
- release ([866cc0d](https://github.com/arcadia-eternity/arcadia-eternity/commit/866cc0d6a8646b635d89778a8706cf75c32d0e10))
- release action ([7bcedb1](https://github.com/arcadia-eternity/arcadia-eternity/commit/7bcedb1f5422449809551e6b91c47fbb38174dda))
- release action ([e8f98e2](https://github.com/arcadia-eternity/arcadia-eternity/commit/e8f98e2ee9bb67af8dbc4996d55cc6dceb3c5124))
- release action ([0d6bcab](https://github.com/arcadia-eternity/arcadia-eternity/commit/0d6bcab4ae5b1fbf46c0704ae3f313539d031648))
- release action ([1736772](https://github.com/arcadia-eternity/arcadia-eternity/commit/173677250a9722bf95c25e6b5d3effe9fbb809e0))
- release on mac ([9655f30](https://github.com/arcadia-eternity/arcadia-eternity/commit/9655f306613433fb1b649cdbf45a356642d97efb))
- remove handle species change with new pet ([9d07dfa](https://github.com/arcadia-eternity/arcadia-eternity/commit/9d07dfa7429fb0729f1a2d1834632d239bac925e))
- remove petcard type ([041c4fe](https://github.com/arcadia-eternity/arcadia-eternity/commit/041c4fea7f60de1e84e5886fc08ecb0caecd1462))
- remove useless debug ([e063b96](https://github.com/arcadia-eternity/arcadia-eternity/commit/e063b9661909287b7ea2027f3fecec9fda187c90))
- replay mode loading ([fae3887](https://github.com/arcadia-eternity/arcadia-eternity/commit/fae3887f57fca6b92e1677409b1699d8765a5984))
- rollup config ([97e7d6f](https://github.com/arcadia-eternity/arcadia-eternity/commit/97e7d6f9fd7652805580206b25560c9daeacd87f))
- self use skill ([91d45a6](https://github.com/arcadia-eternity/arcadia-eternity/commit/91d45a6272f19207cf8c82e159d2db01c672692f))
- server tsconfig ([c8c5f5a](https://github.com/arcadia-eternity/arcadia-eternity/commit/c8c5f5a0e8c6d66c5995f945670ec0434325a5f0))
- server url ([1fc738e](https://github.com/arcadia-eternity/arcadia-eternity/commit/1fc738ef60da905fc0936f6806c28b89fa6f8200))
- server url ([37769e6](https://github.com/arcadia-eternity/arcadia-eternity/commit/37769e65b327f6f99897fd47f5541c75132b77c3))
- shazhidanke target ([19b0a84](https://github.com/arcadia-eternity/arcadia-eternity/commit/19b0a843fcbaf99a62214f3b17dcd28c77010a3d))
- shengmoshizizhan animate ([7a6b817](https://github.com/arcadia-eternity/arcadia-eternity/commit/7a6b817b1ba4e1487a6101521010caa5ac860744))
- show fullscreen button in mobile replay mode ([3f19821](https://github.com/arcadia-eternity/arcadia-eternity/commit/3f198219cd7c42453450f70b6aab5531280c9669))
- skill ([17d2be6](https://github.com/arcadia-eternity/arcadia-eternity/commit/17d2be6fbc494731c1f910d42815834412e4ff85))
- skill damage ([#7](https://github.com/arcadia-eternity/arcadia-eternity/issues/7)) ([dba6c2d](https://github.com/arcadia-eternity/arcadia-eternity/commit/dba6c2d9091836f5c76e09405629c86d5a4af5c7))
- skill sound mappings to skill_sound.yaml ([97fe146](https://github.com/arcadia-eternity/arcadia-eternity/commit/97fe1460349cf5d5a3b968808095732739bd2883))
- skill(海浪之盾) ([e3b6a05](https://github.com/arcadia-eternity/arcadia-eternity/commit/e3b6a05f2e54d30f1028d33db3da6c5bc32fe94b))
- sort by speed ([d186680](https://github.com/arcadia-eternity/arcadia-eternity/commit/d1866809864be2b66227923be349da29a7f7b8a3))
- stack ([df8e9cd](https://github.com/arcadia-eternity/arcadia-eternity/commit/df8e9cdb8a30168efadab541ff96f7057a18902a))
- stage mark ([a60be5f](https://github.com/arcadia-eternity/arcadia-eternity/commit/a60be5f7b8183f3e796b7b20760ad5743a974e8f))
- stage mark ([3636042](https://github.com/arcadia-eternity/arcadia-eternity/commit/3636042b9dbb4014355ed7112c9ccc04796bb20f))
- stage mark stack ([e13f59a](https://github.com/arcadia-eternity/arcadia-eternity/commit/e13f59a85f27b72f076a1a956742a743d4a1ee3c))
- stat effect timing ([34c7578](https://github.com/arcadia-eternity/arcadia-eternity/commit/34c7578f058c243db63594db2497aa0dc81189ee))
- stat mark ([13d0b3e](https://github.com/arcadia-eternity/arcadia-eternity/commit/13d0b3eb5a866f9e9920be6d638e9029dfd03b36))
- stat stack ([025477d](https://github.com/arcadia-eternity/arcadia-eternity/commit/025477d5c472782633b4ba1467caa5e1d50feb7b))
- stats loop wait ([34032c1](https://github.com/arcadia-eternity/arcadia-eternity/commit/34032c10767093d3ef79981af06d78468e385e6f))
- statstage ([5921f87](https://github.com/arcadia-eternity/arcadia-eternity/commit/5921f8777b4e1ef706e56040370d020f042530fd))
- storage router ([910121e](https://github.com/arcadia-eternity/arcadia-eternity/commit/910121ee1e38e85a06dbca57d55a6abad2201328))
- surrunder button ([82ab034](https://github.com/arcadia-eternity/arcadia-eternity/commit/82ab034f60220012a01d08791ae082a18f91e5d9))
- taunt effect ([3a3b2da](https://github.com/arcadia-eternity/arcadia-eternity/commit/3a3b2dae2887417f285ef48f8abebf2ec011b9d5))
- teamBuilder default pet ([9fc86cb](https://github.com/arcadia-eternity/arcadia-eternity/commit/9fc86cbd89483c72442d579ecf9f5031d11da82f))
- test config system ([e99110d](https://github.com/arcadia-eternity/arcadia-eternity/commit/e99110dcac4b6f3b3d1f918a72c668dc001a6fb0))
- transfer mark ([e069392](https://github.com/arcadia-eternity/arcadia-eternity/commit/e06939236af44765156a50db832152c7d1e33e0d))
- ts lib check ([fb8bc04](https://github.com/arcadia-eternity/arcadia-eternity/commit/fb8bc0461e4a348759964385f5548e782d6abaf6))
- turn message log ([6d02776](https://github.com/arcadia-eternity/arcadia-eternity/commit/6d027767336c0363b1f745b640e7f6e89d8b3a4a))
- turn sort ([895a41f](https://github.com/arcadia-eternity/arcadia-eternity/commit/895a41fb1301f11971cd93b849f829cd1baa5263))
- typeMultiplier ([34da9dc](https://github.com/arcadia-eternity/arcadia-eternity/commit/34da9dc9278895afebe4e874ee988219a5be1ab1))
- update release-please configuration ([118a745](https://github.com/arcadia-eternity/arcadia-eternity/commit/118a7450d7b9fd5e86a47fcfdf4c1744ece2e1f3))
- updater page ([a4b69d4](https://github.com/arcadia-eternity/arcadia-eternity/commit/a4b69d4d2cb9818d85600e6ea86f452297d80ca6))
- value ([1031b84](https://github.com/arcadia-eternity/arcadia-eternity/commit/1031b8482a74c56fae1236c7734ba1025b0a7579))
- wait nextTick ([9bcc20a](https://github.com/arcadia-eternity/arcadia-eternity/commit/9bcc20a97d5539874803f7d1ae4702290736d637))
- web env ([407b683](https://github.com/arcadia-eternity/arcadia-eternity/commit/407b683e1597e9b4111aaf50790aeb2757cf9123))
- xiaoxiaokui emblem ([a403741](https://github.com/arcadia-eternity/arcadia-eternity/commit/a403741f8acbaa9ddcffc1144f90f82a69052223))
- yanggong description ([b70872c](https://github.com/arcadia-eternity/arcadia-eternity/commit/b70872ccd48280aed7938b572f63312cff90d502))
- youai effect ([6944bac](https://github.com/arcadia-eternity/arcadia-eternity/commit/6944bac61384a55984f15edf465b54c0db85779b))
- zhuiji emblem tag ([35c3bcd](https://github.com/arcadia-eternity/arcadia-eternity/commit/35c3bcdbd96cf38cae38e0646c5a503e02ce640f))
- 七叶夺命(effect) ([83d26f3](https://github.com/arcadia-eternity/arcadia-eternity/commit/83d26f32e8f414254b7d131e911e80d41d9003bf))
- 拼命头槌 ([9cac5c2](https://github.com/arcadia-eternity/arcadia-eternity/commit/9cac5c2667bffdf2ae3af60dfd9f03d34e2feea0))
- 潮湿/震击 ([8f2c62d](https://github.com/arcadia-eternity/arcadia-eternity/commit/8f2c62d69450e75c68752adf8745c5b1656eeb03))

### ⚡ Performance Improvements

- add cache with redis ([a4c6052](https://github.com/arcadia-eternity/arcadia-eternity/commit/a4c60527dfc2ecb714eba4dafa8b279c1301fc74))
- animate ([7298a15](https://github.com/arcadia-eternity/arcadia-eternity/commit/7298a157fb79a5b1a66a6def97b78816fe3c8007))
- attribute circular dependency ([ffbf3f7](https://github.com/arcadia-eternity/arcadia-eternity/commit/ffbf3f75b7c816fc7ed5589cff2c143cc0563784))
- battle page sound and panel ([fb446f6](https://github.com/arcadia-eternity/arcadia-eternity/commit/fb446f63f527970c794549af5082d792ec2f263e))
- change button ([351a33d](https://github.com/arcadia-eternity/arcadia-eternity/commit/351a33d453ad952d70fceaf35743d2fbc4e86a2a))
- clear and organize code ([b8bfdde](https://github.com/arcadia-eternity/arcadia-eternity/commit/b8bfdde477fd25fcac26ae10b7a1ec5abd370367))
- exit battlePage after exit fullscreen ([937ab96](https://github.com/arcadia-eternity/arcadia-eternity/commit/937ab96e558eb2f3ff44ef88c8ce9bfae7ea432e))
- gc ([8c5807a](https://github.com/arcadia-eternity/arcadia-eternity/commit/8c5807a7609756c3a9bd39d8022cfa568fb745fd))
- Improve mobile orientation hint with dismiss and actions ([a5036a2](https://github.com/arcadia-eternity/arcadia-eternity/commit/a5036a24f3ec79042a27583a008e5ee1bd4919ae))
- lazy load of local battle page ([e1688a8](https://github.com/arcadia-eternity/arcadia-eternity/commit/e1688a83dda91d824d2a0a56faad0b61c53862eb))
- phase ([e4f6b32](https://github.com/arcadia-eternity/arcadia-eternity/commit/e4f6b3204b7c95805a0623db717c0cce77985fb5))
- redis io ([ce4678c](https://github.com/arcadia-eternity/arcadia-eternity/commit/ce4678cb7774ddf89f99b125baf006a7631bb638))
- redis io ([043a578](https://github.com/arcadia-eternity/arcadia-eternity/commit/043a5781d62187fe7d91821d0230197031067a0c))
- Refactor fullscreen logic with useFullscreen and orientation lock ([718985c](https://github.com/arcadia-eternity/arcadia-eternity/commit/718985c422a8a41c94eab1dca42b80aefe8e4b47))
- remove init wait ([693d5fa](https://github.com/arcadia-eternity/arcadia-eternity/commit/693d5fa2d407b8d3b0aaaa1d9d8de864aeb17d11))
- remove space in data file ([7143795](https://github.com/arcadia-eternity/arcadia-eternity/commit/7143795c503b2a2c6fe5efe120634b03bba99f44))
- sound ([71bf6fa](https://github.com/arcadia-eternity/arcadia-eternity/commit/71bf6fa36c92c973d2945b7d7188a37163ac45a1))
- switch pet loading ([7ef76a2](https://github.com/arcadia-eternity/arcadia-eternity/commit/7ef76a27b91775f1feb68156f6daaf44f14348bc))
- timer ([b525ece](https://github.com/arcadia-eternity/arcadia-eternity/commit/b525ece4909bd8aedfb37662a27b79bf3006d5bf))
- **train panel:** Make fullRageCurrentPlayer refresh actions ([2e1637a](https://github.com/arcadia-eternity/arcadia-eternity/commit/2e1637a7a30c2c2908af637bf000b48ff3d32cc7))
- ttl ([f9f5d98](https://github.com/arcadia-eternity/arcadia-eternity/commit/f9f5d9866bf62a2accc47045002e420b78a632d1))
- use vue vnode instead of dom ([1c960b8](https://github.com/arcadia-eternity/arcadia-eternity/commit/1c960b851cec8fa0918886cef482d3fe9a691219))
- 心之印记 condition ([3f2a6c5](https://github.com/arcadia-eternity/arcadia-eternity/commit/3f2a6c546730f74a3cb954fb479c4d20a613bd8c))

### 📚 Documentation

- add comprehensive version management guide ([67e86c6](https://github.com/arcadia-eternity/arcadia-eternity/commit/67e86c63638c882e5e83370a4c8f78b181a5a1f1))
- add deepwiki badge ([e7ce132](https://github.com/arcadia-eternity/arcadia-eternity/commit/e7ce13250ea870beeeed51160f9be51b133a4cc6))
- update name ([2e90962](https://github.com/arcadia-eternity/arcadia-eternity/commit/2e90962844534709f300886dc3eb4e00c733b379))

### ♻️ Code Refactoring

- battle ui ([c0a8c1a](https://github.com/arcadia-eternity/arcadia-eternity/commit/c0a8c1abe9e0f8fd1ce47727d7a1956bd3b93e4a))
- battleId in message ([4f957c5](https://github.com/arcadia-eternity/arcadia-eternity/commit/4f957c568293538bb229b2979fd1ba03e2eb5f3c))
- battleStartPhase ([8adbe46](https://github.com/arcadia-eternity/arcadia-eternity/commit/8adbe46974279aaabc7a8fcbfe7e08d0361176de))
- clean redundant code ([317eb02](https://github.com/arcadia-eternity/arcadia-eternity/commit/317eb0270c46c453f2ac177f89a98a01c19ec81d))
- client and auth ([d41549c](https://github.com/arcadia-eternity/arcadia-eternity/commit/d41549c4c886297dcb61c41d22a68c391d681be2))
- eventbus ([161748d](https://github.com/arcadia-eternity/arcadia-eternity/commit/161748d387ba61127f8e5124673b61eb31d7fba3))
- eventbus ([f4d968b](https://github.com/arcadia-eternity/arcadia-eternity/commit/f4d968b76b64f09461a5d5d50b3489000f0f0e5e))
- move code to phase ([3dade3d](https://github.com/arcadia-eternity/arcadia-eternity/commit/3dade3d2f31cc089e9d3a01e292f884517e6ca2b))
- move destory code to phase ([69909d6](https://github.com/arcadia-eternity/arcadia-eternity/commit/69909d6850aeed0cab48e3c04d1eb6795f4d1208))
- move more code to phase ([7913ddf](https://github.com/arcadia-eternity/arcadia-eternity/commit/7913ddf5d1c8824d67ec2b1d63d6c5cad9d262ac))
- page style ([b801325](https://github.com/arcadia-eternity/arcadia-eternity/commit/b8013253371a8cd923323597657d9884857d1add))
- remove attributeSystem auto cleanup ([dd041c3](https://github.com/arcadia-eternity/arcadia-eternity/commit/dd041c3bfee73b397da2602d577dbffa09ed8f63))
- rename package ([9702232](https://github.com/arcadia-eternity/arcadia-eternity/commit/9702232786a6497ca57e4d6c92d2a979d576f6df))
- start battle after ready ([38a320f](https://github.com/arcadia-eternity/arcadia-eternity/commit/38a320fb4e4d492f6f9679fb433049ef22fbccad))
- stat ([c9cbf5d](https://github.com/arcadia-eternity/arcadia-eternity/commit/c9cbf5d7d81eb66601be7a5213e41c4e66fbf1cb))
- teambuilder and storage manager ([fbcee67](https://github.com/arcadia-eternity/arcadia-eternity/commit/fbcee67e71a566b213c707038e3fdbd8ab116404))
- title ([27716fe](https://github.com/arcadia-eternity/arcadia-eternity/commit/27716fe3d1b3d5623a7372c56ab91fb0238b5e73))
- turn queue ([57bf811](https://github.com/arcadia-eternity/arcadia-eternity/commit/57bf811f3b015b76b9091d32947ffd7fbcc1e749))
- turncontext ([b55de0e](https://github.com/arcadia-eternity/arcadia-eternity/commit/b55de0ec256ffe8fa50456291e20321690ec5e03))
