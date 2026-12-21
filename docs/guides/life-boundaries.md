# 生命损失与分格

在 BattleOpening.pets[id].life 中声明规则。旧执行端的开战对象采用严格校验，会拒绝不认识的 life 字段。远征本地对局在构造输入时声明规则。不要把只带 UI 刻度的旧对局当作启用了保护的对局。

```ts
const life = {
  divisions: 10,
  points: [8, 5, 2],
  stops: [5],
  carryPercent: 50,
  protectAssignments: true,
}
```

省略 points 时取所有内部分界点。每点对应向下取整的最大生命乘以点编号再除以 divisions。最大生命变化保留编号。minimum 为最低剩余生命，limit 为每次损失上限。到达分界点即击破，stops 清空本次余量，下一次可以继续扣血。回血不恢复分界点。原生 Pet.restoreBoundaries 可重置全部或指定编号。

数值修正及 setDamageThreshold 先于替代。每轮按转移或转治疗、防止、普通盾、致死保护依次尝试，同组按优先级降序，同优先级保持注册顺序。成功后重新求值。普通盾按目标印记列表顺序预扣，跳过失效、压制和已处理的盾。无法预扣的盾不吸收伤害。失败的整次结算不提交扣费。提交后通知消耗，再移除仍耗尽的印记。条件防止和次数支付使用替代规则，不声明 isShield。物理及特殊攻击默认消耗普通盾，穿盾和效果伤害保留原策略。

每段独立计算。dealtDamage 是替代后的伤害，hpLoss 是实际损失。启用规则时两者之差为 life.limited 加 life.overkill。前者包含衰减及限制，后者仅计余量超过生命的部分。已有 preventedDamage 包含 shieldAbsorbed，不可重复相加。

内容效果在提交后的 OnDamage 通过 contexts.damageResult 读取 life?.breaks。每段只有一次受伤通知，按高到低遍历每个击破记录。before 和 after 是跨点时衰减前后的余量。直接赋值及处决在 protectAssignments 开启时仅对下降量应用规则，不合成伤害、消耗盾或触发受伤反应。变身和训练调试仍使用各自的生命更新路径。

## 护盾颜色

在 `data/presentations/` 的印记表现记录中填写六位十六进制颜色，与 `icon` 同级。已有表现记录时直接补充字段。

```yaml
- id: marks.guard
  target: { kind: marks, id: guard }
  shieldColor: '#F5B942'
```

只显示生效中的数值盾。未指定颜色时使用冰蓝色。按结算顺序从外向内排列，相邻同色合并，数字显示总容量。颜色不改变吸收规则。
