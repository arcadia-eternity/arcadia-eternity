import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { lampLocalStore, toyLocalStore } from '../src/browser'
import type { Owner } from '../src/save'

// Each device has an independent database. Reopening it simulates a new tab or reload.
export function testDevice({ platform, account }: Owner) {
  const factory = new IDBFactory()
  return () => (platform === 'toy' ? toyLocalStore : lampLocalStore)(account, factory)
}
