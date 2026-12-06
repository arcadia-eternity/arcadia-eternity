import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { toJsonSchemaCompat } from '@modelcontextprotocol/sdk/server/zod-json-schema-compat.js'
import { NativeSpeciesSchema, NativeSkillSchema, NativeMarkSchema } from '@arcadia-eternity/battle/engine'
import { portablePetSchema, teamEnvelopeSchema } from './project-teams.ts'
import { EnvironmentDocumentSchema } from './debug-environments.ts'
import { WorkspaceError } from './workspace.ts'
import { errorCode } from './types.ts'

import { creatorDocsOrigin, creatorPages, creatorSdkVersion } from './creator-docs.ts'

import { installedSdkCatalog, sdkGroups, sdkPath } from './sdk-reference.ts'

export const referenceTopics = [
  'sdk',
  'authoring',
  'project-sources',
  'tool-workflows',
  'workshop',
  'tutorials',
  'mcp',
  'species',
  'skills',
  'marks',
  'team',
  'environment',
  'descriptions',
  'effects',
  'git',
  'release',
] as const
const parserSchemas: Record<string, typeof NativeSpeciesSchema | typeof NativeSkillSchema | typeof NativeMarkSchema> = {
  species: NativeSpeciesSchema,
  skills: NativeSkillSchema,
  marks: NativeMarkSchema,
}
const examples: Record<string, string> = {
  species: 'data/species/pet.yaml',
  skills: 'data/skills/strike.yaml',
  marks: 'data/marks/slow.yaml',
}
const sharedGuides = {
  authoring: { file: 'SKILL.md', title: 'Create and debug a pack or environment' },
  'project-sources': { file: 'references/project-sources.md', title: 'Edit project sources and media' },
  'tool-workflows': { file: 'references/tool-workflows.md', title: 'Use CLI and MCP author workflows' },
  workshop: { file: 'references/workshop.md', title: 'Add a Workshop cover and request listing' },
} as const

function isSharedGuide(topic: string): topic is keyof typeof sharedGuides {
  return Object.hasOwn(sharedGuides, topic)
}

async function template(file: string): Promise<string> {
  try {
    return await readFile(new URL(`./template/${file}`, import.meta.url), 'utf8')
  } catch (error) {
    if (errorCode(error) !== 'ENOENT') throw error
    return readFile(new URL(`../template/${file}`, import.meta.url), 'utf8')
  }
}

/** Discover installed SDK contracts, without importing a content project's executable effects. */
export async function authorReference({
  topic,
  symbol,
  query,
  offset = 0,
}: { topic?: string; symbol?: string; query?: string; offset?: number } = {}) {
  if (topic === 'sdk' || topic === undefined) {
    if ((query !== undefined && typeof query !== 'string') || !Number.isSafeInteger(offset) || offset < 0)
      throw new WorkspaceError('INPUT_INVALID', 'query 需要字符串，offset 需要非负整数')
    const catalog = await installedSdkCatalog()
    if (symbol) {
      const item = catalog.byName.get(symbol)
      if (!item) throw new WorkspaceError('REFERENCE_UNKNOWN', `未知 SDK 符号：${symbol}。使用 query 搜索名称。`)
      const path = sdkPath(item)
      return {
        ...item,
        topic: 'sdk',
        title: symbol,
        sdkVersion: creatorSdkVersion,
        path,
        url: new URL(path, creatorDocsOrigin).href,
        members: catalog.children.get(symbol)?.map(child => child.symbol),
        markdown: catalog.markdown(item),
      }
    }
    const matches = query
      ? catalog.records.filter(item => item.symbol.toLowerCase().includes(query.toLowerCase()))
      : catalog.records
    const end = offset + 50
    return {
      topic: 'sdk',
      title: '战斗 SDK 符号索引',
      sdkVersion: creatorSdkVersion,
      groups: sdkGroups,
      total: matches.length,
      matches: matches.slice(offset, end).map(item => ({ symbol: item.symbol, kind: item.kind, path: sdkPath(item) })),
      nextOffset: end < matches.length ? end : null,
    }
  }
  if (!topic || !(referenceTopics as readonly string[]).includes(topic))
    throw new WorkspaceError('REFERENCE_UNKNOWN', '请选择有效的作者参考主题')
  const entries = creatorPages.filter(page => page.topic === topic)
  const symbols = entries.flatMap(page => page.symbols)
  if (symbol !== undefined) {
    const page = entries.find(entry => entry.symbols.includes(symbol))
    if (!page)
      throw new WorkspaceError('REFERENCE_UNKNOWN', `未知的 ${topic} 条目：${symbol}。可查询：${symbols.join('、')}`)
    const path = '/' + page.path
    const url = new URL(path, creatorDocsOrigin).href
    const markdownUrl = new URL('/reference' + path + '.md', creatorDocsOrigin).href
    return {
      topic,
      symbol,
      title: page.title,
      path,
      url,
      markdownUrl,
      sdkVersion: creatorSdkVersion,
      markdown: `# ${page.title}\n\n[在线阅读](${url}) · [Markdown 原文](${markdownUrl})\n`,
    }
  }
  if (topic === 'tutorials' || topic === 'mcp')
    return { topic, title: topic === 'tutorials' ? '创作教程' : 'MCP 工具', sdkVersion: creatorSdkVersion, entries }
  if (isSharedGuide(topic)) {
    const { file, title } = sharedGuides[topic]
    const source = `skills/arcadia-content-authoring/${file}`
    const instructions = await template(source).catch(error => {
      if (errorCode(error) !== 'ENOENT') throw error
      return readFile(new URL(`../../../docs/guides/ugc-authoring-agent/${file}`, import.meta.url), 'utf8')
    })
    return { topic, title, source, instructions, entries, sdkVersion: creatorSdkVersion }
  }
  if (topic === 'git' || topic === 'release') {
    const source = `skills/arcadia-content-${topic}/SKILL.md`
    return {
      topic,
      entries,
      title: topic === 'git' ? '提交与同步创作项目' : '发布内容包或环境',
      source,
      instructions: await template(source),
      sdkVersion: creatorSdkVersion,
    }
  }
  if (parserSchemas[topic]) {
    return {
      topic,
      title: `${topic}: parser fields and source example`,
      source: '@arcadia-eternity/battle/engine',
      stage: 'linked-runtime',
      entries,
      schema: toJsonSchemaCompat(parserSchemas[topic]),
      examples: [
        { language: 'yaml', text: await template(examples[topic] ?? '') },
        ...(topic === 'marks'
          ? [
              {
                language: 'yaml',
                text: 'id: slow-for-two-actions\nconfig:\n  persistent: false\n  duration: 2\n  durationClock: { kind: petAction, bind: owner }\n',
              },
              {
                language: 'yaml',
                text: 'id: slow-for-next-round\nconfig:\n  persistent: false\n  duration: 1\n  durationClock: { kind: globalRound, start: nextRound }\n',
              },
            ]
          : []),
      ],
      notes: [
        'This is the actual parser schema AFTER package linking, not a validator for unlinked source documents. JSON Schema cannot express every Zod refinement; run check and tests.',
        'Source IDs are local stable IDs. Package linking produces namespace:id runtime IDs. Official base references retain their existing IDs.',
        'Source relationship slots use {$ref:{projectId,kind,id}} for package content: species learnable_skills[].skill_id uses kind skill; ability/emblem use mark; skills/marks behaviors[].definitionId uses behavior. Declare dependencies and resolve actual IDs before writing.',
        'For default species and skins, bind kind swf with battle.renderer flash-timeline (Seer 1) or seer2-swf (Seer 2). Use unity-mesh for Seer 1 Unity bundles (auto-detected SWF mesh or Spine). battle.source and optional shared SWF battle.materials both reference kind unity. Default models belong in data/presentations.',
        'Keep rules, data/presentations, data/resources and localized names/descriptions separate. Do not infer behavior from description text.',
        ...(topic === 'marks'
          ? [
              'For timed marks, set persistent: false. Omit durationClock or use {kind: globalRound} for the legacy round-end counter. petAction with owner follows the initial recipient pet; playerAction with owner follows its side. Both source variants follow the applying side, including after the caster is replaced. Bindings survive mark transfer.',
              'Action clocks count eligible scheduled normal action windows, including waiting and blocked actions, failures, and cancellations. Application or refresh excludes that window. Forced switches and nested casts add no windows. A petAction mark pauses while its pet holder is benched; playerAction can still tick then. afterActions uses the holder’s action clock.',
              'Use {kind: globalRound, start: nextRound} to count from the next full round after application or refresh. For deferred damage with afterTurns, omit start.',
            ]
          : []),
      ],
    }
  }
  if (topic === 'team') {
    return {
      topic,
      title: 'Portable project team',
      source: '@arcadia-eternity/content-sdk/project-teams',
      stage: 'source',
      entries,
      schema: toJsonSchemaCompat(teamEnvelopeSchema.extend({ team: z.array(portablePetSchema).max(6) })),
      examples: [{ language: 'yaml', text: 'schemaVersion: 1\nid: blue\nname: 蓝队\nteam: []\n' }],
      notes: [
        'Save debug/teams/<id>.yaml with expectedVersion. Pets have no runtime id. Order determines the lead pet; an empty team is editable but cannot start a battle.',
        'Saving project teams does not change local page drafts, selected teams or an already running battle. Re-read before retrying a conflict.',
      ],
    }
  }
  if (topic === 'environment') {
    return {
      topic,
      title: 'Standalone and named battle environments',
      source: '@arcadia-eternity/content-sdk/debug-environments',
      stage: 'source',
      entries,
      schema: toJsonSchemaCompat(EnvironmentDocumentSchema),
      examples: [
        {
          language: 'json',
          text: JSON.stringify({
            schemaVersion: 2,
            id: 'singles-cup',
            name: '单精灵杯',
            packages: {},
            sources: [],
            rules: { schemaVersion: 1, team: { maxSize: 1 } },
            requires: {},
          }),
        },
      ],
      notes: [
        'default is built in and cannot be saved as a named environment. Names must be nonblank; source package names must be unique.',
        'In a standalone project, package.json holds arcadiaEnvironment and npm dependencies. Read items[].packages from environment_list. For environment_save, take version from the selected item as expectedVersion and pass its remaining fields as document. The strict document schema excludes version.',
        'In a content pack, environment_save with expectedVersion:null creates a named debug environment. Select its ID in preview_start.',
        'Use registry versions for shared packages. sources contains locally mapped package names. After a rules change, prepare a fresh preview. Pass its jobId and a saved teamId to team_validate. A false valid field includes the rule diagnostic.',
      ],
    }
  }
  if (topic === 'effects') {
    return {
      topic,
      title: 'Native TypeScript effects',
      entries,
      source: '@arcadia-eternity/content-sdk/dist/template/src/effects/slow.effect.ts',
      examples: [{ language: 'typescript', text: await template('src/effects/slow.effect.ts') }],
      notes: [
        'Reuse a matching fixed effect ID in effect[]. Attach exported behaviors in behaviors[] with a stable useId and optional declared params. Both fields can coexist. See the project-sources topic for a stack-count example and how emblems modify battle parameters.',
        'Import EffectModuleContext from @arcadia-eternity/content-sdk and use the host-supplied SDK. Importing an effect module must not register global state.',
        'defineCodeEffect uses triggers/apply. ctx.trigger identifies the trigger; ctx.parent is the typed parent context. Use stable namespaced IDs and actual behavior definitions.',
        'This installed template is the executable example. Query content, read source versions, check, and run behavior tests after edits. No Rule Graph/DSL conversion is needed.',
      ],
    }
  }
  return {
    topic,
    title: 'ICU descriptions and semantic tags',
    entries,
    source: 'docs/guides/content-presentation.md; packages/web-ui/src/i18n/richDescription.ts',
    tags: [
      'markName',
      'status',
      'guaranteedHit',
      'damage',
      'heal',
      'shield',
      'buff',
      'debuff',
      'rage',
      'strong',
      'emphasis',
      'mark',
    ],
    examples: [
      {
        language: 'text',
        text: '造成 <damage>{power}</damage> 点伤害，并附加 <mark>example-content-pack:slow</mark>。',
      },
    ],
    notes: [
      'Names are plain text. Descriptions use ICU flat variables such as {power}, plural/select, and the listed semantic tags; no Markdown, HTML attributes, dotted expressions, or legacy color codes.',
      'Only scalar public values from the actual rendering context are available. Definition previews have no live stack and preserve {stack}; battle descriptions use the real instance stack.',
      'markName highlights ordinary marks in cyan. status highlights the adverse/exceptional display subclass in orange. guaranteedHit describes the skill property in lime. Do not modify gameplay tags merely for color.',
      '<mark>namespace:id</mark> is the current mark reference. Plain highlighted names are not identities. Resolve real dependency-visible targets; never guess a matching object by name.',
      'A general cross-kind reference protocol, exhaustive variable contract and shared reference-integrity validator are not implemented. Formatting checks do not prove all references are valid.',
    ],
  }
}
