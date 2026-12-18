import { computed, ref, onScopeDispose, onDeactivated, type ComputedRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import type { RemoteSystemFileInfo } from '../../../../../../api/instance'
import type { FileManagerPanelProps } from './remoteFile.types'
import { createRemoteFilePresentation } from './remoteFilePresentation'
import { createRemoteFileDownloadTransport } from '../../../../../../api/remoteFileDownload'

/** 下载批次独占进度与取消控制器，文件选择仅作为提交时快照。 */
export function useRemoteFileDownloads(options: {
  props: Readonly<FileManagerPanelProps>
  selectRecord: (record: RemoteSystemFileInfo) => void
  closeContentMenu: () => void
  selectedFileRecords: ComputedRef<RemoteSystemFileInfo[]>
}) {
  const { t: $t } = useI18n()
  const { props, selectRecord, closeContentMenu, selectedFileRecords } = options
  const { formatBytes } = createRemoteFilePresentation($t)
  const downloading = ref(false)
  const downloadCurrentName = ref('')
  const downloadCurrentIndex = ref(0)
  const downloadTotalCount = ref(0)
  const downloadProgressPercent = ref(0)
  const downloadLoadedBytes = ref(0)
  const downloadTotalBytes = ref(0)
  let downloadTaskId = 0
  let downloadController: AbortController | null = null
  let downloadCancelSilent = false
  const downloadProcessing = computed(() => downloading.value && downloadProgressPercent.value >= 100)
  const downloadSizeText = computed(() => {
    const loaded = formatBytes(downloadLoadedBytes.value)
    if (downloadTotalBytes.value > 0) {
      return `${loaded} / ${formatBytes(downloadTotalBytes.value)}`
    }
    return loaded
  })
  const resetDownloadState = () => {
    downloadController = null
    downloadCurrentName.value = ''
    downloadCurrentIndex.value = 0
    downloadTotalCount.value = 0
    downloadProgressPercent.value = 0
    downloadLoadedBytes.value = 0
    downloadTotalBytes.value = 0
  }
  const isDownloadCanceled = (reason: unknown) => {
    const err = reason as { name?: string; code?: string; message?: string } | undefined
    return err?.name === 'AbortError' || err?.code === 'ERR_CANCELED' || err?.message === 'canceled'
  }
  const saveBlob = (blobData: BlobPart, fileName: string) => {
    const blob = blobData instanceof Blob ? blobData : new Blob([blobData])
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }
  const readDownloadError = async (response: Response) => {
    const text = await response.text().catch(() => '')
    if (!text) {
      throw new Error(`HTTP ${response.status}`)
    }
    let message = text
    try {
      const json = JSON.parse(text)
      message = json?.message || json?.result || text
    } catch {
      message = text
    }
    throw new Error(message)
  }
  const setDownloadProgress = (value: number) => {
    downloadProgressPercent.value = Math.max(0, Math.min(100, Math.round(value)))
  }
  const setDownloadByteState = (loaded: number, total = downloadTotalBytes.value) => {
    downloadLoadedBytes.value = Math.max(0, loaded)
    downloadTotalBytes.value = Math.max(0, total)
  }
  const updateDownloadByteProgress = (downloadedBytes: number, totalBytes: number, currentLoaded = 0) => {
    if (totalBytes <= 0) return
    setDownloadByteState(downloadedBytes + Math.max(currentLoaded, 0), totalBytes)
    setDownloadProgress(((downloadedBytes + Math.max(currentLoaded, 0)) / totalBytes) * 100)
  }
  const updateDownloadCountProgress = (
    completedCount: number,
    totalCount: number,
    currentLoaded = 0,
    currentTotal = 0,
  ) => {
    if (totalCount <= 0) return
    const partial = currentTotal > 0 ? Math.min(currentLoaded, currentTotal) / currentTotal : 0
    setDownloadProgress(((completedCount + partial) / totalCount) * 100)
  }
  const streamDownloadBlob = async (
    response: Response,
    totalBytes: number,
    currentFileTotal: number,
    downloadedBytes: number,
    totalCount: number,
    currentIndex: number,
    currentTaskId: number,
  ) => {
    const reader = response.body?.getReader()
    if (!reader) {
      const blob = await response.blob()
      if (currentTaskId === downloadTaskId) {
        if (totalBytes > 0) {
          updateDownloadByteProgress(downloadedBytes, totalBytes, blob.size)
        } else {
          setDownloadByteState(downloadedBytes + blob.size, downloadedBytes + Math.max(currentFileTotal, blob.size))
          updateDownloadCountProgress(currentIndex, totalCount, 1, 1)
        }
      }
      return blob
    }

    const chunks: Uint8Array[] = []
    let loaded = 0

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      chunks.push(value)
      loaded += value.byteLength
      if (currentTaskId !== downloadTaskId) continue
      if (totalBytes > 0) {
        updateDownloadByteProgress(downloadedBytes, totalBytes, loaded)
      } else {
        setDownloadByteState(downloadedBytes + loaded, downloadedBytes + Math.max(currentFileTotal, loaded))
        updateDownloadCountProgress(currentIndex, totalCount, loaded, Math.max(loaded, 1))
      }
    }

    return new Blob(chunks, {
      type: response.headers.get('content-type') || 'application/octet-stream',
    })
  }
  const cancelDownload = (silent = false) => {
    downloadCancelSilent = silent
    downloadController?.abort()
  }
  const downloadFiles = async (records: RemoteSystemFileInfo[]) => {
    if (!records.length || downloading.value) return

    const currentTaskId = ++downloadTaskId
    const downloadFile = createRemoteFileDownloadTransport(props.deviceId)

    downloading.value = true
    downloadCurrentIndex.value = 0
    downloadTotalCount.value = records.length
    downloadCurrentName.value = ''
    downloadProgressPercent.value = 0

    let success = 0
    let lastError: unknown = null
    let canceled = false
    let downloadedBytes = 0
    const totalBytes = records.reduce((sum, item) => sum + Math.max(Number(item.size) || 0, 0), 0)
    setDownloadByteState(0, totalBytes)

    try {
      for (const [index, record] of records.entries()) {
        downloadCurrentIndex.value = index + 1
        downloadCurrentName.value = record.name
        const controller = new AbortController()
        downloadController = controller

        try {
          const response = await downloadFile(record.path, controller.signal)

          if (!response.ok) {
            await readDownloadError(response)
          }

          const responseLength = Number(response.headers.get('content-length')) || 0
          const blob = await streamDownloadBlob(
            response,
            totalBytes || responseLength || Math.max(Number(record.size) || 0, 0),
            responseLength || Math.max(Number(record.size) || 0, 0),
            downloadedBytes,
            records.length,
            index,
            currentTaskId,
          )
          if (currentTaskId !== downloadTaskId) return

          saveBlob(blob, record.name)
          success += 1
          downloadedBytes += responseLength || Math.max(Number(record.size) || 0, blob.size, 0)

          if (totalBytes > 0) {
            updateDownloadByteProgress(downloadedBytes, totalBytes)
          } else {
            setDownloadByteState(downloadedBytes, downloadedBytes)
            updateDownloadCountProgress(index + 1, records.length)
          }
        } catch (err: unknown) {
          if (isDownloadCanceled(err)) {
            canceled = true
            break
          }
          lastError = err
          break
        } finally {
          if (downloadController === controller) {
            downloadController = null
          }
        }
      }

      if (canceled) {
        if (!downloadCancelSilent) {
          onlyMessage(
            success > 0
              ? ($t('Terminal.index.remote-179', { success, total: records.length }) as string)
              : ($t('Terminal.index.remote-178') as string),
            'warning',
          )
        }
        return
      }

      if (lastError) {
        onlyMessage(
          (lastError instanceof Error ? lastError.message : '') || ($t('Terminal.index.remote-138') as string),
          'error',
        )
      }
    } finally {
      downloading.value = false
      downloadCancelSilent = false
      resetDownloadState()
    }
  }
  const downloadRecord = (record: RemoteSystemFileInfo) => {
    selectRecord(record)
    downloadFiles([record])
  }
  const downloadSelectedRecords = async () => {
    closeContentMenu()
    await downloadFiles([...selectedFileRecords.value])
  }
  onDeactivated(() => cancelDownload(true))
  onScopeDispose(() => cancelDownload(true))
  return {
    downloading,
    downloadCurrentName,
    downloadCurrentIndex,
    downloadTotalCount,
    downloadProgressPercent,
    downloadProcessing,
    downloadSizeText,
    cancelDownload,
    downloadRecord,
    downloadSelectedRecords,
  }
}
