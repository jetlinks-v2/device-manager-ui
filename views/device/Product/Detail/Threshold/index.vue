<template>

  <DefineEmptyCreate>
    <j-permission-button type="primary" @click="openCreate">
      <template #icon>
        <AIcon type="PlusOutlined" />
      </template>
      {{ $t('Threshold.index.000001-9') }}
    </j-permission-button>
  </DefineEmptyCreate>
  <div v-bind="$attrs" class="threshold-page">
    <JProTable
      ref="tableRef"
      :columns="columns"
      :request="queryThresholdList"
      modeValue="CARD"
      :defaultParams="{
        sorts: [{ name: 'id', order: 'desc' }],
      }"
    >
      <template #emptyText>
        <CloudEmpty :search-name="$t('Detail.index.478940-21')">
          <EmptyCreateButton />
        </CloudEmpty>
      </template>
      <template #headerLeftRender>
        <EmptyCreateButton />
      </template>
      <template #card="slotProps">
        <CardBox
          :value="slotProps"
          :actions="getActions(slotProps)"
          v-bind="slotProps"
          status="1"
          :statusText="$t('Threshold.index.000001-0')"
          :statusNames="{ 1: 'processing' }"
        >
          <template #content><ThresholdSummaryContent :record="slotProps" :mode-text="modeText" /></template>
          <template #actions="item">
            <j-permission-button
              :popConfirm="item.popConfirm"
              @click="item.onClick"
            >
              <AIcon :type="item.icon" />
              <span>{{ item.text }}</span>
            </j-permission-button>
          </template>
        </CardBox>
      </template>
    </JProTable>

    <ThresholdEditorDialog :state="threshold" />
  </div>
</template>

<script setup lang="ts">
import { createReusableTemplate } from '@vueuse/core'
import ThresholdSummaryContent from '../../../shared/standard-model/ThresholdSummaryContent.vue'
import ThresholdEditorDialog from '../../../shared/standard-model/ThresholdEditorDialog.vue'
import { useProductThresholdEditor } from './useProductThresholdEditor'
const [DefineEmptyCreate, EmptyCreateButton] = createReusableTemplate()
const threshold = useProductThresholdEditor()
const { $t, tableRef, columns, modeOptions, queryThresholdList, modeText, thresholdText, formRef, editor,
  createPropertyOptions, isNumberEditor, isFileEditor, openCreate, validateLimit, saveThreshold, filterOption, getActions } = threshold
</script>

<style scoped lang="less">
.threshold-page {
  :deep(.ant-pro-table-card-list) {
    display: grid !important;
    grid-template-columns: repeat(3, minmax(320px, 1fr));
    gap: 16px;
  }

  :deep(.ant-pro-table-card-list > *) {
    margin: 0 !important;
    width: 100% !important;
    max-width: 100% !important;
  }

  @media (max-width: 1680px) {
    :deep(.ant-pro-table-card-list) {
      grid-template-columns: repeat(2, minmax(320px, 1fr));
    }
  }

  @media (max-width: 1200px) {
    :deep(.ant-pro-table-card-list) {
      grid-template-columns: 1fr;
    }
  }
}
</style>
