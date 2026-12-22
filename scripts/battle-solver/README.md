# 离线战斗求解器

从仓库根目录运行。首次使用或修改引擎、内容包后先执行 `pnpm build:package`。输入为进入战斗后、首次启动引擎前的远征 Journey JSON 或同版本完整 Checkpoint JSON。存档中的队伍、首发、体力和资源沿用远征入口。已有战斗快照的中途存档不适用。

## 对照和求解

```sh
pnpm battle:solve --runs 8 --jobs 2 ./cases/*.json > /tmp/reference.jsonl
pnpm battle:solve --runs 8 --jobs 2 --variant ./candidate.ts ./cases/*.json > /tmp/candidate.jsonl
pnpm battle:solve --trace --branches 32 ./cases/one.json > /tmp/search.jsonl
```

- 默认只跑原生 offensive 策略，分支预算为零。每个进程只装载一次内容包。大批量优先放进同一条命令，`--jobs` 跨存档和种子并行，各进程独占一份内容目录和引擎对象。小批量通常用一个进程即可。
- 每个输入的第 0 场使用原始战斗种子。余下场次用 `sensitivity-路线种子-序号`，可用 `--seed` 单独复现。重复种子实验不能增加独立队伍数量。
- 每局输出一行 JSON，按 `file`、`run` 和 `seed` 配对，检查内容摘要 `digest` 和错误行。并行时可按 `index` 恢复输入顺序。摘要只标识基础内容环境，候选代码和存档请另行留版。每行 `baseline` 是玩家视角结果，`moves` 是输入序列，`opponentMoves` 是对手实际施放。加 `--trace` 记录按顺序发生的攻击、失败、损血、治疗、印记和怒气事件。
- `--branches N` 对负局或平局最多试 N 个替代动作，默认每条分支只改变一个决策，之后继续原玩家策略。先试阵亡换宠，再从后向前试其他窗口，同窗口优先技能。备选由引擎合法操作生成，包含可用的战斗道具动作。首次找到胜局就停止。没有找到胜局不能推断无解，固定种子的解也不保证换种子后有效。
- `attempts` 记录分支与结果。用下标从 0 开始的 `index` 定位父轨迹中被替换的动作，第一层对应 `baseline.moves[index]`。换人也会产生输入，输入序号与回合数不同。`solution` 只包含完整重放核验过的胜局，统计 AI 胜率时只用 `baseline.result`。默认每局最多 160 次玩家输入，可用 `--max-inputs` 调整。超限为 timeout，执行错误输出 error 并以非零状态退出。
- `stats` 包括整局求解耗时、快照数量、恢复耗时、分支跳过的前缀输入数和真实执行的输入数（包含校验）。耗时不计内容环境初始化。仅在需要搜索时重跑基线，保存预算内的决策快照。重跑必须和基线一致。默认省略逐事件客户端状态投影，用 `--full-events` 对照。所有胜解都会在完整模式下从头按动作重放，检查结果、回合、双方体力、动作和开启的事件追踪。

从单局搜索结果提取动作，再按原始配置复盘。若搜索时使用候选或指定种子，复盘也传入相同参数。

```sh
node -e 'const r=JSON.parse(require("fs").readFileSync("/tmp/search.jsonl","utf8")); console.log(JSON.stringify((r.solution??r.baseline).moves))' > /tmp/moves.json
pnpm battle:solve --replay /tmp/moves.json --trace ./cases/one.json
```

## 迭代 AI

`--variant` 加载明确指定的本地可信 TypeScript 模块，拥有 Node 权限。不要执行来历不明的代码。输入存档不能指定模块。以下示例放在仓库根目录，通过替换策略的 decide 保留原有等级和技能槽规则。

```ts
import { expeditionExtension } from './packages/expedition/src'
import type { Variant } from './scripts/battle-solver/expedition'

const policies = { ...expeditionExtension.policies }
const base = policies['expedition/underworld']
policies['expedition/underworld'] = {
  ...base,
  decide(ctx) {
    // 仅使用公开视图和合法动作，在此替换候选决策。
    return base.decide(ctx)
  },
}
export default { extension: { ...expeditionExtension, policies } } satisfies Variant
```

可用 `player` 替换玩家基线策略，或用 `input(input, journey)` 返回实验专用的 HostBattleInput。每场使用独立存档副本。策略优先从决策上下文、原生印记和公开历史读取状态。若实验另有外部记忆，用 `wrap(scenario)` 包装 create、snapshot 和 restore，同步初始化、保存、恢复该记忆。快照在玩家策略消耗同分随机数之前创建。不能跨分支共享可变状态。

非远征对局可以直接使用 `solver.ts` 的 `solve(nativeScenario(host, input), options)`。要求 A 席手动输入、B 席控制器、关闭计时器、固定战斗种子。从原生对战开始，跳过组队和联网会话。离线快照只用于本次搜索。协议和客户端重连仍走普通完整模式。

测试可运行 `pnpm --dir packages/battle exec vitest run test/engine/offline-solver.test.ts`。

## 多步搜索和跨种子检验

```sh
pnpm -s battle:solve --variant ./candidate.ts --branches 36 --depth 3 --width 3 \
  --training 4 --holdout 12 --candidates 3 --jobs 2 ./cases/*.json > /tmp/beam.jsonl
```

每条路线最多干预 depth 次，每次只改上一次干预之后的输入。branches 是各层共享的分支总上限，按剩余层数和本层父路线分摊，不含基线、重建、重放和跨种子检验。优先阵亡换人，非末层先试早期窗口，末层先试末期窗口。按对面剩余总 HP 从低到高保留最多 width 条可扩展路线（默认 3）。只有入选父路线需要重建并为待试窗口取快照。首胜即停，可能错过先防守或铺垫的解。结果不保证最短或最优。

每个 attempts 条目的 edits 记录完整干预序列。验证时优先选胜局，再看敌方剩余体力和干预次数，排除超时，最多取 candidates 条。按己方精灵 ID、输入窗口和该窗口第几次出现依次匹配。动作仍合法才执行，否则继续原策略，后续规则不会越过未执行的一步。替代决策不消耗原策略的同分随机数。rows.applied 是实际触发次数。规则只适合相同存档，不保证不同战况下仍合理。

training 和 holdout 需一起使用，不能搭配 runs 多场、seed 或 replay。每个存档的训练、留出种子分别按 solver-training-路线种子-序号、solver-holdout-路线种子-序号生成，从 0 开始。训练按胜场多、超时少、平局多、敌方余血少、干预少排序，冻结最优候选再跑留出组。即便候选弱于原策略也报告。若无候选，只报告对照。比较 validation.holdout 下 baseline 和 challenger 的同种子结果。重复命令会复用留出集，后续调参需另备独立测试集。

可传 --plans /tmp/bank.json 代替搜索预算，文件为以 path 为键、候选 edits 数组列表为值的 JSON 对象。每条路线只放一个候选可固定策略。不同 Boss 方案分别训练可能选出不同动作，做单因素对照时应固定玩家策略。用下面的命令提取已选规则。

```sh
node --input-type=module -e '
import {readFileSync} from "node:fs"
const rows=readFileSync("/tmp/beam.jsonl","utf8").trim().split("\n").map(JSON.parse)
console.log(JSON.stringify(Object.fromEntries(rows.map(r=>[r.path,r.validation.holdout.challenger ? [r.validation.holdout.challenger.plan] : []]))))
' > /tmp/bank.json
```

## 远征成长阶段的 PvP 配招对照

在成长脚本中从已加载的环境读取推荐。每个环境创建一次索引，在开放的路线窗口里、决定首发和出发之前逐个队员执行。已有战斗存档不会自动换招。

```ts
import { presetBaseline, equipFromPreset } from './loadout'

const recommend = presetBaseline(env.data.presets ?? [])
// 在普通路线窗口内，evaluate 使用对照组相同的招式强度与怒耗预览。
for (const member of journey.run.team) {
  const preset = recommend(content, journey, member, road)
  equipFromPreset(content, road, member, preset, id => evaluate(member, id))
}
```

当前形态没有推荐时沿远征进化链向后查找。每次选一套，按已携带及当前逐招可合法装备的推荐技能数量排序，同分优先保留已有技能，再按内容顺序。逐招可用不保证能同时装齐。只参考 skills，不改培养、特性、纹章或遗传，不自动花回忆资源。空位优先装备推荐，其余沿用进攻评分补足。替换时保护选中的推荐招，保留至少一招预览怒耗不超过 20 且对当前对手有效的攻击。所有实际变更走原生路线动作。

这是用于比较的启发式策略。需要同时记录沿途失败、超时、到达终局的队伍和实际选招，避免只统计成功进入 Boss 战的样本。可运行 `pnpm exec tsx --test scripts/battle-solver/loadout.test.ts` 验证推荐筛选。

## 直接生成终局队伍

```sh
pnpm -s battle:teams --boss both --count 100 --seed baseline --out /tmp/endgame > /tmp/teams.jsonl
pnpm -s battle:solve --jobs 3 /tmp/endgame/*.json > /tmp/results.jsonl
```

count 是每个结局的队伍数。可单选 satan 或 joseph。输出目录中每份 Journey 都经过存档恢复和原生战斗入口校验，重名时拒绝覆盖。更换 AI 方案时复用同一批文件。两条故事的路线种子不同，同序号不代表同一队。

生成器不执行沿途战斗。按合法路线前 40 站的野生遭遇抽取三个不同家族，假设捕获成功，与初始三宠一起升到 100 级，满血、零学习力，沿用实际初始和野生个体值及性格。优先采用一套 PvP 推荐，候选限普通等级招和入队已带招，优先保证低怒攻击。不模拟逐级替换、商店账本或隐藏技能试炼。

资源参考五份早期终局样本。遗物总计 31–35 层，含里程碑、两层接力棒和按样本频数抽取的 0–2 层怒气电池，假设换首发。目标 5–6 个纹章、4–10 个招式宝石、0–2 个搭档宝石，使用原生奖励目标与效果。其余遗物按稀有度权重抽取。适合对照选招策略，不能估计真实跑图通关率。运行 `pnpm exec tsx --test scripts/battle-solver/generate.test.ts` 验证两条故事。

## 玩家主动选招对照

```sh
pnpm -s battle:solve --player offensive --trace --jobs 3 --variant ./candidate.ts /tmp/endgame/*.json > /tmp/offensive.jsonl
pnpm -s battle:solve --player tactical --trace --jobs 3 --variant ./candidate.ts /tmp/endgame/*.json > /tmp/tactical.jsonl
```

显式 --player 覆盖候选模块的 player，省略时保留模块设置或默认进攻策略。选择同时适用于主局、搜索中未干预的输入及跨种子验证。两组应核对输入文件、内容摘要、候选版本与种子，用 baseline 统计胜负。开启追踪时 windows 与 moves 一一对应，turn 是输入前引擎回合计数，hp 是当时在场精灵的体力，可据此区分阵亡接替与主动换宠。

tactical 为终局研究用的玩家策略，使用公开决策视图和合法动作。按印记、属性、怒气、先制、技能组合和对手阶段选择行动，结合速度与双防估计换宠收益。满怒代表有机会使用必杀，沙魄、实验撒旦的变身印记等提供额外信号。策略不访问对方已提交的指令或未来随机数，也不在普通对局中搜索未来。估分复用远征 scoreMove，胜负、命中、伤害和状态都由原生引擎结算。

通过本地 variant 的 player 传入 tacticalPolicy({ combos: false })、tacticalPolicy({ switches: false }) 或 tacticalPolicy({ signals: false }) 可做消融，此时省略 --player。分别关闭专项技能组合评分、主动换宠规则、爆发与收割风险信号，保留阵亡接替评分。关闭主动换宠规则时，无有效技能的通用回退仍可能换宠。测试运行 pnpm exec tsx --test scripts/battle-solver/tactics.test.ts。

在本地 variant 的 player 中使用 `tacticalPolicy({ actionValue: true })` 可开启行动收益实验，默认关闭以保留原对照。求解器会为该策略开启公开历史。策略用最近两回合自身单回合承伤的较大值（对方有血衣且两回合均受伤时取均值）、速度估计和公开预告，判断强化、削弱、破防、治疗、先制和换宠的收益。缺少承伤记录时按对方等级和属性估算。估计不模拟未来分支，也不保证能活到下一次行动。配对比较时固定队伍、首发和战斗种子。
