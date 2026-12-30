import { computed, shallowRef, type ComputedRef, type InjectionKey } from 'vue'
import { arenaRoster, exhibitionPurse, type arenaBoard, type Owner, type Run } from '@arcadia-eternity/expedition'

const opens = Date.parse('2026-12-31T00:00:00+08:00')
const closes = Date.parse('2027-01-14T00:00:00+08:00')

export function exhibitionOpen(now: number) {
  return now >= opens && now < closes
}

// Keep the limited collection separate from both the visit's purse and the expedition save.
export function createArenaAlbum(owner: Owner) {
  const key = JSON.stringify(['expedition.arena', opens, owner.platform, owner.account])
  function read() {
    try {
      const ids: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
      if (Array.isArray(ids)) return ids.filter((id): id is string => typeof id === 'string')
    } catch {
      // Embedded browsers can deny storage. The current session still works.
    }
    return []
  }
  const seen = shallowRef(new Set(read()))
  const cards = computed(() => arenaRoster(seen.value))
  const count = computed(() => cards.value.filter(card => card.details).length)
  function record(arena: NonNullable<Run['arena']>) {
    if (!arena.result || !exhibitionOpen(Date.now())) return
    const { id } = arena.matches[arena.index]
    const next = new Set([...read(), ...seen.value, id])
    if (arena.result.form) next.add(id + '/form')
    if (next.size === seen.value.size) return
    seen.value = next
    try {
      localStorage.setItem(key, JSON.stringify([...next]))
    } catch {
      // The local album is optional, settlement must not depend on it.
    }
  }
  return { cards, count, record }
}
export const arenaAlbumKey: InjectionKey<ComputedRef<ReturnType<typeof createArenaAlbum> | undefined>> = Symbol()

export function newLedger() {
  return { chips: exhibitionPurse, rounds: 0, won: 0, lost: 0, void: 0, watched: 0, last: '' }
}

export type Ledger = ReturnType<typeof newLedger>

type Outcome = NonNullable<ReturnType<typeof arenaBoard>['result']>['outcome']

export function recordShow(ledger: Ledger, title: string, outcome: Outcome, chips: number): Ledger {
  return {
    ...ledger,
    chips,
    rounds: ledger.rounds + 1,
    [outcome]: ledger[outcome] + 1,
    last: title,
  }
}

export function exhibitionReceipt(ledger: Ledger) {
  const net = ledger.chips - exhibitionPurse
  const profit = (net > 0 ? '+' : '') + net + ' 筹码'
  const stamp = net > 0 ? '禁止入内' : net < 0 ? '贵宾' : ledger.watched === ledger.rounds ? '占座' : '两清'
  const comment =
    net > 0
      ? '下回您来，咱俩换个位置。'
      : net < 0
        ? '您坐着别动，我去给您续茶。'
        : ledger.watched === ledger.rounds
          ? '椅子的磨损费还没算呢。'
          : '白忙活一场。咱俩都是。'
  const record = '押中 ' + ledger.won + '　未中 ' + ledger.lost + '　退票 ' + ledger.void + '　观战 ' + ledger.watched
  const text = [
    '《阿卡迪亚远征》沙漠之鹰斗鸡场 · 特别公演',
    '看了 ' + ledger.rounds + ' 场，净收益 ' + profit + '。最后一场《' + ledger.last + '》',
    record,
    '周扒皮「' + comment + '」',
  ].join('\n')
  return { profit, stamp, comment, record, text }
}
