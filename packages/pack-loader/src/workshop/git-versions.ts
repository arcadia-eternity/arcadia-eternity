import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import semver from 'semver'
import { fail } from './encoding'
import type { WorkshopVersion, WorkshopVersionLister } from './client'

const exec = promisify(execFile)

/** `git ls-remote --tags` output as npm reads it: a `v<semver>` tag names a version, peeled to its commit. */
export function parseTagVersions(output: string): WorkshopVersion[] {
  const tags = new Map<string, string>()
  const peeled = new Map<string, string>()
  for (const line of output.split('\n')) {
    const match = /^([0-9a-f]{40})\trefs\/tags\/(.+?)(\^\{\})?$/.exec(line.trim())
    if (!match) continue
    ;(match[3] ? peeled : tags).set(match[2], match[1])
  }
  const versions = new Map<string, string>()
  for (const [tag, sha] of tags) {
    const match = /v?(\d+\.\d+\.\d+(?:[-+].+)?)$/.exec(tag)
    const version = match && semver.valid(match[1], true) ? semver.clean(match[1], true) : null
    if (version) versions.set(version, peeled.get(tag) ?? sha)
  }
  return [...versions]
    .map(([version, commit]) => ({ version, commit }))
    .sort((a, b) => semver.rcompare(a.version, b.version))
}

/**
 * Versions of Git sources read with the local `git`. Only HTTPS is allowed, without hooks, credentials, prompts
 * or redirects to other hosts. Hosts without Git report `GIT_REQUIRED` so the user can install it.
 */
export function gitVersionLister(
  options: { timeoutMs?: number; githubGitMirror?: string } = {},
): WorkshopVersionLister {
  return async (project, signal) => {
    if (project.source.type !== 'git') fail('WORKSHOP_SOURCE_UNSUPPORTED')
    try {
      const { stdout } = await exec(
        'git',
        [
          '-c',
          'protocol.allow=never',
          '-c',
          'protocol.https.allow=always',
          '-c',
          'credential.helper=',
          '-c',
          'http.followRedirects=false',
          ...(options.githubGitMirror ? ['-c', `url.${options.githubGitMirror}.insteadOf=https://github.com/`] : []),
          'ls-remote',
          '--tags',
          '--',
          project.source.url + '.git',
        ],
        {
          env: {
            PATH: process.env.PATH ?? '',
            ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
            ...(process.env.GIT_SSL_CAINFO ? { GIT_SSL_CAINFO: process.env.GIT_SSL_CAINFO } : {}),
            GIT_CONFIG_NOSYSTEM: '1',
            GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
            GIT_TERMINAL_PROMPT: '0',
          },
          signal,
          timeout: options.timeoutMs ?? 30_000,
          maxBuffer: 8 * 1024 * 1024,
          windowsHide: true,
        },
      )
      return parseTagVersions(stdout)
    } catch (error) {
      signal.throwIfAborted()
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') fail('GIT_REQUIRED', 'Install Git to use Git sources')
      fail('WORKSHOP_GIT_FAILED', project.source.url)
    }
  }
}
