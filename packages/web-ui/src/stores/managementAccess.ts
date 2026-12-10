import { defineStore } from 'pinia'
import { createHttpManagementClient } from '@/services/managementClient'
import {
  restoreManagementSession,
  hasKnownManagementSession,
  rememberManagementDiscovery,
} from '@/services/managementSession'
import type { ManagementCapabilities } from '@/types/management'

export const useManagementAccessStore = defineStore('management-access', {
  state: () => ({ allowed: false, endpoint: '', generation: 0 }),
  actions: {
    async check(endpoint: string, accountProof?: string) {
      const generation = ++this.generation
      this.allowed = false
      this.endpoint = endpoint
      if (!accountProof && !hasKnownManagementSession(endpoint)) return
      const client = createHttpManagementClient({ transport: 'http', endpoint, label: '服务器' })
      try {
        await restoreManagementSession(client, () => (generation === this.generation ? accountProof : undefined))
        if (generation !== this.generation) return
        rememberManagementDiscovery(endpoint)
        const capabilities = await client.request<ManagementCapabilities>('GET', '/capabilities')
        if (generation === this.generation) this.allowed = capabilities.isAdministrator === true
      } catch {
        /* Unknown identity never exposes the main navigation entry. */
      }
    },
  },
})
