import { computed, ref, onScopeDispose, onDeactivated } from 'vue'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import type { RemoteSystemFileInfo } from '../../../../../../api/instance'
import type { FileManagerPanelProps } from './remoteFile.types'
import { createRemoteFilePresentation } from './remoteFilePresentation'
import { downloadRemoteSystemFile } from '../../../../../../api/instance'

/** 文件预览独占 Blob URL 与代次，关闭预览和卸载时释放图片资源。 */
export function useRemoteFilePreview(
  props: Readonly<FileManagerPanelProps>,
  selectRecord: (record: RemoteSystemFileInfo) => void,
) {
  const { t: $t } = useI18n()
  const { getPreviewMode } = createRemoteFilePresentation($t)
  const previewOpen = ref(false)
  const previewLoading = ref(false)
  const previewMode = ref<'image' | 'text' | ''>('')
  const previewText = ref('')
  const previewImageUrl = ref('')
  const previewRecord = ref<RemoteSystemFileInfo | null>(null)
  let previewTaskId = 0
  const previewTitle = computed(() => previewRecord.value?.name || ($t('Terminal.index.remote-162') as string))
  const revokePreviewImage = () => {
    if (previewImageUrl.value) {
      URL.revokeObjectURL(previewImageUrl.value)
      previewImageUrl.value = ''
    }
  }
  const closePreview = () => {
    previewTaskId += 1
    previewOpen.value = false
    previewLoading.value = false
    previewMode.value = ''
    previewText.value = ''
    previewRecord.value = null
    revokePreviewImage()
  }
  const previewRecordFile = async (record: RemoteSystemFileInfo) => {
    const mode = getPreviewMode(record)
    if (!mode) {
      onlyMessage($t('Terminal.index.remote-163') as string, 'warning')
      return
    }

    const currentTaskId = ++previewTaskId
    previewLoading.value = true
    previewRecord.value = record
    previewMode.value = ''
    previewText.value = ''
    revokePreviewImage()
    previewOpen.value = true

    try {
      const resp = await downloadRemoteSystemFile(props.deviceId, record.path)
      const blob = resp instanceof Blob ? resp : new Blob([resp])
      if (currentTaskId !== previewTaskId) return

      if (mode === 'image') {
        const objectUrl = URL.createObjectURL(blob)
        if (currentTaskId !== previewTaskId) {
          URL.revokeObjectURL(objectUrl)
          return
        }
        previewMode.value = 'image'
        previewImageUrl.value = objectUrl
        return
      }

      const text = await blob.text()
      if (currentTaskId !== previewTaskId) return
      previewMode.value = 'text'
      previewText.value = text
    } catch (err: any) {
      if (currentTaskId !== previewTaskId) return
      closePreview()
      onlyMessage(err?.message || ($t('Terminal.index.remote-166') as string), 'error')
    } finally {
      if (currentTaskId === previewTaskId) {
        previewLoading.value = false
      }
    }
  }
  const openPreviewFromCard = (record: RemoteSystemFileInfo) => {
    selectRecord(record)
    previewRecordFile(record)
  }
  onDeactivated(closePreview)
  onScopeDispose(closePreview)
  return {
    previewOpen,
    previewLoading,
    previewMode,
    previewText,
    previewImageUrl,
    previewRecord,
    previewTitle,
    closePreview,
    previewRecordFile,
    openPreviewFromCard,
  }
}
