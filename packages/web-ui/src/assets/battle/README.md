# Battle chrome provenance

Reference: https://github.com/arcadia-star/seer2-fight-ui/tree/1c9d524e89b367fd5bc1d7fc2db1d55da0ad9218

`skill-chrome.svg` is the `UI_FightSkillBtn` vector export (character 444 in `flash/src/_assets/assets.swf` of https://github.com/arcadia-star/seer2-fight-ui/tree/1c9d524e89b367fd5bc1d7fc2db1d55da0ad9218), with exporter metadata removed and a viewBox added. Live Vue text and icons follow `UI_FightSkillBrief` coordinates.

`climax-emblem.svg` is an original hexagonal star accent inspired by the enabled and disabled lighting of `UI_FightSuperSkill` (#901). Eight CSS particles and a cyan edge pulse accompany enabled cards. Simple and reduced motion use a static highlight.

`command-chrome.svg` is a hand-authored navy surround with reflective end caps and a silver lip inspired by the palette of `UI_FightBarBack` (#327). Its proportions accommodate the current dock grid.

`loading/` contains vector exports of the shared battle loader `UI_FightLoading` (#602) from `UI_Arena.swf`: backdrop #540, tip strip #601, shade #555, band #543, glass frame #545, flash #557, VS #561 and its outline #568, gear #547, spark #551, level sign #597, percent sign #595 and the ten frames of digit #593. Exporter metadata is removed and viewBoxes are added. The `vs-outline.svg` stroke uses currentColor so CSS can apply the authored color transforms. `BattleLoading.vue` places them on the original 1200×660 stage. The entrance, line masks, VS bounce and frame-40 reveal keyframes in `battle-theme.css` are generated from the #572 placement matrices and mask shapes #541–#570. The original vanish, where the frames slide apart, is replaced by a flash on the 100% counter, VS and frame rims, followed by a direct cut to the battle without a fade. Player names, levels, portraits, reserves, tips, tasks and progress stay live in Vue.

`sounds/loading-enter.mp3` and `sounds/loading-vanish.mp3` are the original #553 and #571 MP3s, triggered on #572 frame 1 and when the completion flash starts. Content packs can override them with the `battle-ui:loading-enter` and `battle-ui:loading-vanish` tags.

`numbers/` contains the 20 HP/rage digit symbols and two slash symbols exported from the same reference SWF. Their native outlines, italic silhouettes and strokes are retained; exporter metadata is removed, viewBoxes are added, IDs are namespaced, and white fills use currentColor so live modifier colors remain visible. Values stay dynamic and accessible.

`status-chrome.svg` is an original vector design for the old status layout, with a chamfered indigo portrait bezel and a stepped gauge shelf. The layout and 40-frame meter behavior reference the old PVE controllers and the #228, #369 and #647 placements in `UI_Arena.swf`. The gauge shelf and fills are 48 px longer than the original placements. The fill paths in `HealthRageBar.vue` are hand-authored, the meters interpolate between the 24 fps frames on every display refresh, and the HP, rage and level labels use CSS text. The panel and fills contain no exported artwork or embedded rasters.

远征胶囊图标的来源见 `packs/expedition-assets/assets/README.md`。

`doubles/` 用本地客户端 `res/ui/UI_Arena.swf` 的矢量图层。主位底板、体力、怒气分别为 #655、#634、#691，副位为 #716、#196、#520，HP 和怒气标识使用文字。保留首帧的路径与渐变，移除导出器元数据并补齐 viewBox。位置参考 `DoubleFightStatusPanel`、`DoubleFighterStatusBar`、`SubFighterStatusBar`，体力和怒气按实时比例裁切，数字复用 `numbers/`。 选招箭头 `indicator.svg` 来自同一文件的 `UI_Indicator`（#693，图形 #692），由 CSS 实现上下浮动，减少动态效果时保持静止。
