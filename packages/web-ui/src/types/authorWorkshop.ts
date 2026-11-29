export interface AuthorWorkshopRequest {
  action: 'workshop-submit'
  id: string
  projectId: string
  source: 'git' | 'npm'
}

export type AuthorWorkshopResult = {
  verified: string[]
  diagnostics: { version: string; code: string; message: string }[]
} & (
  | { error: string; declaration?: never; requiresPaste?: never }
  | { error?: never; declaration: string; requiresPaste: boolean }
)
