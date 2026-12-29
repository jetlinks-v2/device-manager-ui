import { computed, ref, onScopeDispose, onDeactivated, type ComputedRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import type { FileManagerPanelProps } from './remoteFile.types'
import { createRemoteFilePresentation } from './remoteFilePresentation'
import { uploadRemoteSystemFile } from '../../../../../../api/instance'

/** 上传批次、排队与拖放共享一个上传会话，离线与离开页面取消传输。 */
export function useRemoteFileUploads(options: {
  props: Readonly<FileManagerPanelProps>
  displayPath: ComputedRef<string>
  loadFileList: (path?: string) => Promise<void>
  selectUploadedRecord: (paths: string[]) => void
}) {
  const { t: $t } = useI18n()
  const { props, displayPath, loadFileList, selectUploadedRecord } = options
  const { joinPath } = createRemoteFilePresentation($t)
  const uploading = ref(false)
  const dragActive = ref(false)
  const dragCounter = ref(0)
  const uploadCurrentName = ref('')
  const uploadCurrentIndex = ref(0)
  const uploadTotalCount = ref(0)
  const uploadProgressPercent = ref(0)
  let uploadTaskId = 0
  let uploadController: AbortController | null = null
  let pendingUploadFiles: File[] = []
  let pendingUploadTimer: number | null = null
  let uploadCancelSilent = false
  const uploadProcessing = computed(() => uploading.value && uploadProgressPercent.value >= 100)
  const clearPendingUploadQueue = () => {
    pendingUploadFiles = []
    if (pendingUploadTimer !== null) {
      window.clearTimeout(pendingUploadTimer)
      pendingUploadTimer = null
    }
  }
  const resetUploadState = () => {
    uploadController = null
    uploadCurrentName.value = ''
    uploadCurrentIndex.value = 0
    uploadTotalCount.value = 0
    uploadProgressPercent.value = 0
  }
  const isUploadCanceled = (err: any) =>
    err?.code === 'ERR_CANCELED' ||
    err?.name === 'AbortError' ||
    err?.message === 'canceled' ||
    err?.message === 'Request aborted'
  const resetDragState = () => {
    dragCounter.value = 0
    dragActive.value = false
  }
  const setUploadProgress = (value: number) => {
    uploadProgressPercent.value = Math.max(0, Math.min(100, Math.round(value)))
  }
  const updateUploadByteProgress = (uploadedBytes: number, totalBytes: number, currentLoaded = 0) => {
    if (totalBytes <= 0) return
    setUploadProgress(((uploadedBytes + Math.max(currentLoaded, 0)) / totalBytes) * 100)
  }
  const updateUploadCountProgress = (
    completedCount: number,
    totalCount: number,
    currentLoaded = 0,
    currentTotal = 0,
  ) => {
    if (totalCount <= 0) return
    const partial = currentTotal > 0 ? Math.min(currentLoaded, currentTotal) / currentTotal : 0
    setUploadProgress(((completedCount + partial) / totalCount) * 100)
  }
  const cancelUpload = (silent = false) => {
    clearPendingUploadQueue()
    uploadCancelSilent = silent
    uploadController?.abort()
  }
  const uploadFiles = async (files: File[]) => {
    if (!displayPath.value || !files.length || uploading.value) return

    const currentUploadId = ++uploadTaskId
    uploading.value = true
    uploadCurrentIndex.value = 0
    uploadTotalCount.value = files.length
    uploadCurrentName.value = ''
    uploadProgressPercent.value = 0
    let success = 0
    let lastError: any = null
    let canceled = false
    let uploadedBytes = 0
    const totalBytes = files.reduce((sum, file) => sum + Math.max(Number(file.size) || 0, 0), 0)
    const uploadedPaths: string[] = []

    try {
      for (const [index, file] of files.entries()) {
        uploadCurrentIndex.value = index + 1
        uploadCurrentName.value = file.name
        const formData = new FormData()
        formData.append('file', file)
        const controller = new AbortController()
        uploadController = controller
        try {
          await uploadRemoteSystemFile(props.deviceId, displayPath.value, formData, {
            signal: controller.signal,
            onUploadProgress: (event: any) => {
              if (currentUploadId !== uploadTaskId) return
              const loaded = Number(event?.loaded) || 0
              const total = Number(event?.total) || Math.max(Number(file.size) || 0, 0)
              if (totalBytes > 0) {
                updateUploadByteProgress(uploadedBytes, totalBytes, loaded)
              } else {
                updateUploadCountProgress(index, files.length, loaded, total)
              }
            },
          })
          success += 1
          uploadedBytes += Math.max(Number(file.size) || 0, 0)
          if (totalBytes > 0) {
            updateUploadByteProgress(uploadedBytes, totalBytes)
          } else {
            updateUploadCountProgress(index + 1, files.length)
          }
          uploadedPaths.push(joinPath(displayPath.value, file.name))
        } catch (err: any) {
          if (isUploadCanceled(err)) {
            canceled = true
            break
          }
          lastError = err
        } finally {
          if (uploadController === controller) {
            uploadController = null
          }
        }
      }

      if (success > 0) {
        await loadFileList(displayPath.value)
        selectUploadedRecord(uploadedPaths)
      }

      if (canceled) {
        if (!uploadCancelSilent) {
          onlyMessage(
            success > 0
              ? ($t('Terminal.index.remote-175', { success, total: files.length }) as string)
              : ($t('Terminal.index.remote-174') as string),
            'warning',
          )
        }
        return
      }

      if (success === files.length) {
        onlyMessage(
          files.length > 1
            ? ($t('Terminal.index.remote-159', { success, total: files.length }) as string)
            : ($t('Terminal.index.remote-129') as string),
        )
        return
      }

      if (success > 0) {
        onlyMessage($t('Terminal.index.remote-159', { success, total: files.length }) as string, 'warning')
        return
      }

      onlyMessage(lastError?.message || ($t('Terminal.index.remote-130') as string), 'error')
    } finally {
      uploading.value = false
      uploadCancelSilent = false
      resetUploadState()
    }
  }
  const flushPendingUploads = () => {
    const files = [...pendingUploadFiles]
    clearPendingUploadQueue()
    uploadFiles(files)
  }
  const handleBeforeUpload = async (file: File) => {
    if (!displayPath.value || uploading.value) {
      return false
    }
    pendingUploadFiles.push(file)
    if (pendingUploadTimer === null) {
      pendingUploadTimer = window.setTimeout(flushPendingUploads, 0)
    }
    return false
  }
  const hasDraggedFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types || []).includes('Files')
  const handleDragEnter = (event: DragEvent) => {
    if (!props.online || !displayPath.value || uploading.value || !hasDraggedFiles(event)) return
    dragCounter.value += 1
    dragActive.value = true
  }
  const handleDragOver = (event: DragEvent) => {
    if (!props.online || !displayPath.value || uploading.value || !hasDraggedFiles(event)) return
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy'
    }
  }
  const handleDragLeave = (event: DragEvent) => {
    if (!dragActive.value || !hasDraggedFiles(event)) return
    dragCounter.value = Math.max(dragCounter.value - 1, 0)
    if (!dragCounter.value) {
      dragActive.value = false
    }
  }
  const handleDropUpload = async (event: DragEvent) => {
    const files = Array.from(event.dataTransfer?.files || [])
    resetDragState()
    if (!props.online || !displayPath.value || uploading.value || !files.length) return
    await uploadFiles(files)
  }
  onDeactivated(() => {
    cancelUpload(true)
    resetDragState()
  })
  onScopeDispose(() => {
    cancelUpload(true)
    resetDragState()
  })
  return {
    uploading,
    dragActive,
    uploadCurrentName,
    uploadCurrentIndex,
    uploadTotalCount,
    uploadProgressPercent,
    uploadProcessing,
    cancelUpload,
    resetDragState,
    handleBeforeUpload,
    handleDragEnter,
    handleDragOver,
    handleDragLeave,
    handleDropUpload,
  }
}
