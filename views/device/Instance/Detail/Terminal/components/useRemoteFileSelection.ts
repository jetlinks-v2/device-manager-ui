import { computed, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RemoteSystemFileInfo } from '../../../../../../api/instance'
import { createRemoteFilePresentation } from './remoteFilePresentation'

/** 文件排序与勾选仅持有当前目录的 UI 状态。 */
export function useRemoteFileSelection(fileList: Ref<RemoteSystemFileInfo[]>, closeContentMenu: () => void) {
  const { t: $t } = useI18n()
  const { compareDirectory, compareRecord, trimPath } = createRemoteFilePresentation($t)
  const activePath = ref('')
  const selectedPaths = ref<string[]>([])
  const DEFAULT_SORT_ORDER: Record<'name' | 'kind' | 'modifyTime' | 'size', 'asc' | 'desc'> = {
    name: 'asc',
    kind: 'asc',
    modifyTime: 'desc',
    size: 'desc',
  }
  const sortField = ref<'name' | 'kind' | 'modifyTime' | 'size'>('name')
  const sortOrder = ref<'asc' | 'desc'>(DEFAULT_SORT_ORDER.name)
  const selectedRecords = computed(() =>
    displayFileList.value.filter((item) => selectedPaths.value.includes(item.path)),
  )
  const selectedFileRecords = computed(() => selectedRecords.value.filter((item) => !item.directory))
  const selectedWritableRecords = computed(() => selectedRecords.value.filter((item) => item.canWrite))
  const selectAllChecked = computed(
    () => !!fileList.value.length && selectedPaths.value.length === fileList.value.length,
  )
  const selectAllIndeterminate = computed(
    () => selectedPaths.value.length > 0 && selectedPaths.value.length < fileList.value.length,
  )
  const displayFileList = computed(() => {
    const direction = sortOrder.value === 'asc' ? 1 : -1
    return [...fileList.value].sort((left, right) => {
      const directoryDiff = compareDirectory(left, right)
      if (directoryDiff) return directoryDiff

      const primary = compareRecord(left, right, sortField.value) * direction
      if (primary) return primary
      return compareRecord(left, right, 'name')
    })
  })
  const toggleSort = (field: 'name' | 'kind' | 'modifyTime' | 'size') => {
    if (sortField.value === field) {
      sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc'
      return
    }
    sortField.value = field
    sortOrder.value = DEFAULT_SORT_ORDER[field]
  }
  const selectRecord = (record: RemoteSystemFileInfo) => {
    activePath.value = record.path
  }
  const toggleRecordSelection = (record: RemoteSystemFileInfo, checked: boolean) => {
    selectRecord(record)
    if (checked) {
      selectedPaths.value = Array.from(new Set([...selectedPaths.value, record.path]))
      return
    }
    selectedPaths.value = selectedPaths.value.filter((item) => item !== record.path)
  }
  const handleRecordClick = (record: RemoteSystemFileInfo, event: MouseEvent) => {
    closeContentMenu()
    if (event.ctrlKey || event.metaKey) {
      const checked = !selectedPaths.value.includes(record.path)
      toggleRecordSelection(record, checked)
      return
    }
    activePath.value = record.path
    selectedPaths.value = [record.path]
  }
  const selectAllRecords = () => {
    selectedPaths.value = displayFileList.value.map((item) => item.path)
    activePath.value = selectedPaths.value[0] || ''
  }
  const toggleSelectAll = (checked: boolean) => {
    if (checked) {
      selectAllRecords()
      return
    }
    clearSelection()
  }
  const clearSelection = () => {
    selectedPaths.value = []
    activePath.value = ''
  }
  const handleRecordContextMenu = (record: RemoteSystemFileInfo) => {
    selectRecord(record)
    if (!selectedPaths.value.includes(record.path)) {
      selectedPaths.value = [record.path]
    }
  }
  const selectUploadedRecord = (paths: string[]) => {
    if (!paths.length) return
    const normalizedPaths = paths.map((item) => trimPath(item))
    const targets = fileList.value.filter(
      (item) =>
        normalizedPaths.includes(trimPath(item.path)) || normalizedPaths.some((path) => path.endsWith(item.name)),
    )

    if (targets.length) {
      selectedPaths.value = targets.map((item) => item.path)
      activePath.value = targets[targets.length - 1].path
    }
  }

  return {
    activePath,
    selectedPaths,
    sortField,
    sortOrder,
    selectedRecords,
    selectedFileRecords,
    selectedWritableRecords,
    selectAllChecked,
    selectAllIndeterminate,
    displayFileList,
    toggleSort,
    selectRecord,
    toggleRecordSelection,
    handleRecordClick,
    selectAllRecords,
    toggleSelectAll,
    clearSelection,
    handleRecordContextMenu,
    selectUploadedRecord,
  }
}
