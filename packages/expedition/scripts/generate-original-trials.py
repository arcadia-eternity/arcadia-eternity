"""Generate Expedition's supported original trials from the local extracted XML tables.

Run from the workspace root with the extract_tables.py output directory as argv[1].
"""
import collections
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import xml.etree.ElementTree as xml

tables = Path(sys.argv[1])
manifest = json.loads((tables / 'manifest.json').read_text())
source_hash = '555d465fa2ab0b4d59bc0d0c69b641aaa0174af6a5083af7180ad6be2535cf83'
if manifest['sha256'] != source_hash:
    raise SystemExit('Unreviewed original client source')
for key, record in manifest['tables'].items():
    if hashlib.sha256((tables / (key + '.xml')).read_bytes()).hexdigest() != record['sha256']:
        raise SystemExit(f'Original table does not match manifest: {key}')

current = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', """
import {readFileSync,readdirSync} from 'node:fs'
import {parse} from 'yaml'
const p = 'packs/base/'
const load = f => parse(readFileSync(p + f, 'utf8'))
const files = readdirSync(p + 'data/groups', {recursive:true}).filter(f => /species\\..*\\.yaml$/.test(f))
console.log(JSON.stringify({
  skills: load('locales/zh-CN/skill.yaml'),
  names: load('locales/zh-CN/species.yaml'),
  species: files.flatMap(f => load('data/groups/' + f)),
}))
"""]))
moves = collections.defaultdict(set)
tips = collections.defaultdict(set)
pets = collections.defaultdict(list)
for m in xml.parse(tables / 'moves.xml').iter('Move'):
    moves[m.get('ID')].add(m.get('Name'))
for m in xml.parse(tables / 'hidden_moves.xml').iter('HideMove'):
    tips[m.get('ID')].add(m.get('Tips'))
for p in xml.parse(tables / 'pets.xml').iter('Monster'):
    pets[p.get('ID')].append(p)


weather = {
    '雨天': 'yutian', '晴天': 'qingtian', '炎热': 'yanre', '夜幕': 'yemu',
    '暴风雪': 'baofengxue',
}


def resolve_move(name, learned):
    candidates = {skill for candidate in (name, name.removeprefix('技能'), name.removesuffix('技能'))
                  for skill in learned[candidate]}
    return next(iter(candidates)) if len(candidates) == 1 else None


def condition(tip, learned):
    text = tip.rstrip('。.')
    level = re.match(r'等级(达到|到达|大于|不低于)(\d+)级(?:别)?[，,]\s*', text)
    rest = text[level.end():] if level else text
    if match := re.fullmatch(r'获得(\d+)场战斗胜利', rest):
        return ['victories', int(match[1])]
    if match := re.fullmatch(r'在(?:试炼之战普通模式|勇士之战普通模式|双子之战)中获得(\d+)(?:次|场)胜利', rest):
        return ['victories', int(match[1])]
    if match := re.fullmatch(r'在(雨天|晴天|炎热|夜幕|暴风雪)(?:的)?(?:环境|状态)下(.+)', rest):
        field = 'mark_global_' + weather[match[1]]
        task = match[2]
        if task in ('战胜对手', '击败对手'):
            return ['weatherDefeat', 1, field]
        if count := re.fullmatch(r'击败(?:在)?对手(\d+)次', task):
            return ['weatherDefeat', int(count[1]), field]
        if strike := re.fullmatch(r'使用(.+?)(?:击败|败)对手(\d+)次', task):
            move = resolve_move(strike[1], learned)
            if move:
                return ['weatherDefeat', int(strike[2]), field, move]
        return None
    if match := re.fullmatch(r'经历(\d+)次战斗', rest):
        return ['battles', int(match[1])]
    if match := re.fullmatch(r'(?:自己体力低于|在自己的体力值低于)1/(\d+)(?:的情况下|时)击败对手(?:(\d+)次)?', rest):
        return ['lowHpDefeat', int(match[2] or 1), '1/' + match[1]]
    if rest == '自己处于能力下降状态时击败对手':
        return ['loweredDefeat', 1]
    if rest == '自己物攻和特攻都强化到6级后战胜不低于60级的对手':
        return ['maxAttackDefeat', 1]
    if re.fullmatch(r'在自己满血状态下战胜不低于\d+级的精灵', rest):
        return ['fullHpDefeat', 1]
    if match := re.fullmatch(r'在一场(\d+)回合的战斗中获得胜利', rest):
        return ['roundVictory', 1, match[1]]
    if rest == '1次战斗中分别使用1次破防冲锋、蛮力冲锋后击败对手':
        return ['comboDefeat', 1, 'skill_pofangchongzhuang', 'skill_manlichongzhuang']
    if rest == '战斗开始第1回合击败对手':
        return ['openingDefeat', 1]
    for kind, pattern in [
        ('direct', r'使用(.+?)击败(?:不低于\d+级的)?对手(\d+)次'),
        ('castVictories', r'在(\d+)场战斗中使用(.+?)并获得胜利'),
        ('casts', r'(?:学会)?(.+?)(?:技能)?后[，,]?(?:并且|再)使用(\d+)次'),
        ('casts', r'使用(.+?)(\d+)次'),
    ]:
        if not (match := re.fullmatch(pattern, rest)):
            continue
        name, count = match.groups()[::-1] if kind == 'castVictories' else match.groups()
        if move := resolve_move(name, learned):
            return [kind, int(count), move]
    return None


# Form-local identity overrides reviewed against the original move's category,
# parameters and effect, including two distinct moves called 斗战之意.
original_ids = {
    ('pet_geerxike', 'skill_yexingchongzhuang'): '10388',
    ('pet_gujialuosi', 'skill_chuisizhenzha'): '10148',
    ('pet_leiaopade', 'skill_douzhanzhiyi'): '12358',
    ('pet_leiaopade', 'skill_douzhanzhinu'): '12359',
}
# The four conflicting records act as parallel alternatives in Expedition.
alternatives = {'12796', '11465', '10860', '11586'}
rows = []
stats = collections.Counter()
for p in current['species']:
    if p.get('battleOnly'):
        continue
    species = p['id']
    name = current['names'].get(species, {}).get('name')
    forms = [q for q in pets[str(p.get('num'))] if q.get('DefName') == name]
    learned = collections.defaultdict(set)
    for m in p['learnable_skills']:
        skill = m['skill_id']
        learned[current['skills'].get(skill, {}).get('name')].add(skill)
    for m in p['learnable_skills']:
        if not m.get('hidden'):
            continue
        skill = m['skill_id']
        name = current['skills'].get(skill, {}).get('name')
        ids = {a.get('ID') for q in forms for a in q.findall('./LearnableMoves/Move')
               if name and name in moves[a.get('ID')] and a.get('ID') in tips}
        override = original_ids.get((species, skill))
        if override:
            if not any(a.get('ID') == override for q in forms for a in q.findall('./LearnableMoves/Move')):
                raise SystemExit(f'Invalid original identity override: {species}/{skill}')
            ids = {override}
        if len(ids) != 1:
            stats['unmatched or ambiguous'] += 1
            continue
        original = ids.pop()
        texts = {tip.rstrip('。.') for tip in tips[original]}
        if len(texts) != 1 and original not in alternatives:
            stats['unmatched or ambiguous'] += 1
            continue
        for text in sorted(texts):
            spec = condition(text, learned)
            if spec is not None:
                rows.append([species, skill, int(original), *spec])
                stats[spec[0]] += 1
            else:
                stats['unsupported condition'] += 1

output = Path('packages/expedition/src/standard/originalTrials.generated.ts')
with output.open('w') as file:
    print('// Generated by packages/expedition/scripts/generate-original-trials.py.', file=file)
    print(f'// ClientAppDLL.swf SHA-256: {source_hash}', file=file)
    print('export const originalTrials = [', file=file)
    for row in sorted(rows):
        print('  ' + json.dumps(row, ensure_ascii=False).replace('"', "'") + ',', file=file)
    print('] as const', file=file)
print(dict(stats))
