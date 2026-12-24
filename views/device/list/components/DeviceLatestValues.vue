<script setup lang="ts">
import { createReusableTemplate } from '@vueuse/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ObjectMemberValue from '@jetlinks-web-core/components/ObjectOverview/ObjectMemberValue.vue'
import type { LatestPageValue } from '@device-manager-ui/api/deviceLatestData'
import { latestValueTime, latestValueTimeText } from './latestValueTime'
import { durationSummaryText } from '@jetlinks-web-core/components/ConditionFilter/duration'

const props = defineProps<{ values: LatestPageValue[]; now: Date }>()
const { t, locale } = useI18n()
const readings = computed(() => props.values.map(reading => ({ reading, time: latestValueTime(reading, props.now.getTime()), duration: durationSummaryText(reading.durationMillis, t) })))
const [DefineReading, Reading] = createReusableTemplate<{ item: typeof readings.value[number] }>()
const timeText = (time: number, full = false) => latestValueTimeText(time, locale.value, props.now.getTime(), full)
</script>

<template>
  <DefineReading v-slot="{ item: { reading, time, duration } }">
    <div class="device-latest-values__item">
      <div class="device-latest-values__reading">
        <span class="device-latest-values__name" :title="reading.origin">{{ reading.name }}</span>
        <a-tag v-if="reading.state === 'invalid'" color="warning">{{ t('LatestValue.invalid') }}</a-tag>
        <span v-else-if="reading.value == null">{{ t('LatestValue.nullValue') }}</span>
        <ObjectMemberValue v-else :value="reading.value" :metadata="{ id: reading.source.metadataId, name: reading.name, valueType: reading.valueType }" compact />
      </div>
      <a-popover :trigger="['hover', 'focus', 'click']">
        <template #content>
          <p v-if="duration" class="device-latest-values__elapsed">{{ t('LatestValue.time.elapsed', { duration }) }}</p>
          <dl class="device-latest-values__facts">
            <template v-if="reading.valueSince != null"><dt>{{ t('LatestValue.time.startedAt') }}</dt><dd>{{ timeText(reading.valueSince, true) }}</dd></template>
            <template v-if="time.showTimestamp">
              <dt>{{ t(time.evaluated ? 'LatestValue.time.evaluation' : 'LatestValue.time.recordedAt') }}</dt>
              <dd>{{ time.timestamp === undefined ? t('LatestValue.time.unknown') : timeText(time.timestamp, true) }}</dd>
            </template>
            <template v-if="time.window"><dt>{{ t('LatestValue.time.window') }}</dt><dd>{{ timeText(time.window[0], true) }} — {{ timeText(time.window[1], true) }}</dd></template>
            <template v-if="time.inputs"><dt>{{ t('LatestValue.time.inputs') }}</dt><dd>{{ timeText(time.inputs[0], true) }} — {{ timeText(time.inputs[1], true) }}</dd></template>
            <template v-if="time.validUntil !== undefined"><dt>{{ t('LatestValue.time.validUntil') }}</dt><dd>{{ timeText(time.validUntil, true) }}</dd></template>
          </dl>
          <p v-if="time.evaluated" class="device-latest-values__hint">{{ t('LatestValue.time.hint') }}</p>
          <p v-if="reading.source.kind === 'metric' && !time.window" class="device-latest-values__hint">{{ t('LatestValue.help.metricPeriod') }}</p>
        </template>
        <button class="device-latest-values__time" type="button" :aria-label="t('LatestValue.time.details', { field: reading.name })">
          <span v-if="duration">{{ t('LatestValue.time.elapsed', { duration }) }}</span>
          <time v-else-if="time.timestamp !== undefined" :datetime="new Date(time.timestamp).toISOString()">{{ t(time.evaluated ? 'LatestValue.time.asOf' : 'LatestValue.time.recorded', { time: timeText(time.timestamp) }) }}</time>
          <span v-else>{{ t('LatestValue.time.unknown') }}</span>
          <span v-if="time.expired" class="device-latest-values__expired">{{ t('LatestValue.time.expired') }}</span>
          <span v-if="time.estimated">{{ t('LatestValue.time.estimated') }}</span>
        </button>
      </a-popover>
    </div>
  </DefineReading>
  <div class="device-latest-values">
    <span v-if="!values.length" class="device-latest-values__empty">{{ t('LatestValue.noReading') }}</span>
    <Reading v-for="item in readings.slice(0, 2)" :key="`${item.reading.column}/${item.reading.entryId}/${item.reading.namespace}/${item.reading.targetId}`" :item="item" />
    <a-popover v-if="values.length > 2" trigger="click">
      <template #content><div class="device-latest-values__all"><Reading v-for="item in readings" :key="`${item.reading.column}/${item.reading.entryId}/${item.reading.namespace}/${item.reading.targetId}`" :item="item" /></div></template>
      <a-button type="link" size="small">{{ t('LatestValue.showAll', { count: values.length }) }}</a-button>
    </a-popover>
  </div>
</template>

<style scoped>
.device-latest-values, .device-latest-values__facts, .device-latest-values__all { font-variant-numeric:tabular-nums; }
.device-latest-values { display:grid; grid-template-columns:minmax(0, 1fr); gap:4px; min-width:0; }
.device-latest-values .device-latest-values__time { flex-wrap:nowrap; line-height:1.5; }
.device-latest-values .device-latest-values__time > * { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.device-latest-values .device-latest-values__time > :not(:first-child) { flex-shrink:0; }
.device-latest-values__item { display:grid; gap:2px; min-width:0; }
.device-latest-values__reading { display:flex; align-items:baseline; gap:8px; min-width:0; }
.device-latest-values__name { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--color-jet-text-secondary); font-size:12px; }
.device-latest-values__empty { color:var(--color-jet-text-secondary); font-size:12px; }
.device-latest-values__time { display:flex; flex-wrap:wrap; justify-self:start; gap:4px 8px; max-width:100%; padding:0; border:0; background:none; color:var(--ant-color-text-secondary, #666); font:inherit; font-size:12px; text-align:left; cursor:pointer; }
.device-latest-values__time:hover { color:var(--ant-color-link); }
.device-latest-values__time:focus-visible { outline:2px solid var(--ant-color-primary); outline-offset:2px; border-radius:2px; }
.device-latest-values__expired { color:var(--ant-color-warning-text, #ad6800); }
.device-latest-values__elapsed { margin:0 0 8px; }
.device-latest-values__facts { display:grid; gap:4px; margin:0; max-width:min(420px, 80vw); font-size:12px; }
.device-latest-values__facts dt { color:var(--ant-color-text-secondary, #666); }
.device-latest-values__facts dd { margin:0 0 4px; overflow-wrap:anywhere; }
.device-latest-values__hint { max-width:min(420px, 80vw); margin:8px 0 0; color:var(--ant-color-text-secondary, #666); font-size:12px; }
.device-latest-values__all { display:grid; gap:8px; min-width:240px; max-width:min(420px,80vw); max-height:240px; overflow:auto; overscroll-behavior:contain; }
</style>
