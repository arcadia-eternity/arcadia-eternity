import { readWebInstallation, usesWebInstallation } from '../services/webInstallation'
import { setBaseBattleUi } from '../services/mediaLoader'
import i18next, { type Resource } from 'i18next'
import Backend from 'i18next-chained-backend'
import httpBackend from 'i18next-http-backend'
import { serverContentText } from './serverContent'
import { parse } from 'yaml'
import webui from './locales/zh-CN/webui.yaml?raw'
import battle from './locales/zh-CN/battle.yaml?raw'

let isInitialized = false
const uiLocales: Resource = { 'zh-CN': { webui: parse(webui), battle: parse(battle) } }

function packLocales(resources: Resource): Resource {
  return Object.fromEntries(
    Object.entries(resources).map(([language, { webui: _webui, battle: _battle, ...content }]) => [language, content]),
  )
}

export async function initI18n(debug = false): Promise<void> {
  if (isInitialized) {
    return
  }
  isInitialized = true
  i18next.use(Backend).use(serverContentText)

  let resources: Resource = {}
  if (usesWebInstallation) {
    const installation = await readWebInstallation()
    let installedLocales = packLocales(installation.locales)
    window.addEventListener('arcadia-web-content-updated', async () => {
      const updated = await readWebInstallation()
      const updatedLocales = packLocales(updated.locales)
      for (const [language, groups] of Object.entries(installedLocales))
        for (const ns of Object.keys(groups)) i18next.removeResourceBundle(language, ns)
      for (const [language, groups] of Object.entries(updatedLocales))
        for (const [ns, bundle] of Object.entries(groups)) i18next.addResourceBundle(language, ns, bundle)
      installedLocales = updatedLocales
      setBaseBattleUi(updated.catalog.resources)
    })
    resources = installedLocales
    setBaseBattleUi(installation.catalog.resources)
  } else if (import.meta.env.VITE_WEB_INSTALLATION === '0') {
    const response = await fetch(new URL(import.meta.env.BASE_URL + 'environment/battle-ui.json', location.href))
    if (response.ok) setBaseBattleUi(await response.json())
  }
  await i18next.init({
    resources: { ...resources, 'zh-CN': { ...resources['zh-CN'], ...uiLocales['zh-CN'] } },
    partialBundledLanguages: !usesWebInstallation,
    debug: debug,
    postProcess: ['serverContentText'],
    lng: 'zh-CN',
    fallbackLng: 'zh-CN',
    load: 'currentOnly',
    defaultNS: 'webui',
    ns: [
      'webui',
      'skill',
      'mark',
      'mark_ability',
      'mark_emblem',
      'mark_global',
      'species',
      'battle',
      'element',
      'nature',
      'environment',
      'enhancement',
    ],
    backend: {
      backends: [httpBackend],
      backendOptions: [
        {
          loadPath: `${import.meta.env.BASE_URL}locales/{{lng}}/{{ns}}.json`,
        },
      ],
    },
  })
}
