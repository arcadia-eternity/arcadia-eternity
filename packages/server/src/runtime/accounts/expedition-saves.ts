import { StorageConflictError, type SQLAccountDirectory } from '@arcadia-eternity/database'
import express, { type Express, type Request } from 'express'
import { SessionError } from '../session'

export const expeditionSavePath = '/api/v1/account/expedition'
const maxSaveBytes = 2 * 1024 * 1024
interface CloudSave {
  payload: string
  updatedAt: number
}

export function validExpeditionSavePayload(value: unknown): value is string {
  return typeof value === 'string' && value.length <= maxSaveBytes && /^lamp1\.[A-Za-z0-9+/]+={0,2}$/.test(value)
}

function readWrite(body: unknown) {
  if (
    !body ||
    typeof body !== 'object' ||
    !('revision' in body) ||
    !('payload' in body) ||
    Object.keys(body).length !== 2 ||
    typeof body.revision !== 'number' ||
    !Number.isSafeInteger(body.revision) ||
    body.revision < 0 ||
    !validExpeditionSavePayload(body.payload)
  )
    throw new SessionError('INVALID_EXPEDITION_SAVE', 400)
  return { revision: body.revision, payload: body.payload }
}

// The server stores an opaque client checkpoint, never player-supplied code or executable battle input.
export function mountExpeditionSaves(
  app: Express,
  directory: SQLAccountDirectory,
  authenticate: (req: Request) => Promise<string>,
) {
  const { storage, serverId } = directory
  async function access(account: string, write?: ReturnType<typeof readWrite>) {
    const id = serverId + ':' + account
    try {
      return await storage.transaction(async tx => {
        if ((await tx.accountStatus(serverId, account)) !== 'active') throw new SessionError('ACCOUNT_REQUIRED', 403)
        const value = write && { updatedAt: Date.now(), payload: write.payload }
        const row =
          write && value
            ? write.revision === 0
              ? await tx.create('expeditionSaves', { id, scope: 'server:' + serverId, value })
              : await tx.replace('expeditionSaves', id, write.revision, value)
            : await tx.get<CloudSave>('expeditionSaves', id)
        return row ? { revision: row.revision, ...row.value } : null
      })
    } catch (error) {
      if (error instanceof StorageConflictError) throw new SessionError('EXPEDITION_CONFLICT', 409)
      throw error
    }
  }
  app.get(expeditionSavePath, async (req, res) => {
    res.json(await access(await authenticate(req)))
  })
  // Authenticate before accepting a larger body. Keep the default JSON limit on all other player routes.
  app.put(
    expeditionSavePath,
    async (req, _res, next) => {
      await authenticate(req)
      next()
    },
    express.json({ limit: maxSaveBytes, strict: true }),
    async (req, res) => {
      const row = await access(await authenticate(req), readWrite(req.body))
      res.json({ revision: row!.revision, updatedAt: row!.updatedAt })
    },
  )
}
