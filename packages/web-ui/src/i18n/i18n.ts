import { readWebInstallation, usesWebInstallation } from '../services/webInstallation'
import { setBaseBattleUi } from '../services/mediaLoader'
import i18next from 'i18next'
import Backend from 'i18next-chained-backend'
import httpBackend from 'i18next-http-backend'
import { serverContentText } from './serverContent'

let isInitialized = false

export async function initI18n(debug = false): Promise<void> {
  if (isInitialized) {
    return
  }
  isInitialized = true
  i18next.use(Backend).use(serverContentText)

  let resources
  if (usesWebInstallation) {
    const installation = await readWebInstallation()
    let installedLocales = installation.locales
    window.addEventListener('arcadia-web-content-updated', async () => {
      const updated = await readWebInstallation()
      for (const [language, groups] of Object.entries(installedLocales))
        for (const ns of Object.keys(groups)) i18next.removeResourceBundle(language, ns)
      for (const [language, groups] of Object.entries(updated.locales))
        for (const [ns, bundle] of Object.entries(groups)) i18next.addResourceBundle(language, ns, bundle)
      installedLocales = updated.locales
      setBaseBattleUi(updated.catalog.resources)
    })
    resources = installation.locales
    setBaseBattleUi(installation.catalog.resources)
  } else if (import.meta.env.VITE_WEB_INSTALLATION === '0') {
    const response = await fetch(new URL(import.meta.env.BASE_URL + 'environment/battle-ui.json', location.href))
    if (response.ok) setBaseBattleUi(await response.json())
  }
  await i18next.init({
    resources,
    debug: debug,
    postProcess: ['serverContentText'],
    lng: 'zh-CN',
    fallbackLng: 'zh-CN',
    load: 'currentOnly',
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
