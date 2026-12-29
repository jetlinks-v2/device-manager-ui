import { computed } from 'vue'
import { useLegacyFunctionDefinitions } from './useLegacyFunctionDefinitions'
import { useDeviceFunctionExecution } from './useDeviceFunctionExecution'
import type { FunctionDraft } from '../utils/functionDrafts'

/** JSON 函数草稿直接归属各函数记录，切换后返回不丢失录入内容。 */
export function useAdvancedFunctions() {
  const definitions = useLegacyFunctionDefinitions(), execution = useDeviceFunctionExecution(definitions.activeKey, 'components.Advance.648416-3')
  const empty: FunctionDraft = { id: '', name: '', table: [], json: '' }
  const current = computed(() => definitions.rows.value.find(item => item.id === definitions.activeKey.value) || empty)
  const handleExecute = (draft: FunctionDraft) => execution.run(draft.id, () => {
    try {
      const value: unknown = JSON.parse(draft.json || '{}')
      if (typeof value !== 'object') throw new Error()
      // 保留原高级调用允许 JSON 数组的兼容方式，接口参数仍是完整 JSON 值。
      return value === null ? null : Array.isArray(value) ? [...value] : { ...value }
    } catch { throw new Error(definitions.$t('components.Advance.648416-4')) }
  })
  return { ...definitions, ...execution, current, error: computed(() => definitions.error.value || execution.error.value), handleExecute,
    onTabChange: (key: string | number) => { definitions.activeKey.value = String(key) },
    handleClear: () => { if (!execution.loading.value) { current.value.json = ''; execution.clearResult() } } }
}
