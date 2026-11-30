export interface AuthorCoverRequest {
  action: 'workshop-cover'
  id: string
  operation: 'read' | 'select' | 'remove'
}

export type AuthorCoverState = { preview: string | null; invalid?: true; mutationUnavailable?: string }
