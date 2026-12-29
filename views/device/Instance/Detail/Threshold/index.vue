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
          :status="slotProps.configured ? 1 : 0"
          :statusText="slotProps.configured ? $t('Threshold.index.000001-0') : $t('Threshold.index.000001-17')"
          :statusNames="{ 1: 'processing', 0: 'error' }"
        >
          <template #content>
            <ThresholdSummaryContent :record="slotProps" :mode-text="modeText">
            <a-row style="margin-top: 12px">
              <a-col :span="12">
                <div class="card-item-content-text">{{ $t('Threshold.index.000001-14') }}</div>
                <j-ellipsis>{{ sourceText(slotProps.source) }}</j-ellipsis>
              </a-col>
            </a-row>
            </ThresholdSummaryContent>
          </template>
          <template #actions="item">
            <j-permission-button :popConfirm="item.popConfirm" @click="item.onClick">
              <AIcon :type="item.icon" />
              <span>{{ item.text }}</span>
            </j-permission-button>
          </template>
        </CardBox>
      </template>
      <template #configured="slotProps">
        <j-badge-status
          :status="slotProps.configured ? 1 : 0"
          :statusNames="{ 1: 'processing', 0: 'error' }"
          :text="slotProps.configured ? $t('Threshold.index.000001-0') : $t('Threshold.index.000001-17')"
        />
      </template>
      <template #source="slotProps">
        {{ sourceText(slotProps.source) }}
      </template>
      <template #action="slotProps">
        <a-space>
          <template v-for="item in getActions(slotProps)" :key="item.key">
            <j-permission-button
              type="link"
              style="padding: 0; margin: 0"
              :danger="item.key === 'delete'"
              :popConfirm="item.popConfirm"
              @click="item.onClick"
            >
              <template #icon>
                <AIcon :type="item.icon" />
              </template>
            </j-permission-button>
          </template>
        </a-space>
      </template>
    </JProTable>

    <ThresholdEditorDialog :state="threshold" />
  </div>
</template>

<script setup lang="ts">
import { createReusableTemplate } from '@vueuse/core'
import ThresholdSummaryContent from '../../../shared/standard-model/ThresholdSummaryContent.vue'
import ThresholdEditorDialog from '../../../shared/standard-model/ThresholdEditorDialog.vue'
import { useDeviceThresholdEditor } from './useDeviceThresholdEditor'
const [DefineEmptyCreate, EmptyCreateButton] = createReusableTemplate()
const threshold = useDeviceThresholdEditor()
const { $t, tableRef, columns, queryThresholdList, modeText, thresholdText, sourceText, openCreate, getActions } = threshold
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
