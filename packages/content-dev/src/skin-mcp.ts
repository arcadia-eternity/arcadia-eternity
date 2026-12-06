import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { ResourceDefinitionSchema, SkinPackageSchema } from '@arcadia-eternity/schema'
import { buildSkinProject, readSkinSource, saveSkinSource } from './skin-project.ts'
import { AuthorWorkspace } from './workspace.ts'
import { workshopDeclaration } from './workshop-author.ts'

export async function serveSkins(root: string, readOnly: boolean) {
  const workspace = await AuthorWorkspace.open(root, { watch: false, readOnly, allowSkinProject: true })
  const server = new McpServer({ name: 'arcadia-skins', version: '1.0.0' })
  const result = (value: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value) }] })
  server.registerTool(
    'skin_read',
    { description: 'Read the skins, source revision and shared data/resources catalog.', inputSchema: {} },
    async () =>
      result({
        ...(await readSkinSource(root)),
        resources: (await workspace.snapshot()).records.filter(row => row.kind === 'resources'),
      }),
  )
  server.registerTool(
    'skin_check',
    { description: 'Validate local assets and return a preview inventory.', inputSchema: {} },
    async () => result(await buildSkinProject(root, false)),
  )
  server.registerTool(
    'skin_declare',
    {
      description: 'Prepare an npm Workshop submission after publishing the skin archive.',
      inputSchema: { id: z.string(), title: z.string() },
    },
    async input => {
      const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
      return result(workshopDeclaration(manifest, { ...input, npm: true }))
    },
  )
  if (!workspace.readOnly) {
    server.registerTool(
      'resource_save',
      {
        description:
          'Save a shared resource. Use a new data/resources file and null expectedVersion to create one, or the file, index and version from skin_read to edit it.',
        inputSchema: {
          file: z.string().regex(/^data\/resources\/.+\.(json|ya?ml)$/),
          index: z.int().nonnegative().nullable().optional(),
          expectedVersion: z.string().nullable(),
          record: ResourceDefinitionSchema,
        },
      },
      async input => {
        const saved = await workspace.saveChanges({
          changes: [{ ...input, kind: input.expectedVersion === null ? 'create-record' : 'record' }],
        })
        return { ...result(saved), isError: !saved.complete }
      },
    )
    server.registerTool(
      'skin_save',
      {
        description: 'Replace the skin definitions at the expected revision.',
        inputSchema: { revision: z.string(), source: SkinPackageSchema },
      },
      async input => result(await saveSkinSource(root, input.source, input.revision)),
    )
    server.registerTool(
      'skin_build',
      {
        description: 'Build the skin resource manifest. Use pack --release to create the installable archive.',
        inputSchema: {},
      },
      async () => result(await buildSkinProject(root, true)),
    )
  }
  await server.connect(new StdioServerTransport())
}
