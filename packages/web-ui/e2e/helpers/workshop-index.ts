import type { BrowserContext, Page } from 'playwright/test'
import { OFFICIAL_WORKSHOP_SITES, type WorkshopProject } from '@arcadia-eternity/pack-loader/workshop'

export function npmProject(name: string, kind: 'package' | 'environment', title: string): WorkshopProject {
  return {
    id: name.split('/')[1]!,
    name,
    kind,
    title,
    source: { type: 'npm' },
    official: true,
    featured: true,
    summary: title,
    tags: [],
    authors: [],
    license: 'MIT',
  }
}

export async function routeWorkshopIndex(page: Page | BrowserContext, projects: WorkshopProject[]) {
  for (const site of OFFICIAL_WORKSHOP_SITES) {
    await page.route(site + 'previews.json', route => route.fulfill({ json: { version: 1, projects: {} } }))
    await page.route(site + 'index.json', route =>
      route.fulfill({
        json: {
          type: 'index',
          spec: 2,
          registry: 'official',
          generatedAt: new Date().toISOString(),
          projects,
          revocations: [],
        },
      }),
    )
  }
}
