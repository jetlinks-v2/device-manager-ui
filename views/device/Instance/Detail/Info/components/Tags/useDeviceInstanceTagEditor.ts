import { computed, onScopeDispose, ref, toRaw, type SetupContext } from 'vue'
import { useInstanceStore } from '@device-manager-ui/store/instance'
import { cloneDeep } from 'lodash-es'
import { saveTags, delTags } from '@device-manager-ui/api/instance'
import { onlyMessage } from '@jetlinks-web/utils'
import { useI18n } from 'vue-i18n'
import { FileStaticPath } from '@jetlinks-web-core/api/comm'
import { getUploadHeaders } from '@jetlinks-web-core/utils'
import { emptyTagValue, tagDateValue, tagValueOptions, type DeviceInstanceTag } from './deviceTagValues'
export type DeviceInstanceTagEditorEvents = ['close', 'save']

/** 标签保存和删除完整等待后再报告成功，失败保留原草稿。 */
export function useDeviceInstanceTagEditor(emit: SetupContext<DeviceInstanceTagEditorEvents>['emit']) {
  const { t: $t } = useI18n(), instanceStore = useInstanceStore()
  const dataSource = ref<DeviceInstanceTag[]>(cloneDeep(instanceStore.current?.tags || []).map((tag: DeviceInstanceTag) => ({ ...tag, value: tag.type === 'date' && !emptyTagValue(tag.value) ? tagDateValue(tag.value) : tag.value })))
  const loading = ref(false), failed = ref(false)
  let disposed = false, version = 0
  const columns = computed(() => [{ title: 'ID', dataIndex: 'key', width: '33%' }, { title: $t('Product.index.660348-28'), dataIndex: 'name', width: '33%' }, { title: $t('Properties.OtherSetting.237457-26'), dataIndex: 'value', width: '34%' }])
  async function handleOk() {
    if (loading.value) return
    if (!dataSource.value.length) { emit('close'); return }
    const id = instanceStore.current?.id, current = version
    if (!id) return
    loading.value = true; failed.value = false
    try {
      const draft = cloneDeep(toRaw(dataSource.value))
      const filled = draft.filter(tag => tag.key && !emptyTagValue(tag.value)).map(tag => {
        const { dataType: _type, ...rest } = tag
        return { ...rest, value: tag.type === 'date' ? tagDateValue(tag.value)?.format('YYYY-MM-DD HH:mm:ss') : tag.value }
      })
      if (filled.length && (await saveTags(id, filled)).status !== 200) throw new Error('tags-save')
      const deletions = draft.filter(tag => tag.key && emptyTagValue(tag.value) && tag.id).map(tag => delTags(id, tag.id!))
      const deleted = await Promise.all(deletions)
      if (deleted.some(response => response.status !== 200)) throw new Error('tags-delete')
      if (disposed || current !== version || instanceStore.current?.id !== id) return
      onlyMessage($t('Product.index.660348-18')); emit('save')
    } catch { if (!disposed && current === version) failed.value = true }
    finally { if (!disposed && current === version) loading.value = false }
  }
  function handleCancel() { version++; emit('close') }
  onScopeDispose(() => { disposed = true; version++ })
  return { FileStaticPath, getUploadHeaders, $t, columns, dataSource, loading, failed, handleOk, handleCancel, tagValueOptions }
}
