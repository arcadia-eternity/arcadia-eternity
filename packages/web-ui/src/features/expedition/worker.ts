import { exposeHostWorker } from '@arcadia-eternity/battle/sandbox/effects'
import { expeditionExtension } from '@arcadia-eternity/expedition'

exposeHostWorker({ extension: expeditionExtension })
