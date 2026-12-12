import { defineStore } from 'pinia'
import { createHttpManagementClient } from '@/services/managementClient'
import {
  temporarySessionFailure,
  restoreManagementSession,
  hasKnownManagementSession,
  rememberManagementDiscovery,
} from '@/services/managementSession'
import type { useAuthStore } from './auth'
import type { ManagementCapabilities } from '@/types/management'

export const useManagementAccessStore = defineStore('management-access', {
  state: () => ({ allowed: false, endpoint: '', generation: 0 }),
  actions: {
    async check(
      endpoint: string,
      auth?: Pick<ReturnType<typeof useAuthStore>, 'isAccount' | 'serverUrl' | 'restoreAccountProof'>,
    ) {
      const generation = ++this.generation
      this.allowed = false
      this.endpoint = endpoint
      if (!(auth?.isAccount && auth.serverUrl === endpoint) && !hasKnownManagementSession(endpoint)) return
      const client = createHttpManagementClient({ transport: 'http', endpoint, label: '服务器' })
      // Navigation may be the only consumer on an offline route when a deployment finishes.
      for (const delay of [0, 1000, 3000, 7000, 15000]) {
        if (delay) await new Promise(resolve => setTimeout(resolve, delay))
        if (generation !== this.generation) return
        try {
          await restoreManagementSession(client, async rejected => {
            if (generation !== this.generation) return
            const proof = await auth?.restoreAccountProof(endpoint, rejected)
            return generation === this.generation ? proof : undefined
          })
          if (generation !== this.generation) return
          rememberManagementDiscovery(endpoint)
          const capabilities = await client.request<ManagementCapabilities>('GET', '/capabilities')
          if (generation === this.generation) this.allowed = capabilities.isAdministrator === true
          return
        } catch (error) {
          if (!temporarySessionFailure(error)) return
        }
      }
    },
  },
})
