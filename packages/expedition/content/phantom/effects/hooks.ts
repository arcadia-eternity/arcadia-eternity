import {
  ops,
  type NativeEffectContext as Frame,
  type Pet,
  type CodeEffectModuleContext as Content,
} from '@arcadia-eternity/battle/authoring'

export const stats = ['atk', 'spa', 'def', 'spd', 'spe'] as const
export function prototype(content: Content, id: string, local = true) {
  const m = content.marks.get(local ? content.id(id) : id)
  if (!m) throw Error('Unknown phantom mark ' + id)
  return m
}
export function active(pet: Pet, id: string) {
  return pet.marks.find(m => m.baseId === id && m.isActive && !m.isSuppressed)
}
export function hooks(content: Content, pet: Pet) {
  return active(pet, content.id('mark_yinggou'))?.stack ?? 0
}
export function gain(ctx: Frame, content: Content, pet: Pet, amount: number) {
  if (amount > 0 && pet.isAlive) ops.addMark(prototype(content, 'mark_yinggou'), { stack: amount })(ctx, [pet])
}
export function spend(ctx: Frame, content: Content, pet: Pet, cap: number) {
  const m = active(pet, content.id('mark_yinggou'))
  if (!m) return 0
  const before = m.stack
  ops.consumeStacks(Math.min(before, cap))(ctx, [m])
  return before - (m.isActive ? m.stack : 0)
}
