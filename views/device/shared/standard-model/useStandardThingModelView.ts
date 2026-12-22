import type { ExtractPropTypes, SetupContext } from 'vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type {
  IotDeviceLibraryThingModelDefinition,
  IotDeviceLibraryThingModelConfigItem,
  IotDeviceLibraryThingModelEvent,
  IotDeviceLibraryThingModelFunction,
  IotDeviceLibraryThingModelProperty,
  IotDeviceLibraryThingModelTag,
} from '@device-manager-ui/views/device/shared/device-library/services/deviceLibrary.types'
import { useIot2DeviceTypeMeta } from '@device-manager-ui/views/device/shared/device-library/composables/useIot2DeviceTypeMeta'

type ThingModelKind = 'properties' | 'events' | 'functions' | 'tags'
export type StandardThingModelViewProps = {
  title?: string
  description?: string
  definition: IotDeviceLibraryThingModelDefinition
  defaultKind?: ThingModelKind
  showTabIcons?: boolean
}


/** 管理StandardThingModelView的展示状态和业务命令，组件保留布局与事件绑定。 */
export function useStandardThingModelView(props: Readonly<StandardThingModelViewProps>) {
  const { t: $t } = useI18n()
  const { thingModelAccessMeta, thingModelDataTypeMeta, eventLevelMeta, callModeMeta } = useIot2DeviceTypeMeta()
  const activeKind = ref<ThingModelKind>(props.defaultKind || 'properties')
  watch(
    () => props.defaultKind,
    (kind) => {
      activeKind.value = kind || 'properties'
    },
  )
  const kindOptions = computed(() => [
    { key: 'properties' as const, label: $t('IotStandardModel.thingModel.kind.properties'), icon: 'ControlOutlined', count: props.definition.properties.length },
    { key: 'events' as const, label: $t('IotStandardModel.thingModel.kind.events'), icon: 'RadarChartOutlined', count: props.definition.events.length },
    { key: 'functions' as const, label: $t('IotStandardModel.thingModel.kind.functions'), icon: 'SendOutlined', count: props.definition.functions.length },
    { key: 'tags' as const, label: $t('IotStandardModel.thingModel.kind.tags'), icon: 'TagsOutlined', count: props.definition.tags.length },
  ])
  const displayTitle = computed(() => props.title ?? $t('IotStandardModel.thingModel.title'))
  const activeKindLabel = computed(() => kindOptions.value.find((item) => item.key === activeKind.value)?.label || $t('IotStandardModel.common.content'))
  function commonMeta(row: IotDeviceLibraryThingModelProperty | IotDeviceLibraryThingModelEvent | IotDeviceLibraryThingModelFunction | IotDeviceLibraryThingModelTag) {
    return [
      { label: $t('IotStandardModel.thingModel.meta.dataType'), value: thingModelDataTypeMeta(row.dataType).label },
    ]
  }
  function configItems(items: IotDeviceLibraryThingModelConfigItem[] = []) {
    return items.filter((item) => item.identifier || item.name)
  }
  const activeRows = computed(() => {
    if (activeKind.value === 'properties') {
      return props.definition.properties.map((row: IotDeviceLibraryThingModelProperty) => ({
        id: row.id,
        name: row.name,
        identifier: row.identifier,
        description: row.description,
        badges: [thingModelAccessMeta(row.accessMode).label, ...(row.tags || []).slice(0, 3)],
        meta: [
          ...commonMeta(row),
          { label: $t('IotStandardModel.thingModel.meta.accessMode'), value: thingModelAccessMeta(row.accessMode).label },
          { label: $t('IotStandardModel.thingModel.meta.source'), value: row.source || $t('IotStandardModel.common.deviceReport') },
          { label: $t('IotStandardModel.thingModel.meta.reportStrategy'), value: row.expandedConfig.reportStrategy || '-' },
        ],
        extraItems: configItems(row.expandedConfig.items),
      }))
    }

    if (activeKind.value === 'events') {
      return props.definition.events.map((row: IotDeviceLibraryThingModelEvent) => ({
        id: row.id,
        name: row.name,
        identifier: row.identifier,
        description: row.description,
        badges: [eventLevelMeta(row.level).label],
        meta: [
          ...commonMeta(row),
          { label: $t('IotStandardModel.thingModel.meta.eventLevel'), value: eventLevelMeta(row.level).label },
          { label: $t('IotStandardModel.thingModel.meta.outputs'), value: $t('IotStandardModel.thingModel.count.item', { count: row.outputs.length }) },
        ],
        extraItems: configItems(row.outputs),
      }))
    }

    if (activeKind.value === 'functions') {
      return props.definition.functions.map((row: IotDeviceLibraryThingModelFunction) => ({
        id: row.id,
        name: row.name,
        identifier: row.identifier,
        description: row.description,
        badges: [callModeMeta(row.callMode).label],
        meta: [
          ...commonMeta(row),
          { label: $t('IotStandardModel.thingModel.meta.callMode'), value: callModeMeta(row.callMode).label },
          { label: $t('IotStandardModel.thingModel.meta.inputs'), value: $t('IotStandardModel.thingModel.count.item', { count: row.inputs.length }) },
          { label: $t('IotStandardModel.thingModel.meta.outputs'), value: $t('IotStandardModel.thingModel.count.item', { count: row.outputs.length }) },
        ],
        extraItems: configItems([...row.inputs, ...row.outputs]),
      }))
    }

    return props.definition.tags.map((row: IotDeviceLibraryThingModelTag) => ({
      id: row.id,
      name: row.name,
      identifier: row.identifier,
      description: row.description,
      badges: [],
      meta: commonMeta(row),
      extraItems: [],
    }))
  })
  return { $t, activeKind, kindOptions, displayTitle, activeKindLabel, activeRows }
}
