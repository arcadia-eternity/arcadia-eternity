# 阿卡迪亚远征环境

标准远征使用当前构建的基础包和 [standard-packages.json](../../packages/expedition/standard-packages.json) 中锁定的扩展包。该配方记录扩展包的来源、版本和完整性校验值。Web 和 Toy 发行物附带 `expedition/environment.json`，可直接查看该次构建的包清单。

| 内容包     | 包名（统一使用 `@arcadia-eternity/` 前缀） |
| ---------- | ------------------------------------------ |
| 基础包     | `data-pack-base`                           |
| 精灵王约瑟 | `joseph-community`                         |
| 北半球灵兽 | `northern-spirit-beasts-community`         |
| 七宗罪     | `seven-purgatories-community`              |
| 南半球魂兽 | `southern-soul-beasts-community`           |
| 幻灵骑士团 | `phantom-knights-community`                |
| 影灵的幻视 | `shadow-phantom-community`                 |
| 星海陨影   | `star-shadow-community`                    |

标准远征的发行配方锁定了 npm 上的[星海陨影 0.1.1](https://www.npmjs.com/package/@arcadia-eternity/star-shadow-community/v/0.1.1)。标准远征只开放观星者和六星影。社区包仍保留六圣徒的定义，旧档可读取原有收藏。远征负责安排跨剧本邀战和[「星神降临」终章](../../packages/expedition/stargazer.md)，并根据档案收录情况判定剧本自选和首捕资格。

[影灵的幻视](https://www.npmjs.com/package/@arcadia-eternity/shadow-phantom-community)也可从创意工坊安装，与基础包一起加入自定义对战环境。社区包沿用 `expedition-phantom` 命名空间，旧队伍中的精灵、技能和印记 ID 保持不变。

标准远征在浏览器中通过内容包安装流程装配这套环境。发行构建用同一配方校验包版本和战斗执行材料。自定义远征仍从选中的本地环境读取战斗内容。

## 远征素材包

行程场景、人物、道具、精元、胶囊和演出图由独立的 [远征素材包](../../packs/expedition-assets/package.json) 管理，资源 ID 在 [resources.yaml](../../packs/expedition-assets/resources.yaml) 声明。素材包由 Web 和 Toy 构建随附，环境清单用 `assetPacks` 单独列出。远征包随应用构建，目前没有单独发布到 npm。标准与自定义远征都能通过 Web 的包媒体注册、缓存和校验加载这些图片。精灵的头像、立绘、模型和声音继续使用各内容包的表现声明。

## 远征专属战斗内容

远征自有的宝石、遗物、捕捉、委托和首领效果及其印记、特性在 [远征包的战斗源码](../../packs/expedition-assets/src/) 中维护。试炼计数由远征流程提供资源键，印记和效果由远征包注册。现有 ID、挂载顺序、存档和战斗快照结构保持不变。标准和自定义远征继续由各自的远征 Worker 加载这些宿主扩展，普通本地和联机对战无需加载它们。

影灵兽和其他已发行内容包的特性、印记与效果仍由原包提供。远征引用这些定义时沿用原 ID。
