import {
  WORKSHOP_COVER_FILE,
  WORKSHOP_COVER_THUMB_FILE,
  isExactVersion,
  isNpmName,
  type WorkshopProject,
  type WorkshopRevocation,
  type WorkshopVersion,
} from '@arcadia-eternity/pack-loader/workshop'
import { usePackageMirrors } from '@/services/packageSources'

const dateFormat = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' })
const timeFormat = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

export const formatDate = (value?: string) => (value ? dateFormat.format(new Date(value)) : '')
export const formatTime = (value?: string) => (value ? timeFormat.format(new Date(value)) : '')
export const kindLabel = (kind: string) => (kind === 'environment' ? '环境' : kind === 'skin' ? '皮肤' : '内容包')
/** `official` is shown as a badge, so it is not repeated as a tag. */
export const visibleTags = (project: WorkshopProject) => project.tags.filter(tag => tag.toLowerCase() !== 'official')

export function revocation(revocations: readonly WorkshopRevocation[], name: string, version: string) {
  return revocations.find(item => item.name === name && (item.version === '*' || item.version === version))
}
/** Web page of the project's source: the Git repository, or the npm package page. */
export const sourceUrl = (project: WorkshopProject) =>
  project.source.type === 'git' ? project.source.url : 'https://www.npmjs.com/package/' + project.name
export const sourceLabel = (project: WorkshopProject) =>
  project.source.type === 'git' ? new URL(project.source.url).host + new URL(project.source.url).pathname : project.name
/** Link to a release commit on hosts with a known commit URL layout. */
export function commitUrl(project: WorkshopProject, commit: string) {
  if (project.source.type !== 'git') return undefined
  const host = new URL(project.source.url).host
  if (host === 'github.com' || host === 'codeberg.org') return `${project.source.url}/commit/${commit}`
  if (host === 'gitlab.com') return `${project.source.url}/-/commit/${commit}`
  return undefined
}

export function workshopCoverPath(project: WorkshopProject) {
  if (project.source.type === 'npm') {
    // Workshop's npm source uses the public registry and carries no registry override.
    if (Object.keys(project.source).length === 1 && isNpmName(project.name)) return `npm/${project.name}`
    return undefined
  }
  const match = /^https:\/\/github\.com\/([a-z0-9-]+\/[a-z0-9_.-]+)$/i.exec(project.source.url)
  if (match && !/\/\.{1,2}$/.test(match[1])) return `gh/${match[1]}`
  return undefined
}

export function releaseArtUrl(project: WorkshopProject, release: WorkshopVersion | undefined, file: string) {
  if (!release || !isExactVersion(release.version)) return undefined
  const path = workshopCoverPath(project)
  if (!path) return undefined
  const revision =
    project.source.type === 'npm'
      ? release.version
      : release.commit && /^[a-f0-9]{40}$/i.test(release.commit)
        ? release.commit.toLowerCase()
        : `v${release.version}`
  if (usePackageMirrors()) return `https://cdn.jsdelivr.net/${path}@${encodeURIComponent(revision)}/${file}`
  if (project.source.type === 'git')
    return `https://raw.githubusercontent.com/${path.slice(3)}/${encodeURIComponent(revision)}/${file}`
  return undefined
}

export const workshopCoverUrl = (project: WorkshopProject, release?: WorkshopVersion) =>
  releaseArtUrl(project, release, WORKSHOP_COVER_FILE)

export function workshopThumbnailUrl(project: WorkshopProject, release: WorkshopVersion) {
  if (project.source.type === 'git' && (!release.commit || !/^[a-f0-9]{40}$/i.test(release.commit))) return undefined
  return releaseArtUrl(project, release, WORKSHOP_COVER_THUMB_FILE)
}
