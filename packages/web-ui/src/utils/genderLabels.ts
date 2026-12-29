import { Gender } from '@arcadia-eternity/const'

export const genderNames = {
  [Gender.Male]: '雄性',
  [Gender.Female]: '雌性',
  [Gender.NoGender]: '无性别',
  [Gender.Fusion]: '合体',
} satisfies Record<Gender, string>
