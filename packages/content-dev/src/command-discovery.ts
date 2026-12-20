import { createRequire } from 'node:module'

export const workshopArguments =
  '[<directory>] --id <owner.project> [--npm] [--title <text>] [--summary <text>] [--author <name>]... [--tag <tag>]...'

type Command = {
  name: string
  arguments: string
  target: 'sdk' | 'project' | 'desktop'
  description: string
}

const commands: Command[] = [
  {
    name: 'skin',
    arguments: '<init|check|build> [directory]',
    target: 'sdk',
    description: 'Create a skin project or build skins for a content package or environment.',
  },
  {
    name: 'commands',
    arguments: '--json',
    target: 'sdk',
    description: 'List CLI commands and workspace operations as JSON.',
  },
  {
    name: 'init',
    arguments: '<pack|environment> <directory> [--id <id>] [--offline]',
    target: 'sdk',
    description:
      'Create an author project in a new or empty directory. Online creation also resolves package-lock.json.',
  },
  {
    name: 'check',
    arguments: '',
    target: 'project',
    description: 'Check content sources or a standalone environment declaration.',
  },
  {
    name: 'build',
    arguments: '',
    target: 'project',
    description: 'Compile TypeScript and assemble content pack metadata.',
  },
  {
    name: 'rename',
    arguments: '--name <package-name> --project-id <id> --namespace <namespace>',
    target: 'project',
    description: 'Change the identities and local references of a content pack.',
  },
  {
    name: 'demo',
    arguments: '[--seed <seed>]',
    target: 'project',
    description: 'Run a headless battle with the saved project teams.',
  },
  {
    name: 'preview',
    arguments: '',
    target: 'project',
    description: 'Prepare a local candidate for the full battle client. Stop with Ctrl+C.',
  },
  {
    name: 'pack',
    arguments: '[--release]',
    target: 'project',
    description: 'Build a content, skin or environment archive. --release verifies the release archive.',
  },
  {
    name: 'setup',
    arguments: '[--sdk-dir <directory>] [--offline]',
    target: 'project',
    description: 'Install the pinned development SDK and tool.',
  },
  {
    name: 'workspace',
    arguments: '<directory> [<operation>] [--execute]',
    target: 'project',
    description: 'Run a structured author operation. The default operation is describe.',
  },
  {
    name: 'registry check',
    arguments: '[<directory>] [--project <id>]...',
    target: 'sdk',
    description: 'Check Workshop declarations and their latest Git or npm releases.',
  },
  {
    name: 'registry build',
    arguments: '[<directory>] --out <directory>',
    target: 'sdk',
    description: 'Write the Workshop index.json from reviewed declarations and revocations.',
  },
  {
    name: 'workshop declare',
    arguments: workshopArguments,
    target: 'project',
    description:
      'Print the Workshop declaration and suggested official path, and check the latest released versions. --npm declares an npm source.',
  },
  {
    name: 'workshop submit',
    arguments: `${workshopArguments} [--no-open]`,
    target: 'project',
    description: 'Check the latest released versions and prepare the official Workshop submission form.',
  },
  {
    name: 'release git',
    arguments: '<archive.tgz> [--branch release] [--remote origin] [--push]',
    target: 'project',
    description: 'Commit a verified release archive to the release branch and tag v<version>.',
  },
  {
    name: 'desktop instances',
    arguments: '',
    target: 'desktop',
    description: 'List running Desktop instances available to this user.',
  },
  ...(['packages', 'environments'] as const).flatMap((library): Command[] => [
    {
      name: 'desktop ' + library + ' list',
      arguments: '[--instance <id>]',
      target: 'desktop',
      description: 'List ' + library + ' in the selected Desktop library.',
    },
    {
      name: 'desktop ' + library + ' install',
      arguments:
        library === 'packages'
          ? '<file.tgz|file.zip|name@version> (--id <existing-id> | --new-environment <new-id>) [--instance <id>] [--allow-download]'
          : '<file.tgz|name@version> [--instance <id>] [--allow-download] [--id <environment-id>]',
      target: 'desktop',
      description: 'Install into the selected Desktop library. Downloads require --allow-download.',
    },
  ]),
  {
    name: 'desktop workshop registries',
    arguments: '[--instance <id>]',
    target: 'desktop',
    description: 'List the Workshop indexes added to the selected Desktop.',
  },
  {
    name: 'desktop workshop list',
    arguments: '[--registry <id>] [--refresh] [--instance <id>]',
    target: 'desktop',
    description: 'List projects of a Workshop index.',
  },
  {
    name: 'desktop workshop versions',
    arguments: '<name> [--registry <id>] [--instance <id>]',
    target: 'desktop',
    description: 'List released versions of a project, newest first, without revoked ones.',
  },
  {
    name: 'desktop workshop install',
    arguments:
      '<name@version> [--registry <id>] [--id <environment-id> | --new-environment <new-id>] [--instance <id>]',
    target: 'desktop',
    description: 'Install an exact version of a listed project from its Git or npm source.',
  },
]

export const desktopHelp = commands
  .filter(command => command.target === 'desktop')
  .map(command => ['arcadia-content', command.name, command.arguments].filter(Boolean).join(' '))
  .join('\n')

export const commandHelp = [
  'arcadia-content <command>',
  ...commands.map(
    command => `  ${[command.name, command.arguments].filter(Boolean).join(' ')}  ${command.description}`,
  ),
].join('\n')

export async function commandsCli(args: string[]) {
  if (args.length !== 1 || args[0] !== '--json') throw new Error('Usage: arcadia-content commands --json')
  const { jobKind, outputSchemas } = await import('./mcp-contracts.ts')
  // These raw session operations have no corresponding structured MCP result schema.
  const operations = [...Object.keys(outputSchemas), 'snapshot', 'job', 'jobs', 'cancel'].sort()
  console.log(
    JSON.stringify({
      schemaVersion: 1,
      sdkVersion: createRequire(import.meta.url)('../package.json').version,
      engineVersion: createRequire(import.meta.url)('@arcadia-eternity/pack-loader/package.json').arcadiaEngineVersion,
      commands,
      workspace: {
        operations,
        input: { source: 'stdin', format: 'json-object', ignoredBy: ['describe', 'git-status'] },
        jobs: jobKind.options.map(name => ({
          name,
          requiresExecute: name !== 'check',
          projectKinds: ['pack', 'environment'],
          options: [
            ...(name === 'preview' || name === 'demo' ? ['--environment <id>'] : []),
            ...(name === 'demo' ? ['--seed <seed>'] : []),
          ],
        })),
        previewOperations: [
          { name: 'team-validate', requiresExecute: false },
          { name: 'battle', requiresExecute: true },
        ],
      },
    }),
  )
}
