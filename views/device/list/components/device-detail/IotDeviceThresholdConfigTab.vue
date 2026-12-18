<template>
  <section class="threshold-tab" :aria-label="$t('IotDeviceDetail.threshold.aria')">
    <header class="threshold-head">
      <div>
        <AIcon type="WarningOutlined" aria-hidden="true" />
        <h3>{{ $t('IotDeviceDetail.threshold.title') }}</h3>
        <span>{{ $t('IotDeviceDetail.common.itemCount', { count: rows.length }) }}</span>
      </div>
    </header>

    <div v-if="hintText" class="threshold-hint">
      {{ hintText }}
    </div>

    <div v-if="rows.length" class="threshold-cards">
      <article v-for="row in rows" :key="row.propertyId" class="threshold-card" :data-source="row.source">
        <header class="threshold-card__head">
          <div>
            <strong>{{ row.propertyName }}</strong>
            <span>{{ row.propertyId }}</span>
          </div>
          <div class="threshold-card__badges">
            <span class="threshold-pill" :data-state="row.configured ? 'configured' : 'empty'">
              {{ row.configured ? $t('IotDeviceDetail.common.configured') : $t('IotDeviceDetail.common.unconfigured') }}
            </span>
            <span class="threshold-pill">{{ sourceLabel(row.source) }}</span>
          </div>
        </header>

        <dl class="threshold-card__meta">
          <div>
            <dt>{{ $t('IotDeviceDetail.threshold.dataType') }}</dt>
            <dd>{{ row.dataType || '-' }}</dd>
          </div>
          <div>
            <dt>{{ $t('IotDeviceDetail.threshold.range') }}</dt>
            <dd>{{ thresholdText(row) }}</dd>
          </div>
          <div>
            <dt>{{ $t('IotDeviceDetail.threshold.mode') }}</dt>
            <dd>{{ modeText(row.mode) }}</dd>
          </div>
          <div>
            <dt>{{ $t('IotDeviceDetail.threshold.descriptionLabel') }}</dt>
            <dd>{{ row.description || $t('IotDeviceDetail.threshold.noDescription') }}</dd>
          </div>
        </dl>

      </article>
    </div>

    <CloudEmpty v-else class="threshold-empty">
      <template #description>
        <strong>{{ $t('IotDeviceDetail.threshold.emptyTitle') }}</strong>
        <span>{{ $t('IotDeviceDetail.threshold.emptyDescription') }}</span>
      </template>
    </CloudEmpty>

  </section>
</template>

<script setup lang="ts">

import { useIotDeviceThresholdConfigTab, IotDeviceThresholdConfigTabProps } from './useIotDeviceThresholdConfigTab'
const props = defineProps(IotDeviceThresholdConfigTabProps)

const { $t, rows, hintText, sourceLabel, modeText, thresholdText } = useIotDeviceThresholdConfigTab(props)
</script>

<style scoped src="./IotDeviceThresholdConfigTab.css"></style>
