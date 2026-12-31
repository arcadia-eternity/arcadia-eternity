export const stargazer = 'star-shadow-community:pet_guanxingzhe'
export const starShadows = [2562, 2563, 2564, 2566, 2568, 2569] as const
export const starSkills = (...ids: string[]) => ids.map(id => 'star-shadow-community:skill_' + id)
export const soloStars: ReadonlyMap<string, string[]> = new Map([
  [
    'star-shadow-community:pet_xingzhishouying',
    starSkills('xingyi', 'xingxi_xingyi', 'ruohuafanzhi', 'shengguangchengjie', 'xingzhining'),
  ],
  [
    'star-shadow-community:pet_xingzhiquying',
    starSkills('xingying', 'shenshengquti', 'xingchenjiasuo', 'niandongposui', 'xingchenjuexing'),
  ],
  [
    'star-shadow-community:pet_xingzhibiying',
    starSkills('xingchen_huinu', 'xingfu', 'xingzhisuo', 'liurenzhuanmie', 'xingchenxiemu'),
  ],
  [
    'star-shadow-community:pet_xingzhizuying',
    starSkills('xingtu', 'kongjianzhedie', 'xingjijinghua', 'xingmuqixi', 'lingdianlianji'),
  ],
  [
    'star-shadow-community:pet_xingzhibeiying',
    starSkills('xinggu', 'shengdunjiahu', 'fanshejiahu', 'xingdunfanbu', 'shengguangxili_huifu'),
  ],
  [
    'star-shadow-community:pet_xingzhixinying',
    starSkills('xingpo', 'hezhikuozeng', 'touyingyanmie', 'fanzhixinghe', 'xinyingzhinu'),
  ],
])
export const formation: readonly string[][] = [
  starSkills('xingzou', 'xingxi_xingyi', 'shengguangchengjie', 'xingci', 'xingzhining'),
  starSkills('xingchenjiasuo', 'xingying', 'niandongposui', 'xingchenchuanci', 'xingchenjuexing'),
  starSkills('xingchen_huinu', 'xingzhisuo', 'liurenzhuanmie', 'xingfu', 'xingchenxiemu'),
  starSkills('xingtu', 'xingjijinghua', 'xiangweitujin', 'xingmuqixi', 'lingdianlianji'),
  starSkills('xinggu', 'shengdunjiahu', 'xingdunfanbu', 'fanshejiahu', 'shengguangxili_huifu'),
  starSkills('xingpo', 'fanzhixinghe', 'touyingyanmie', 'xingchenpomie_baodi_75', 'xinyingzhinu'),
]

export const stargazerSkills = starSkills(
  'xingchenhuandun',
  'xingchencaijue',
  'xingchenpomie',
  'xingwen',
  'xingchen',
  'xingchenzhiyin',
  'xingyunjuta',
  'liuxingyu',
  'jiguangxingren',
  'xinghuizhinu',
  'xingxie',
  'shengguangshenpan',
  'shengguangchengjie',
  'xigemakong',
)
