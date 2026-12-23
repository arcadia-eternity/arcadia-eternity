import assert from 'node:assert/strict'
import { ESLint } from 'eslint'
import bcd from '@mdn/browser-compat-data' with { type: 'json' }
import compat from 'eslint-plugin-compat'
import { defineConfigWithVueTs, vueTsConfigs } from '@vue/eslint-config-typescript'

const chrome = 100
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
      const support = method?.__compat?.support?.chrome
      if (!support) continue
      const versions = [support].flat().filter(s => !s.flags && !s.prefix && !s.alternative_name)
      if (versions.some(s => s.version_added === true || parseFloat(s.version_added) <= chrome)) continue
      if (!versions.length) continue
      restrictions.push({
        object,
        property,
        message: 'Not available in Chrome ' + chrome + '. Check the page and worker polyfills.',
      })
    }
  }
  return restrictions
}

function compatibility(polyfills) {
  return {
    plugins: { compat },
    settings: { browsers: ['Chrome ' + chrome], lintAllEsApis: true, polyfills },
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
console.log('Chrome ' + chrome + ': checked ' + results.length + ' source files')
if (results.some(result => result.errorCount || result.warningCount)) process.exitCode = 1
