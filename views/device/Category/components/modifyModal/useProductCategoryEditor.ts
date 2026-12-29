import { computed, onScopeDispose, ref, type ExtractPropTypes, type PropType, type SetupContext } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import type { Rule } from 'ant-design-vue/es/form'
import { cloneDeep } from 'lodash-es'
import { queryTree, saveTree, updateTree } from '../../../../../api/category'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import { useI18n } from 'vue-i18n'
interface CategoryRow { id?: string; key?: string; parentId?: string; name?: string; sortIndex?: number; level?: number; description?: string; i18nMessages?: Record<string, Record<string, string>>; children?: CategoryRow[]; _children?: CategoryRow[] }
interface CategoryDraft { name: string; sortIndex: number; description: string; i18nMessages: Record<string, Record<string, string>> }
export const ProductCategoryEditorProps = { canSave: { type: Boolean, default: true }, formData: { type: Object as PropType<CategoryRow>, default: () => ({}) }, title: { type: String, default: '' }, isAdd: { type: Number, default: 0 }, isChild: { type: Number, default: 0 } } as const
export type ProductCategoryEditorProps = ExtractPropTypes<typeof ProductCategoryEditorProps>
export type ProductCategoryEditorEvents = ['refresh']

/** 分类新增与编辑使用独立草稿，兄弟节点只用于计算下一个排序值，不修改父树。 */
export function useProductCategoryEditor(props: Readonly<ProductCategoryEditorProps>, emits: SetupContext<ProductCategoryEditorEvents>['emit']) {
  const { t: $t } = useI18n(), formRef = ref<FormInstance>(), loading = ref(false), visible = ref(false), failed = ref(false), ready = ref(false)
  const empty = (): CategoryDraft => ({ name: '', sortIndex: 1, description: '', i18nMessages: {} })
  const formModel = ref(empty())
  let source: CategoryRow = {}, version = 0, disposed = false
  const rules = computed<Record<string, Rule[]>>(() => ({ name: [{ required: true, message: $t('modifyModal.index.177674-3') }, { max: 64, message: $t('modifyModal.index.177674-8') }], sortIndex: [{ required: true, message: $t('modifyModal.index.177674-5') }] }))
  function nextSort(rows: CategoryRow[]) { return Math.min(9999, Math.max(0, ...rows.map(row => Number(row.sortIndex) || 0)) + 1) }
  async function show(row: CategoryRow = {}) {
    const current = ++version
    source = cloneDeep(row); failed.value = false; ready.value = false; formModel.value = empty()
    if (props.isAdd === 0 && props.isChild === 2 && row.level === 5) { onlyMessage($t('modifyModal.index.177674-12'), 'warning'); visible.value = false; return }
    visible.value = true
    if (props.isAdd === 2) {
      formModel.value = { name: row.name || '', sortIndex: row.sortIndex || 1, description: row.description || '', i18nMessages: cloneDeep(row.i18nMessages || {}) }
      ready.value = !!row.id
    } else if (props.isChild === 3) {
      loading.value = true
      try {
        const response = await queryTree({ paging: false, sorts: [{ name: 'sortIndex', order: 'asc' }, { name: 'createTime', order: 'desc' }] })
        if (disposed || current !== version) return
        if (response.status !== 200 || !Array.isArray(response.result)) throw new Error('category-tree')
        formModel.value.sortIndex = nextSort(response.result)
        ready.value = true
      } catch { if (!disposed && current === version) failed.value = true }
      finally { if (!disposed && current === version) loading.value = false }
    } else {
      formModel.value.sortIndex = props.isChild === 1 ? nextSort(row.children || row._children || []) : 1
      ready.value = true
    }
  }
  async function submitData() {
    if (!props.canSave || loading.value || !ready.value) return
    const current = version
    loading.value = true; failed.value = false
    try {
      try { await formRef.value?.validate() } catch { return }
      if (disposed || current !== version || !props.canSave) return
      const draft = cloneDeep(formModel.value)
      const response = props.isAdd === 2 && source.id
        ? await updateTree(source.id, { ...draft, id: source.id, key: source.key, parentId: source.parentId })
        : await saveTree({ ...draft, ...(props.isChild === 3 ? {} : { parentId: source.id }) })
      if (disposed || current !== version) return
      if (response.status !== 200) throw new Error('category-save')
      onlyMessage($t('modifyModal.index.177674-10')); visible.value = false; emits('refresh')
    } catch { if (!disposed && current === version) failed.value = true }
    finally { if (!disposed && current === version) loading.value = false }
  }
  function close() { version++; visible.value = false; loading.value = false; formRef.value?.resetFields() }
  function retry() { return show(source) }
  onScopeDispose(() => { disposed = true; version++ })
  return { $t, formRef, loading, formModel, rules, visible, ready, failed, submitData, show, close, retry }
}
