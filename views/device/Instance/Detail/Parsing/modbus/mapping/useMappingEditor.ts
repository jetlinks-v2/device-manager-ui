import type { ModbusSimpleMapping, ModbusMappingField } from '../types'
import { ref, reactive, watch, toRaw, onScopeDispose } from 'vue'
import type { MappingConfiguration } from './useMappingConfiguration'
import type { MappingRules } from '../protocol/mapping'
import type { AddressHelpers } from '../protocol/address'
import type { CodecHelpers } from '../protocol/codecs'

type FieldChange =
  | { field: ModbusMappingField | 'layout'; value: string }
  | { field: 'scaleFactor'; value: number | string | null }
  | { field: 'scale'; value: number | null }
  | { field: 'useMaskWrite' | 'readable' | 'writable'; value: boolean }

/**
 * 点位会话独占行内字段写入。新增、复制和删除作用于同一映射草稿，抽屉只在确认时替换整行。
 * 本地编辑不发请求，加载与保存属于配置会话。换表或销毁时旧行锚点和失焦定时器一并失效。
 */
export function useMappingEditor(
  mappingConfiguration: Pick<MappingConfiguration, 'metadataProperties' | 'mappings'>,
  mappingRules: Pick<MappingRules, 'autoFillLayout' | 'toFiniteNumberOr'>,
  addressHelpers: Pick<AddressHelpers, 'isHoldingWordBitSlice'>,
  codecHelpers: Pick<CodecHelpers, 'normalizeCodecId'>
) {
  const { metadataProperties, mappings } = mappingConfiguration
  const { autoFillLayout, toFiniteNumberOr } = mappingRules
  const { isHoldingWordBitSlice } = addressHelpers
  const { normalizeCodecId } = codecHelpers

  /** 新增点位或补地址时，请求公共字段编辑器就近聚焦。 */
  const editingCell = ref<{ record: ModbusSimpleMapping; field: ModbusMappingField }>()
  const cellPanel = ref<HTMLElement>()
  const cellTrigger = ref<HTMLElement>()
  const rowKeys = new WeakMap<ModbusSimpleMapping, number>()
  let nextRowKey = 0
  function rowKey(record: ModbusSimpleMapping) {
    const source = toRaw(record)
    if (!rowKeys.has(source)) rowKeys.set(source, ++nextRowKey)
    return rowKeys.get(source)!
  }
  function editCell(record: ModbusSimpleMapping, field: ModbusMappingField) {
    editingCell.value = { record, field }
  }
  function bindCell(record: ModbusSimpleMapping, panel?: HTMLElement, trigger?: HTMLElement) {
    if (editingCell.value?.record !== record) return
    cellPanel.value = panel
    cellTrigger.value = trigger
  }

  function closeCell() {
    editingCell.value = undefined
    cellPanel.value = undefined
    cellTrigger.value = undefined
  }

  const drawerPropertyFocused = ref(false)
  // 抽屉独立编辑，取消时不污染行内草稿。
  const drawerVisible = ref(false)
  const drawerIndex = ref(-1)

  const drawerForm = reactive<
    ModbusSimpleMapping & {
      propertyName?: string
    }
  >({
    property: '',
    propertyName: '',
    registerStr: '',
    codec: '',
    layout: '',
    scaleFactor: 1,
    scale: -1,
    useMaskWrite: false,
    readable: true,
    writable: true
  })

  let blurTimer: ReturnType<typeof setTimeout> | undefined
  function resetEditor() {
    clearTimeout(blurTimer)
    drawerPropertyFocused.value = false
    drawerVisible.value = false
    drawerIndex.value = -1
    closeCell()
  }
  watch(mappings, resetEditor, { flush: 'sync' })
  onScopeDispose(resetEditor)
  function onDrawerPropertyInputBlur() {
    clearTimeout(blurTimer)
    blurTimer = setTimeout(() => { drawerPropertyFocused.value = false }, 120)
  }

  // 只接受当前表中的原行，避免过期的编辑事件写入同一索引处的新对象。
  function updateField(source: Readonly<ModbusSimpleMapping>, change: FieldChange) {
    const record = mappings.value[mappings.value.indexOf(toRaw(source))]
    if (!record) return
    switch (change.field) {
      case 'property': {
        record.property = change.value
        const meta = metadataProperties.value.find(p => p.id === change.value)
        record.propertyName = meta?.name
        record.propertyDataType = meta?.valueType?.type
        // 手填属性允许不存在于物模型，编码只由寄存器范围决定。
        break
      }
      case 'register':
        record.registerStr = change.value
        if (!isHoldingWordBitSlice(change.value)) record.useMaskWrite = false
        autoFillLayout(record)
        break
      case 'codec':
        record.codec = change.value
        autoFillLayout(record)
        break
      case 'scaleFactor': {
        // stringMode 在输入中间态可返回空串，0 是有效缩放，不能按假值回退。
        const value = change.value
        record.scaleFactor = value == null || value === '' || Number.isNaN(Number(value)) ? 1 : Number(value)
        break
      }
      case 'scale':
        record.scale = change.value == null || Number.isNaN(Number(change.value)) ? -1 : Math.round(Number(change.value))
        break
      case 'layout':
        record.layout = change.value
        break
      default:
        record[change.field] = change.value
    }
  }

  function onDrawerPropertyAcUpdate(v: unknown) {
    const s = v != null && v !== '' ? String(v) : ''
    drawerForm.property = s
    onDrawerPropertyChange(s)
  }

  // ==================== Drawer ====================
  const openDrawer = (record: ModbusSimpleMapping, index: number) => {
    drawerPropertyFocused.value = false
    drawerIndex.value = index
    Object.assign(drawerForm, {
      property: record.property ?? '',
      propertyName: record.propertyName ?? '',
      registerStr: record.registerStr ?? '',
      codec: normalizeCodecId(record.codec ?? ''),
      layout: record.layout ?? '',
      scaleFactor: record.scaleFactor ?? 1,
      scale: record.scale ?? -1,
      useMaskWrite: record.useMaskWrite === true,
      readable: record.readable ?? true,
      writable: record.writable ?? true
    })
    drawerVisible.value = true
  }

  const onDrawerPropertyChange = (val: string) => {
    const prop = metadataProperties.value.find((p) => p.id === val)
    if (prop) {
      drawerForm.propertyName = prop.name
      // codec 由寄存器范围驱动，此处不自动推荐
    } else {
      drawerForm.propertyName = ''
    }
  }

  const onDrawerRegisterChange = () => {
    if (!isHoldingWordBitSlice(drawerForm.registerStr)) {
      drawerForm.useMaskWrite = false
    }
    autoFillLayout(drawerForm as ModbusSimpleMapping)
  }

  const onDrawerCodecChange = () => {
    autoFillLayout(drawerForm as ModbusSimpleMapping)
  }

  const confirmDrawer = () => {
    if (drawerIndex.value >= 0 && drawerIndex.value < mappings.value.length) {
      // 用 splice 替换整行，确保 a-table 的响应式更新生效
      mappings.value.splice(drawerIndex.value, 1, {
        ...mappings.value[drawerIndex.value],
        property: drawerForm.property,
        propertyName: drawerForm.propertyName,
        registerStr: drawerForm.registerStr,
        codec: normalizeCodecId(drawerForm.codec),
        layout: drawerForm.layout,
        scaleFactor: toFiniteNumberOr(drawerForm.scaleFactor, 1),
        scale: Math.round(toFiniteNumberOr(drawerForm.scale, -1)),
        useMaskWrite: drawerForm.useMaskWrite === true,
        readable: drawerForm.readable,
        writable: drawerForm.writable
      })
    }
    drawerVisible.value = false
  }

  // ==================== CRUD ====================
  const addMapping = () => {
    const used = new Set(mappings.value.map(mapping => mapping.property))
    const property = metadataProperties.value.find(property => !used.has(property.id))?.id ?? ''
    mappings.value.unshift({
      property,
      registerStr: '',
      codec: '',
      layout: '',
      scaleFactor: 1,
      scale: -1,
      useMaskWrite: false,
      readable: true,
      writable: true
    })
    updateField(mappings.value[0], { field: 'property', value: property })
    editCell(mappings.value[0], 'property')
  }

  const removeMapping = (index: number) => {
    if (editingCell.value?.record === mappings.value[index]) closeCell()
    mappings.value.splice(index, 1)
  }

  const copyMapping = (index: number) => {
    const copy = { ...mappings.value[index] }
    mappings.value.splice(index + 1, 0, copy)
  }
  return {
    rowKey,
    editingCell,
    cellPanel,
    cellTrigger,
    editCell,
    bindCell,
    updateField,
    closeCell,
    drawerPropertyFocused,
    drawerVisible,
    drawerIndex,
    drawerForm,
    onDrawerPropertyInputBlur,
    onDrawerPropertyAcUpdate,
    openDrawer,
    onDrawerPropertyChange,
    onDrawerRegisterChange,
    onDrawerCodecChange,
    confirmDrawer,
    addMapping,
    removeMapping,
    copyMapping
  }
}
export type MappingEditor = ReturnType<typeof useMappingEditor>
