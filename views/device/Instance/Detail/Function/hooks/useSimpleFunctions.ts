import { computed } from 'vue'
import { useLegacyFunctionDefinitions } from './useLegacyFunctionDefinitions'
import { useDeviceFunctionExecution } from './useDeviceFunctionExecution'
import { simpleFunctionPayload, type FunctionDraft } from '../utils/functionDrafts'
interface FunctionForm { validate(): Promise<unknown>; resetFields(): void; $forceUpdate?(): void }
const functionForm = (value: unknown): value is FunctionForm => !!value && typeof value === 'object' && 'validate' in value && typeof value.validate === 'function' && 'resetFields' in value && typeof value.resetFields === 'function'

/** 简易函数调用拥有参数表单引用，展示组件只绑定当前函数与执行意图。 */
export function useSimpleFunctions() {
  const definitions = useLegacyFunctionDefinitions(), execution = useDeviceFunctionExecution(definitions.activeKey, 'components.Simple.448047-9')
  const forms = new Map<string, FunctionForm>()
  const columns = computed(() => [{ title: definitions.$t('components.Simple.448047-6'), dataIndex: 'name', width: 150, ellipsis: true },
    { title: definitions.$t('components.Simple.448047-7'), dataIndex: 'type', width: 150 }, { title: definitions.$t('components.Simple.448047-8'), dataIndex: 'value' }])
  const handleExecute = (draft: FunctionDraft) => execution.run(draft.id, async () => { await forms.get(draft.id)?.validate(); return simpleFunctionPayload(draft) })
  const handleClear = (draft: FunctionDraft) => {
    if (execution.loading.value) return
    draft.table.forEach(field => { field.value = undefined }); forms.get(draft.id)?.resetFields(); execution.clearResult()
  }
  return { ...definitions, ...execution, columns, error: computed(() => definitions.error.value || execution.error.value), handleExecute, handleClear,
    onTabChange: (key: string | number) => { definitions.activeKey.value = String(key); execution.clearResult() },
    getPopupContainer: () => document.body,
    setRefMap: (element: unknown, draft: FunctionDraft) => { if (functionForm(element)) forms.set(draft.id, element); else forms.delete(draft.id) } }
}
