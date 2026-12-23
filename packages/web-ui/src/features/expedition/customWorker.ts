import '../../bootstrap/workerCompatibility'
import { exposeHostWorker } from '@arcadia-eternity/battle/sandbox/effects'
import { expeditionExtension } from '@arcadia-eternity/expedition'

// Custom sources never inherit the standard expedition's executable modules.
exposeHostWorker({ extension: expeditionExtension })
