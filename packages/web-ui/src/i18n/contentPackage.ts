import type { ContentPackageSummary } from '@arcadia-eternity/protocol'
import { contentLanguage } from './serverContent'

export function contentPackageName(pkg: ContentPackageSummary | undefined, fallback: string) {
  const language = contentLanguage.value.toLowerCase()
  if (pkg?.displayName) {
    const { defaultLocale, names } = pkg.displayName
    const entries = Object.entries(names)
    const translated = (locale: string) => entries.find(([tag]) => tag.toLowerCase() === locale)?.[1]
    return translated(language) ?? translated(language.split('-')[0]) ?? names[defaultLocale] ?? pkg.name
  }
  return pkg?.name ?? fallback
}
