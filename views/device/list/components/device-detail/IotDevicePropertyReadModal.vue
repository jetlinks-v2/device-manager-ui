<template>
  <a-modal
    :open="open"
    :confirm-loading="loading"
    :mask-closable="false"
    destroy-on-close
    :ok-text="$t('IotDeviceDetail.propertyRead.okText')"
    :cancel-text="$t('IotDeviceDetail.propertyRead.cancelText')"
    @update:open="emit('update:open', $event)"
    @ok="emit('confirm')"
  >
    <template #title>
      <a-space>
        <div class="property-read-title-icon">
          <AIcon type="ReloadOutlined"/>
        </div>
        <div class="property-read-title-text">{{title}}</div>
      </a-space>
    </template>
    <section v-if="property" class="property-read-modal">
      <div class="property-read-modal__value">
        <span>{{ $t('IotDeviceDetail.runtime.currentValue') }}</span>
        <JsonViewer
          v-if="structuredValue"
          class="property-read-modal__json"
          :expand-depth="5"
          :value="structuredValue"
        />
        <template v-else>
          <strong>{{ propertyDisplayValue(property) }}</strong>
          <em v-if="resolvedUnit(property)">{{ resolvedUnit(property) }}</em>
        </template>
        <small>{{ $t('IotDeviceDetail.propertyRead.reportedAt', { time: property.updatedAt || $t('IotDeviceDetail.common.time.justNow') }) }}</small>
      </div>
      <dl class="property-modal-meta">
        <div><dt>{{ $t('IotDeviceDetail.runtime.dataType') }}</dt><dd>{{ property?.valueType?.type }}</dd></div>
        <div><dt>{{ $t('IotDeviceDetail.runtime.accessMode') }}</dt><dd>{{ accessModeText(property) }}</dd></div>
        <div><dt>{{ $t('IotDeviceDetail.detail.lastReport') }}</dt><dd>{{ property.updatedAt || '--' }}</dd></div>
      </dl>
    </section>
  </a-modal>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { JsonViewer } from 'vue3-json-viewer'
import type { RealtimePropertyRow } from './iotDeviceDetail.types'
import {
  getPropertyDisplayUnit,
  getPropertyDisplayValue,
  isStructuredPropertyType,
  parseStructuredPropertyValue,
} from './iotDevicePropertyDisplay'

const props = defineProps<{
  open: boolean
  property: RealtimePropertyRow | null
  tone: string
  loading: boolean
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  confirm: []
}>()

const { t: $t } = useI18n()
const title = computed(() => props.property ? $t('IotDeviceDetail.propertyRead.titleWithName', { name: props.property.name }) : $t('IotDeviceDetail.runtime.read'))
const propertyDisplayValue = getPropertyDisplayValue
const propertyDisplayUnit = getPropertyDisplayUnit
function resolvedUnit(item: RealtimePropertyRow) {
  const unit = propertyDisplayUnit(item)
  if (!unit) return ''
  return propertyDisplayValue(item).endsWith(unit) ? '' : unit
}
const structuredValue = computed(() => {
  const property = props.property
  if (!property || !isStructuredPropertyType(property.valueType, property.dataType)) return undefined
  return parseStructuredPropertyValue(property.value)
})

function rangeText(item: RealtimePropertyRow) {
  const min = item.valueType?.min ?? item.valueType?.minimum
  const max = item.valueType?.max ?? item.valueType?.maximum
  if (min !== undefined || max !== undefined) return `${min ?? 0} ~ ${max ?? 100}${item.unit ? ` (${item.unit})` : ''}`
  return item.unit ? `0 ~ 100 (${item.unit})` : '--'
}

function accessModeText(item: RealtimePropertyRow) {
  if (item.accessMode === 'readwrite') return $t('IotDeviceDetail.runtime.filter.readwrite')
  if (item.accessMode === 'write') return $t('IotDeviceDetail.runtime.filter.write')
  if (item.accessMode === 'none') return $t('IotDeviceDetail.common.unconfigured')
  return $t('IotDeviceDetail.runtime.filter.read')
}
</script>

<style scoped src="./IotDeviceDataTableTab.css"></style>
