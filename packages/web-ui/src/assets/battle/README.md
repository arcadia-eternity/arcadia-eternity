# Battle chrome provenance

Reference: https://github.com/arcadia-star/seer2-fight-ui/tree/1c9d524e89b367fd5bc1d7fc2db1d55da0ad9218

`commands/skill-chrome.svg` is the `UI_FightSkillBtn` vector export (character 444 in `flash/src/_assets/assets.swf` of https://github.com/arcadia-star/seer2-fight-ui/tree/1c9d524e89b367fd5bc1d7fc2db1d55da0ad9218), with exporter metadata removed and a viewBox added. Live Vue text and icons follow `UI_FightSkillBrief` coordinates.

`commands/climax-emblem.svg` is an original hexagonal star accent inspired by the enabled and disabled lighting of `UI_FightSuperSkill` (#901). Eight CSS particles and a cyan edge pulse accompany enabled cards. Simple and reduced motion use a static highlight.

`commands/command-chrome.svg` is a hand-authored navy surround with reflective end caps and a silver lip inspired by the palette of `UI_FightBarBack` (#327). Its proportions accommodate the current dock grid.

`loading/` contains vector exports of the shared battle loader `UI_FightLoading` (#602) from `UI_Arena.swf`: backdrop #540, tip strip #601, shade #555, band #543, glass frame #545, flash #557, VS #561 and its outline #568, gear #547, spark #551, level sign #597, percent sign #595 and the ten frames of digit #593. Exporter metadata is removed and viewBoxes are added. The `vs-outline.svg` stroke uses currentColor so CSS can apply the authored color transforms. `BattleLoading.vue` places them on the original 1200×660 stage. The entrance, line masks, VS bounce and frame-40 reveal keyframes in `theme.css` are generated from the #572 placement matrices and mask shapes #541–#570. The original vanish, where the frames slide apart, is replaced by a flash on the 100% counter, VS and frame rims, followed by a direct cut to the battle without a fade. Player names, levels, portraits, reserves, tips, tasks and progress stay live in Vue.

`sounds/loading-enter.mp3` and `sounds/loading-vanish.mp3` are the original #553 and #571 MP3s, triggered on #572 frame 1 and when the completion flash starts. Content packs can override them with the `battle-ui:loading-enter` and `battle-ui:loading-vanish` tags.

`status/numbers/` contains the 20 HP/rage digit symbols and two slash symbols exported from the same reference SWF. Their native outlines, italic silhouettes and strokes are retained; exporter metadata is removed, viewBoxes are added, IDs are namespaced, and white fills use currentColor so live modifier colors remain visible. Values stay dynamic and accessible.

`status/status-chrome.svg` is an original vector design for the old status layout, with a chamfered indigo portrait bezel and a stepped gauge shelf. The layout and 40-frame meter behavior reference the old PVE controllers and the #228, #369 and #647 placements in `UI_Arena.swf`. The gauge shelf and fills are 48 px longer than the original placements. The fill paths in `HealthRageBar.vue` are hand-authored, the meters interpolate between the 24 fps frames on every display refresh, and the HP, rage and level labels use CSS text. The panel and fills contain no exported artwork or embedded rasters.

远征胶囊图标的来源见 `packs/expedition-assets/assets/README.md`。

`status/doubles/` 用本地客户端 `res/ui/UI_Arena.swf` 的矢量图层。主位底板、体力、怒气分别为 #655、#634、#691，副位为 #716、#196、#520，HP 和怒气标识使用文字。保留首帧的路径与渐变，移除导出器元数据并补齐 viewBox。位置参考 `DoubleFightStatusPanel`、`DoubleFighterStatusBar`、`SubFighterStatusBar`，体力和怒气按实时比例裁切，数字复用 `status/numbers/`。 选招箭头 `indicator.svg` 来自同一文件的 `UI_Indicator`（#693，图形 #692），由 CSS 实现上下浮动，减少动态效果时保持静止。

## FramePlayer command dock

Landscape battles use vectors from the supplied `flash/src/_assets/battle-ui.swf`: `control-bar` (#278), `control-settings` (#212), `skill-hover` (#258 over) and `super-skill` / `super-skill-ready` (#275 frames 1 and 2, cropped to the 64 × 104 hit area). The ready state separates the static cyan emblem from `effects/super-skill-sparks.webp`. The strip contains 45 transparent 152 × 280 cells from battle-ui.fla Symbol 883 (16 particle tracks and Symbol 882's 15-frame spin), including the overshoot beyond the button. CSS plays these at 24 fps while the button is enabled. The existing `skill-chrome` paths match #258 up/down. Labels, availability and actions come from the live battle. Portrait, spectator, extra tabs and larger movesets keep the flexible layout.

The log is separate from the command strip. `commands/log-frame.svg` uses Seer2UILibrary's SurfaceFrameMetallic9S (#450), sliced at the FLA scale grid.

## Battle entrance and typography

`effects/capsule.webp` and `effects/capsule.json` are the lossless transparent frame atlas and crop table for the supplied `assets.swf` UI_FightPresent (#795). Entries are [atlas X, atlas Y, width, height, local X, local Y] in the original 542 × 462 frame. FramePlayer runs at 24 fps; UI_FightPresent.as signals present at frame 45 and end at frame 78. The Web stage plays the foreground independently of the pet renderer.

The supplied Seer2UILibrary font sources are used for battle typography: `../fonts/zongyi.woff2` maps the legacy GBK cmap of 华康简综艺 to Unicode; `../fonts/lingxin.woff2` contains the HUD numerals and labels from 迷你简菱心. Long descriptions retain the game's readable Chinese UI text face.

## Result panel and command states

Battle and expedition share `../seer-ui/glass.css`. The black face and curved corner highlights follow battle-ui #170. Use the cyan fill (#174) only on hover: selection changes the rim, never the fill or border width. A continuous gradient rim and soft inner edge preserve the one-pixel layout border at every button size.

The skill bubble uses assets.swf UI_FightSkillTip's backplate (#446 / #445), preserving its pointer in the bottom-left corner of the nine-slice grid.

The result screen uses the FighterRevenuePanel artwork from assets.swf: #549 nine-sliced backdrop, both #1077 flags. The vector KO strip `effects/battle-ko.svg` uses UI_FightKOAnimation from battle-ui.swc (55 frames at 24 fps). The one-frame parent contains nested timelines: `result/result-team.svg` uses the original vector shapes and the 24 fps transforms from assets.fla. Symbol 248 runs for 35 frames, Symbol 255 changes glints every three frames, and Symbols 251–254 loop independently over 30/32/30/30 frames. The `#still` fragment freezes the first pose for reduced motion. The result keys use the same CSS rim with a horizontal reflection based on #653. The capsule display maps the start of the burst, reveal and end (frames 28, 45, 78) to artwork frames 28, 57, 78 so the model is visible during the smaller burst in the reference.
