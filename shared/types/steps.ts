export interface ReadingStep {
  label: string
  state: 'done' | 'now' | 'todo' | 'later' | 'problem'
  detail?: string
}
