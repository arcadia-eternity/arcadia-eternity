import {
  BattleMessageType as Message,
  type BaseBattleMessage,
  type BattleMessage,
  type PlayerBattleMessage,
  freezeBattleMessage,
  publicBattleMessage,
} from './message'

const controls = [
  Message.TeamSelectionStart,
  Message.TeamSelectionComplete,
  Message.TurnAction,
  Message.ForcedSwitch,
  Message.FaintSwitch,
  Message.InvalidAction,
  Message.Info,
  Message.Error,
] as const

export type HistoryMessageType = Exclude<Message, (typeof controls)[number]>
const recorded = new Set<Message>(Object.values(Message).filter(type => !controls.some(control => control === type)))
export function isHistoryMessageType(type: Message): type is HistoryMessageType {
  return recorded.has(type)
}

type View = 'player' | 'engine'
export type HistoryMessage<
  Type extends HistoryMessageType = HistoryMessageType,
  Perspective extends View = 'player',
> = {
  [Key in HistoryMessageType]: Readonly<
    Omit<BaseBattleMessage<Key>, 'stateDelta' | 'data'> & {
      turn: number
      data: Readonly<Perspective extends 'player' ? PlayerBattleMessage<Key>['data'] : BaseBattleMessage<Key>['data']>
    }
  >
}[Type]

export interface HistoryFilter {
  readonly after?: number
  readonly limit?: number
  readonly type?: HistoryMessageType
  readonly actorId?: string
  readonly turn?: number
}

type FullMessage = HistoryMessage<HistoryMessageType, 'engine'>
function skillCause(message: FullMessage) {
  switch (message.type) {
    case Message.Damage:
      return message.data.skillSequenceId ?? message.data.result?.origin.skillSequenceId
    case Message.DamageFail:
      return message.data.result?.origin.skillSequenceId
  }
}
function actor(message: FullMessage) {
  switch (message.type) {
    case Message.SkillUse:
    case Message.SkillUseFail:
    case Message.SkillMiss:
    case Message.SkillUseEnd:
      return message.data.user
    case Message.Damage:
      return message.data.actorId ?? message.data.result?.origin.petId
    case Message.DamageFail:
      return message.data.result?.origin.petId
    case Message.RageChange:
      return message.data.pet
    case Message.PetSwitch:
      return message.data.toPet
    case Message.PetDefeated:
      return message.data.killer
    case Message.MarkApply:
      return message.data.mark.appliedBy?.petId
  }
}

export class HistoryQuery<Entry extends FullMessage> {
  constructor(
    private readonly messages: readonly Entry[],
    private readonly currentTurn: number,
    private readonly ancestors: (message: Entry) => Iterable<FullMessage>,
  ) {}
  where(predicate: (message: Entry) => boolean): HistoryQuery<Entry> {
    return new HistoryQuery(this.messages.filter(predicate), this.currentTurn, this.ancestors)
  }
  from(actorId: string) {
    return this.where(message => actor(message) === actorId)
  }
  during(turn: number | 'turn') {
    return this.where(message => message.turn === (turn === 'turn' ? this.currentTurn : turn))
  }
  before(sequenceId: number) {
    return this.where(message => message.sequenceId !== undefined && message.sequenceId < sequenceId)
  }
  within(sequenceId: number) {
    return this.where(message => {
      if (message.sequenceId === sequenceId) return true
      for (const parent of this.ancestors(message)) if (parent.sequenceId === sequenceId) return true
      return false
    })
  }
  all() {
    return this.messages
  }
  exists() {
    return this.messages.length > 0
  }
  count() {
    return this.messages.length
  }
  sum(select: (message: Entry) => number) {
    return this.messages.reduce((total, message) => total + select(message), 0)
  }
}

export type BattleHistoryView<Perspective extends View = 'player'> = Pick<
  BattleHistory<Perspective>,
  'query' | 'read' | 'get' | 'findParent' | 'findCause' | 'complete' | 'currentTurn'
>

export class BattleHistory<Perspective extends View = 'player'> {
  protected readonly messages = new Map<number | symbol, HistoryMessage<HistoryMessageType, Perspective>>()
  protected battleId?: string
  protected latestSequenceId = -1
  protected droppedThrough = -1
  protected turn = 0
  protected contiguous = true
  constructor(
    protected readonly capacity = 4096,
    private readonly view: Perspective = 'player' as Perspective,
  ) {
    if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > 16384)
      throw new RangeError('Invalid battle history capacity')
  }
  get currentTurn() {
    return this.turn
  }
  get complete() {
    return this.contiguous && this.droppedThrough === -1 && this.latestSequenceId >= 0
  }
  reset() {
    this.messages.clear()
    this.battleId = undefined
    this.latestSequenceId = this.droppedThrough = -1
    this.turn = 0
    this.contiguous = true
  }
  reconnect(turn: number, sequenceId?: number) {
    if (sequenceId !== undefined && sequenceId < this.latestSequenceId) return
    this.turn = turn
    if (sequenceId !== this.latestSequenceId) this.contiguous = false
  }
  rebuild(messages: Iterable<BattleMessage>) {
    this.reset()
    for (const message of messages) this.accept(message)
  }
  accept(message: BattleMessage) {
    if (this.battleId !== undefined && message.battleId !== this.battleId) this.reset()
    this.battleId = message.battleId
    const { sequenceId, type } = message
    if (sequenceId !== undefined) {
      if (sequenceId <= this.latestSequenceId) return
      if (sequenceId !== this.latestSequenceId + 1) this.contiguous = false
      this.latestSequenceId = sequenceId
    } else this.contiguous = false
    this.turn =
      message.turn ??
      (message.type === Message.TurnStart || message.type === Message.TurnEnd ? message.data.turn : this.turn)
    if (!isHistoryMessageType(type) || !message.data || typeof message.data !== 'object') return
    const { stateDelta: _delta, ...fields } = this.view === 'player' ? publicBattleMessage(message) : message
    const entry = structuredClone({ ...fields, turn: this.turn })
    const record = freezeBattleMessage(entry) as HistoryMessage<HistoryMessageType, Perspective>
    this.messages.set(sequenceId ?? Symbol(), record)
    if (this.messages.size > this.capacity) {
      const oldest = this.messages.keys().next().value!
      this.messages.delete(oldest)
      if (typeof oldest === 'number') this.droppedThrough = oldest
    }
  }
  get(sequenceId: number) {
    return this.messages.get(sequenceId)
  }
  private *ancestors(
    current: FullMessage,
    cause = false,
  ): IterableIterator<HistoryMessage<HistoryMessageType, Perspective>> {
    while (current.sequenceId !== undefined) {
      const origin = cause ? skillCause(current) : undefined
      const next = origin ?? current.parentSequenceId
      if (next === undefined || next >= current.sequenceId) return
      const parent = this.get(next)
      if (!parent) return
      yield parent
      current = parent
    }
  }
  findParent<Type extends HistoryMessageType>(sequenceId: number, type: Type, cause = false) {
    const message = this.get(sequenceId)
    if (message)
      for (const parent of this.ancestors(message, cause)) {
        if (parent.type === type) return parent as HistoryMessage<Type, Perspective>
      }
  }
  findCause<Type extends HistoryMessageType>(sequenceId: number, type: Type) {
    return this.findParent(sequenceId, type, true)
  }
  query<Type extends HistoryMessageType>(type: Type) {
    const matches: HistoryMessage<Type, Perspective>[] = []
    for (const message of this.messages.values()) {
      if (message.type === type) matches.push(message as HistoryMessage<Type, Perspective>)
    }
    return new HistoryQuery(matches, this.turn, message => this.ancestors(message))
  }
  read(filter?: HistoryFilter) {
    return this.readPage(filter, message => message)
  }
  protected readPage<Entry extends FullMessage>(
    { after, limit = 128, type, actorId, turn }: HistoryFilter = {},
    project: (message: HistoryMessage<HistoryMessageType, Perspective>) => Entry,
  ) {
    if (
      (after !== undefined && (!Number.isSafeInteger(after) || after < -1)) ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 512
    )
      throw new RangeError('Invalid battle history page')
    const messages: Entry[] = []
    for (const message of this.messages.values()) {
      if (
        (after !== undefined && (message.sequenceId === undefined || message.sequenceId <= after)) ||
        (type && message.type !== type) ||
        (turn !== undefined && message.turn !== turn)
      )
        continue
      const entry = project(message)
      if (actorId !== undefined && actor(entry) !== actorId) continue
      messages.push(entry)
      if (messages.length === limit) break
    }
    return {
      messages,
      latestSequenceId: this.latestSequenceId,
      droppedThrough: this.droppedThrough,
      complete: this.complete,
    }
  }
}
