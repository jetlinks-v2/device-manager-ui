<template>
  <a-descriptions v-for="group in groups" :key="group.name" class="compact-descriptions" :label-style="{ width: '120px' }" bordered size="small">
    <template #title><h4 class="config-group-title">{{ group.name }}</h4></template>
    <a-descriptions-item v-for="property in group.properties" :key="property.property">
      <template #label>
        <j-ellipsis style="margin-right: 5px">{{ property.name }}
          <a-tooltip v-if="property.description" :title="property.description"><AIcon type="QuestionCircleOutlined" /></a-tooltip>
        </j-ellipsis>
      </template>
      <j-ellipsis>{{ configurationDisplayValue(property, values[property.property]) }}</j-ellipsis>
      <a-tooltip v-if="property.type.type !== 'boolean' && property.type.type !== 'password' && isConfigurationChanged(property.property, values, cached)" :title="$t('Config.index.926765-8', [values[property.property]])"><AIcon type="QuestionCircleOutlined" /></a-tooltip>
    </a-descriptions-item>
  </a-descriptions>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { configurationDisplayValue, isConfigurationChanged, type DeviceConfigurationGroup } from './deviceConfiguration'
withDefaults(defineProps<{ groups: DeviceConfigurationGroup[]; values?: Record<string, unknown>; cached?: Record<string, unknown> }>(), { values: () => ({}), cached: () => ({}) })
const { t: $t } = useI18n()
</script>
<style scoped lang="less">
.compact-descriptions {
  :deep(.ant-descriptions-item-label) { font-size: 14px; padding: 8px 12px; }
  :deep(.ant-descriptions-item-content) { font-size: 15px; padding: 8px 12px; }
}
.config-group-title { margin: 0 0 8px; font-size: 15px; font-weight: 600; color: #262626; }
</style>
