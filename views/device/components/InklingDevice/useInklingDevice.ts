import { computed, onActivated, onDeactivated, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ConditionFieldSchema, ConditionTerm } from '@jetlinks-web-core/components/ConditionFilter'
import { loadInklingCommands, loadInklingDevices, type InklingDeviceOption } from '../../../../api/inklingDevice'
import { useDeviceRequestSession } from '../../list/hooks/useDeviceRequestSession'

export interface InklingDeviceProps {
  value?: string | string[]
  accessId?: string
  multiple?: boolean
  pluginId?: string
  type?: string
  internalId?: string
}
export interface InklingDeviceEmit {
  (event: 'update:value', value: string | string[]): void
  (event: 'change', value: InklingDeviceOption | InklingDeviceOption[]): void
}

/** 查询、分页和跨页勾选由当前接入会话独占，停用或换接入后拒绝旧响应。 */
export function useInklingDevice(props: Readonly<InklingDeviceProps>, emit: InklingDeviceEmit) {
  const { t } = useI18n()
  const metadata = useDeviceRequestSession(() => t('AgentMapping.loadFailed'))
  const listing = useDeviceRequestSession(() => t('AgentMapping.loadFailed'))
  const deviceList = ref<InklingDeviceOption[]>([])
  const disabledKeys = ref<string[]>([])
  const checkKeys = ref<string[]>([])
  const checkCache = reactive(new Map<string, InklingDeviceOption>())
  const showPage = ref(false)
  const columns = ref<ConditionFieldSchema[]>([])
  const pageData = reactive({ pageSize: 10, pageIndex: 0, total: 0 })
  const terms = ref<ConditionTerm[]>([])
  const error = computed(() => metadata.error.value || listing.error.value)
  const eligible = computed(() =>
    deviceList.value.filter((item) => !item.disabled && !disabledKeys.value.includes(item.id)),
  )
  const checkAll = computed(
    () => eligible.value.length > 0 && eligible.value.every((item) => checkKeys.value.includes(item.id)),
  )
  let active = true
  let initialized = false
  let initializeVersion = 0

  function reconcileSelection() {
    const selected = new Set(checkKeys.value)
    for (const id of checkCache.keys()) if (!selected.has(id)) checkCache.delete(id)
    for (const item of deviceList.value) if (selected.has(item.id)) checkCache.set(item.id, item)
  }
  function emitSelection() {
    emit('update:value', [...checkKeys.value])
    emit('change', [...checkCache.values()])
  }
  function checkChange(event: { target: { checked: boolean } }) {
    const selected = new Set(checkKeys.value)
    for (const item of eligible.value) {
      if (event.target.checked) {
        selected.add(item.id)
        checkCache.set(item.id, item)
      } else {
        selected.delete(item.id)
        checkCache.delete(item.id)
      }
    }
    checkKeys.value = [...selected]
    emitSelection()
  }
  function deviceClick(item: InklingDeviceOption) {
    if (item.disabled || disabledKeys.value.includes(item.id)) return
    if (!props.multiple) {
      checkKeys.value = [item.id]
      emit('update:value', item.id)
      emit('change', item)
      return
    }
    const selected = new Set(checkKeys.value)
    if (selected.has(item.id)) {
      selected.delete(item.id)
      checkCache.delete(item.id)
    } else {
      selected.add(item.id)
      checkCache.set(item.id, item)
    }
    checkKeys.value = [...selected]
    emitSelection()
  }
  async function getDeviceList() {
    const accessId = props.accessId
    if (!accessId || !active) return
    await listing.run(
      () =>
        loadInklingDevices(accessId, {
          pageIndex: pageData.pageIndex,
          pageSize: pageData.pageSize,
          terms: terms.value,
        }),
      (result) => {
        deviceList.value = result.devices
        disabledKeys.value = result.disabledKeys
        pageData.total = result.total
        reconcileSelection()
      },
    )
  }
  async function initialize() {
    const version = ++initializeVersion
    metadata.invalidate()
    listing.invalidate()
    metadata.error.value = ''
    listing.error.value = ''
    deviceList.value = []
    disabledKeys.value = []
    columns.value = []
    showPage.value = false
    pageData.pageIndex = 0
    pageData.total = 0
    terms.value = []
    checkCache.clear()
    const accessId = props.accessId
    if (!accessId || !active) return
    await metadata.run(
      () => loadInklingCommands(accessId),
      (commands) => {
        const query = commands.find((item) => item.id === 'QueryDevicePage')
        showPage.value = Boolean(query)
        columns.value = (query?.expands?.terms || []).map((term) => ({
          title: term.name,
          dataIndex: term.id,
          search: { type: term.valueType.type },
        }))
      },
    )
    if (version === initializeVersion && !metadata.error.value) await getDeviceList()
  }
  function handleSearch(query: { terms?: ConditionTerm[] }) {
    terms.value = query.terms || []
    pageData.pageIndex = 0
    void getDeviceList()
  }
  function pageChange(page: number, pageSize: number) {
    pageData.pageSize = pageSize
    pageData.pageIndex = page - 1
    void getDeviceList()
  }
  watch(
    () => props.value,
    (value) => {
      checkKeys.value = typeof value === 'string' ? [value] : [...(value || [])]
      reconcileSelection()
    },
    { immediate: true, deep: true },
  )
  watch(
    () => props.accessId,
    () => {
      initialized = true
      void initialize()
    },
    { immediate: true },
  )
  onDeactivated(() => {
    active = false
    initializeVersion++
  })
  onActivated(() => {
    if (active && initialized) return
    active = true
    void initialize()
  })
  return {
    spinning: metadata.loading,
    deviceSpinning: listing.loading,
    error,
    retry: initialize,
    deviceList,
    disabledKeys,
    checkKeys,
    showPage,
    columns,
    pageData,
    checkAll,
    checkChange,
    deviceClick,
    handleSearch,
    pageChange,
  }
}
