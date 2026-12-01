import { sha512 } from '@noble/hashes/sha2.js'
import type { AssetManifest } from '@arcadia-eternity/schema'
import type { resolvePackLoadOrder, resolvePackEntriesFromRef } from '@arcadia-eternity/battle/pack'
import type { AssetConflict, PackLoaderOptions, DataPackManifest } from './types'
import YAML from 'yaml'

export type AssetLoadRecord = {
  manifest: AssetManifest
  url: string
}

type HttpResolvedPack = {
  manifest: DataPackManifest
  manifestUrl: string
  dataRoot: URL
}

/** Manifest and asset transport shared by runtime-specific loaders. */
export class PackTransport {
  protected async resolveHttpPackLoadOrder(
    entryManifestUrl: string,
    options: PackLoaderOptions,
    errors: string[],
  ): Promise<HttpResolvedPack[]> {
    const continueOnError = options.continueOnError ?? false
    const state = new Map<string, 'visiting' | 'done'>()
    const resolved = new Map<string, HttpResolvedPack>()
    const order: HttpResolvedPack[] = []

    const visit = async (
      manifestUrlInput: string,
      context?: {
        fromManifestId?: string
        expectedId?: string
        optional?: boolean
      },
    ): Promise<void> => {
      const manifestUrl = this.toAbsoluteHttpUrl(this.resolveManifestUrl(manifestUrlInput))
      const currentState = state.get(manifestUrl)
      if (currentState === 'done') {
        const manifest = resolved.get(manifestUrl)!.manifest
        if (context?.expectedId && manifest.id !== context.expectedId) {
          const message = `pack id mismatch (${manifestUrl}): expected '${context.expectedId}', got '${manifest.id}'`
          if (context.optional || continueOnError) {
            errors.push(message)
            return
          }
          throw new Error(message)
        }
        return
      }
      if (currentState === 'visiting') {
        const message = `pack dependency cycle detected: ${manifestUrl}`
        if (context?.optional || continueOnError) {
          errors.push(message)
          return
        }
        throw new Error(message)
      }

      state.set(manifestUrl, 'visiting')

      let manifest: DataPackManifest
      try {
        manifest = await this.fetchJson<DataPackManifest>(manifestUrl)
      } catch (error) {
        state.delete(manifestUrl)
        const message = `pack manifest load error (${manifestUrl}): ${error instanceof Error ? error.message : typeof error === 'string' ? error : 'Unknown error'}`
        if (context?.optional || continueOnError) {
          errors.push(message)
          return
        }
        throw new Error(message, { cause: error })
      }

      if (context?.expectedId && manifest.id !== context.expectedId) {
        state.delete(manifestUrl)
        const message = `pack id mismatch (${manifestUrl}): expected '${context.expectedId}', got '${manifest.id}'`
        if (context.optional || continueOnError) {
          errors.push(message)
          return
        }
        throw new Error(message)
      }

      for (const dep of manifest.dependencies ?? []) {
        const depManifestUrl = this.resolveHttpDependencyManifestUrl(dep.path, manifestUrl)
        try {
          await visit(depManifestUrl, {
            fromManifestId: manifest.id,
            expectedId: dep.id,
            optional: dep.optional,
          })
        } catch (error) {
          if (dep.optional || continueOnError) {
            const message = `pack dependency warning (${manifest.id} -> ${dep.path}): ${error instanceof Error ? error.message : typeof error === 'string' ? error : 'Unknown error'}`
            errors.push(message)
            continue
          }
          throw error
        }
      }

      const item: HttpResolvedPack = {
        manifest,
        manifestUrl,
        dataRoot: this.resolveDirectoryUrl(manifest.paths?.dataDir ?? '.', manifestUrl),
      }
      resolved.set(manifestUrl, item)
      order.push(item)
      state.set(manifestUrl, 'done')
    }

    await visit(entryManifestUrl)
    const normalizedEntryManifestUrl = this.toAbsoluteHttpUrl(this.resolveManifestUrl(entryManifestUrl))
    if (!resolved.has(normalizedEntryManifestUrl)) {
      throw new Error(`Failed to resolve entry pack manifest: ${normalizedEntryManifestUrl}`)
    }
    return order
  }

  protected resolveHttpDependencyManifestUrl(dependencyPath: string, manifestUrl: string): string {
    if (dependencyPath.startsWith('http://') || dependencyPath.startsWith('https://')) {
      return this.resolveManifestUrl(dependencyPath)
    }
    const normalized = dependencyPath.endsWith('.json')
      ? dependencyPath
      : `${dependencyPath.replace(/\/+$/, '')}/pack.json`
    return new URL(normalized, manifestUrl).toString()
  }

  protected async loadAssetsFromManifest(
    manifest: DataPackManifest,
    manifestUrl: string,
    options: PackLoaderOptions,
    errors: string[],
  ): Promise<{ records: AssetLoadRecord[]; conflicts: AssetConflict[] }> {
    if (!manifest.assetsRef) return { records: [], conflicts: [] }
    const continueOnError = options.continueOnError ?? false
    const refs = Array.isArray(manifest.assetsRef) ? manifest.assetsRef : [manifest.assetsRef]
    const loaded: AssetLoadRecord[] = []
    const visited = new Set<string>()
    const stack = new Set<string>()

    const walk = async (assetRef: string, relativeToUrl: string): Promise<void> => {
      const url = this.resolveAssetManifestUrl(assetRef, relativeToUrl)
      if (stack.has(url)) {
        const message = `asset manifest cycle detected: ${[...stack, url].join(' -> ')}`
        if (!continueOnError) throw new Error(message)
        errors.push(message)
        return
      }
      if (visited.has(url)) return
      stack.add(url)
      try {
        const assetManifestRaw = await this.fetchText(url)
        const assetManifest = JSON.parse(assetManifestRaw) as AssetManifest
        if ('mappings' in assetManifest)
          throw new Error('Legacy asset mappings are unsupported; migrate to presentation v2')
        const dependencies = assetManifest.dependencies ?? []
        for (const depRef of dependencies) {
          await walk(depRef, url)
        }
        const normalized: AssetManifest = {
          ...assetManifest,
          assets: assetManifest.assets.map(entry => ({
            ...entry,
            uri: this.resolveAssetUri(entry.uri, url),
          })),
        }
        loaded.push({ manifest: normalized, url })
        visited.add(url)
      } catch (error) {
        const message = `asset manifest load error (${assetRef}): ${error instanceof Error ? error.message : typeof error === 'string' ? error : 'Unknown error'}`
        if (!continueOnError) throw error
        errors.push(message)
      } finally {
        stack.delete(url)
      }
    }

    for (const ref of refs) {
      await walk(ref, manifestUrl)
    }

    const conflicts = this.detectAssetConflicts(loaded)
    return { records: loaded, conflicts }
  }

  protected detectAssetConflicts(loaded: AssetLoadRecord[]): AssetConflict[] {
    const conflicts: AssetConflict[] = []
    const assetUriById = new Map<string, string>()

    for (const item of loaded) {
      const { manifest, url } = item
      for (const asset of manifest.assets) {
        const previous = assetUriById.get(asset.id)
        if (previous !== undefined && previous !== asset.uri) {
          conflicts.push({
            kind: 'assetUri',
            scope: 'assets',
            key: asset.id,
            previous,
            next: asset.uri,
            manifestId: manifest.id,
            manifestVersion: manifest.version,
            manifestUrl: url,
          })
        }
        assetUriById.set(asset.id, asset.uri)
      }
    }
    return conflicts
  }

  protected resolveManifestUrl(packRef: string): string {
    return packRef.endsWith('.json') ? packRef : `${packRef.replace(/\/+$/, '')}/pack.json`
  }

  protected async resolveNodePackPath(packRef: string): Promise<string> {
    const { resolvePackPathFromRef } = await this.importNodePackResolver()
    return resolvePackPathFromRef(packRef)
  }

  protected resolveAssetManifestUrl(assetRef: string, manifestUrl: string): string {
    if (assetRef.startsWith('http://') || assetRef.startsWith('https://')) {
      return assetRef
    }
    const normalized = assetRef.endsWith('.json') ? assetRef : `${assetRef.replace(/\/+$/, '')}/assets.json`
    return new URL(normalized, manifestUrl).toString()
  }

  protected resolveAssetUri(uri: string, assetManifestUrl: string): string {
    // Keep already absolute/protocol URIs as-is (http, https, file, tauri, asset, data, blob...)
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(uri)) {
      return uri
    }
    // Resolve package-relative/bundled file URIs against assets.json location.
    return new URL(uri, assetManifestUrl).toString()
  }

  protected resolveDirectoryUrl(dir: string, baseUrl: string): URL {
    const normalizedDir = dir === '.' ? './' : `${dir.replace(/\/+$/, '')}/`
    return new URL(normalizedDir, baseUrl)
  }

  protected toAbsoluteHttpUrl(urlOrPath: string): string {
    return new URL(urlOrPath, this.getHttpBaseUrl()).toString()
  }

  protected getHttpBaseUrl(): string {
    const maybeLocation = (globalThis as { location?: { href?: string } }).location
    if (typeof maybeLocation?.href === 'string' && maybeLocation.href.length > 0) {
      return maybeLocation.href
    }
    return 'http://localhost/'
  }

  protected async fetchArray(url: string): Promise<Record<string, unknown>[]> {
    try {
      const text = await this.fetchText(url)
      const isJson = url.toLowerCase().endsWith('.json')
      const parsed = isJson ? JSON.parse(text) : YAML.parse(text, { merge: true })
      if (!Array.isArray(parsed)) {
        throw new Error(`Expected array content from ${url}`)
      }
      return parsed as Record<string, unknown>[]
    } catch (error) {
      if (url.endsWith('.yaml')) {
        const jsonUrl = url.replace(/\.yaml$/, '.json')
        const text = await this.fetchText(jsonUrl)
        const parsed = JSON.parse(text)
        if (!Array.isArray(parsed)) {
          throw new Error(`Expected array content from ${jsonUrl}`, { cause: error })
        }
        return parsed as Record<string, unknown>[]
      }
      throw error
    }
  }

  protected async fetchObject(url: string): Promise<Record<string, unknown>> {
    const parseObject = (text: string, source: string) => {
      const value: unknown = source.toLowerCase().endsWith('.json')
        ? JSON.parse(text)
        : YAML.parse(text, { merge: true })
      if (!value || typeof value !== 'object' || Array.isArray(value))
        throw new Error(`Expected object content from ${source}`)
      return value as Record<string, unknown>
    }
    try {
      return parseObject(await this.fetchText(url), url)
    } catch (error) {
      if (!url.endsWith('.yaml')) throw error
      const jsonUrl = url.replace(/\.yaml$/, '.json')
      return parseObject(await this.fetchText(jsonUrl), jsonUrl)
    }
  }

  protected async fetchJson<T>(url: string): Promise<T> {
    const text = await this.fetchText(url)
    return JSON.parse(text) as T
  }

  protected async fetchText(url: string): Promise<string> {
    const response = await fetch(url)
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} for ${url}`)
    }
    return response.text()
  }

  protected async importNodePackResolver(): Promise<{
    resolvePackPathFromRef: (packRef: string) => Promise<string>
    resolvePackEntriesFromRef: typeof resolvePackEntriesFromRef
    resolvePackLoadOrder: typeof resolvePackLoadOrder
  }> {
    const specifier = '@arcadia-eternity/battle/pack'
    const module = await import(/* @vite-ignore */ specifier)
    return module as {
      resolvePackPathFromRef: (packRef: string) => Promise<string>
      resolvePackEntriesFromRef: typeof resolvePackEntriesFromRef
      resolvePackLoadOrder: typeof resolvePackLoadOrder
    }
  }

  protected async loadAssetsFromNodeFs(
    packPath: string,
    manifest: DataPackManifest | undefined,
    options: PackLoaderOptions,
    errors: string[],
  ): Promise<AssetLoadRecord[]> {
    if (!manifest?.assetsRef) return []
    const continueOnError = options.continueOnError ?? false
    const refs = Array.isArray(manifest.assetsRef) ? manifest.assetsRef : [manifest.assetsRef]
    const loaded: AssetLoadRecord[] = []
    const visited = new Set<string>()
    const stack = new Set<string>()

    const walk = async (assetRef: string, relativeToPath: string): Promise<void> => {
      const assetPaths = await this.resolveNodeAssetManifestPaths(assetRef, relativeToPath)
      for (const assetPath of assetPaths) {
        if (stack.has(assetPath)) {
          const message = `asset manifest cycle detected: ${[...stack, assetPath].join(' -> ')}`
          if (!continueOnError) throw new Error(message)
          errors.push(message)
          continue
        }
        if (visited.has(assetPath)) continue
        stack.add(assetPath)
        try {
          const assetManifest = JSON.parse(await this.readNodeText(assetPath)) as AssetManifest
          if ('mappings' in assetManifest)
            throw new Error('Legacy asset mappings are unsupported; migrate to presentation v2')
          for (const dep of assetManifest.dependencies ?? []) {
            await walk(dep, assetPath)
          }
          loaded.push({
            manifest: assetManifest,
            url: assetPath,
          })
          visited.add(assetPath)
        } catch (error) {
          const message = `asset manifest load error (${assetRef}): ${error instanceof Error ? error.message : typeof error === 'string' ? error : 'Unknown error'}`
          if (!continueOnError) throw error
          errors.push(message)
        } finally {
          stack.delete(assetPath)
        }
      }
    }

    for (const ref of refs) {
      await walk(ref, packPath)
    }
    return loaded
  }

  protected async resolveNodeAssetManifestPaths(assetRef: string, relativeToPath: string): Promise<string[]> {
    const { dirname, resolve, basename } = await import('node:path')
    const { stat, readdir } = await import('node:fs/promises')
    const basePath = resolve(dirname(relativeToPath), assetRef)

    try {
      const baseStat = await stat(basePath)
      if (!baseStat.isDirectory()) {
        return [basePath]
      }
      const entries = await readdir(basePath, { withFileTypes: true })
      const jsonFiles = entries
        .filter(entry => entry.isFile() && entry.name.toLowerCase().endsWith('.json'))
        .map(entry => resolve(basePath, entry.name))
      if (jsonFiles.length === 0) {
        return [resolve(basePath, 'assets.json')]
      }
      jsonFiles.sort((a, b) => {
        const aIsDefault = basename(a).toLowerCase() === 'assets.json'
        const bIsDefault = basename(b).toLowerCase() === 'assets.json'
        if (aIsDefault && !bIsDefault) return -1
        if (!aIsDefault && bIsDefault) return 1
        return a.localeCompare(b)
      })
      return jsonFiles
    } catch {
      const normalizedRef = assetRef.endsWith('.json') ? assetRef : `${assetRef.replace(/\/+$/, '')}/assets.json`
      return [resolve(dirname(relativeToPath), normalizedRef)]
    }
  }

  protected async readNodeText(path: string): Promise<string> {
    const { readFile } = await import('node:fs/promises')
    return readFile(path, 'utf8')
  }

  protected async computeIntegrity(content: string): Promise<string> {
    const bytes = new TextEncoder().encode(content)
    const hashBytes = sha512(bytes)
    let base64: string
    if (typeof Buffer !== 'undefined') {
      base64 = Buffer.from(hashBytes).toString('base64')
    } else {
      let binary = ''
      for (const byte of hashBytes) binary += String.fromCharCode(byte)
      base64 = btoa(binary)
    }
    return `sha512-${base64}`
  }
}
