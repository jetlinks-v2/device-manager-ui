<template>
  <a-modal
      open
      :maskClosable="false"
      :title="$t('DetailModal.PropertiesModal.254343-0')"
      :getContainer="getPopupContainer"
      @cancel="cancel"
      @ok="ok"
  >
    <a-descriptions
        :column="1"
        :labelStyle="{
          width: '72px',
          textAlign: 'right',
          justifyContent: 'end'
        }"
    >
      <a-descriptions-item :label="$t('DetailModal.PropertiesModal.254343-1')">{{ data.id }}</a-descriptions-item>
      <a-descriptions-item :label="$t('DetailModal.PropertiesModal.254343-2')">{{ data.name }}</a-descriptions-item>
      <a-descriptions-item :label="$t('DetailModal.PropertiesModal.254343-3')">{{ TypeStringMap[data.valueType.type] }}</a-descriptions-item>
      <a-descriptions-item v-if="['int', 'long', 'float', 'double'].includes(data.valueType.type)" :label="$t('DetailModal.PropertiesModal.254343-4')">{{ unitLabel }}</a-descriptions-item>
      <a-descriptions-item v-if="['float', 'double'].includes(data.valueType.type)" :label="$t('DetailModal.PropertiesModal.254343-5')">{{ data.valueType?.scale || 0 }}</a-descriptions-item>
      <a-descriptions-item v-if="['string', 'password'].includes(data.valueType.type)" :label="$t('DetailModal.PropertiesModal.254343-6')">{{ data.valueType?.maxLength }}</a-descriptions-item>
      <a-descriptions-item v-if="data.valueType.type === 'file'" :label="$t('DetailModal.PropertiesModal.254343-7')">{{ data.valueType?.bodyType }}</a-descriptions-item>
      <a-descriptions-item v-if="data.valueType.type === 'date'" :label="$t('DetailModal.PropertiesModal.254343-8')">{{ data.valueType?.format }}</a-descriptions-item>
      <a-descriptions-item
          v-if="
          ['boolean', 'array'].includes(data.valueType.type)"
      >
        <JsonView :value="dataTypeTable.dataSource"/>
      </a-descriptions-item>
      <a-descriptions-item
        v-if="
          ['enum', 'object'].includes(data.valueType.type)"
        :scroll="{
            y: 130
        }"
      >
        <a-table
          :columns="data.valueType.type === 'object' ? objectColumns : enumColumns"
          :dataSource="data.valueType.type === 'object' ? data.valueType.properties : data.valueType.elements"
          :pagination="false"
          size="small"
        >
          <template #bodyCell="{column, record, index}">
            <j-ellipsis v-if="column.dataIndex === 'id'">
              {{ record.id }}
            </j-ellipsis>
            <j-ellipsis v-if="column.dataIndex === 'name'">
              {{ record.name }}
            </j-ellipsis>
            <j-ellipsis v-if="column.dataIndex === 'value'">
              {{ record.value }}
            </j-ellipsis>
            <j-ellipsis v-if="column.dataIndex === 'text'">
              {{ record.text }}
            </j-ellipsis>
            <j-ellipsis v-if="column.dataIndex === 'valueType'">
              {{ findTypeItem(record.valueType?.type)?.label }}
            </j-ellipsis>
          </template>
        </a-table>
      </a-descriptions-item>
      <a-descriptions-item :label="$t('DetailModal.PropertiesModal.254343-9')">
        {{ sourceMap[data.expands.source] }}
        <a v-if="data.expands.source === 'rule'" type="link" style="padding: 0 12px" @click="showRuleDetail">{{ $t('DetailModal.PropertiesModal.254343-10') }}</a>
      </a-descriptions-item>
      <a-descriptions-item :label="$t('DetailModal.PropertiesModal.254343-11')">{{ readTypeText }}</a-descriptions-item>
      <a-descriptions-item v-if="showSetting && data.expands?.storageType" :label="$t('DetailModal.PropertiesModal.254343-12')">{{ settingData[data.expands?.storageType] }}</a-descriptions-item>
      <a-descriptions-item v-if="showMetrics" :label="$t('DetailModal.PropertiesModal.254343-13')"></a-descriptions-item>
      <a-descriptions-item v-if="showMetrics">
        <a-table
            :columns="metrics.columns"
            :dataSource="metrics.dataSource"
            :pagination="false"
            size="small"
        >
          <template #bodyCell="{column, record, index}">
            <span v-if="column.dataIndex === 'serial' ">
              {{ index + 1 }}
            </span>
            <span v-if="column.dataIndex === 'value'">
              <j-ellipsis>{{ record.range === true ? record.value?.join('-') : record.value }}</j-ellipsis>
            </span>
          </template>
        </a-table>
      </a-descriptions-item>
    </a-descriptions>
    <template #footer>
      <a-button type="primary" @click="ok">{{ $t('DetailModal.PropertiesModal.254343-14') }}</a-button>
    </template>
  </a-modal>
  <RuleDetailModal
    v-if="ruleRecord.visible"
    :value="ruleRecord.value"
    :getPopupContainer="getPopupContainer"
    @cancel="onCloseRule"
  />
</template>

<script setup lang="ts">
import JsonView from './JsonView.vue'
import { enumColumns, objectColumns } from './utils'
import RuleDetailModal from '../components/VirtualRule/DetailModal.vue'
import { usePropertyDefinition } from './usePropertyDefinition'
import type { MetadataItem } from '@jetlinks-web-core/components/Metadata/types'
import type { PropType } from 'vue'
defineOptions({ name: 'PropertiesModal' })
const props = defineProps({
  data: { type: Object as PropType<MetadataItem>, default: () => ({}) },
  getPopupContainer: { type: Function as PropType<() => HTMLElement>, default: undefined },
  unitOptions: { type: Array as PropType<Array<{ label: string; value: string | number }>>, default: () => [] },
  type: { type: String, default: undefined },
})
const emit = defineEmits<{ cancel: [] }>()
const { $t, TypeStringMap, sourceMap, readTypeText, ruleRecord, unitLabel, dataTypeTable, metrics,
  showMetrics, showSetting, settingData, findTypeItem, cancel, ok, showRuleDetail, onCloseRule } = usePropertyDefinition(props, emit)
</script>

<style scoped>

</style>
