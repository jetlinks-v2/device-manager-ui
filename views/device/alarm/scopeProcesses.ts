import type { ProcessValue } from '@jetlinks-web-core/components/ProcessEditor'
import { readSequence } from '@jetlinks-web-core/components/ProcessEditor/sequence'

export const phases = ['onTrigger', 'onRelieve'] as const
export type ScopeActions = Partial<Record<typeof phases[number], ProcessValue>>

// 旧处置定义和公共编辑器不能完整还原的步骤保留只读。
export function canEditActions(value: unknown): boolean {
  if (value == null) return true
  if (typeof value !== 'object' || Object.keys(value).some(key => key !== 'onTrigger' && key !== 'onRelieve')) return false
  const actions = value as ScopeActions
  return phases.some(phase => actions[phase]) && phases.every(phase => {
    const action = actions[phase]
    return action == null || !!readSequence(action.config, action.options)?.length
  })
}
