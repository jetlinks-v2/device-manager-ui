<template>

            <j-ellipsis style="width: calc(100% - 16px); margin-bottom: 14px">
              <span style="font-weight: 600; font-size: 16px">
                {{ record.propertyName || record.propertyId }}
              </span>
            </j-ellipsis>
            <a-row>
              <a-col :span="12">
                <div class="card-item-content-text">{{ $t('Threshold.index.000001-1') }}</div>
                <j-ellipsis>{{ record.propertyId }}</j-ellipsis>
              </a-col>
              <a-col :span="12">
                <div class="card-item-content-text">{{ $t('Threshold.index.000001-8') }}</div>
                <j-ellipsis>{{ record.dataType || '-' }}</j-ellipsis>
              </a-col>
            </a-row>
            <a-row style="margin-top: 12px">
              <a-col :span="12">
                <div class="card-item-content-text">{{ $t('Properties.OtherSetting.237457-9') }}</div>
                <j-ellipsis>{{ thresholdRangeText(record) }}</j-ellipsis>
              </a-col>
              <a-col :span="12">
                <div class="card-item-content-text">{{ $t('Properties.OtherSetting.237457-13') }}</div>
                <j-ellipsis>{{ modeText(record.mode) }}</j-ellipsis>
              </a-col>
            </a-row>
    <slot />
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { thresholdRangeText, type ThresholdRow } from './thresholdDefinition'
defineProps<{ record: ThresholdRow; modeText: (mode: string) => string }>()
const { t: $t } = useI18n()
</script>
