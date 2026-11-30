import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { workshopArguments } from './command-discovery.ts'
import {
  prepareWorkshopIssueSubmission,
  prepareWorkshopSubmission,
  type WorkshopPreflightOptions,
} from './workshop-author.ts'

const workshopUsage = [
  `arcadia-content workshop declare ${workshopArguments}`,
  `arcadia-content workshop submit ${workshopArguments} [--no-open]`,
].join('\n')

function openWorkshopIssue(url: string) {
  const printFallback = () => console.error('Open the Workshop issue URL from the JSON output in your browser.')
  let child
  const options = { detached: true, stdio: 'ignore', windowsHide: true, shell: false } as const
  switch (process.platform) {
    case 'darwin':
      child = spawn('/usr/bin/open', [url], options)
      break
    case 'win32':
      if (process.env.SystemRoot)
        child = spawn(
          join(process.env.SystemRoot, 'System32', 'rundll32.exe'),
          ['url.dll,FileProtocolHandler', url],
          options,
        )
      break
    case 'linux':
      if (process.env.DISPLAY || process.env.WAYLAND_DISPLAY) child = spawn('xdg-open', [url], options)
      break
  }
  if (!child) return printFallback()
  child.once('error', printFallback)
  child.unref()
}

export async function workshopCli(
  args: string[],
  {
    interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY),
    open = openWorkshopIssue,
    preflight,
  }: { interactive?: boolean; open?: (url: string) => void; preflight?: WorkshopPreflightOptions } = {},
) {
  const [operation, ...rest] = args
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      id: { type: 'string' },
      npm: { type: 'boolean' },
      title: { type: 'string' },
      summary: { type: 'string' },
      author: { type: 'string', multiple: true },
      tag: { type: 'string', multiple: true },
      ...(operation === 'submit' && { 'no-open': { type: 'boolean' as const } }),
    },
  })
  if ((operation !== 'declare' && operation !== 'submit') || !values.id || positionals.length > 1)
    throw new Error(workshopUsage)
  const directory = positionals[0] ?? '.'
  const input = {
    id: values.id,
    npm: values.npm,
    title: values.title,
    summary: values.summary,
    authors: values.author,
    tags: values.tag,
  }
  if (operation === 'declare') {
    const submission = await prepareWorkshopSubmission(directory, input, preflight)
    console.log(JSON.stringify(submission, null, 2))
    if (!submission.check.verified.length) process.exitCode = 1
    return
  }

  const submission = await prepareWorkshopIssueSubmission(directory, input, preflight)
  console.log(JSON.stringify(submission, null, 2))
  if ('error' in submission) {
    process.exitCode = 1
    return
  }
  if (values['no-open'] || !interactive) return
  if (submission.requiresPaste)
    console.error('Copy the declaration object from the JSON output and paste it into the form’s declaration field.')
  open(submission.url)
}
