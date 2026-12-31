"""Generate Expedition's supported original trials from the local extracted XML tables.

From the workspace root:
  pnpm exec tsx scripts/verify-expedition.ts --trial-input /tmp/expedition.json
  python3 packages/expedition/scripts/generate-original-trials.py TABLE_DIR /tmp/expedition.json [audit.json]

TABLE_DIR is extract_tables.py output. Player and enemy levels are deliberately
ignored. Stat stages, HP, original cast counts and required forms still matter.
"""

import collections
import hashlib
import json
import re
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as xml
from pathlib import Path

tables = Path(sys.argv[1])
manifest = json.loads((tables / "manifest.json").read_text())
source_hash = "555d465fa2ab0b4d59bc0d0c69b641aaa0174af6a5083af7180ad6be2535cf83"
if manifest["sha256"] != source_hash:
    raise SystemExit("Unreviewed original client source")
for key, record in manifest["tables"].items():
    if hashlib.sha256((tables / (key + ".xml")).read_bytes()).hexdigest() != record["sha256"]:
        raise SystemExit(f"Original table does not match manifest: {key}")

if len(sys.argv) > 2:
    current = json.loads(Path(sys.argv[2]).read_text())
else:
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "standard.json"
        subprocess.run(
            ["pnpm", "exec", "tsx", "scripts/verify-expedition.ts", "--trial-input", str(path)], check=True
        )
        current = json.loads(path.read_text())
authored = {(form, skill): hint for form, skill, hint in current["authored"]}

moves = collections.defaultdict(set)
tips = collections.defaultdict(set)
pets = collections.defaultdict(list)
for m in xml.parse(tables / "moves.xml").iter("Move"):
    moves[m.get("ID")].add(m.get("Name"))
for m in xml.parse(tables / "hidden_moves.xml").iter("HideMove"):
    tips[m.get("ID")].add(m.get("Tips"))
for p in xml.parse(tables / "pets.xml").iter("Monster"):
    pets[p.get("ID")].append(p)


weather = {
    "雨天": "yutian",
    "晴天": "qingtian",
    "炎热": "yanre",
    "夜幕": "yemu",
    "暴风雪": "baofengxue",
    "古战场": "guzhanchang",
}


def resolve_move(name, learned):
    candidates = {
        skill
        for candidate in (name, name.removeprefix("技能"), name.removesuffix("技能"))
        for skill in learned[candidate]
    }
    return next(iter(candidates)) if len(candidates) == 1 else None


def condition(tip, learned):
    text = tip.rstrip("。.")
    level = re.match(r"等级(达到|到达|大于|不低于)(\d+)级(?:别)?[，,]\s*", text)
    rest = text[level.end() :] if level else text
    if match := re.fullmatch(r"获得(\d+)场战斗胜利", rest):
        return ["victories", int(match[1])]
    if match := re.fullmatch(r"在(?:试炼之战普通模式|勇士之战普通模式|双子之战)中获得(\d+)(?:次|场)胜利", rest):
        return ["victories", int(match[1])]
    if match := re.fullmatch(rf"在({'|'.join(weather)})(?:的)?(?:环境|状态)下(.+)", rest):
        field = "mark_global_" + weather[match[1]]
        task = match[2]
        if task in ("战胜对手", "击败对手"):
            return ["weatherDefeat", 1, field]
        if count := re.fullmatch(r"击败(?:在)?对手(\d+)次", task):
            return ["weatherDefeat", int(count[1]), field]
        if strike := re.fullmatch(r"使用(.+?)(?:击败|败)(?:不低于\d+级的)?对手(\d+)次", task):
            move = resolve_move(strike[1], learned)
            if move:
                return ["weatherDefeat", int(strike[2]), field, move]
        return None
    if match := re.fullmatch(r"经历(\d+)次战斗", rest):
        return ["battles", int(match[1])]
    if match := re.fullmatch(
        r"(?:自己体力低于|在自己的体力值低于)1/(\d+)(?:的情况下|时)击败对手(?:(\d+)次)?", rest
    ):
        return ["lowHpDefeat", int(match[2] or 1), "1/" + match[1]]
    if rest == "自己处于能力下降状态时击败对手":
        return ["loweredDefeat", 1]
    if rest == "自己物攻和特攻都强化到6级后战胜不低于60级的对手":
        return ["maxAttackDefeat", 1]
    if re.fullmatch(r"在自己满血状态下战胜不低于\d+级的精灵", rest):
        return ["fullHpDefeat", 1]
    if match := re.fullmatch(r"在一场(\d+)回合的战斗中获得胜利", rest):
        return ["roundVictory", 1, match[1]]
    if rest == "1次战斗中分别使用1次破防冲锋、蛮力冲锋后击败对手":
        return ["comboDefeat", 1, "skill_pofangchongzhuang", "skill_manlichongzhuang"]
    if rest == "战斗开始第1回合击败对手":
        return ["openingDefeat", 1]
    for kind, pattern in [
        ("direct", r"使用(.+?)击败(?:不低于\d+级的)?对手(\d+)次"),
        ("castVictories", r"在(\d+)场战斗中使用(.+?)并获得胜利"),
        ("casts", r"(?:学会)?(.+?)(?:技能)?后[，,]?(?:并且|再)使用(\d+)次"),
        ("casts", r"使用(.+?)(\d+)次"),
    ]:
        if not (match := re.fullmatch(pattern, rest)):
            continue
        name, count = match.groups()[::-1] if kind == "castVictories" else match.groups()
        if move := resolve_move(name, learned):
            return [kind, int(count), move]
    return None


# Form-local identity overrides reviewed against the original move's category,
# parameters and effect, including two distinct moves called 斗战之意.
original_ids = {
    ("pet_geerxike", "skill_yexingchongzhuang"): "10388",
    ("pet_gujialuosi", "skill_chuisizhenzha"): "10148",
    ("pet_leiaopade", "skill_douzhanzhiyi"): "12358",
    ("pet_leiaopade", "skill_douzhanzhinu"): "12359",
}
# The four conflicting records act as parallel alternatives in Expedition.
alternatives = {"12796", "11465", "10860", "11586"}
# The installed index already contains canonical IDs, including references to base
# moves from namespaced extensions. Never resolve a move outside this learnset.
data = {s["id"]: s for s in current["data"]}
marks = collections.defaultdict(list)
for key, value in current["marks"].items():
    marks[value["name"]].append(key)


def extended(text, learned, skill):
    rest = re.sub(r"^(?:等级(?:达到|到达|大于|不低于)60级别?[，,]\s*)+", "", text)
    n = re.search(r"(\d+)次$", rest)
    goal = int(n[1]) if n else 1

    def group(kind, names, amount=1):
        ids = [resolve_move(a, learned) for a in names]
        if all(ids) and skill not in ids:
            return [kind, amount, *ids]

    if "先使用伊特领域" in rest:
        domains = [k for k in learned if k and k.endswith("之领域")]
        if len(domains) == 1:
            return group("sequence", ["伊特领域", domains[0]])
        return None
    if m := re.fullmatch(r".*?(分别|依次)使用(?:1次)?(.+?)后(?:击败|战斗)对手", rest):
        return group("sequence" if m[1] == "依次" else "combo", m[2].split("、"))
    if m := re.fullmatch(r"一次战斗中使用5次(.+)后击败对手", rest):
        return group("sequence", [m[1]] * 5)
    if m := re.fullmatch(r"使用(.+?)，总和(\d+)次", rest):
        return group("sumCasts", m[1].split("、"), goal)
    if m := re.fullmatch(r"(?:分别|使用)(.+?)(?:各击败对手|击败对手各|分别击败对手|各|击败对手)(\d+)次", rest):
        if "、" not in m[1] and "和" not in m[1]:
            return group("direct", [m[1]], goal)
        return group("eachDirect" if "击败" in rest else "eachCast", re.split("[和、]", m[1]), goal)
    if m := re.fullmatch(r"在不使用(.+)的情况下击败对手\d+次", rest):
        return group("without", [m[1]], goal)
    if m := re.fullmatch(r"在.*?体力低于1/8.*?使用(.+)击败对手\d+次", rest):
        return group("lowDirect", [m[1]], goal)
    if m := re.fullmatch(r"每次都(先|后)手使用(.+)击败不低于60级的对手", rest):
        return group("firstDirect" if m[1] == "先" else "lastDirect", [m[2]])
    if m := re.fullmatch(r"(?:使?用)(.+?)(?:击?败|战胜)(?:对手)?\d+次", rest):
        return group("direct", [m[1]], goal)
    if m := re.fullmatch(r"累积使用(\d+)次(.+)", rest):
        return group("casts", [m[2]], int(m[1]))

    if rest == "经历50场战斗胜利":
        return ["victories", 50]

    if "满血" in rest:
        return ["fullHpDefeat", goal]
    if rest.startswith("在自身体力低于1/8"):
        return ["lowHpDefeat", goal, "1/8"]
    if rest.startswith("在第一回合"):
        return ["feat", goal, "opening"]
    if "被对手击败20次" in rest:
        return ["comeback", 21]
    if "雄性" in rest or "雌性" in rest:
        return ["feat", 50 if "50次" in rest else 1, "Male" if "雄性" in rest else "Female"]
    for token, key in [
        ("击败微弱属性的对手", "resisted"),
        ("对手处于能力下降", "foeDown"),
        ("速度下降", "slow"),
        ("对手具有强化", "foeUp"),
        ("对手处于能力提升", "foeUp"),
        ("自己处于能力提升", "up"),
        ("自己处于特防下降", "spdDown"),
        ("特攻强化", "attackUp"),
        ("特防强化", "defenseUp"),
        ("速度强化", "maxSpeed"),
        ("物攻等级达到6", "maxAtk"),
        ("不低于3/4", "healthy"),
        ("高于7/8", "almostFull"),
        ("3回合内", "fast"),
        ("致命一击", "crit"),
        ("怒气大于84", "highRage"),
        ("怒气小于16", "lowRage"),
        ("火系精灵", "Fire"),
        ("被对手一击秒杀", "oneShotLoss"),
        ("被处于能力强化", "boostLoss"),
        ("被体力低于75", "weakLoss"),
        ("秒杀对手", "oneShot"),
        ("先出手", "first"),
        ("后出手", "last"),
        ("后发出场", "switch"),
        ("高于150", "heavy"),
        ("大于100", "hard"),
        ("低于50", "light"),
        ("不良", "ailment"),
        ("空气值大于", "airHigh"),
        ("空气值小于", "airLow"),
        ("出现一次昏迷", "stunned"),
    ]:
        if token in rest:
            return ["feat", goal, key]
    if "击败" in rest and "使用" not in rest:
        labels = [
            k for k in marks if k and len(k) > 1 and k in rest and len(marks[k]) == 1 and "mark_" in marks[k][0]
        ]
        labels = [k for k in labels if not any(k != v and k in v for v in labels)]
        if labels:
            side = (
                "selfMark"
                if any(
                    t in rest
                    for t in [
                        "自己",
                        "自身",
                        "在具有",
                        "在元气盾",
                        "在魔鬼契约",
                        "在站立",
                        "在瞬步",
                        "在沉默游戏",
                    ]
                )
                else "foeMark"
            )
            return [side, 10 if rest.endswith("击败10") else goal, *[marks[k][0] for k in labels]]
    return condition(rest.replace("并使用", "再使用"), learned)


# XML has ordinary level-up rows for these moves. Pair the family's own
# setup, follow-through and climax instead of gating learning on level.
partners = {
    301: ["生命通道 生命洪流", "生命倒流 纯净之叶", "灵目之光 精华护体", "天草降临"],
    302: ["凝血 血脉激流", "血衣 血脉扩散", "血涌 沸血", "海天一色"],
    303: ["幻焰 幻空火", "怒焰爪 不灭烈焰", "疾火之速 幻灵突袭", "焚火天躯"],
    304: ["至寒 沁灵冻结", "寒风刺骨 寒冰锥", "霜灵 冰冻空间", "天寒地冻"],
    305: ["沙石皮肤 吸附流沙", "灵爪法咒 沙灵利爪", "沙灵风化 沙暴吞噬", "沙瀑百墓葬"],
    306: ["地震 地陷", "地月护甲 月灵反哺", "奴役 驾驭", "山崩地裂"],
    307: ["灵化 翼灵降临", "空之主宰 俯冲踩踏", "银月印记 独角穿刺", "七彩圣虹波"],
    739: ["踏风 强劲风", "逆流风 飓风卷", "瞳力 飓风劫", "飓风龙卷"],
    740: ["蚀附虫 寄虫杀", "虫玉 虫群侵蚀", "虫茧 虫净术", "蚀魂虫群"],
    741: ["复合力场 扭曲力场", "电场力 磁场力", "重力场 力场线", "曲速混沌"],
}
overrides = {
    "11615": ("sequence", 1, "盛放 绽放", "本形态没有反弹招式，改为蓄积盛放后绽放反击"),
    "10247": ("selfMark", 1, "mark_yanhuo", ""),
    "10204": ("feat", 10, "initiative", ""),
    "10033": ("blood", 1, "嗜血", ""),
    "10049": ("bomb", 1, "寄生炸弹", "原表要求用炸弹击败，爆炸归属受术者，改为成功施加后本人击倒该目标"),
    "10386": ("direct", 30, "蓄力冲撞", ""),
    "10861": ("damage", 1, "", "原作两万伤害超出常规敌队血量，改为单场造成千点体力伤害并获胜"),
    "10503": ("only", 1, "一根发丝 两根发丝", ""),
    "10568": ("fear", 1, "恶梦袭击", ""),
    "10400": ("combo", 1, "气概冲锋 气魄冲锋", ""),
    "10873": ("gain", 30, "mark_benghuai", ""),
    "11104": ("feat", 40, "Flying", ""),
    "11175": ("combo", 1, "流水圈", ""),
    "11176": ("combo", 1, "激流圈", ""),
    "11340": ("eachDirect", 15, "美食披风 特制披风", ""),
    "11493": ("anyMark", 30, "mark_yihaofengqiu mark_sanhaofengqiu mark_bahaofengqiu", ""),
    "11496": ("without", 30, "一号风球 三号风球 八号风球", ""),
    "11661": ("foeMark", 30, "mark_shuizhengqi", ""),
    "11726": ("combo", 1, "掷骰子 对对成双 一帆风顺 一掷千金", "取本形态四招骰子技，避开隐藏招式依赖"),
    "11770": ("bean", 30, "mark_xunjiedou mark_zhimingdou mark_shanbidou", ""),
    "11772": ("species", 1, "pet_kaniya", "原提示卡妮亚与表名不一致，选同音的冰晶矿场首领卡尼娅（127）"),
    "10680": ("sequence", 1, "飞雪 雪花飞舞", "暴风雪唯一施加招式为目标本身，改为接续两种降雪招式后击倒"),
    "11786": ("anyMark", 30, "mark_yijibingyao mark_erjibingyao mark_sanjibingyao", ""),
    "11829": ("gain", 30, "mark_linghunchuqiao", ""),
    "11802": ("castVictories", 20, "万圣狂欢宴", ""),
    "12798": ("combo", 30, "异能空间", "无同名环境，以本人开启空间后击倒代替"),
    "13075": ("direct", 20, "异维大爆发", ""),
    "13509": ("direct", 20, "神之幻影波", ""),
}


def objective_hint(kind, goal, args, text):
    names = [current["skills"][a]["name"] for a in args if a in current["skills"]]
    move = "、".join(names)
    if kind in ("selfMark", "foeMark", "anyMark", "bean", "gain"):
        labels = ("或" if kind in ("anyMark", "bean") else "和").join(current["marks"][a]["name"] for a in args)
        if kind == "gain":
            return "获得" + labels
        if kind == "bean":
            return "带有" + labels + "时获胜"
        return ("对手" if kind == "foeMark" else "自身") + "带有" + labels + "时击倒对手"
    if kind == "feat":
        if args[0] == "maxAtk":
            return "物攻强化至6级时击倒对手"
        return (
            re.sub(
                r"(?:(?:等级(?:达到|到达)60级，)|(?:等级)?不低于60级的|\d+次$|50次|一次等级|^战胜一次(?=[雄雌]))",
                "",
                text,
            )
            .replace("战胜一次", "击倒")
            .replace("10次战斗都率先出手", "率先出手")
            .replace("与飞行系精灵战斗40次", "与飞行系精灵交战")
        )
    return {
        "species": "击倒卡尼娅",
        "victories": "参战并获胜",
        "blood": "用嗜血将自身体力降至1点后结束战斗",
        "bomb": "施加寄生炸弹后击倒同一对手",
        "reflect": "用" + move + "的反弹伤害击倒对手",
        "combo": "同一战使用" + move + "后击倒对手",
        "sequence": "同一战依次使用" + " → ".join(names) + "后击倒对手",
        "only": "仅依次使用" + move + "击倒对手",
        "eachCast": "分别使用" + move,
        "eachDirect": "分别用" + move + "击倒对手",
        "sumCasts": "合计使用" + move,
        "castVictories": "使用" + move + "并获胜",
        "without": "不使用" + move + "击倒对手",
        "lowDirect": "体力低于1/8时用" + move + "击倒对手",
        "firstDirect": "先手用" + move + "击倒对手",
        "lastDirect": "后手用" + move + "击倒对手",
        "fear": "用" + move + "使对手害怕后击倒对手",
        "comeback": "被对手击倒20次后再参战获胜",
        "damage": "单场造成至少1000点体力伤害并获胜",
    }[kind]


extra = []
audit = []
unresolved = []

rows = []
stats = collections.Counter()
for p in current["species"]:
    if p.get("battleOnly"):
        continue
    species = p["id"]
    name = current["names"].get(species, {}).get("name")
    forms = [q for q in pets[str(p.get("num"))] if q.get("DefName") == name]
    learned = collections.defaultdict(set)
    for m in p["learnable_skills"]:
        skill = m["skill_id"]
        learned[current["skills"].get(skill, {}).get("name")].add(skill)
    normal = [m["skill_id"] for m in p["learnable_skills"] if not m["hidden"]]
    for m in p["learnable_skills"]:
        if not m.get("hidden"):
            continue
        skill = m["skill_id"]
        name = current["skills"].get(skill, {}).get("name")
        if len(forms) != 1:
            raise ValueError(("Expected one original form", species, p["num"]))
        if len(learned[name]) != 1 and (species, skill) not in original_ids:
            raise ValueError(("Ambiguous local skill", species, skill, name))
        ids = {
            a.get("ID")
            for q in forms
            for a in q.findall("./LearnableMoves/Move")
            if name and name in moves[a.get("ID")] and a.get("ID") in tips
        }
        override = original_ids.get((species, skill))
        if override:
            if not any(a.get("ID") == override for q in forms for a in q.findall("./LearnableMoves/Move")):
                raise SystemExit(f"Invalid original identity override: {species}/{skill}")
            ids = {override}

        reason = ""
        if not ids:
            levels = {
                (a.get("ID"), int(a.get("LearningLv")))
                for q in forms
                for a in q.findall("./LearnableMoves/Move")
                if (
                    name in moves[a.get("ID")]
                    or (p["num"], name, a.get("ID"), data[skill]["power"]) == (741, "原神", "17361", 200)
                )
                and a.get("LearningLv")
            }
            if len(levels) != 1:
                raise ValueError((species, skill, levels))
            original, level = levels.pop()
            texts = {f"{level}级学习"}
            reason = "原表仅列升级学习，改用本系组合或必杀实战"
        else:
            if len(ids) != 1:
                raise ValueError((species, skill, ids))
            original = ids.pop()
            texts = {tip.rstrip("。.") for tip in tips[original]}
        if len(texts) > 1 and original not in alternatives and original != "10597":
            raise ValueError(("Unreviewed alternative", species, skill, texts))
        level_reason = reason
        for text in sorted(texts):
            reason = level_reason
            spec = condition(text, learned)
            if original == "18541" and p["num"] == 2564 and text == "2021级学习":
                # 星刃斩 has no HideMove rule. Match the other level-only adaptations.
                reason = "原表仅列2021级学习，改用星之锁接流刃转灭"
                spec = ["sequence", 1, resolve_move("星之锁", learned), resolve_move("流刃转灭", learned)]
            if original in overrides:
                spec = None
            if original in ("11047", "11031"):
                spec[0] = "reflect"
                spec.append(
                    "effect_mark_reflect_half_attack_hp_loss_max_284_"
                    + (
                        "drain_opponent_rage_10_and_consume"
                        if original == "11047"
                        else "add_15_rage_and_remove_self"
                    )
                )
            if "普通模式" in text or "双子之战" in text:
                reason = "标准远征没有该副本，沿用胜场次数"

            if (
                spec is None
                and (species, skill) in authored
                and original
                in {
                    "10017",
                    "10189",
                    "10534",
                    "10597",
                    "10925",
                    "11324",
                    "10741",
                    "10742",
                    "11234",
                    "12335",
                    "13375",
                    "13637",
                    "14332",
                    "14333",
                    "14334",
                    "14335",
                }
            ):
                if text == "无法领悟":
                    stats["contradictory exclusion"] += 1
                    continue
                audit.append(
                    [
                        species,
                        skill,
                        original,
                        text,
                        ["authored", authored[species, skill]],
                        "专属试炼" if original in ("10925", "10017") else "",
                    ]
                )
                stats["authored"] += 1
                continue
            if not spec:
                if reason:
                    names = dict(zip([65, 70, 75, 80], partners[p["num"]]))[level].split()
                    spec = [
                        "castVictories" if level == 80 else "sequence",
                        3 if level == 80 else 1,
                        *[resolve_move(a, learned) for a in names],
                    ]
                elif original in overrides:
                    kind, amount, names, reason = overrides[original]
                    args = names.split()
                    if kind not in ["species", "feat", "gain", "anyMark", "foeMark", "selfMark", "bean"]:
                        args = [resolve_move(a, learned) for a in args]
                    spec = [kind, amount, *args]
                else:
                    spec = extended(text, learned, skill)
            if spec and (None in spec or skill in spec[2:]):
                raise ValueError((species, skill, spec))
            if not spec:
                unresolved.append(
                    (
                        original,
                        current["names"][species]["name"],
                        name,
                        text,
                        " ".join(current["skills"][a]["name"] for a in normal),
                    )
                )
                continue
            kind, goal, *args = spec
            if reason or kind in [
                "blood",
                "bomb",
                "reflect",
                "only",
                "damage",
                "fear",
                "gain",
                "anyMark",
                "bean",
                "feat",
                "sumCasts",
                "eachDirect",
                "eachCast",
                "sequence",
                "combo",
                "without",
                "lowDirect",
                "firstDirect",
                "lastDirect",
                "foeMark",
                "selfMark",
                "comeback",
            ]:
                extra.append(
                    [
                        species,
                        skill,
                        int(original),
                        kind,
                        goal,
                        args,
                        objective_hint(kind, goal, args, text),
                        reason,
                    ]
                )
            else:
                rows.append([species, skill, int(original), *spec])
            stats[kind] += 1
            audit.append([species, skill, original, text, spec, reason])
for row in unresolved:
    print(*row)
if unresolved:
    raise SystemExit(len(unresolved))
output = Path("packages/expedition/src/standard/originalTrials.generated.ts")
with output.open("w") as file:
    print("// Generated by packages/expedition/scripts/generate-original-trials.py.", file=file)
    print(f"// ClientAppDLL.swf SHA-256: {source_hash}", file=file)
    print("export const originalTrials = [", file=file)
    for row in sorted(rows):
        print("  " + json.dumps(row, ensure_ascii=False) + ",", file=file)
    print("] as const", file=file)
    print("export const objectives = [", file=file)
    for row in sorted(extra):
        print("  " + json.dumps(row, ensure_ascii=False) + ",", file=file)
    print("] as const", file=file)
subprocess.run(["pnpm", "exec", "prettier", "--write", str(output)], check=True)
if len(sys.argv) > 3:
    Path(sys.argv[3]).write_text(json.dumps(audit, ensure_ascii=False))
print(dict(stats))
