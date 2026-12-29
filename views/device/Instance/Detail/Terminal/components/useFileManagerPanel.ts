import { ref } from 'vue'
import type { FileManagerPanelProps } from './remoteFile.types'
import { createRemoteFilePresentation } from './remoteFilePresentation'
import { useRemoteFileSelection } from './useRemoteFileSelection'
import { useRemoteFileUploads } from './useRemoteFileUploads'
import { useRemoteFileDownloads } from './useRemoteFileDownloads'
import { useRemoteFilePreview } from './useRemoteFilePreview'
import { useRemoteFileMutations } from './useRemoteFileMutations'
import { useRemoteFileContextMenu } from './useRemoteFileContextMenu'
import { createReusableTemplate } from '@vueuse/core'
import { onlyMessage } from '@jetlinks-web/utils'
import {
  getRemoteSystemWorkingDirectory,
  listRemoteSystemFiles,
  type RemoteSystemFileInfo,
} from '../../../../../../api/instance'
import { useI18n } from 'vue-i18n'
import { ref as emptyCreateSearchRef } from 'vue'
import { computed } from 'vue'
import { watch } from 'vue'

/**
 * 远程文件会话拥有工作目录、当前路径、搜索和选中项，并协调文件选择、上传、下载、预览与菜单。
 * 设备或路径变化触发列表读取，当前路径代次使旧目录与上传结果失效；子会话负责在关闭、停用或
 * 卸载时取消各自资源，父组件只绑定展示事件，不直接请求 API。
 */

export type { FileManagerPanelProps } from './remoteFile.types'

/** 管理FileManagerPanel的响应式展示状态与交互。 */
export function useFileManagerPanel(props: Readonly<FileManagerPanelProps>) {
  const menu = useRemoteFileContextMenu()
  const {
    contentRef,
    contentMenuVisible,
    contentMenuPosition,
    closeContentMenu,
    handleContentContextMenu,
    runContentMenuAction,
  } = menu
  const emptyCreateSearch = emptyCreateSearchRef(false)
  const { t: $t } = useI18n()
  const loading = ref(false)
  const workingDirectory = ref('')
  const currentPath = ref('')
  const searchText = ref('')
  const fileList = ref<RemoteSystemFileInfo[]>([])
  let sessionVersion = 0
  let workingDirectoryRequestVersion = 0
  let fileListRequestVersion = 0
  const displayPath = computed(() => currentPath.value || workingDirectory.value)
  const directoryCount = computed(() => fileList.value.filter((item) => item.directory).length)
  const fileCount = computed(() => fileList.value.filter((item) => !item.directory).length)
  const canGoUp = computed(() => {
    if (!displayPath.value) return false
    const current = trimPath(displayPath.value)
    const working = trimPath(workingDirectory.value)
    if (!current || current === '/' || current === '\\') return false
    if (current === working) return false
    if (/^[A-Za-z]:\\?$/.test(current)) return false
    return true
  })
  const pathSegments = computed(() => getPathSegments(displayPath.value))
  const {
    trimPath,
    getParentPath,
    getPathSegments,
    escapeRegExp,
    ensureSuccess,
    formatBytes,
    formatTime,
    getFileKind,
    isPreviewable,
    formatPermissionTriplet,
    getPermissionTooltip,
  } = createRemoteFilePresentation($t)
  const selection = useRemoteFileSelection(fileList, closeContentMenu)
  const {
    activePath,
    selectedPaths,
    selectedRecords,
    selectedFileRecords,
    selectedWritableRecords,
    selectAllChecked,
    selectAllIndeterminate,
    displayFileList,
    sortField,
    sortOrder,
    toggleSort,
    selectRecord,
    toggleRecordSelection,
    handleRecordClick,
    selectAllRecords,
    toggleSelectAll,
    clearSelection,
    handleRecordContextMenu,
    selectUploadedRecord,
  } = selection
  const preview = useRemoteFilePreview(props, selectRecord)
  const {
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
  } = preview
  const uploads = useRemoteFileUploads({ props, displayPath, loadFileList, selectUploadedRecord })
  const {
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
  } = uploads
  const downloads = useRemoteFileDownloads({ props, selectRecord, closeContentMenu, selectedFileRecords })
  const {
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
  } = downloads
  const mutations = useRemoteFileMutations({
    props,
    displayPath,
    activePath,
    selectedPaths,
    selectedWritableRecords,
    closeContentMenu,
    loadFileList,
  })
  const {
    submitting,
    createDirOpen,
    createDirName,
    renameOpen,
    renameName,
    openCreateDir,
    resetCreateDir,
    submitCreateDir,
    openRename,
    resetRename,
    submitRename,
    confirmDelete,
    confirmDeleteSelected,
  } = mutations
  const loadWorkingDirectory = async () => {
    const deviceId = props.deviceId
    const session = sessionVersion
    const requestVersion = ++workingDirectoryRequestVersion
    const isCurrentRequest = () => session === sessionVersion
      && requestVersion === workingDirectoryRequestVersion
      && props.deviceId === deviceId
    const resp = await getRemoteSystemWorkingDirectory(deviceId)
    const result = ensureSuccess(resp)
    if (!isCurrentRequest()) return false
    workingDirectory.value = result || ''
    if (!currentPath.value) {
      currentPath.value = workingDirectory.value
    }
    return true
  }
  async function loadFileList(path = displayPath.value) {
    const deviceId = props.deviceId
    const session = sessionVersion
    const requestVersion = ++fileListRequestVersion
    if (!deviceId || !path) return
    const isCurrentRequest = () => session === sessionVersion
      && requestVersion === fileListRequestVersion
      && props.deviceId === deviceId
    loading.value = true
    try {
      const filterText = searchText.value.trim()
      const resp = await listRemoteSystemFiles(deviceId, {
        path,
        filter: filterText
          ? {
              id: 'fileName',
              configuration: {
                pattern: escapeRegExp(filterText),
              },
            }
          : undefined,
      })
      if (!isCurrentRequest()) return
      fileList.value = ensureSuccess(resp) || []
      currentPath.value = path
      selectedPaths.value = selectedPaths.value.filter((item) => fileList.value.some((file) => file.path === item))
      if (!fileList.value.some((item) => item.path === activePath.value)) {
        activePath.value = ''
      }
    } catch (err: any) {
      if (!isCurrentRequest()) return
      fileList.value = []
      onlyMessage(err?.message || ($t('Terminal.index.remote-128') as string), 'error')
    } finally {
      if (isCurrentRequest()) loading.value = false
    }
  }
  const initFileManager = async () => {
    const deviceId = props.deviceId
    const session = sessionVersion
    if (!deviceId || !props.online) return
    try {
      const loaded = await loadWorkingDirectory()
      if (!loaded || session !== sessionVersion || props.deviceId !== deviceId || !props.online) return
      await loadFileList(currentPath.value || workingDirectory.value)
    } catch (err: any) {
      if (session !== sessionVersion || props.deviceId !== deviceId) return
      onlyMessage(err?.message || ($t('Terminal.index.remote-128') as string), 'error')
    }
  }
  const refreshFileList = () => {
    emptyCreateSearch.value = Boolean(searchText.value.trim())

    loadFileList(displayPath.value)
  }
  const openPath = (path: string) => {
    if (path && path !== displayPath.value) {
      loadFileList(path)
    }
  }
  const enterDirectory = (record: RemoteSystemFileInfo) => {
    loadFileList(record.path)
  }
  const handleItemDoubleClick = (record: RemoteSystemFileInfo) => {
    selectRecord(record)
    if (record.directory) {
      enterDirectory(record)
      return
    }
    if (isPreviewable(record)) {
      previewRecordFile(record)
      return
    }
    onlyMessage($t('Terminal.index.remote-163') as string, 'warning')
  }
  const goUp = () => {
    const parent = getParentPath(displayPath.value)
    if (parent && parent !== displayPath.value) {
      loadFileList(parent)
    }
  }
  const goHome = () => {
    if (workingDirectory.value) {
      loadFileList(workingDirectory.value)
    }
  }

  watch(
    () => props.deviceId,
    () => {
      sessionVersion += 1
      workingDirectoryRequestVersion += 1
      fileListRequestVersion += 1
      cancelUpload(true)
      cancelDownload(true)
      closePreview()
      closeContentMenu()
      workingDirectory.value = ''
      currentPath.value = ''
      activePath.value = ''
      selectedPaths.value = []
      fileList.value = []
      searchText.value = ''
      resetDragState()
      if (props.online) {
        initFileManager()
      }
    },
    { immediate: true },
  )
  watch(
    () => props.online,
    (value) => {
      if (value && !workingDirectory.value) {
        initFileManager()
      }
      if (!value) {
        sessionVersion += 1
        workingDirectoryRequestVersion += 1
        fileListRequestVersion += 1
        cancelUpload(true)
        cancelDownload(true)
        closePreview()
        closeContentMenu()
        resetDragState()
      }
    },
  )
  const [DefineEmptyCreateAction1, EmptyCreateButtonAction1] = createReusableTemplate()
  const [DefineEmptyCreateAction2, EmptyCreateButtonAction2] = createReusableTemplate()
  const setPreviewOpen = (value: typeof previewOpen.value) => {
    previewOpen.value = value
  }
  const setCreateDirOpen = (value: typeof createDirOpen.value) => {
    createDirOpen.value = value
  }
  const setCreateDirName = (value: typeof createDirName.value) => {
    createDirName.value = value
  }
  const setRenameOpen = (value: typeof renameOpen.value) => {
    renameOpen.value = value
  }
  const setRenameName = (value: typeof renameName.value) => {
    renameName.value = value
  }
  const setSearchText = (value: typeof searchText.value) => {
    searchText.value = value
  }
  return {
    online: computed(() => props.online),
    setSearchText,
    setRenameName,
    setRenameOpen,
    setCreateDirName,
    setCreateDirOpen,
    setPreviewOpen,
    emptyCreateSearch,
    $t,
    loading,
    uploading,
    submitting,
    dragActive,
    previewOpen,
    previewLoading,
    previewMode,
    previewText,
    previewImageUrl,
    previewRecord,
    workingDirectory,
    activePath,
    selectedPaths,
    searchText,
    fileList,
    contentRef,
    contentMenuVisible,
    contentMenuPosition,
    uploadCurrentName,
    uploadCurrentIndex,
    uploadTotalCount,
    uploadProgressPercent,
    downloading,
    downloadCurrentName,
    downloadCurrentIndex,
    downloadTotalCount,
    downloadProgressPercent,
    createDirOpen,
    createDirName,
    renameOpen,
    renameName,
    sortField,
    sortOrder,
    displayPath,
    directoryCount,
    fileCount,
    previewTitle,
    selectedRecords,
    selectedFileRecords,
    selectedWritableRecords,
    uploadProcessing,
    downloadProcessing,
    downloadSizeText,
    selectAllChecked,
    selectAllIndeterminate,
    canGoUp,
    pathSegments,
    formatBytes,
    formatTime,
    getFileKind,
    isPreviewable,
    formatPermissionTriplet,
    getPermissionTooltip,
    displayFileList,
    toggleSort,
    closeContentMenu,
    closePreview,
    refreshFileList,
    openPath,
    toggleRecordSelection,
    handleRecordClick,
    selectAllRecords,
    toggleSelectAll,
    clearSelection,
    enterDirectory,
    handleItemDoubleClick,
    handleRecordContextMenu,
    goUp,
    goHome,
    cancelDownload,
    downloadRecord,
    downloadSelectedRecords,
    openPreviewFromCard,
    cancelUpload,
    handleBeforeUpload,
    handleDragEnter,
    handleDragOver,
    handleDragLeave,
    handleDropUpload,
    openCreateDir,
    resetCreateDir,
    submitCreateDir,
    openRename,
    resetRename,
    submitRename,
    confirmDelete,
    confirmDeleteSelected,
    handleContentContextMenu,
    runContentMenuAction,
    DefineEmptyCreateAction1,
    EmptyCreateButtonAction1,
    DefineEmptyCreateAction2,
    EmptyCreateButtonAction2,
  }
}
