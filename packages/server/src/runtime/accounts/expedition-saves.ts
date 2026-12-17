import { StorageConflictError, type SQLAccountDirectory } from '@arcadia-eternity/database'
import express, { type Express, type Request } from 'express'
import { SessionError } from '../session'

export const expeditionSavePath = '/api/v1/account/expedition'
interface CloudSave {
  payload: string
  updatedAt: number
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
    typeof body.payload !== 'string' ||
    !/^lamp1\.[A-Za-z0-9+/]+={0,2}$/.test(body.payload)
  )
    throw new SessionError('INVALID_EXPEDITION_SAVE', 400)
  return { revision: body.revision, payload: body.payload }
}

// The server stores an opaque client checkpoint, never player-supplied code or executable battle input.
export function mountExpeditionSaves(
  app: Express,
  directory: SQLAccountDirectory,
  authenticate: (req: Request) => string,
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
    res.json(await access(authenticate(req)))
  })
  // Authenticate before accepting a larger body. Keep the default JSON limit on all other player routes.
  app.put(
    expeditionSavePath,
    (req, _res, next) => {
      authenticate(req)
      next()
    },
    express.json({ limit: '2mb', strict: true }),
    async (req, res) => {
      const row = await access(authenticate(req), readWrite(req.body))
      res.json({ revision: row!.revision, updatedAt: row!.updatedAt })
    },
  )
}
