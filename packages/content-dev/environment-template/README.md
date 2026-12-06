# 独立环境源项目

在 `package.json` 的 `arcadiaEnvironment` 中编写规则，在 `dependencies` 中选择内容包。用 `debug/teams/` 的测试队伍验证本环境。

- [创建、依赖、检查及试玩](skills/arcadia-content-authoring/SKILL.md)
- [提交与同步源码](skills/arcadia-content-git/SKILL.md)
- [验证并发行环境](skills/arcadia-content-release/SKILL.md)
- [工坊封面及申请收录](skills/arcadia-content-authoring/references/workshop.md)

已有项目可使用已安装 SDK 的 `author_reference`。要更新本地技能文件，参见[增量更新步骤](skills/arcadia-content-authoring/references/tool-workflows.md#refresh-an-existing-project)。

## 随环境安装皮肤

在 `package.json` 顶层添加 `"arcadiaSkins": "skins.json"`，设置包名、版本和 `license`。将素材放入 `assets/`，在 `data/resources/` 声明资源。根目录的 `skins.source.json` 使用这些资源 ID。以下示例引用杯赛头像。

```json
{
  "skins": [{ "id": "cup", "species": "pet_xiuluosi", "name": "杯赛", "icon": "cup-icon" }]
}
```

运行 `arcadia-content skin check` 校验资源，再用 `arcadia-content pack` 打包。环境也可以通过顶层 `"arcadiaSkinDependencies": { "@artist/spring": "1.2.0", "guest": "file:candidates/guest.tgz" }` 引用独立皮肤包。客户端跳过无法取得的可选皮肤。
