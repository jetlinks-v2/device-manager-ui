<template>
  <div class="top-bottom">
    <a-table :columns="model.columns" :data-source="model.rows" :pagination="false" bordered size="small" :scroll="{ y: model.scrollHeight }">
      <template #emptyText><CloudEmpty :search-name="model.searchName"><AddButton /></CloudEmpty></template>
      <template #bodyCell="{column,record,index}">
        <a-select v-if="column.key==='id'" show-search :options="model.options" :value="record.id" :get-popup-container="getPopupContainer" size="small" style="width:100%" :virtual="true" :dropdown-style="{zIndex:1072}" @change="change(index,'id',$event)" />
        <a-input v-else-if="column.key==='current' || column.key==='last'" :value="record[column.key] == null ? undefined : String(record[column.key])" size="small" @update:value="change(index,column.key,$event)" />
        <AIcon v-else-if="column.key==='action'" type="DeleteOutlined" @click="emit('remove',index)" />
      </template>
    </a-table>
    <DefineAdd><a-button type="dashed" block style="margin-top:5px" @click="emit('add')"><template #icon><AIcon type="PlusOutlined" /></template>{{ $t('Debug.index.853800-4') }}</a-button></DefineAdd>
    <AddButton />
  </div>
</template>
<script setup lang="ts">
import { createReusableTemplate } from '@vueuse/core'
import type { ColumnType } from 'ant-design-vue/es/table'
import type { DebugInputChange, DebugInputRow } from './useRuleDebug'
defineProps<{ model: { rows: DebugInputRow[]; columns: ColumnType[]; options: Array<{label?:string;value?:string}>; searchName: string; scrollHeight: number }; getPopupContainer: (node: HTMLElement) => HTMLElement }>()
const emit = defineEmits<{ add: []; remove: [index: number]; change: [change: DebugInputChange] }>()
const [DefineAdd, AddButton] = createReusableTemplate()
const change = (index: number, field: keyof DebugInputRow, value: unknown) => {
  if (value === undefined || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') emit('change', { index, field, value })
}
</script>
