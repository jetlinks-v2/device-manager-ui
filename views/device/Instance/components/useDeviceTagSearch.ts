import { computed, onScopeDispose, reactive, ref, watch } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import type { Rule } from 'ant-design-vue/es/form'
import { tagsList } from '../../../../api/instance'
import { randomString } from '@jetlinks-web/utils'
import { cloneDeep } from 'lodash-es'
import { useI18n } from 'vue-i18n'

export interface DeviceTagTerm { column?: string; type?: string; value?: { key?: string; value?: unknown }[] }
export interface DeviceTagDraft { id: string; key?: string; value?: unknown; label?: string; componentType: string; type: string }
export interface DeviceTagOption { key: string; name: string; type: string; fullName: string }
export type DeviceTagSearchEvents = { (event: 'change', value: DeviceTagTerm[]): void; (event: 'update:value', value: DeviceTagTerm[]): void }

/** 标签编辑草稿与已提交条件独立，AND/OR 在下一项的接口条件中保持原契约。 */
export function useDeviceTagSearch(props: { value?: DeviceTagTerm[] }, emit: DeviceTagSearchEvents) {
  const { t: $t } = useI18n()
  const emptyRow = (): DeviceTagDraft => ({ id: randomString(8), componentType: 'string', type: 'and' })
  const formData = reactive({ list: Array.from({ length: 3 }, emptyRow) })
  const formRef = ref<FormInstance>(), visible = ref(false), listCache = ref<DeviceTagDraft[]>([])
  const options = ref<DeviceTagOption[]>([]), loading = ref(false), failed = ref(false)
  let version = 0, disposed = false
  const rules = computed<Rule[]>(() => [{ validator: async (_rule, rows: DeviceTagDraft[]) => {
    const errors = rows.filter(row => row.key && (row.value === undefined || row.value === null || row.value === ''))
      .map(row => $t('components.TagSearch.396210-6', [row.label]))
    if (errors.length) throw new Error(errors.join(';'))
  } }])
  const searchText = computed(() => {
    const result = listCache.value.filter(item => item.key)
    return result.length ? result.map(item => `${item.key}-${item.value}`).join(';') : $t('components.TagSearch.396210-7')
  })
  async function loadOptions() {
    const current = ++version
    loading.value = true
    failed.value = false
    try {
      const response = await tagsList()
      if (disposed || current !== version) return
      if (response.status !== 200) throw new Error('tags')
      options.value = (response.result || []).map((item: Omit<DeviceTagOption, 'fullName'>) => ({ ...item, fullName: `${item.name}-${item.key}` }))
    } catch { if (!disposed && current === version) failed.value = true }
    finally { if (!disposed && current === version) loading.value = false }
  }
  function show() { visible.value = true; if (listCache.value.length) formData.list = cloneDeep(listCache.value); void loadOptions() }
  function onAdd() { formData.list.push(emptyRow()) }
  function onDelete(index: number) { formData.list.splice(index, 1) }
  function onInit() { formData.list = Array.from({ length: 3 }, emptyRow) }
  function filterOption(input: string, option?: object) { return !!option && 'fullName' in option && typeof option.fullName === 'string' && option.fullName.toLowerCase().includes(input.toLowerCase()) }
  function onTermsChange(key: unknown, option: unknown, index: number) {
    const item = formData.list[index]
    if (!item) return
    if (key && option && typeof option === 'object') {
      item.componentType = 'type' in option && typeof option.type === 'string' ? option.type : 'string'
      item.label = 'fullName' in option && typeof option.fullName === 'string' ? option.fullName : undefined
    } else { item.componentType = 'string'; item.value = undefined; item.label = undefined }
  }
  async function submitSearch() {
    try { await formRef.value?.validateFields() } catch { return }
    if (!visible.value) return
    const selected = formData.list.filter(item => item.key)
    listCache.value = cloneDeep(formData.list)
    const result: DeviceTagTerm[] = selected.map((item, index) => ({ column: 'id$dev-tag', type: index === 0 ? 'and' : selected[index - 1].type, value: [{ key: item.key, value: item.value }] }))
    emit('update:value', result)
    emit('change', result)
    visible.value = false
  }
  watch(() => props.value, terms => {
    const current = terms || []
    formData.list = (current.length ? current : Array.from({ length: 3 }, () => ({} as DeviceTagTerm))).map((item, index) => ({
      id: randomString(8), key: item.value?.[0]?.key, value: item.value?.[0]?.value, label: item.value?.[0]?.key,
      componentType: 'string', type: current[index + 1]?.type || 'and',
    }))
    listCache.value = cloneDeep(formData.list)
  }, { immediate: true })
  watch(visible, opened => { if (!opened) { version++; loading.value = false } })
  onScopeDispose(() => { disposed = true; version++ })
  return { $t, formData, formRef, visible, options, loading, failed, rules, searchText, show, onAdd, onDelete, onInit, filterOption, onTermsChange, submitSearch, loadOptions }
}
