import { computed, inject, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { omit, cloneDeep } from 'lodash-es'
import { useProductStore } from '../../../../../../../store/product'
import { useInstanceStore } from '../../../../../../../store/instance'
import { getMetadataConfig, getMetadataDeviceConfig } from '../../../../../../../api/product'
import { useTableWrapper } from '../../../../../../../components/Metadata/context'
import { useMetrics } from './hooks'

interface MetadataSetting {
  property: string
  type?: { type?: string; trueText?: string; trueValue?: unknown; falseText?: string; falseValue?: unknown; elements?: Array<{ text: string; value: unknown }> }
}
interface MetadataSettingGroup { properties: MetadataSetting[] }

/** Owns legacy metadata settings; property rules save independently through the shared editor. */
export function usePropertyOtherSettings(props: Readonly<Record<string, any>>, emit: (event: 'update:value' | 'save', value?: Record<string, any>) => void) {
  const { t: $t } = useI18n()
  const type = inject('_metadataType', props.target)

  const productStore = useProductStore()
  const deviceStore = useInstanceStore()
  const identity = computed(() => `${props.target}:${type === 'product' ? productStore.current?.id : deviceStore.current?.id}:${props.id}:${props.type}:${props.metadataType}`)
  let loadVersion = 0
  const tableWrapperRef = useTableWrapper()

  const { metrics, metricsQuery, metricsUpdate } = useMetrics(props)

  const activeKey = ref()
  const metricsRef = ref<any>()
  const myValue = ref(props.value)
  const visible = ref(false)
  const modalVisible = ref(false)
  const loading = ref(false), saving = ref(false), error = ref('')

  const config = ref<any>([])
  const configValue = ref(props.value || {})

  const typeMap: Record<string, string> = {
    properties: 'property',
    functions: 'function',
    events: 'event',
    tags: 'tag'
  }

  const showContent = computed(() => props.id && (showMetrics.value || config.value.length > 0 || !props.inline && showKeyProperty.value))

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
    const id =
      type === 'product' ? productStore.current?.id : deviceStore.current.id

    if (!props.id || !id || !props.type) return

    if (props.type === 'boolean') {
      const booleanValue = props.record.valueType
      booleanOptions.value[0] = {
        label: booleanValue.falseText || $t('Properties.OtherSetting.237457-22'),
        value: booleanValue.falseValue || 'false'
      }
      booleanOptions.value[1] = {
        label: booleanValue.trueText || $t('Properties.OtherSetting.237457-23'),
        value: booleanValue.trueValue || 'true'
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
    if (config.value.length > 0) {
      activeKey.value = ['store_0']
    } else if (showKeyProperty.value && !props.inline) {
      activeKey.value = ['overview']
    } else if (showMetrics.value) {
      activeKey.value = ['metrics']
    }
    visible.value = true
  }

  const confirm = async () => {
    // 查看标准产品配置时不提交物模型，也不更新设备指标。
    if (props.readonly || saving.value || loading.value || !visible.value) return false
    saving.value = true
    error.value = ''
    const saveIdentity = identity.value
      try {
        let metrics: any
        metrics = await metricsRef.value?.getData()
        if (props.readonly || saveIdentity !== identity.value) return false

        const expands: Record<string, any> = {}
        for (const group of config.value) for (const field of group.properties || []) {
          if (!_disabled(field.property)) expands[field.property] = configValue.value[field.property]
        }
        if (!props.inline && showKeyProperty.value && !props.keyPropertyReadonly) expands.isKeyMetric = configValue.value.isKeyMetric

        if (metrics) {
          expands.metrics = metrics
          if (props.target === 'device') {
            // 保存指标
            await metricsUpdate(metrics)
          }
        }

        expands.otherEdit = true
        if (props.readonly || saveIdentity !== identity.value) return false
        emit('update:value', {
          ...props.value,
          ...expands
        })
        emit('save')
        modalVisible.value = false
        return true
      } catch (err) {
        error.value = err instanceof Error ? err.message : $t('ThingModelEditor.settingsApplyFailed')
        throw err
      } finally {
        saving.value = false
      }
  }

  const apply = async () => { try { return await confirm() } catch { return false } }
  const load = async () => {
    const version = ++loadVersion
    loading.value = true
    error.value = ''
    visible.value = false
    config.value = []
    try {
      await Promise.all([getConfig(version), showMetrics.value ? metricsQuery() : Promise.resolve()])
    } catch (cause) {
      if (version !== loadVersion) return
      visible.value = false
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
        value: a.value
      }))
    }
  }

  // 只读配置沿用字段定义中的枚举文案。
  const settingValue = (item: MetadataSettingGroup, index: number) => {
    const value = configValue.value[item.properties[index].property]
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
    () => [modalVisible.value, identity.value],
    async ([open]) => {
      if (open) {
        configValue.value = omit(cloneDeep(props.value), [
          'source',
          'type',
          'metrics',
          'required'
        ])
        await load()
      } else { loadVersion++; loading.value = false }
    },
    { immediate: true }
  )

  const modalContainer = () => document.fullscreenElement instanceof HTMLElement ? document.fullscreenElement : document.body

  const cancel = () => {
    modalVisible.value = false
    myValue.value = cloneDeep(props.value)
  }

  watch(
    () => JSON.stringify(props.value),
    () => {
      myValue.value = cloneDeep(props.value)
    },
    { immediate: true }
  )
  return { modalContainer, modalVisible, confirm, apply, cancel, load, loading, saving, error, showContent, activeKey, visible, config, _disabled, popContainer,
    conflictData, configValue, tableWrapperRef, getOptions, settingValue, showMetrics, metricsRef, booleanOptions, metrics, showKeyProperty }
}
