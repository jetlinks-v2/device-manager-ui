<template>
  <section class="device-data-tab">
    <IotDevicePropertyReadModal
      v-model:open="readOpen"
      :property="selectedLiveProperty"
      :tone="selectedTone"
      :loading="reading"
      @confirm="readSelectedProperty"
    />
    <IotDevicePropertyWriteModal
      v-model:open="writeOpen"
      :property="selectedLiveProperty"
      :loading="writing"
      @confirm="writeSelectedProperty"
    />
    <IotDevicePropertyDetailModal
      v-model:open="detailOpen"
      :device-id="deviceId"
      :property="selectedLiveProperty"
      :tone="selectedTone"
    />
    <header class="data-toolbar">
      <div class="data-toolbar__left">
        <a-segmented v-model:value="activePane" :options="paneOptions">
          <template #label="{ payload, value }">
            <span :class="{'data-segment': true, 'is-active': activePane === value }">
              <AIcon :type="payload.icon" />
              {{ payload.title }}
            </span>
          </template>
        </a-segmented>
        <a-select v-if="activePane === 'property'" v-model:value="propertyTimeRange" class="data-select" :options="propertyTimeRangeOptions">
          <template #suffixIcon><AIcon type="CalendarOutlined" /></template>
        </a-select>
        <a-select v-else v-model:value="eventTimeRange" class="data-select" :options="eventTimeRangeOptions">
          <template #suffixIcon><AIcon type="CalendarOutlined" /></template>
        </a-select>
        <template v-if="activePane === 'property'">
          <div v-if="showPropertyGroupSwitch" class="data-property-groups">
            <div
              ref="propertyGroupsRef"
              class="data-property-groups__list"
              :class="{ 'is-expanded': propertyGroupsExpanded }"
            >
              <ChipGroup
                v-model="propertyGroup"
                :label="$t('IotDeviceDetail.dataTable.propertyGroup')"
                :options="propertyGroupOptions"
                style-variant="inline"
              />
            </div>
            <a-button
              v-if="propertyGroupsOverflow"
              type="default"
              size="small"
              class="data-property-groups__action shell-compact-action"
              @click="propertyGroupsExpanded = !propertyGroupsExpanded"
            >
              {{ propertyGroupsExpanded ? $t('IotDeviceDetail.detail.collapseTags') : $t('IotDeviceDetail.detail.expandTags') }}
            </a-button>
          </div>
          <a-select
            v-model:value="propertyFilter"
            class="data-select"
            :options="propertyFilterOptions"
          />
        </template>
      </div>
    </header>

    <div v-if="activePane === 'property'" class="property-pane">
      <j-pro-table
        v-if="filteredPropertyCards.length"
        class="property-data-table"
        :columns="[]"
        :request="requestPropertyCards"
        :params="propertyTableParams"
        :pagination="propertyPaginationOptions"
        :body-style="{ padding: 0, background: 'transparent' }"
        mode="CARD"
        :grid-columns="[1, 2, 3, 4]"
      >
        <template #card="item">
          <article
            class="data-property-card"
            :data-tone="cardTone(liveProperty(item), propertyCardIndex(liveProperty(item)))"
          >
            <header>
              <div class="property-title">
                <span />
                <strong>{{ liveProperty(item).name }}</strong>
              </div>
              <div class="property-actions">
                <a-tooltip v-if="canReadProperty(liveProperty(item))" :title="$t('IotDeviceDetail.dataTable.readProperty')">
                  <a-button type="default" size="small" class="shell-compact-action" :aria-label="$t('IotDeviceDetail.dataTable.readProperty')" @click="openRead(liveProperty(item))">
                    <template #icon><AIcon type="ReloadOutlined" /></template>
                  </a-button>
                </a-tooltip>
                <j-permission-button
                  v-if="canWriteProperty(liveProperty(item))"
                  type="default"
                  size="small"
                  class="shell-compact-action"
                  :has-permission="props.canWrite"
                  :tooltip="{ title: $t('IotDeviceDetail.dataTable.writeProperty') }"
                  :aria-label="$t('IotDeviceDetail.dataTable.writeProperty')"
                  @click="openWrite(liveProperty(item))"
                >
                  <template #icon><AIcon type="EditOutlined" /></template>
                </j-permission-button>
                <a-tooltip :title="$t('IotDeviceDetail.dataTable.detail')">
                  <a-button type="default" size="small" class="shell-compact-action" :aria-label="$t('IotDeviceDetail.dataTable.detail')" @click="openDetail(liveProperty(item))">
                    <template #icon><AIcon type="LineChartOutlined" /></template>
                  </a-button>
                </a-tooltip>
              </div>
            </header>
            <div class="property-value" :aria-busy="snapshotState(liveProperty(item)) === 'loading'">
              <SkeletonText v-if="snapshotState(liveProperty(item)) === 'loading'" :width="72" :height="24" />
              <template v-else-if="snapshotState(liveProperty(item)) === 'ready'">
                <IotDevicePropertyValuePreview
                  :value="propertyPreviewValue(liveProperty(item))"
                  :value-type="liveProperty(item).valueType"
                  :data-type="liveProperty(item).dataType"
                  :name="liveProperty(item).name"
                />
                <span v-if="propertyCardUnit(liveProperty(item))">{{ propertyCardUnit(liveProperty(item)) }}</span>
              </template>
              <strong v-else>—</strong>
            </div>
            <IotDevicePropertySparkline
              :property="liveProperty(item)"
              :rows="getSparklineRows(liveProperty(item))"
              :tone="cardTone(liveProperty(item), propertyCardIndex(liveProperty(item)))"
              :time-range="propertyTimeRange"
            />
            <footer>
              <SkeletonText v-if="snapshotState(liveProperty(item)) === 'loading'" :width="108" />
              <span v-else-if="snapshotState(liveProperty(item)) === 'error'">{{ $t('comm.api.requestFailed') }} <a-button type="link" size="small" @click="emit('property-snapshot-retry', liveProperty(item).identifier)">{{ $t('LatestValue.help.retry') }}</a-button></span>
              <span v-else>{{ propertyReportTime(liveProperty(item)) }}</span>
            </footer>
          </article>
        </template>
      </j-pro-table>
      <CloudEmpty v-else :description="$t('IotDeviceDetail.dataTable.noData')" />
    </div>

    <IotDeviceEventHistoryPane
      v-else
      :device-id="deviceId"
      :events="events"
      :time-range="eventTimeRange"
    />
  </section>
</template>

<script setup lang="ts">
import SkeletonText from '@jetlinks-web-core/components/SkeletonText'
import IotDevicePropertyDetailModal from './IotDevicePropertyDetailModal.vue'
import IotDeviceEventHistoryPane from './IotDeviceEventHistoryPane.vue'
import IotDevicePropertyReadModal from './IotDevicePropertyReadModal.vue'
import IotDevicePropertySparkline from './IotDevicePropertySparkline.vue'
import IotDevicePropertyValuePreview from './IotDevicePropertyValuePreview.vue'
import IotDevicePropertyWriteModal from './IotDevicePropertyWriteModal.vue'
import { useIotDeviceDataTableTab, IotDeviceDataTableTabProps, type IotDeviceDataTableTabEvents } from './useIotDeviceDataTableTab'
import type { RealtimePropertyRow } from './iotDeviceDetail.types'
const props = withDefaults(defineProps<IotDeviceDataTableTabProps>(), {
  canWrite: true,
  initialPane: 'property',
})
const emit = defineEmits<IotDeviceDataTableTabEvents>()
const snapshotState = (row: RealtimePropertyRow) => props.propertySnapshotState?.(row) ?? (row.hasValue || row.value !== '--' ? 'ready' : 'ready')
const { activePane, propertyTimeRange, eventTimeRange, propertyFilter, propertyGroup, propertyGroupsRef, propertyGroupsExpanded, propertyGroupsOverflow, detailOpen, propertyGroupOptions, showPropertyGroupSwitch, paneOptions, propertyTimeRangeOptions, eventTimeRangeOptions, propertyFilterOptions, readOpen, writeOpen, reading, writing, openRead, openWrite, readSelectedProperty, writeSelectedProperty, selectedLiveProperty, selectedTone, propertyPaginationOptions, filteredPropertyCards, propertyTableParams, propertyPreviewValue, propertyCardUnit, propertyCardIndex, requestPropertyCards, getSparklineRows, cardTone, liveProperty, openDetail, canReadProperty, canWriteProperty, propertyReportTime } = useIotDeviceDataTableTab(props, emit)
</script>

<style scoped src="./IotDeviceDataTableTab.css"></style>
