#!/usr/bin/env node
const [directory, ...flags] = process.argv.slice(2)
if (directory && flags.includes('--skins')) {
  if (flags.some(flag => !['--skins', '--read-only', '--published'].includes(flag)))
    throw Error('Unsupported skin MCP option')
  const { serveSkins } = await import('../dist/skin-mcp.js')
  await serveSkins(directory, flags.includes('--read-only') || flags.includes('--published'))
} else await import('../dist/mcp.js')
