# 数据包

## 进化等级

`content-groups.yaml` 中每条 `kind: evolution` 关系的 `level` 取自前置形态的 `EvolvingLv`。分支分别记录等级。等级是进化门槛，尼禄等形态还需要对应道具。

在仓库根目录运行 `python3 scripts/generate-base-growth.py <PetConfig__petXmlClass.xml 路径>` 可从原客户端精灵表更新等级。脚本按基础包种族编号核对前后形态。

## 关于命名规范

### 内容文件

从精灵系列查找内容。例如，迪兰一系的种族、专属技能和印记都在 `data/groups/dilan/`，分别见 `species.0000.yaml`、`skills.yaml` 和 `marks.yaml`。特性和纹章也在该系列的印记文件中。跨系列共用的技能和印记在 `data/shared/`，暂未确认归属的旧条目在 `data/unassigned/`。

迪兰的表现绑定在 `data/presentations/groups/dilan.yaml`，专属资源在 `data/resources/groups/dilan.yaml`。共享素材在 `data/resources/shared/`。例如，共用的 `03_2_002.mp3` 在 `skill-sfx/03.yaml`，`skillVfx:03_2_002` 在 `skill-vfx/03.yaml`。纯数字文件名的共享音效在 `skill-sfx/numeric-ids.yaml`。同一素材只声明一次，使用它的对象在表现文件里引用已有 ID。例如「拍打」和「弱点攻击」都写 `sfx: skillSound:03_1_002`。「迪休拉之怒」有独立音效 `10017.mp3`，即使多个系列学会该技能，也共用这条技能表现。

特性图标使用素材库的 `png/feature/<Features>.png`，纹章图标使用 `png/emblem/<emblemID>.png`。特性编号取自精灵表，纹章编号取自图鉴表。多个形态共用印记时，先核对名称和效果。例如伊特的「重击」使用 `300039.png`，其他进化形态的专属纹章各有编号。在资源文件中登记 `mark:<印记 ID>` 和 PNG 的 SHA-256，并在对应表现的 `icon` 中引用该资源。

新增系列技能或印记文件时，在 `pack.json` 的 `data.skills` 或 `data.marks` 登记路径。表现和资源目录递归读取。

系列专属效果在 `src/effects/groups/<group>/`，通用效果在 `src/effects/shared/<mechanic>/`，两者共用同一个效果 ID 目录；技能和印记的 `effect` 字段继续通过稳定 ID 引用效果。旧效果 YAML 只作为回归测试夹具保留，不随基础内容包分发。

种族、技能和印记的命名约定如下。

### 效果以外的对象

类型[_子类型]*名称[*附加信息/派生形态]

其中名称为原对象的中文名的拼音缩写,仅使用 小写字母、数字、下划线。

```example:plaintext
pet_dilante #精灵-迪兰特
pet_ailudake_form_desert #精灵-埃鲁达克-形态-沙漠
pet_xiaoxiaokui #精灵-小小葵
pet_xiaoxiaokui_1 #精灵-笑笑葵 这俩精灵谐音就只能这样了
skill_fenlitupo #技能-奋力突破
mark_yinyueyinji #印记-银月印记
mark_status_burn #印记—不良状态-烧伤
```

### 效果

effect*关联印记/技能名\_timing*效果简述

```example:plaintext
effect_burn_damage #烧伤-造成伤害
effect_fenlitupo_addyishang #奋力突破-添加易伤印记
```

## 技能效果中的能力值

按物攻、物防、特攻、特防或速度换算附伤、回复量、威力、连击次数，或判断固定数值门槛时，使用 `ownerPetValues.statWithoutStages('atk')` 或 `targets.ownerPet.first().attribute('atk', { ignoreStageStrategy: 'all' })`。该读法保留印记直接提供的点数和百分比修正，忽略强化与弱化。例如物攻 550、强攻加 35 点时，超过 500 的附伤为 85 点，物攻等级变化不会改变这部分伤害。

比较双方当前能力或选择当前最高能力时使用 `pet.stat` 或不带选项的 `.attribute('atk')`。只忽略强化或弱化时可分别指定 `positive` 或 `negative`。读取选项只影响这一次取值，技能本身的攻防结算由技能的无视等级策略决定。

## 效果复用 TODO

- [ ] 为只差数值的官方效果提供可复用实现。保留两种写法：技能和印记可用 `effect:` 直接引用稳定 ID，也可用 `behaviors:` 挂载包导出的实现，按需传参。
  - [音波层数](src/effects/shared/marks/mark-applications/sound-waves.ts)已共用一个函数。优先考虑让工坊技能也能传入基础层数，并继续受音波纹章的 `+5` 层修正。
  - [命中回怒](src/effects/shared/actions/instant-literals.effect.ts)的 10、15、20、25、35 点可共用按数值构建的效果。30 点的变体在未命中时也触发，保留其触发条件。

## FAQ

### 为啥用字符串？

原版的数字id到后期十分混乱，甚至有一个数字id塞三四个技能的情况，唯一的优势就是在做excel的时候能看的干净一点，同一只精灵的一系列技能能放在一起。

而使用字符串，配合命名约定能显著提升可读性、维护性和协作效率，同时也能简化代码的实现，因此不再遵循原版的规范。

### 为啥用拼音？

原作是纯中文字符串的。如果让我自己从头做的话当然会取个英文名的吧。我嫌每个重新取个名字太麻烦了。
