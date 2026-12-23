import '../../bootstrap/workerCompatibility'
import { exposeHostWorker } from '@arcadia-eternity/battle/sandbox/effects'
import { expeditionExtension, standardBattleBundle } from '@arcadia-eternity/expedition'

import bundle from 'virtual:expedition/effects'

exposeHostWorker({ extension: expeditionExtension, bundle: standardBattleBundle(bundle) })
