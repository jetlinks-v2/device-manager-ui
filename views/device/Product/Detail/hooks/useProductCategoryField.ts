import { computed, onScopeDispose, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { queryTree } from '../../../../../api/category'
import { getI18nText } from '../../../../../utils/i18n'
import { onlyMessage } from '@jetlinks-web-core/utils'
import { useSaveFeedback } from '@jetlinks-web-core/components/Editable/useSaveFeedback'
export interface ProductCategoryFieldProps {
  value?: string
  text?: string
  disabled: boolean
  save: (value: string, name: string) => Promise<boolean>
}

/** 产品领域的状态和请求由 hook 统一持有，组件只组合展示。 */
export function useProductCategoryField(props: ProductCategoryFieldProps) {
const { t } = useI18n()
interface NodeSource extends Record<string, unknown> { id: string; name?: string; i18nName?: string; children?: NodeSource[] }
type Node = { value: string; title: string; children: Node[] }
let disposed = false
onScopeDispose(() => { disposed = true })
const nodes = ref<Node[]>([]),
  loading = ref(false),
  loaded = ref(false),
  saving = ref(false)
const options = computed(() =>
  props.value && !loaded.value
    ? [{ value: props.value, title: props.text || props.value, children: [] }]
    : nodes.value
)
const { feedback, minimumFeedback, markSaved, resetFeedback } = useSaveFeedback({
  enabled: () => true,
  saving: () => saving.value,
  dirty: () => false,
})
async function load() {
  if (loading.value || loaded.value) return
  loading.value = true
  try {
    const response = await queryTree({ paging: false, sorts: [{ name: 'sortIndex', order: 'asc' }] })
    if (disposed) return
    if (response?.status !== 200 || response?.success === false) throw new Error(t('Product.directory.loadFailed'))
    const convert = (list: NodeSource[]): Node[] =>
      list.map((n) => ({ value: n.id, title: getI18nText(n, 'name'), children: convert(n.children || []) }))
    const result: unknown = response.result
    nodes.value = convert(Array.isArray(result) ? result.filter((node): node is NodeSource => !!node && typeof node === 'object' && typeof node.id === 'string') : [])
    loaded.value = true
  } catch {
    if (!disposed) onlyMessage(t('Product.directory.loadFailed'), 'error')
  } finally {
    if (!disposed) loading.value = false
  }
}
async function change(value: string | undefined, labels: string[]) {
  if (props.disabled || saving.value) return
  resetFeedback()
  saving.value = true
  const wait = minimumFeedback()
  try {
    if (await props.save(value || '', labels?.[0] || '') && !disposed) {
      await wait
      markSaved()
    }
  } finally {
    await wait
    saving.value = false
  }
}
return { t, loading, saving, options, feedback, load, change }
}
