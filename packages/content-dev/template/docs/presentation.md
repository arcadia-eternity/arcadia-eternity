# 形象、声音与多语言

本包采用分离的表现格式 v2。精灵、技能和印记规则保存在 `data/species`、`data/skills`、`data/marks`；表现关联保存在 `data/presentations`；资源身份和位置保存在 `data/resources`。这些 YAML 是源项目输入，不进入 npm 发行包；发行包包含编译后的规则、表现清单和被引用的素材。

以 `data/presentations/main.yaml` 和 `data/resources/main.yaml` 为例：表现的 `target` 指向本包内容，`icon`、`portrait`、`battle.source`、`sfx` 等字段引用资源 ID。资源记录的 `source` 才填写包根目录相对路径或 HTTP(S) URL。跨包素材写 `{namespace: other-pack, id: shared-icon}`，并声明对应 npm 依赖。

资源 ID 应保持稳定。移动素材后更新资源记录的 `source`，对象关联不变；移动定义文件不会改变 ID。不要通过改 ID 修复路径。工作台会保留缺失引用并提示重新定位。

默认把素材放在 `assets/`；也可使用包内其他普通目录，但必须加入 `package.json.files` 并由表现资源定义引用，发布工具只复制实际引用的素材。不允许符号链接或路径穿越。`kind` 为 `image`、`audio`、`swf` 或 `unity`。

默认精灵和皮肤共用表现字段。普通精灵在 `data/presentations/` 中选择 `battle.renderer`，`battle.source` 引用资源 ID。图片用 `image`。赛尔号 1 时间轴和赛尔号 2 动画都声明 `kind: swf`，分别使用 `flash-timeline` 和 `seer2-swf`。赛尔号 1 Unity 包统一用 `kind: unity` 和 `renderer: unity-mesh`，自动识别 SWF 网格和 Spine 骨骼。SWF 网格的可选共享材质也声明 `kind: unity`。

```yaml
- id: pet-model
  target: { kind: species, id: pet_demo }
  battle: { renderer: unity-mesh, source: pet-clip, materials: shared-materials }
  actions: { 物理攻击: attack }
```

名称与 ICU 描述继续放在 `locales/<language>/<namespace>.yaml`，使用相同内容 ID。工作台把规则、资源和多语言组合为对象页面；外部 AI 应分别编辑对应源记录。

描述中的印记名称用 `<markName>名称</markName>`，不良／异常印记属于同一个展示子类，使用 `<status>名称</status>`；其他印记不自动归入此类。需要可导航的对象引用时用 `<mark>namespace:id</mark>`，界面根据目标现有的 `status` / `exceptional` 标签统一配色。不要为了颜色修改战斗规则标签。技能性质“必中”用 `<guaranteedHit>必中</guaranteedHit>`，数值写 `{power}` / `{stack}`；不使用 HTML 属性、双大括号或 `[颜色]文字[-]`。

这是固定的宿主展示约定：普通印记青色（浅色 `cyan-700`／深色 `cyan-300`），不良／异常子类橙色（`orange-700`／`orange-300`），技能性质“必中”黄绿色（`lime-700`／`lime-300`）。恢复、怒气和数值增减继续用其语义标签，不能据此反推印记分类。颜色由宿主渲染器维护，包内不自定义。完整约定见宿主仓库 `docs/guides/content-presentation.md` 的“固定配色约定”。

描述引用保存命名空间和稳定 ID，不保存翻译名或文件路径；同名对象不能自动互换。后续将完善统一引用规范、联想和跨工具检查，目前不要假定格式检查已经证明所有目标存在，也不要使用尚未支持的精灵／技能／资源引用语法。

`npm run build` 生成 `dist/content.json` 和 `dist/presentation.json`。前者只有规则，后者包含表现关联、资源索引与语言。不要编辑生成物。HTTP 地址不会在构建或安装时下载；包内素材会记录哈希和大小。旧的内嵌 presentation、assets.json 映射不再支持。

修改后运行 `npm test` 和 `npm run pack`。发布前确保 SDK 与表现格式 v2 匹配。安装后的内容包只读；不要直接编辑已安装目录，应回到源项目修改并发布新版本。

## 皮肤

本包的表现自动成为默认皮肤。在数据包或环境的 `package.json` 增加 `"arcadiaSkins": "skins.json"`，在项目根目录创建 `skins.source.json`。`icon` 等字段直接使用 `data/resources/` 中的资源 ID，可与默认表现共享。将有权分发的素材放在 `assets/`，远程素材可声明 HTTP(S) 地址。下面的示例使用已声明的 `leaf` 资源。

```json
{
  "skins": [{ "id": "spring", "species": "pet_xiuluosi", "name": "春日", "icon": "leaf" }]
}
```

执行 `arcadia-content skin check` 和 `arcadia-content pack --release`。通过网页或桌面端的「创意工坊 → 皮肤库 → 打开草稿」预览归档，按原项目类型发布。

独立发行可用 `arcadia-content skin init my-skins` 创建项目。环境也可通过 `"arcadiaSkinDependencies": { "@artist/spring": "1.2.0" }` 引用可选皮肤包，或指定 `file:candidates/guest.tgz` 随包分发。详情见宿主仓库 `docs/guides/content-presentation.md` 的“皮肤”。
