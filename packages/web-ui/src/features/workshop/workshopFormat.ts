import type { WorkshopProject, WorkshopRevocation } from '@arcadia-eternity/pack-loader/workshop'

const dateFormat = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' })
const timeFormat = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

export const formatDate = (value?: string) => (value ? dateFormat.format(new Date(value)) : '')
export const formatTime = (value?: string) => (value ? timeFormat.format(new Date(value)) : '')
export const kindLabel = (kind: string) => (kind === 'environment' ? '环境' : '内容包')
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
