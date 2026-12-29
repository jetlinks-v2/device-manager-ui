import { computed, onScopeDispose, reactive, ref, watch, type ComputedRef, type Ref } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import type { ThresholdProperty, ThresholdForm, ThresholdRow } from './thresholdDefinition'
interface ThresholdEditorContext<Row extends ThresholdRow> {
  entityId: () => string | undefined
  entityKey: () => string | undefined
  propertyMap: ComputedRef<Map<string, ThresholdProperty>>
  tableRef: Ref<{ reload: () => void } | undefined>
  loadConfiguredIds: (id: string) => Promise<string[]>
  save: (id: string, form: ThresholdForm) => Promise<{ status: number }>
  remove: (id: string, propertyId: string) => Promise<{ status: number }>
  canDelete: (record: Row) => boolean
  savedMessage: string
}
/** 阈值编辑会话共享草稿、校验、锁和关闭恢复，领域仅提供接口与继承删除规则。 */
export function useThresholdEditor<Row extends ThresholdRow>(context: ThresholdEditorContext<Row>) {
  const { t: $t } = useI18n()
  const { propertyMap, tableRef } = context
  const formRef = ref<FormInstance>()
  const emptyForm = (): ThresholdForm => ({ propertyId: '', dataType: '', type: 'number-range', mode: 'ignore' })
  const editor = reactive({ visible: false, isCreate: false, loading: false, form: emptyForm() })
  const configuredPropertyIds = ref<string[]>([])
  let version = 0, disposed = false
  const createPropertyOptions = computed(() => [...propertyMap.value.values()]
    .filter(item => ['int', 'long', 'float', 'double', 'file'].includes(item.valueType?.type || '') && !configuredPropertyIds.value.includes(item.id))
    .map(item => ({ label: `${item.name} (${item.id})`, value: item.id })))
  const isNumberEditor = computed(() => ['int', 'long', 'float', 'double'].includes(editor.form.dataType))
  const isFileEditor = computed(() => editor.form.dataType === 'file')
  function openEdit(record: ThresholdRow) { version++; editor.isCreate = false; editor.form = { ...record, type: record.type || 'number-range', mode: record.mode || 'ignore' }; editor.visible = true }
  async function openCreate() {
    const id = context.entityId(), current = ++version
    if (!id) return
    try {
      const ids = await context.loadConfiguredIds(id)
      if (disposed || current !== version) return
      configuredPropertyIds.value = [...new Set(ids)]
      if (!createPropertyOptions.value.length) { onlyMessage($t('Threshold.index.000001-13'), 'warning'); return }
      editor.isCreate = true
      editor.form = emptyForm()
      editor.visible = true
    } catch { if (!disposed && current === version) onlyMessage($t('Product.directory.loadFailed'), 'error') }
  }
  async function validateLimit() {
    if (!isNumberEditor.value) return
    const { lower, upper } = editor.form
    if (lower == null || upper == null || Number.isNaN(Number(lower)) || Number.isNaN(Number(upper))) throw new Error($t('Properties.OtherSetting.237457-8'))
    if (upper < lower) throw new Error($t('Properties.OtherSetting.237457-27'))
  }
  async function saveThreshold() {
    if (editor.loading) return
    editor.loading = true
    const current = version, id = context.entityId()
    try {
      try { await formRef.value?.validate() } catch { return }
      if (!id || current !== version || disposed) return
      const response = await context.save(id, { ...editor.form })
      if (disposed || current !== version) return
      if (response.status !== 200) throw new Error('save')
      onlyMessage($t(context.savedMessage))
      editor.visible = false
      editor.isCreate = false
      tableRef.value?.reload()
    } catch { if (!disposed && current === version) onlyMessage($t('Product.directory.loadFailed'), 'error') }
    finally { if (!disposed && current === version) editor.loading = false }
  }
  async function removeThreshold(record: ThresholdRow) {
    const current = version
    const id = context.entityId()
    if (!id) return
    const response = await context.remove(id, record.propertyId)
    if (!disposed && current === version && response.status === 200) { onlyMessage($t(context.savedMessage)); tableRef.value?.reload() }
  }
  function filterOption(input: string, option: { label?: string }) { return String(option.label || '').toLowerCase().includes(input.toLowerCase()) }
  function getActions(record: Row) {
    return [
      { key: 'edit', text: $t('Threshold.index.000001-2'), icon: 'EditOutlined', onClick: () => openEdit(record) },
      ...(context.canDelete(record) ? [{ key: 'delete', text: $t('Threshold.index.000001-4'), icon: 'DeleteOutlined', popConfirm: { title: $t('Threshold.index.000001-3'), onConfirm: () => removeThreshold(record) }, onClick: () => undefined }] : []),
    ]
  }
  watch(context.entityKey, () => { version++; editor.visible = false; editor.loading = false })
  watch(() => editor.visible, visible => { if (!visible) { version++; editor.loading = false; configuredPropertyIds.value = [] } })
  watch(() => editor.form.propertyId, id => {
    if (!id || !editor.isCreate) return
    editor.form.dataType = propertyMap.value.get(id)?.valueType?.type || ''
    editor.form.type = isFileEditor.value ? 'file-matcher' : 'number-range'
    editor.form.mode = isFileEditor.value ? 'file-storage' : 'ignore'
    if (isFileEditor.value) { editor.form.lower = undefined; editor.form.upper = undefined }
  })
  onScopeDispose(() => { disposed = true; version++ })
  return { formRef, editor, createPropertyOptions, isNumberEditor, isFileEditor, openCreate, validateLimit, saveThreshold, filterOption, getActions }
}
