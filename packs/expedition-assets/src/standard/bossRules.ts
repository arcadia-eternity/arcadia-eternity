export const king = 'expedition/king'
export const underworld = 'expedition/underworld'
export const intent = {
  idle: 1,
  charging: 2,
  ready: 3,
  first: 4,
  firstSpent: 5,
  second: 6,
  secondSpent: 7,
  rest: 8,
  bloodWindow: 9,
  bloodSpent: 10,
} as const
export const sins = [
  ['skill_kuangbaozhiyi', '狂暴之翼'],
  ['skill_yuwangzhiyi', '欲望之翼'],
  ['skill_baoshizhixin', '暴食之心'],
  ['skill_tanlanzhiyi', '贪婪之翼'],
  ['skill_xuruozhiyi', '虚弱之翼'],
  ['skill_dujizhiyi', '妒忌之翼'],
  ['skill_aomanzhiyi', '傲慢之翼'],
] as const
export function kingPhase(hp: number, max: number) {
  return Math.max(1, Math.min(5, 6 - Math.ceil((5 * hp) / max)))
}
