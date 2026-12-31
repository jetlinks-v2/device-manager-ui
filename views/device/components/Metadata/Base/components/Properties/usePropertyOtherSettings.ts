import { computed, inject, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { omit, cloneDeep, isEqual } from 'lodash-es'
import { useProductStore } from '../../../../../../../store/product'
import { useInstanceStore } from '../../../../../../../store/instance'
import { getMetadataConfig, getMetadataDeviceConfig } from '../../../../../../../api/product'
import { useTableWrapper } from '../../../../../../../components/Metadata/context'
import { useMetrics } from './hooks'
import { normalizeConditionValues } from './Metrics/conditionValues'

interface MetadataSetting {
  property: string
    type?: { type?: string; trueText?: string; trueValue?: unknown; falseText?: string; falseValue?: unknown; elements?: Array<{ text: string; value: unknown; description?: string }> }
}
interface MetadataSettingGroup { properties: MetadataSetting[] }

export interface DeviceMetricsRegistration {
  record: Record<string, unknown>
  isDirty: () => boolean
  getMetrics: () => unknown[]
  onCommitted: (savedMetrics: unknown[]) => void
}

function extractValidationError(err: unknown): string {
  if (err && typeof err === 'object') {
    const candidate = err as { errorFields?: Array<{ errors?: string[] }>; message?: string }
    const firstFieldError = candidate.errorFields?.[0]?.errors?.[0]
    if (firstFieldError) return firstFieldError
    if (candidate.message) return candidate.message
  }
  return ''
}

/**
 * Owns metadata dynamic settings and reference values.
 * - Normal inline mode syncs edits directly into the unified draft (`update:value`) and validates with global Save.
 * - Inherited readonly device properties keep a dedicated local-save flow for device-only references.
 * - Non-inline modal mode preserves explicit apply/cancel compatibility.
 */
export function usePropertyOtherSettings(props: Readonly<Record<string, any>>, emit: (event: 'update:value' | 'save', value?: Record<string, any>) => void) {
  const { t: $t } = useI18n()
  const type = inject('_metadataType', props.target)

  const productStore = useProductStore()
  const deviceStore = useInstanceStore()
  const ownerId = computed(() => type === 'product' ? productStore.current?.id : deviceStore.current?.id)
  const identity = computed(() => `${props.target}:${ownerId.value}:${props.id}:${props.type}:${props.metadataType}`)
  let loadVersion = 0
  const loadedIdentity = ref('')
  const tableWrapperRef = useTableWrapper()

  const { metrics, metricsQuery, metricsUpdate } = useMetrics(props)

  const metricsRef = ref<any>()
  const myValue = ref(props.value)
  const visible = ref(false)
  const modalVisible = ref(props.inline && !props.disabled)
  const loading = ref(false), saving = ref(false), error = ref('')

  const config = ref<any>([])
  const configValue = ref(props.value || {})
  const metricsDisplay = ref<any[]>(cloneDeep(props.value?.metrics || []))
  const hasLocalDeviceMetricsDraft = ref(false)
  const initialHadMetrics = ref(props.value?.metrics !== undefined)
  let prevPropsSnapshot: Record<string, any> = cloneDeep(props.value || {})

  const editingReferences = ref(false)
  const justSavedReferences = ref(false)
  const canEditReferences = computed(() => !!props.definitionReadonly && !props.readonly && !props.disabled && props.target === 'device' && props.isProduct && ['int', 'long', 'float', 'double'].includes(props.type))
  const readonly = computed(() => !!props.readonly || !!props.definitionReadonly && !(canEditReferences.value && editingReferences.value))
  const unifiedInline = computed(() => !!props.inline && !props.definitionReadonly)
  const showLocalFooter = computed(() => !!props.inline && !props.disabled && !readonly.value && showContent.value && !!props.definitionReadonly && editingReferences.value)
  const dirty = computed(() => !!metricsRef.value?.dirty || config.value.some((group: MetadataSettingGroup) => group.properties.some(field => !_disabled(field.property) && !isEqual(configValue.value[field.property], props.value?.[field.property]))))

  const typeMap: Record<string, string> = {
    properties: 'property',
    functions: 'function',
    events: 'event',
    tags: 'tag'
  }

  const showContent = computed(() => (props.id || props.identifierEditing || config.value.length > 0) && (showMetrics.value || config.value.length > 0 || !props.inline && showKeyProperty.value))
  const ready = computed(() => !props.identifierEditing && loadedIdentity.value === identity.value && visible.value)

  const showMetrics = computed(() => {
    return [
      'int',
      'long',
      'float',
      'double',
      'string',
      'boolean',
      'date'
    ].includes(props.type as any)
  })

  const editReferences = () => { if (canEditReferences.value && !props.saving) { editingReferences.value = true; justSavedReferences.value = false } }
  watch(() => [identity.value, props.readonly, props.disabled], () => { editingReferences.value = false; justSavedReferences.value = false })
  watch(editingReferences, (active) => { props.onExtensionEditing?.(active) }, { immediate: true })

  // 产品和已独立编辑的设备物模型共用关键属性配置，设备概览只读取当前有效物模型。
  const showKeyProperty = computed(() => {
    return props.metadataType === 'properties'
  })

  const booleanOptions = ref([
    { label: $t('Properties.OtherSetting.237457-22'), value: 'false' },
    { label: $t('Properties.OtherSetting.237457-23'), value: 'true' }
  ])

  const popContainer = (e: HTMLElement) => {
    return e
  }

  const getConfig = async (version: number) => {
    const id = ownerId.value

    if (!props.id || !id || !props.type) return

    if (props.type === 'boolean') {
      const booleanValue = props.record.valueType
      booleanOptions.value[0] = {
        label: booleanValue.falseText || $t('Properties.OtherSetting.237457-22'),
        value: booleanValue.falseValue ?? 'false'
      }
      booleanOptions.value[1] = {
        label: booleanValue.trueText || $t('Properties.OtherSetting.237457-23'),
        value: booleanValue.trueValue ?? 'true'
      }
    }

    const params: any = {
      deviceId: id,
      metadata: {
        id: props.id,
        type: typeMap[props.metadataType],
        dataType: props.type
      }
    }
    if (!(props.isProduct && props.target === 'device')) {
      const resp =
        type === 'product'
          ? await getMetadataConfig(params)
          : await getMetadataDeviceConfig(params)
      if (version !== loadVersion) return
      if (resp.success) {
        config.value = resp.result || []
      } else throw new Error(resp.message || $t('ThingModelEditor.settingsLoadFailed'))
    }
    if (version !== loadVersion) return
    visible.value = true
  }

  const updateSetting = (property: string, value: unknown) => {
    if (readonly.value || props.disabled || props.saving) return
    configValue.value[property] = value
    if (unifiedInline.value && !_disabled(property)) {
      emit('update:value', {
        ...props.value,
        [property]: value
      })
    }
  }

  const updateMetricsDraft = (nextItems: any[]) => {
    if (!unifiedInline.value || readonly.value || props.disabled || props.saving) return
    const cloned = cloneDeep(nextItems || [])
    metricsDisplay.value = cloned
    if (props.target === 'device') {
      const matchesServer = isEqual(normalizeConditionValues(cloned), normalizeConditionValues(metrics.value))
      hasLocalDeviceMetricsDraft.value = !matchesServer
      if (matchesServer && !initialHadMetrics.value) {
        emit('update:value', omit(props.value || {}, ['metrics']))
        return
      }
    } else if (!cloned.length && !initialHadMetrics.value) {
      emit('update:value', omit(props.value || {}, ['metrics']))
      return
    }
    emit('update:value', {
      ...props.value,
      metrics: cloned
    })
  }

  const validateExtension = async () => {
    if (!unifiedInline.value || readonly.value || props.disabled || !showMetrics.value || !metricsRef.value) return true
    try {
      await metricsRef.value.getData()
      return true
    } catch (err) {
      const message = extractValidationError(err) || $t('ThingModelEditor.invalidMetrics')
      throw Object.assign(new Error(message), { field: 'metrics', message, focus: 'details' })
    }
  }

  const confirm = async () => {
    // 查看标准产品配置时不提交物模型，也不更新设备指标。
    if (readonly.value || props.disabled || saving.value || loading.value || !ready.value) return false
    saving.value = true
    error.value = ''
    const saveIdentity = identity.value
      try {
        const metricValues = await metricsRef.value?.getData()
        if (readonly.value || props.disabled || !ready.value || saveIdentity !== identity.value) return false

        const expands: Record<string, any> = {}
        for (const group of config.value) for (const field of group.properties || []) {
          if (!_disabled(field.property)) expands[field.property] = configValue.value[field.property]
        }
        if (!props.inline && showKeyProperty.value && !props.keyPropertyReadonly) expands.isKeyMetric = configValue.value.isKeyMetric

        if (metricValues) {
          expands.metrics = metricValues
          if (props.target === 'device') {
            // 保存指标
            await metricsUpdate(metricValues)
          }
        }

        expands.otherEdit = true
        if (readonly.value || props.disabled || !ready.value || saveIdentity !== identity.value) return false
        if (metricValues) {
          metrics.value = cloneDeep(metricValues)
          metricsDisplay.value = cloneDeep(metricValues)
          hasLocalDeviceMetricsDraft.value = false
        }
        emit('update:value', {
          ...props.value,
          ...expands
        })
        emit('save')
        if (props.definitionReadonly && editingReferences.value) justSavedReferences.value = true
        editingReferences.value = false
        if (!props.inline) modalVisible.value = false
        return true
      } catch (err) {
        error.value = err instanceof Error ? err.message : extractValidationError(err) || $t('ThingModelEditor.settingsApplyFailed')
        throw err
      } finally {
        saving.value = false
      }
  }

  const apply = async () => { try { return await confirm() } catch { return false } }
  const load = async (preserve = props.inline && visible.value) => {
    const version = ++loadVersion
    if (!ownerId.value) {
      loading.value = false
      visible.value = false
      loadedIdentity.value = ''
      error.value = ''
      return
    }
    const requestedIdentity = identity.value
    loading.value = true
    error.value = ''
    if (!preserve) { visible.value = false; config.value = [] }
    try {
      await Promise.all([getConfig(version), showMetrics.value ? metricsQuery(() => version === loadVersion && identity.value === requestedIdentity) : Promise.resolve()])
      if (version === loadVersion) loadedIdentity.value = requestedIdentity
    } catch (cause) {
      if (version !== loadVersion) return
      if (!preserve) visible.value = false
      error.value = cause instanceof Error ? cause.message : $t('ThingModelEditor.settingsLoadFailed')
    } finally { if (version === loadVersion) loading.value = false }
  }

  //获取下拉选择
  const getOptions = (item: MetadataSettingGroup, index: number) => {
    if (item.properties[index].type?.type === 'boolean') {
      return [
        {
          label: item.properties[index].type?.trueText,
          value: item.properties[index].type?.trueValue
        },
        {
          label: item.properties[index].type?.falseText,
          value: item.properties[index].type?.falseValue
        }
      ]
    } else {
      return (item.properties[index].type?.elements || []).map((a) => ({
        label: a.text,
        value: a.value,
        description: a.description
      }))
    }
  }

  // 缺省值只用于展示，不写入草稿；仅在当前存储策略确实提供直接存储时预选。
  const settingModelValue = (item: MetadataSettingGroup, index: number) => {
    const field = item.properties[index]
    const value = configValue.value[field.property]
    if (props.metadataType === 'properties' && field.property === 'storageType' && field.type?.type === 'enum'
      && (value == null || value === '') && field.type.elements?.some(option => option.value === 'direct')) return 'direct'
    return value
  }

  // 只读配置沿用字段定义中的枚举文案。
  const settingValue = (item: MetadataSettingGroup, index: number) => {
    const value = settingModelValue(item, index)
    const label = getOptions(item, index).find(option => option.value === value)?.label
    return label ?? (value == null || value === '' ? '-' : typeof value === 'object' ? JSON.stringify(value) : String(value))
  }

  //判断设备接入配置项是否跟物模型字段冲突
  const conflictData = computed(() => {
    let arr: any = []
    if (props.metadataType === 'properties') {
      arr = ['groupId', 'groupName', 'source', 'type', 'virtualRule']
    }
    if (props.metadataType === 'events') {
      arr = ['level']
    }
    return [...arr, 'metrics']
  })

  const _disabled = (_property: any) => {
    return conflictData.value.includes(_property)
  }

  watch(
    metrics,
    (loaded) => {
      if (unifiedInline.value && props.target === 'device' && hasLocalDeviceMetricsDraft.value) return
      if (unifiedInline.value && props.target === 'product' && props.value?.metrics !== undefined) {
        const current = cloneDeep(props.value.metrics)
        if (!isEqual(metricsDisplay.value, current)) metricsDisplay.value = current
        return
      }
      const next = cloneDeep(loaded || [])
      if (!isEqual(metricsDisplay.value, next)) metricsDisplay.value = next
    },
    { immediate: true, deep: true }
  )

  watch(
    () => [modalVisible.value, identity.value, !!props.identifierEditing] as const,
    async ([open, currentIdentity, typing], previous) => {
      if (open && !typing && (!props.inline || props.id)) {
        if (previous?.[2] && loadedIdentity.value === currentIdentity) return
        // A rename keeps the same settings draft; switching objects keeps the original reset boundary.
        const preserve = props.inline && !!previous?.[2]
        if (!preserve) {
          prevPropsSnapshot = cloneDeep(props.value || {})
          configValue.value = omit(cloneDeep(props.value), [
            'source',
            'type',
            'metrics',
            'required'
          ])
          hasLocalDeviceMetricsDraft.value = false
          initialHadMetrics.value = props.value?.metrics !== undefined
        }
        await load(preserve)
      } else { loadVersion++; loading.value = false }
    },
    { immediate: true }
  )

  const modalContainer = () => document.fullscreenElement instanceof HTMLElement ? document.fullscreenElement : document.body

  const cancel = () => {
    editingReferences.value = false
    if (props.inline) {
      configValue.value = cloneDeep(props.value || {})
      hasLocalDeviceMetricsDraft.value = false
      const resetSource = props.target === 'device' ? metrics.value : props.value?.metrics || []
      metricsDisplay.value = cloneDeep(resetSource)
      metricsRef.value?.reset(resetSource)
      void load()
    } else modalVisible.value = false
    myValue.value = cloneDeep(props.value)
  }

  watch(
    () => JSON.stringify(props.value),
    (serialized, previous) => {
      const nextProps = cloneDeep(props.value || {})
      myValue.value = cloneDeep(props.value)
      if (!unifiedInline.value || previous === undefined || serialized === previous) {
        prevPropsSnapshot = nextProps
        return
      }
      const omitted = ['source', 'type', 'metrics', 'required']
      const prevSanitized = omit(prevPropsSnapshot, omitted)
      const nextSanitized = omit(nextProps, omitted)
      const keys = new Set([...Object.keys(prevSanitized), ...Object.keys(nextSanitized)])
      const merged = { ...configValue.value }
      let changed = false
      for (const key of keys) {
        const prevVal = prevSanitized[key]
        const nextVal = nextSanitized[key]
        if (isEqual(prevVal, nextVal)) continue
        if (key in nextSanitized && nextVal !== undefined) {
          if (!isEqual(merged[key], nextVal)) {
            merged[key] = cloneDeep(nextVal)
            changed = true
          }
        } else if (key in merged) {
          delete merged[key]
          changed = true
        }
      }
      if (changed) {
        configValue.value = merged
      }
      if (!isEqual(prevPropsSnapshot.metrics, nextProps.metrics)) {
        if (props.target === 'product') {
          const nextMetrics = cloneDeep(nextProps.metrics || [])
          if (!isEqual(metricsDisplay.value, nextMetrics)) metricsDisplay.value = nextMetrics
        } else if (props.target === 'device') {
          if (nextProps.metrics !== undefined) {
            const nextMetrics = cloneDeep(nextProps.metrics)
            if (!isEqual(metricsDisplay.value, nextMetrics)) metricsDisplay.value = nextMetrics
            hasLocalDeviceMetricsDraft.value = !isEqual(
              normalizeConditionValues(nextMetrics),
              normalizeConditionValues(metrics.value)
            )
          } else {
            hasLocalDeviceMetricsDraft.value = false
            metricsDisplay.value = cloneDeep(metrics.value)
          }
        }
      }
      prevPropsSnapshot = nextProps
    },
    { immediate: true }
  )

  let unregisterValidator: (() => void) | undefined
  watch(
    () => [props.register, unifiedInline.value] as const,
    ([registerFn, active]) => {
      unregisterValidator?.()
      unregisterValidator = undefined
      if (active && typeof registerFn === 'function') {
        unregisterValidator = registerFn(validateExtension)
      }
    },
    { immediate: true }
  )

  let unregisterDeviceMetrics: (() => void) | undefined
  watch(
    () => [props.registerDeviceMetrics, unifiedInline.value, props.target, props.record] as const,
    ([registerFn, active, target, record]) => {
      unregisterDeviceMetrics?.()
      unregisterDeviceMetrics = undefined
      if (active && target === 'device' && typeof registerFn === 'function' && record) {
        unregisterDeviceMetrics = registerFn({
          record,
          isDirty: () => hasLocalDeviceMetricsDraft.value,
          getMetrics: () => cloneDeep(metricsDisplay.value),
          onCommitted: (savedMetrics: unknown[]) => {
            metrics.value = cloneDeep(savedMetrics as any)
            metricsDisplay.value = cloneDeep(savedMetrics as any)
            hasLocalDeviceMetricsDraft.value = false
            initialHadMetrics.value = props.value?.metrics !== undefined
          }
        })
      }
    },
    { immediate: true }
  )

  onScopeDispose(() => {
    loadVersion++
    props.onExtensionEditing?.(false)
    unregisterValidator?.()
    unregisterDeviceMetrics?.()
  })

  return {
    readonly, canEditReferences, editingReferences, justSavedReferences, editReferences, unifiedInline, showLocalFooter,
    modalContainer, modalVisible, confirm, apply, cancel, load, loading, saving, dirty, ready, error,
    showContent, visible, config, _disabled, popContainer, conflictData, configValue, tableWrapperRef,
    getOptions, settingModelValue, settingValue, showMetrics, metricsRef, booleanOptions, metrics,
    metricsDisplay, hasLocalDeviceMetricsDraft, showKeyProperty, updateSetting, updateMetricsDraft,
    validateExtension
  }
}
