import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import {
  OFFICIAL_WORKSHOP_REPOSITORY,
  parseGitRepository,
  parseProject,
  type WorkshopProject,
} from '@arcadia-eternity/pack-loader/workshop'
import {
  checkRegistryProject,
  defaultVersionLister,
  npmReleaseReader,
  type CheckResult,
  type ReleaseManifestReader,
} from './workshop-registry.ts'
import type { WorkshopVersionLister } from '@arcadia-eternity/pack-loader/workshop'
import { contentError } from './workspace-materials.ts'
import { errorMessage, isRecord } from './types.ts'

export type WorkshopDeclaration = Omit<WorkshopProject, 'official' | 'featured'>

export interface WorkshopDeclarationInput {
  id: string
  npm?: boolean
  title?: string
  summary?: string
  authors?: string[]
  tags?: string[]
}

export interface WorkshopPreflightOptions {
  versions?: WorkshopVersionLister
  read?: ReleaseManifestReader
  signal?: AbortSignal
}

function repositoryUrl(value: unknown) {
  const raw = typeof value === 'string' ? value : isRecord(value) ? value.url : undefined
  try {
    return parseGitRepository(typeof raw === 'string' ? raw.replace(/^git\+/, '') : raw, 'repository')
  } catch {
    throw contentError(
      'WORKSHOP_REPOSITORY_REQUIRED',
      'Set package.json repository.url to the HTTPS address of the Git repository that publishes this project.',
    )
  }
}

/** Registry declaration for a project, derived from its package.json. Git release branches are the default source. */
export function workshopDeclaration(manifest: unknown, input: WorkshopDeclarationInput): WorkshopDeclaration {
  if (!isRecord(manifest) || typeof manifest.name !== 'string')
    throw contentError('WORKSHOP_DECLARATION_INVALID', 'package.json needs a name')
  const environment = isRecord(manifest.arcadiaEnvironment) ? manifest.arcadiaEnvironment : undefined
  if (!environment && !isRecord(manifest.arcadia))
    throw contentError('WORKSHOP_KIND_MISMATCH', 'package.json declares neither arcadia nor arcadiaEnvironment')
  if (manifest.name.startsWith('@arcadia-local/'))
    throw contentError('WORKSHOP_NAME_REQUIRED', 'Rename the package to a scope you own before publishing.')
  const repository = input.npm ? undefined : repositoryUrl(manifest.repository)
  const description = typeof manifest.description === 'string' ? manifest.description.trim() : ''
  const title = input.title ?? (typeof environment?.name === 'string' ? environment.name : undefined)
  const owner = repository ? new URL(repository).pathname.split('/')[1] : manifest.name.replace(/^@|\/.*$/g, '')
  const project = {
    id: input.id,
    kind: environment ? 'environment' : 'package',
    name: manifest.name,
    source: repository ? { type: 'git', url: repository } : { type: 'npm' },
    title: title ?? manifest.name.replace(/^@[^/]+\//, ''),
    summary: input.summary ?? (description || title || manifest.name),
    authors: input.authors?.length ? input.authors : [owner],
    ...(typeof manifest.license === 'string' && { license: manifest.license }),
    ...(typeof manifest.homepage === 'string' && manifest.homepage.startsWith('https://')
      ? { homepage: manifest.homepage }
      : {}),
    tags: input.tags ?? [],
  }
  let parsed: WorkshopProject
  try {
    parsed = parseProject({ ...project, official: false, featured: false }, 'declaration')
  } catch (error) {
    throw contentError('WORKSHOP_DECLARATION_INVALID', errorMessage(error))
  }
  const { official: _official, featured: _featured, ...declaration } = parsed
  return declaration
}

export interface WorkshopSubmission {
  declaration: WorkshopDeclaration
  file: string
  check: CheckResult
  /** Where the declaration is reviewed; open a pull request that adds `file` with `declaration` as its content. */
  registry: string
}

/** Build the declaration for a project directory and check its latest released versions with the Registry rules. */
export async function prepareWorkshopSubmission(
  directory: string,
  input: WorkshopDeclarationInput,
  options: WorkshopPreflightOptions = {},
): Promise<WorkshopSubmission> {
  const manifest: unknown = JSON.parse(await readFile(join(resolve(directory), 'package.json'), 'utf8'))
  const declaration = workshopDeclaration(manifest, input)
  const check = await checkRegistryProject(
    { ...declaration, official: false, featured: false },
    {
      versions: options.versions ?? defaultVersionLister(),
      read: options.read ?? npmReleaseReader(),
      signal: options.signal,
    },
  )
  return {
    declaration,
    file: `projects/${declaration.id}.json`,
    check,
    registry: `https://github.com/${OFFICIAL_WORKSHOP_REPOSITORY}`,
  }
}

export type WorkshopIssueSubmission = WorkshopSubmission &
  ({ url: string; requiresPaste: boolean } | { error: { code: 'WORKSHOP_RELEASE_REQUIRED'; message: string } })

// Leave room for browser and platform URL handling. The same form accepts manually pasted JSON.
const maxPrefilledIssueUrlLength = 2000

/** Verify released versions and prepare the official issue URL for the caller to open. */
export async function prepareWorkshopIssueSubmission(
  directory: string,
  input: WorkshopDeclarationInput,
  options?: WorkshopPreflightOptions,
): Promise<WorkshopIssueSubmission> {
  const submission = await prepareWorkshopSubmission(directory, input, options)
  if (!submission.check.verified.length) {
    const publish =
      submission.declaration.source.type === 'git'
        ? 'Publish a tagged release with `arcadia-content pack --release` and `arcadia-content release git <archive.tgz> --push`.'
        : 'Publish a release of this package to the public npm registry.'
    return {
      ...submission,
      error: {
        code: 'WORKSHOP_RELEASE_REQUIRED',
        message: `No release could be verified. Fix any issues in check.diagnostics or publish a release, then rerun workshop submit. ${publish}`,
      },
    }
  }

  const url = new URL(`https://github.com/${OFFICIAL_WORKSHOP_REPOSITORY}/issues/new`)
  url.searchParams.set('template', 'workshop-submit.yml')
  url.searchParams.set('declaration', JSON.stringify(submission.declaration))
  const requiresPaste = url.href.length > maxPrefilledIssueUrlLength
  if (requiresPaste) url.searchParams.delete('declaration')
  return { ...submission, url: url.href, requiresPaste }
}
