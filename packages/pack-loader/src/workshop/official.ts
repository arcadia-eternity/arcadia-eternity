import type { WorkshopProject } from './metadata'

/** Official Workshop index: reviewed declarations from github.com/arcadia-eternity/arcadia-workshop. */
export const OFFICIAL_REGISTRY = 'official'
export const OFFICIAL_WORKSHOP_SITES = [
  'https://arcadia-eternity.github.io/arcadia-workshop/',
  'https://cdn.jsdelivr.net/gh/arcadia-eternity/arcadia-workshop@site/',
]
export function officialWorkshopSite(useMirrors: boolean) {
  return OFFICIAL_WORKSHOP_SITES[useMirrors ? 1 : 0]
}
export const OFFICIAL_WORKSHOP_REPOSITORY = 'arcadia-eternity/arcadia-workshop'

// Bound the encoded URL for browser and platform handling. The same form accepts pasted JSON.
const maxPrefilledIssueUrlLength = 2000
const maxIssueProjectTitleLength = 80

/** Build the official issue form link for a verified declaration. */
export function buildWorkshopIssueForm(declaration: Omit<WorkshopProject, 'official' | 'featured'>) {
  const projectTitle = declaration.title
    .toWellFormed()
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ')
    .trim()
  const title = Array.from(projectTitle).slice(0, maxIssueProjectTitleLength).join('').trimEnd()
  const url = new URL(`https://github.com/${OFFICIAL_WORKSHOP_REPOSITORY}/issues/new`)
  url.searchParams.set('template', 'workshop-submit.yml')
  url.searchParams.set('title', title ? `[Workshop] 申请收录：${title}` : '[Workshop] 申请收录')
  url.searchParams.set('declaration', JSON.stringify(declaration))
  const requiresPaste = url.href.length > maxPrefilledIssueUrlLength
  if (requiresPaste) url.searchParams.delete('declaration')
  return { url: url.href, requiresPaste }
}
