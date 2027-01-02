import { VitePWA } from 'vite-plugin-pwa'
import { battleWorkerBundle } from './scripts/battle-worker-bundle.ts'
import { webLicenses } from './scripts/web-licenses.ts'
import { PROTOCOL_VERSION } from '@arcadia-eternity/protocol'
import { fileURLToPath, URL } from 'node:url'

import { defineConfig, loadEnv, normalizePath, type UserConfig } from 'vite'
import legacy from '@vitejs/plugin-legacy'
import { browserCheck } from './scripts/browser-check.ts'
import { modernTargets } from './scripts/browser-targets.ts'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import { expeditionPlugin } from './scripts/expedition-bundle.ts'
import { stageExpeditionAssets } from './scripts/expedition-assets.mjs'
import expeditionRecipe from '../expedition/standard-packages.ts'
import { assertArchiveDistribution, buildWebInstallation, stageBundledArchives } from './scripts/web-installation.mjs'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { viteStaticCopy } from 'vite-plugin-static-copy'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'
import tailwindcss from '@tailwindcss/vite'
import { execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { buildWebContent } from './scripts/build-web-content.mjs'
import { ruffleRuntimeHashes, swfContainerHashes, toyRuffleEntry } from './scripts/ruffle-runtime.ts'
import { desktopMirrorBase } from './src/config/desktopReleaseMirror.ts'
import { releaseName } from './src/services/installationPaths.ts'

// Auto-imported styles are injected after Vite's initial dependency scan.
const elementPlusComponents = new URL('./components/', import.meta.resolve('element-plus'))
const elementPlusStyles = readdirSync(elementPlusComponents, { withFileTypes: true })
  .filter(entry => entry.isDirectory() && existsSync(new URL(`${entry.name}/style/css.mjs`, elementPlusComponents)))
  .map(entry => `element-plus/es/components/${entry.name}/style/css`)

function buildCommitHash(): string {
  const configured = process.env.GITHUB_SHA || process.env.COMMIT_HASH
  if (configured) return configured
  try {
    return String(execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })).trim()
  } catch {
    // Source archives and Docker contexts intentionally omit Git metadata.
    return 'unknown'
  }
}

// https://vite.dev/config/
export default defineConfig(async ({ mode, command }): Promise<UserConfig> => {
  const expedition = expeditionPlugin()
  const toy = mode === 'expedition-toy'
  const start = toy ? './index.html' : './'
  const staticMode = process.env.VITE_STATIC_MODE === '1'
  const onlineStores = new Set(
    ['privateRoom', 'matchmaking'].map(name =>
      normalizePath(fileURLToPath(new URL('./src/stores/' + name + '.ts', import.meta.url))),
    ),
  )
  const desktop = process.env.ARCADIA_DESKTOP_RENDERER === '1'
  const toyEntry = toy ? toyRuffleEntry() : undefined
  const ruffle = ruffleRuntimeHashes(toyEntry)
  const licenses = webLicenses(Object.keys(ruffle))
  const workerPlugins = () => [expedition(), licenses.worker()]
  const browserOnly = command === 'build' && !desktop
  const checkBrowser = !desktop && (toy || !staticMode)
  const env = loadEnv(mode, process.cwd())
  const environmentProject = toy ? undefined : process.env.ARCADIA_WEB_ENVIRONMENT_PROJECT?.trim() || undefined
  const {
    files: webContent,
    mediaTargets,
    dispose,
  } = environmentProject ? await buildWebContent(environmentProject) : await buildWebInstallation(toy)
  // Online navigation can return the new entry while the previous worker still owns release.json.
  // Keep that URL for older clients and precache the build-specific copy alongside it.
  let releaseDigest = ''
  if (browserOnly && !toy && !staticMode && !environmentProject) {
    const release = webContent.get('official-content/' + releaseName())
    if (!release) throw Error('Missing web content release')
    releaseDigest = createHash('sha256').update(release).digest('hex')
    webContent.set('official-content/' + releaseName(releaseDigest), release)
  }
  const archiveHashes = await stageBundledArchives(webContent, toy)
  await stageExpeditionAssets(webContent, expeditionRecipe.base, expeditionRecipe.extensions, toy)
  const backendOrigin = process.env.VITE_BACKEND_ORIGIN ?? env.VITE_BACKEND_ORIGIN ?? '/'
  const autoConnect = process.env.VITE_AUTO_CONNECT ?? env.VITE_AUTO_CONNECT ?? 'true'
  if (!['true', 'false'].includes(autoConnect)) throw new Error('VITE_AUTO_CONNECT must be true or false')
  if (backendOrigin !== '/') {
    const origin = new URL(backendOrigin)
    if (!['http:', 'https:'].includes(origin.protocol) || origin.origin !== backendOrigin)
      throw new Error('VITE_BACKEND_ORIGIN must be / or an exact HTTP(S) origin')
  }
  const deploymentConfig = JSON.stringify({
    schemaVersion: 1,
    backendOrigin,
    autoConnect: autoConnect === 'true',
    allowServerSelection: true,
  })
  return {
    publicDir: toy ? false : 'public',
    base: toy || staticMode ? './' : '/',
    define: {
      'import.meta.env.VITE_BROWSER_ONLY': JSON.stringify(browserOnly ? '1' : '0'),
      ...(toy && {
        'import.meta.env.VITE_STATIC_MODE': JSON.stringify('1'),
        'import.meta.env.VITE_MEDIA_DISTRIBUTION': JSON.stringify({ workers: 3, autoRetry: true }),
      }),
      'import.meta.env.VITE_WEB_INSTALLATION': JSON.stringify(environmentProject ? '0' : '1'),
      'import.meta.env.VITE_WEB_RELEASE_SHA256': JSON.stringify(releaseDigest),
      __BUNDLED_ARCHIVES__: JSON.stringify(archiveHashes),
      __HAS_BASE_SKINS__: webContent.has('environment/skins.json'),
      __SWF_CONTAINER_SHA256__: JSON.stringify(swfContainerHashes()),
      __RUFFLE_RUNTIME_SHA256__: JSON.stringify(ruffle),
      'import.meta.env.VITE_PREPARED_ENVIRONMENT': JSON.stringify('1'),
      'import.meta.env.VITE_MIRROR_OFFICIAL_MEDIA': JSON.stringify(toy || environmentProject ? '0' : '1'),
      // 注入构建时间和commit hash
      'import.meta.env.VITE_BUILD_TIME': JSON.stringify(new Date().toISOString()),
      'import.meta.env.VITE_COMMIT_HASH': JSON.stringify(buildCommitHash()),
      // 下载源配置
      'import.meta.env.VITE_DOWNLOAD_SOURCES': JSON.stringify(process.env.VITE_DOWNLOAD_SOURCES || 'github'),
      'import.meta.env.VITE_CDN_BASE_URL': JSON.stringify(process.env.VITE_CDN_BASE_URL || ''),
      'import.meta.env.VITE_DESKTOP_R2_BASE_URL': JSON.stringify(desktopMirrorBase(env.VITE_DESKTOP_R2_BASE_URL) ?? ''),
    },
    server: {
      watch: {
        ignored: ['**/packs/**/assets/**', '**/packs/**/data/**', '**/packs/**/locales/**'],
      },
      proxy: {
        '/health': { target: 'http://localhost:8102' },
        '/socket.io': { target: 'http://localhost:8102', ws: true },
        '/api': {
          target: 'http://localhost:8102',
          changeOrigin: true,
          ws: true,
          secure: false,
        },
      },
    },
    worker: { format: 'es', plugins: workerPlugins },
    optimizeDeps: {
      include: [
        'element-plus/es',
        ...elementPlusStyles,
        // Discover worker-only polyfills before Vite can reload a page mid-install.
        'core-js/modules/es.promise.with-resolvers.js',
        'core-js/modules/web.url.can-parse.js',
        'core-js/modules/web.url.parse.js',
        'core-js/modules/es.array.to-reversed.js',
        'core-js/modules/es.array.to-sorted.js',
        'core-js/modules/es.array.to-spliced.js',
        // The workshop worker imports UPM after installing its browser filesystem shim.
        'upm',
        'upm/resolver',
        '@esotericsoftware/spine-core',
        '@seer-pet-anim/spine-bundle',
        '@seer-pet-anim/spine-bundle/parse',
        '@seer-pet-anim/spine-renderer',
        '@seer-pet-anim/swf-bundle',
        '@seer-pet-anim/swf-bundle/parse',
        '@seer-pet-anim/swf-renderer',
      ],
      exclude: ['seer2-pet-animator/core', 'wasm-webp'],
    },
    build: {
      ...(toy && { outDir: 'dist-toy', rolldownOptions: { input: 'toy.html' } }),
      assetsInlineLimit: (filePath, content) => {
        if (filePath.endsWith('.swf')) return toy
        // 其他文件使用默认的4KB阈值
        return content.length < 4096
      },
    },
    assetsInclude: ['**/*.swf'], // 确保SWF文件被识别为资源
    plugins: [
      browserOnly && {
        name: 'arcadia-app-icons',
        transformIndexHtml() {
          return [
            {
              tag: 'link',
              attrs: { rel: 'apple-touch-icon', href: toy || staticMode ? './app-192.png' : '/app-192.png' },
            },
            ...(!toy ? [{ tag: 'meta', attrs: { name: 'theme-color', content: '#092336' } }] : []),
          ]
        },
        generateBundle() {
          ;[192, 512].forEach(size => {
            const src = `app-${size}.png`
            const icon = toy
              ? `./src/features/expedition/icons/${size}.png`
              : size === 512
                ? './electron/icon.png'
                : './src/assets/app/192.png'
            const source = readFileSync(new URL(icon, import.meta.url))
            this.emitFile({ type: 'asset', fileName: src, source })
          })
        },
      },
      browserOnly &&
        VitePWA({
          strategies: 'injectManifest',
          srcDir: 'src/app',
          filename: 'sw.ts',
          injectRegister: false,
          includeManifestIcons: false,
          manifestFilename: 'app.json',
          manifest: {
            id: start,
            name: toy ? '阿卡迪亚远征' : '阿卡迪亚：永恒之门',
            short_name: toy ? '远征' : '灯泡',
            lang: 'zh-CN',
            start_url: start,
            scope: './',
            shortcuts: toy
              ? []
              : ['expedition', 'team-builder', 'local-battle'].map((path, i) => ({
                  name: ['远征', '队伍编辑', '人机对战'][i],
                  url: (staticMode ? './#/' : './') + path,
                })),
            display: 'standalone',
            theme_color: '#092336',
            background_color: '#092336',
            icons: [192, 512].map(size => ({ src: `app-${size}.png`, sizes: `${size}x${size}`, type: 'image/png' })),
          },
          integration: { closeBundleOrder: 'post' },
          injectManifest: {
            buildPlugins: { vite: [licenses.serviceWorker] },
            rollupFormat: 'iife',
            maximumFileSizeToCacheInBytes: 32 * 1024 * 1024,
            globPatterns: ['**/*.*'],
            globIgnores: ['scripts/**', '**/*.map', 'arcadia-web-manifest.json', 'app.json', 'sw.js', 'offline-*'],
            modifyURLPrefix: toy ? { 'toy.html': 'index.html' } : {},
          },
        }),
      checkBrowser && browserCheck(),
      // Web and Toy share the same module-capable WebView baseline.
      browserOnly &&
        legacy({
          modernTargets,
          modernPolyfills: true,
          renderLegacyChunks: false,
        }),
      expedition(),
      battleWorkerBundle(workerPlugins),
      licenses.renderer,
      (staticMode || toy) && {
        // These modules only define Pinia stores. Shared pages can drop their
        // imports when the online branches are compiled out.
        name: 'offline-store-imports',
        apply: 'build',
        enforce: 'post',
        transform(code, id) {
          if (onlineStores.has(normalizePath(id))) return { code, moduleSideEffects: false }
        },
      },
      {
        // AuthorGitWorkspace uses plain diffs. Skip the default registry of every
        // highlight.js grammar without changing lowlight for other consumers.
        name: 'plain-git-diff',
        apply: 'build',
        transform(code, id) {
          if (!normalizePath(id).endsWith('/@git-diff-view/lowlight/dist/esm/index.mjs')) return
          return code.replace('createLowlight(all)', 'createLowlight()')
        },
      },
      toy && {
        name: 'toy-svg-references',
        enforce: 'pre',
        transform(code, id) {
          if (id.endsWith('.css')) return code.replaceAll('.svg?inline', '.svg?no-inline')
        },
      },
      {
        name: 'arcadia-web-content',
        configureServer(server) {
          const expeditionManifest = normalizePath(
            fileURLToPath(new URL('../../packs/expedition-assets/resources.yaml', import.meta.url)),
          )
          server.watcher.add(expeditionManifest)
          server.watcher.on('change', file => {
            if (normalizePath(file) === expeditionManifest) void server.restart()
          })
          server.middlewares.use((req, res, next) => {
            if (!req.url || !['GET', 'HEAD'].includes(req.method ?? '')) return next()
            const path = new URL(req.url, 'http://localhost').pathname.slice(1)
            const content = webContent.get(path)
            if (content === undefined) return next()
            res.setHeader('Cache-Control', 'no-store')
            res.setHeader('Content-Type', path.endsWith('.json') ? 'application/json' : 'application/yaml')
            if (path.startsWith('expedition/assets/'))
              res.setHeader(
                'Content-Type',
                path.endsWith('.mp3') ? 'audio/mpeg' : path.endsWith('.png') ? 'image/png' : 'image/webp',
              )
            if (path.endsWith('.bin')) res.setHeader('Content-Type', 'application/octet-stream')
            if (path.endsWith('.tgz')) res.setHeader('Content-Type', 'application/gzip')
            res.end(req.method === 'HEAD' ? undefined : content)
          })
        },
        generateBundle() {
          for (const [fileName, source] of webContent) this.emitFile({ type: 'asset', fileName, source })
        },
        writeBundle(_, bundle) {
          assertArchiveDistribution(webContent, bundle)
        },
        async closeBundle() {
          await dispose()
        },
      },
      !toy && {
        name: 'arcadia-deployment-config',
        configureServer(server) {
          server.middlewares.use('/arcadia-client.json', (_req, res) => {
            res.setHeader('Content-Type', 'application/json')
            res.setHeader('Cache-Control', 'no-store')
            res.end(deploymentConfig)
          })
        },
        closeBundle() {
          const version = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version
          writeFileSync(new URL('./dist/arcadia-client.json', import.meta.url), deploymentConfig)
          writeFileSync(
            new URL('./dist/arcadia-web-manifest.json', import.meta.url),
            JSON.stringify({ schemaVersion: 1, protocolVersion: PROTOCOL_VERSION, version }),
          )
        },
      },
      vue(),
      vueDevTools(),
      tailwindcss(),
      AutoImport({
        dts: !toy && !staticMode && !browserOnly,
        resolvers: [ElementPlusResolver()],
      }),
      Components({
        dts: !toy && !staticMode && !browserOnly,
        resolvers: [ElementPlusResolver()],
      }),
      viteStaticCopy({
        targets: [
          // Web embeds the player via ?raw. Electron opens dist/swf-player.html directly.
          ...(command === 'build' && !browserOnly && !toy
            ? [{ src: 'src/services/swf/swf-player.html', dest: '.', rename: { stripBase: true as const } }]
            : []),
          {
            src: 'node_modules/@esotericsoftware/spine-core/LICENSE',
            dest: 'licenses',
            rename: { stripBase: true, name: 'spine-runtimes.txt' },
          },
          {
            src: 'node_modules/@seer-pet-anim/spine-renderer/LICENSE',
            dest: 'licenses',
            rename: { stripBase: true, name: 'seer-pet-anim.txt' },
          },
          ...mediaTargets.map(target => ({
            ...target,
            src: normalizePath(target.src),
            rename: { stripBase: true as const },
          })),
          ...['LICENSE_MIT', 'LICENSE_APACHE'].map(name => ({
            src: 'node_modules/@ruffle-rs/ruffle/' + name,
            dest: 'licenses',
            rename: { stripBase: true as const, name: 'ruffle-' + name + '.txt' },
          })),
          // Ship the same entry and JS/WASM pairs the player verifies.
          ...Object.keys(ruffle).map(name => ({
            src: 'node_modules/@ruffle-rs/ruffle/' + name,
            dest: 'ruffle',
            rename: { stripBase: true as const },
            ...(toyEntry && name === 'ruffle.js' && { transform: () => toyEntry }),
          })),
        ],
        // 忽略找不到文件的错误，继续处理其他目标
        silent: true,
        watch: {
          reloadPageOnChange: false,
        },
      }),
    ],
    resolve: {
      alias: {
        // Bind SDK release approvals to the same local archives as the main app.
        '@arcadia-eternity/pack-loader/browser-install': fileURLToPath(
          new URL('./src/services/bundledPacks.ts', import.meta.url),
        ),
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
  }
})
