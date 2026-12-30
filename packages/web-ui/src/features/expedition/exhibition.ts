import { computed, shallowRef } from 'vue'
import {
  arenaRoster,
  exhibitionPurse,
  exhibitionRotationSchema,
  nextExhibitionRotation,
  type arenaBoard,
  type Owner,
  type Run,
} from '@arcadia-eternity/expedition'

const opens = Date.parse('2026-12-31T00:00:00+08:00')
const closes = Date.parse('2027-01-14T00:00:00+08:00')

export function exhibitionOpen(now: number) {
  return now >= opens && now < closes
}

// Both records outlive a visit but belong only to this account's limited exhibition.
export function createExhibitionHistory(owner: Owner) {
  const key = JSON.stringify(['expedition.arena', opens, owner.platform, owner.account])
  const rotationKey = key + '.rotation'
  function read(name: string): unknown {
    try {
      return JSON.parse(localStorage.getItem(name) ?? 'null')
    } catch {
      // Embedded browsers can deny storage. The current session still works.
    }
  }
  function write(name: string, value: unknown) {
    try {
      localStorage.setItem(name, JSON.stringify(value))
    } catch {
      // A failed write must not interrupt the show.
    }
  }
  function readSeen() {
    const ids = read(key)
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
  }
  const seen = shallowRef(new Set(readSeen()))
  const cards = computed(() => arenaRoster(seen.value))
  const count = computed(() => cards.value.filter(card => card.details).length)
  let rotation = exhibitionRotationSchema.safeParse(read(rotationKey)).data ?? { misses: 0, played: [] }
  function offer(id: string) {
    if (!exhibitionOpen(Date.now())) return
    const next = nextExhibitionRotation(rotation, id)
    if (next === rotation) return
    rotation = next
    write(rotationKey, rotation)
  }
  function record(arena: NonNullable<Run['arena']>) {
    if (!arena.result || !exhibitionOpen(Date.now())) return
    const { id } = arena.matches[arena.index]
    const next = new Set([...readSeen(), ...seen.value, id])
    if (arena.result.form) next.add(id + '/form')
    if (next.size === seen.value.size) return
    seen.value = next
    write(key, [...next])
  }
  return {
    cards,
    count,
    record,
    offer,
    get rotation() {
      return rotation
    },
  }
}
export type ExhibitionHistory = ReturnType<typeof createExhibitionHistory>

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
