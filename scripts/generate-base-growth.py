"""From the repo root pass PetConfig__petXmlClass.xml and optionally a community pack directory."""
import json
import re
from pathlib import Path
import subprocess
import sys
import xml.etree.ElementTree as ET

source = Path(sys.argv[1]).read_text(encoding='utf-8-sig')
root = ET.fromstring(source[source.index('<?xml'):] if '<?xml' in source else source)
pets = {int(p.attrib['ID']): p for p in root.iter('Monster')}
pack = Path(sys.argv[2]) if len(sys.argv) > 2 else Path('packs/base')
data = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', r"""
import {readFileSync,readdirSync} from 'node:fs'
import {parse} from 'yaml'
const load = f => parse(readFileSync(process.argv[1] + '/' + f, 'utf8'))
const dir = process.argv[2]
const files = readdirSync(process.argv[1] + '/' + dir, {recursive:true}).filter(f => dir === 'data/groups' ? /species\..*\.yaml$/.test(f) : f.endsWith('.yaml'))
console.log(JSON.stringify({
  edges: load('content-groups.yaml').relations.filter(r => r.kind === 'evolution'),
  ids: Object.fromEntries(files.flatMap(f => load(dir + '/' + f)).map(p => [p.id,p.num])),
}))
""", str(pack), "data/species" if (pack / "data/species").is_dir() else "data/groups"]))
levels = {}
for edge in data['edges']:
    start, end = edge['from'], edge['to']
    a, b = data['ids'][start], data['ids'][end]
    # Special evolutions may have EvolvesTo=0 but still specify the predecessor and level.
    level = int(pets[a].get('EvolvingLv', '0'))
    if level <= 0 or int(pets[b].get('EvolvesFrom', '0')) != a or int(pets[a].get('EvolvesTo', '0')) not in (0, b):
        raise ValueError(f'Check original evolution {start} -> {end}')
    levels[start, end] = level
    edge['level'] = level

# Keep comments and formatting outside evolution relations intact.
path = pack / 'content-groups.yaml'
pattern = r'(  - from: (\S+)\n    to: (\S+)\n    kind: evolution)(?:\n    level: \d+)?'


def update(match):
    level = levels.pop((match[2], match[3]))
    return f'{match[1]}\n    level: {level}'


result = re.sub(pattern, update, path.read_text())
if levels:
    raise ValueError(f'Unmatched relations: {levels}')
path.write_text(result)

# The pinned seven-purgatories archive predates content-groups.yaml. Keep a
# compact copy for the standard expedition, keyed by the pack's local dex IDs.
namespace = json.loads((pack / 'package.json').read_text())['arcadia']['namespace']
if namespace == 'seven-purgatories-community':
    snapshot = Path('packages/expedition/src/standard/purgatoryGrowth.generated.ts')
    lines = ['// Generated from seven-purgatories-community/content-groups.yaml by scripts/generate-base-growth.py.',
             'export const purgatoryGrowth = [']
    for edge in data['edges']:
        start, end = data['ids'][edge['from']], data['ids'][edge['to']]
        level = edge['level']
        lines.append(f'  {{ from: {start}, to: {end}, level: {level} }},')
    snapshot.write_text('\n'.join(lines + ['] as const', '']))
