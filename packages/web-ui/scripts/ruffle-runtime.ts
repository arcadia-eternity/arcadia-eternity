import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { petContainerUrl } from 'seer2-pet-animator/core'

// These are the entry and both core/WASM pairs used by swf-player.html.
const files = [
  'ruffle.js',
  'core.ruffle.16d61072ac7fdc4d5013.js',
  'core.ruffle.994eeef0a471a88cd0e3.js',
  '878d548199cddef07035.wasm',
  '172de42e6619eac8f371.wasm',
]

// Toy permits CDN resource reads but must not offer navigation to other sites.
// Ruffle's openUrlMode applies to movies, not its own menu, help and panic UI.
export function toyRuffleEntry() {
  const entry = readFileSync(new URL('../node_modules/@ruffle-rs/ruffle/ruffle.js', import.meta.url), 'utf8')
  // Review the UI again before shipping another Ruffle revision.
  if (
    createHash('sha256').update(entry).digest('hex') !==
    '26036a94567088dfb3de88a759e8ed10a4cea07b29500af36f345eef42420098'
  )
    throw Error('Review Toy navigation for the new Ruffle entry')
  const local = entry
    .replace('contextMenu:j.On', 'contextMenu:j.Off')
    .replace(/,n\(\),e\.push\(\{text:qe\("context-menu-about-ruffle".*?window\.open\(Be,"_blank"\)\}\}\)/, '')
    .replace(
      /qe\("enable-hardware-acceleration"\).*?qe\("enable-hardware-acceleration-link"\)/,
      '"请在浏览器设置中启用硬件加速。"',
    )
    // Keep error details local, without wiki, update or issue-report actions.
    .replace(
      /const Ge=\{OpenDemo:.*?;function Ye/,
      'const Ge={ShowDetails:{type:"show_details"},openWiki:()=>null,createReportOrUpdate:()=>null};function Ye',
    )
    .replace(
      'children:l.map(e=>function({action:e,showDetails:',
      'children:[Ge.ShowDetails].map(e=>function({action:e,showDetails:',
    )
    .replace(/if\("open_link"===e.type\).*?\}\}\(\{action:e,showDetails:/, '}({action:e,showDetails:')
  if (
    /window\.open\(|https:\/\/github\.com|target:"_(top|blank)"|open_link|children:l.map\(e=>function\(\{action:/.test(
      local,
    )
  )
    throw Error('Unexpected external navigation in Toy Ruffle')
  return local
}

export function ruffleRuntimeHashes(entry?: string) {
  return Object.fromEntries(
    files.map(name => {
      const bytes =
        name === 'ruffle.js' && entry
          ? entry
          : readFileSync(new URL(`../node_modules/@ruffle-rs/ruffle/${name}`, import.meta.url))
      return [name, createHash('sha256').update(bytes).digest('hex')]
    }),
  )
}

export function swfContainerHashes() {
  const hash = (url: URL) => createHash('sha256').update(readFileSync(url)).digest('hex')
  return {
    movie: hash(new URL(petContainerUrl)),
    timeline: hash(new URL('../src/services/swf/Timeline.swf', import.meta.url)),
  }
}
