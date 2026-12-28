import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { ESLint } from 'eslint'
import bcd from '@mdn/browser-compat-data' with { type: 'json' }
import compat from 'eslint-plugin-compat'
import { configureVueProject, defineConfigWithVueTs, vueTsConfigs } from '@vue/eslint-config-typescript'
import { minimum, modernTargets } from './browser-targets.ts'

const targets = {
  chrome: minimum.Chrome,
  chrome_android: minimum.Chrome,
  webview_android: minimum.Chrome,
  edge: minimum.Edge,
  firefox: minimum.Firefox,
  safari: minimum.Safari,
  safari_ios: minimum.iOS,
}

// BCD uses dotted versions, including upper bounds such as '≤37'.
function atMost(version, target) {
  if (typeof version !== 'string') return version === true
  const parts = version.replace(/^≤/, '').split('.').map(Number)
  const floor = target.split('.').map(Number)
  for (const [i, part] of parts.entries()) {
    if (part !== (floor[i] ?? 0)) return part < (floor[i] ?? 0)
  }
  return true
}

function unsupported(support, target) {
  if (!support) return false
  const versions = [support].flat().filter(s => !s.flags && !s.prefix && !s.alternative_name)
  return !versions.some(s => atMost(s.version_added, target) && !atMost(s.version_removed, target))
}

// Check the constructors too. The static-method scan cannot see a missing
// compression stream and a UA-only check cannot guarantee actual availability.
for (const api of ['CompressionStream', 'DecompressionStream']) {
  for (const [name, target] of Object.entries(targets)) {
    const support = bcd.api[api][api].__compat.support[name]
    assert.ok(support && !unsupported(support, target), name + ' ' + target + ' requires ' + api)
  }
}

// Keep this list specific to methods supplied in both the page and worker realms.
const installed = process.argv.includes('--audit')
  ? []
  : [
      // bootstrap/abortSignal.ts
      'AbortSignal.any',
      'AbortSignal.timeout',
      // Vite modern polyfills + workerCompatibility.ts
      'Promise.withResolvers',
      'URL.canParse',
      'URL.parse',
    ]

// compat 7's AST database omits static methods such as AbortSignal.any.
// Use ESLint's built-in property rule with the same browser baseline.
function unsupportedMethods(records, dom, polyfills) {
  const restrictions = []
  for (const [object, methods] of Object.entries(records)) {
    for (const [key, method] of Object.entries(methods)) {
      if (dom && !key.endsWith('_static')) continue
      const property = key.replace(/_static$/, '')
      if (polyfills.includes(object + '.' + property)) continue
      const missing = Object.entries(targets)
        .filter(([name, target]) => unsupported(method?.__compat?.support?.[name], target))
        .map(([name, target]) => name + ' ' + target)
      if (!missing.length) continue
      restrictions.push({
        object,
        property,
        message: 'Not available in ' + missing.join(', ') + '. Check the page and worker polyfills.',
      })
    }
  }
  return restrictions
}

function compatibility(polyfills) {
  return {
    plugins: { compat },
    settings: { browsers: modernTargets, lintAllEsApis: true, polyfills },
    rules: {
      'compat/compat': 'error',
      'no-restricted-properties': [
        'error',
        ...unsupportedMethods(bcd.api, true, polyfills),
        ...unsupportedMethods(bcd.javascript.builtins, false, polyfills),
      ],
    },
  }
}

// Standalone animation workers have no page or battle bootstrap.
const animation = 'packages/web-ui/src/services/animation/*.worker.ts'
// Avoid scanning unrelated build trees and linked workspaces for Vue SFCs.
configureVueProject({ rootDir: resolve('packages/web-ui/src') })
const eslint = new ESLint({
  overrideConfigFile: true,
  overrideConfig: defineConfigWithVueTs(
    vueTsConfigs.base,
    { files: ['packages/*/src/**/*.{ts,tsx,mts,js,vue}'], ignores: [animation], ...compatibility(installed) },
    { files: [animation], ...compatibility([]) },
  ),
  ignorePatterns: ['**/__tests__/**', '**/*.test.*', '**/*.d.ts'],
})

// Positive controls ensure Vue scripts and TS workers are parsed and the rules actually run.
const [vue] = await eslint.lintText('<script setup lang="ts">const x: boolean = document.prerendering</script>', {
  filePath: 'packages/web-ui/src/probe.vue',
})
assert.ok(
  vue.messages.some(m => m.ruleId === 'compat/compat'),
  'Vue compatibility check is inactive',
)
const [ts] = await eslint.lintText('AbortSignal.any([])', {
  filePath: 'packages/web-ui/src/services/animation/probe.worker.ts',
})
assert.ok(
  ts.messages.some(m => m.ruleId === 'no-restricted-properties'),
  'Static API check is inactive',
)

const results = await eslint.lintFiles([
  'packages/{web-ui,battle,client,const,expedition,interface,local-profile,p2p-transport,pack-loader,protocol,schema}/src/**/*.{ts,tsx,mts,js,vue}',
  'packages/content-dev/src/{dependency-specs,environment-rules,environment-transfer,registry-releases}.ts',
])
const formatter = await eslint.loadFormatter('stylish')
console.log(formatter.format(results))
console.log(modernTargets.join(', ') + ': checked ' + results.length + ' source files')
if (results.some(result => result.errorCount || result.warningCount)) process.exitCode = 1
