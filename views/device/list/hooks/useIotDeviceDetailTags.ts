/**
 * 本域持有保存锁、宿主弹窗与列表测量。Service 组装并执行整批写删，停用时中止尚未发出的删除。
 * 部分落库也要核对，回读失败留待恢复，不能把成功的写入报告为失败。
 * 切身份或卸载作废旧保存。停用关闭宿主弹窗，在途写入完成只标记补载，行内浮层与草稿由组件清理。
 * 本作用域负责解绑 resize，并阻止已排队的 nextTick 在销毁后写入。
 */
import { computed, nextTick, onMounted, onScopeDispose, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import { findStoredTag, hasTagValue, mergeTagDefinitions, formatTagValue, type DeviceTag } from '../components/device-detail/tags/tagEditor'
import { iotDeviceDetailRealApi } from '../services/iotDeviceDetailReal.service'
import { submitDeviceTags } from '../services/iotDeviceDetailTags.service'
import type { IotDevice } from '../types'

interface TagOptions {
  device: Ref<IotDevice | null>
  deviceId: Ref<string>
  projectId: Ref<string>
  canDeviceAction: (action: 'update') => boolean
  refreshAfterSave: () => Promise<void>
  isSameAcceptedIdentity: () => boolean
  onInactiveTagSaved: () => void
}

export function useIotDeviceDetailTags(options: TagOptions) {
  const { device, deviceId, projectId, canDeviceAction, refreshAfterSave } = options
  const { t } = useI18n()
  const savingTags = ref(false), tagEditorOpen = ref(false)
  const tagsListRef = ref<HTMLElement | null>(null)
  const tagsExpanded = ref(false), tagsOverflow = ref(false)
  let tagSaveVersion = 0, disposed = false, active = true
  const thingModelTags = computed<DeviceTag[]>(() => mergeTagDefinitions(
    device.value?.thingModelMetadata?.tags ?? [], device.value?.thingModelTags ?? [],
  ))

  function formatTagTooltipValueOnly(item: DeviceTag) {
    const value = formatTagValue(item)
    if (!hasTagValue(value)) return t('IotDeviceDetail.detail.unset')
    return value !== null && typeof value === 'object' ? JSON.stringify(value) : String(value)
  }

  function updateTagsOverflow() {
    void nextTick(() => {
      if (disposed || !active) return
      tagsOverflow.value = (tagsListRef.value?.scrollHeight ?? 0) > 26
      if (!tagsOverflow.value) tagsExpanded.value = false
    })
  }
  function toggleTagsExpanded() {
    tagsExpanded.value = !tagsExpanded.value
    updateTagsOverflow()
  }

  async function saveTags(tags: DeviceTag[]): Promise<boolean> {
    const savedDeviceId = device.value?.id, savedProjectId = projectId.value
    if (!active || disposed || !savedDeviceId || !options.isSameAcceptedIdentity()
      || savingTags.value || !canDeviceAction('update')) return false
    const savedVersion = ++tagSaveVersion
    const isCurrent = () => !disposed && savedVersion === tagSaveVersion
      && savedDeviceId === deviceId.value && savedProjectId === projectId.value
    savingTags.value = true
    try {
      const { changed, abortedBeforeDelete, failure } = await submitDeviceTags({
        deviceId: savedDeviceId, tags, stored: device.value?.thingModelTags ?? [],
        saveTags: iotDeviceDetailRealApi.saveTags, deleteTag: iotDeviceDetailRealApi.deleteTag,
        canDelete: () => isCurrent() && active,
      })
      if (!isCurrent()) return false
      if (changed && (!active || abortedBeforeDelete)) options.onInactiveTagSaved()
      if (abortedBeforeDelete) return false
      if (changed && active) {
        if (!failure) onlyMessage(t('IotDeviceDetail.detail.saveSuccess'))
        await refreshAfterSave().catch(() => {
          if (isCurrent()) options.onInactiveTagSaved()
        })
      }
      if (failure) throw failure.reason
      if (!isCurrent()) return false
      tagEditorOpen.value = false
      return true
    } finally {
      if (savedVersion === tagSaveVersion) savingTags.value = false
    }
  }
  function canRemoveTag(tag: DeviceTag) {
    return canDeviceAction('update') && !!findStoredTag(device.value?.thingModelTags ?? [], tag)
  }
  function removeTag(tag: DeviceTag) {
    const stored = findStoredTag(device.value?.thingModelTags ?? [], tag)
    return stored ? saveTags([{ ...stored, value: '' }]) : Promise.resolve(false)
  }

  function resetForSwitch() {
    tagSaveVersion++
    savingTags.value = tagEditorOpen.value = tagsExpanded.value = false
  }
  function onDeactivatedCleanup() {
    active = false
    tagEditorOpen.value = false
  }
  function onActivatedMeasure() {
    active = true
    updateTagsOverflow()
  }
  watch(thingModelTags, updateTagsOverflow, { deep: true, immediate: true })
  onMounted(() => {
    updateTagsOverflow()
    if (typeof window !== 'undefined') window.addEventListener('resize', updateTagsOverflow)
  })
  onScopeDispose(() => {
    disposed = true
    resetForSwitch()
    if (typeof window !== 'undefined') window.removeEventListener('resize', updateTagsOverflow)
  })
  return {
    view: { savingTags, tagEditorOpen, tagsListRef, tagsExpanded, tagsOverflow, thingModelTags,
      formatTagTooltipValueOnly, toggleTagsExpanded, saveTags, canRemoveTag, removeTag },
    resetForSwitch, onDeactivatedCleanup, onActivatedMeasure, updateTagsOverflow,
  }
}
