// Each group needs one alternative. A generic check/consume operation alone
// cannot tell us whether the move still works without its bonus.
const sound = [['opponent/mark_yinbo']]
const ice = [['self/mark_yijibingyao', 'self/mark_erjibingyao', 'self/mark_sanjibingyao']]
const sand = [['self/mark_shafenshen_lulu']]
const requirements: Readonly<Record<string, readonly (readonly string[])[]>> = {
  skill_fengwenfushi: [['opponent/mark_fengwen']],
  skill_zhifangranshao: [['self/mark_zengzhong']],
  skill_kongqihudun: [['self/mark_kongqichuliang']],
  skill_jinzhenfenmo: [['opponent/mark_maidijinzhen']],
  skill_hongxinlianjie: [
    ['self/mark_hongxinyinji', 'self/mark_taohongyinji'],
    ['opponent/mark_xinzhiyinji', 'opponent/mark_xuehongyinji'],
  ],
  skill_jueduifangyu: sand,
  skill_shafulao: sand,
  skill_jinyin: sound,
  skill_zaoyin: sound,
  skill_yinbopingzhang: sound,
  skill_yinbao: sound,
  skill_xingjiu: [['self/mark_weizui', 'self/mark_lanzui']],
  skill_xisheng: ice,
  skill_tubian: ice,
}

export function requiredMarks(id: string) {
  return requirements[id] ?? []
}
export function marksReady(id: string, stacks: (key: string) => number) {
  return requiredMarks(id).every(group => group.some(key => stacks(key) >= (key === sand[0][0] ? 3 : 1)))
}
