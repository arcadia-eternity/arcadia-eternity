import type { Router } from 'vue-router'

export function returnToPreviewSetup(router: Router, endpoint: string) {
  const back = router.options.history.state.back
  const previous = typeof back === 'string' ? router.resolve(back) : undefined
  if (previous?.name === 'AuthorPreview' && previous.query.endpoint === endpoint && previous.query.resume !== 'true')
    return router.back()
  return router.replace({ name: 'AuthorPreview', query: { endpoint } })
}
