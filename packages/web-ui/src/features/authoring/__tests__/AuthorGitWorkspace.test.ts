import { mount, flushPromises } from '@vue/test-utils'
import { it, expect, vi } from 'vitest'
import AuthorGitWorkspace from '../AuthorGitWorkspace.vue'
import { authorCall } from '../types'

vi.mock('../types', () => ({ authorCall: vi.fn(), jobStates: { succeeded: '已通过' } }))

it('asks for a lockfile before a release and generates it from the release view', async () => {
  const actions = vi.mocked(authorCall)
  actions.mockImplementation(async input =>
    input.action === 'git' ? { repository: true, branch: 'main', tags: [], files: [] } : undefined,
  )
  const props = {
    project: 'pack',
    projectName: 'Frost',
    message: '',
    releaseOpen: true,
    dirty: false,
    running: false,
    version: '0.1.0',
  }
  const wrapper = mount(AuthorGitWorkspace, {
    props: { ...props, hasLock: false },
    global: { stubs: { CreatorGitHubPanel: true } },
  })
  try {
    await flushPromises()
    expect(wrapper.text()).toContain('缺少 package-lock.json')
    const generate = wrapper.findAll('button').find(button => button.text() === '生成 npm 锁文件')!
    expect(generate.classes()).toContain('primary')
    expect(
      wrapper
        .findAll('button')
        .find(button => button.text() === '检查并生成发行包')!
        .classes(),
    ).not.toContain('primary')
    await generate.trigger('click')
    await flushPromises()
    expect(actions).toHaveBeenCalledWith({ action: 'update-author-lock', id: 'pack' })

    await wrapper.setProps({ hasLock: true })
    expect(wrapper.text()).not.toContain('缺少 package-lock.json')
    expect(wrapper.findAll('button').some(button => button.text() === '更新 npm 锁文件')).toBe(true)
  } finally {
    wrapper.unmount()
  }
})

it.each([false, true])(
  'copies only the declaration after preflight without Creator login (requiresPaste=%s)',
  async requiresPaste => {
    const projectId = `${'a'.repeat(64)}.${'b'.repeat(64)}`
    const declaration = JSON.stringify({ id: projectId, kind: 'environment', source: { type: 'npm' } })
    const actions = vi.mocked(authorCall)
    actions.mockClear()
    actions.mockImplementation(async input => {
      if (input.action === 'git') return { repository: true, branch: 'main', files: [] }
      if (input.operation === 'account') return { connecting: false }
      if (input.action === 'workshop-submit') {
        return input.source === 'git'
          ? {
              verified: [],
              diagnostics: [{ version: '1.0.0', code: 'WORKSHOP_LIFECYCLE_SCRIPT', message: 'Remove install scripts' }],
              error: '请检查公开 Git 仓库及发行标签后重试',
            }
          : { verified: ['1.0.0'], diagnostics: [], declaration, requiresPaste }
      }
      throw new Error(`Unexpected action ${input.action}`)
    })
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const wrapper = mount(AuthorGitWorkspace, {
      props: {
        project: 'environment',
        projectName: 'Frost',
        releaseOpen: true,
        message: '',
        dirty: false,
        running: false,
      },
    })
    try {
      await flushPromises()
      expect(wrapper.text()).toContain('前往 GitHub 同步')
      const section = wrapper.get('section[aria-label="申请官方收录"]')
      expect(section.get('button[type="submit"]').attributes()).toHaveProperty('disabled')
      expect(actions.mock.calls.some(([input]) => input.action === 'workshop-submit')).toBe(false)
      const input = section.get('input')
      expect(input.element.maxLength).toBe(projectId.length)
      await input.setValue(projectId)
      await section.get('form').trigger('submit')
      await flushPromises()
      expect(actions).toHaveBeenLastCalledWith({
        action: 'workshop-submit',
        id: 'environment',
        projectId,
        source: 'git',
      })
      expect(section.get('[role="alert"]').text()).toContain('发行标签')
      expect(section.get('ul').text()).toContain('1.0.0 Remove install scripts')
      expect(section.find('button[type="button"]').exists()).toBe(false)
      await section.get('select').setValue('npm')
      expect(section.find('[role="alert"]').exists()).toBe(false)
      await section.get('form').trigger('submit')
      await flushPromises()
      expect(actions).toHaveBeenLastCalledWith({
        action: 'workshop-submit',
        id: 'environment',
        projectId,
        source: 'npm',
      })
      expect(section.get('[role="status"]').text()).toContain('1.0.0')
      expect(writeText).not.toHaveBeenCalled()
      await section.get('button[type="button"]').trigger('click')
      expect(writeText).toHaveBeenCalledExactlyOnceWith(declaration)
      expect(section.text().includes('Declaration')).toBe(requiresPaste)
    } finally {
      wrapper.unmount()
      vi.unstubAllGlobals()
    }
  },
)

it('renders both sides of a plain unified diff without syntax highlighting', async () => {
  // jsdom has no canvas text metrics. DiffView measures line numbers when wrapping.
  const prototype: { getContext(type: '2d'): { measureText(text: string): { width: number } } | null } =
    HTMLCanvasElement.prototype
  const canvas = vi.spyOn(prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 8 }) })
  vi.mocked(authorCall).mockImplementation(async input =>
    input.operation === 'diff'
      ? {
          patch:
            'diff --git a/test.ts b/test.ts\n--- a/test.ts\n+++ b/test.ts\n@@ -1,2 +1,2 @@\n context\n-removed\n+added\n',
        }
      : { repository: true, branch: 'main', files: [{ path: 'test.ts', changed: true }] },
  )
  const wrapper = mount(AuthorGitWorkspace, {
    props: { project: 'pack', projectName: 'Frost', message: '', dirty: false, running: false, hasLock: true },
    global: { stubs: { CreatorGitHubPanel: true } },
  })
  try {
    await flushPromises()
    const diff = wrapper.get('.diff').text()
    expect(diff).toContain('context')
    expect(diff).toContain('removed')
    expect(diff).toContain('added')
  } finally {
    canvas.mockRestore()
    wrapper.unmount()
  }
})
