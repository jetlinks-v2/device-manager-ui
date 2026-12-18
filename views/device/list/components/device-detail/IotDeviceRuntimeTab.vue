<template>
  <section class="runtime-tab" :aria-label="$t('IotDeviceDetail.runtime.aria')">
    <JlDrawerShell
      :open="historyDrawerOpen"
      :width="680"
      icon="HistoryOutlined"
      :title="historyDrawerTitle"
      :sub="historyDrawerSub"
      @update:open="historyDrawerOpen = $event"
    >
      <section v-if="selectedHistoryProperty" class="history-drawer" :aria-label="$t('IotDeviceDetail.runtime.historyAria')">
        <div class="history-summary">
          <div>
            <span>{{ $t('IotDeviceDetail.runtime.identifier') }}</span>
            <strong>{{ selectedHistoryProperty.identifier }}</strong>
          </div>
          <div>
            <span>{{ $t('IotDeviceDetail.runtime.currentValue') }}</span>
            <strong>{{ selectedHistoryProperty.value }}{{ selectedHistoryProperty.unit || '' }}</strong>
          </div>
          <div>
            <span>{{ $t('IotDeviceDetail.runtime.dataType') }}</span>
            <strong>{{ selectedHistoryProperty.dataType }}</strong>
          </div>
        </div>

        <div class="history-table">
          <div class="history-row history-row--head">
            <span>{{ $t('IotDeviceDetail.runtime.reportTime') }}</span>
            <span>{{ $t('IotDeviceDetail.runtime.reportValue') }}</span>
            <span>{{ $t('IotDeviceDetail.runtime.quality') }}</span>
            <span>{{ $t('IotDeviceDetail.runtime.source') }}</span>
          </div>
          <div v-for="row in pagedHistoryRows" :key="row.id" class="history-row">
            <time>{{ row.reportedAt }}</time>
            <strong>{{ row.value }}{{ row.unit || '' }}</strong>
            <em :data-tone="row.tone">{{ row.quality }}</em>
            <span>{{ row.source }}</span>
          </div>
        </div>

        <footer class="history-pagination" :aria-label="$t('IotDeviceDetail.runtime.historyPagination')">
          <a-pagination
            v-model:current="historyPage"
            v-model:page-size="historyPageSize"
            :total="historyRows.length"
            :page-size-options="antHistoryPageSizeOptions"
            :show-total="showHistoryTotal"
            show-size-changer
            size="default"
          />
        </footer>
      </section>

      <template #foot>
        <a-button @click="historyDrawerOpen = false">{{ $t('IotDeviceDetail.common.close') }}</a-button>
      </template>
    </JlDrawerShell>

    <div class="runtime-tip">
      <AIcon type="RadarChartOutlined" aria-hidden="true" />
      <span>{{ $t('IotDeviceDetail.runtime.realtimeSubscribing') }}</span>
      <em>{{ subscribeText }}</em>
    </div>

    <article class="runtime-panel">
      <header class="runtime-head">
        <div>
          <AIcon type="CheckSquareOutlined" aria-hidden="true" />
          <h3>{{ $t('IotDeviceDetail.runtime.properties') }}</h3>
          <span>{{ $t('IotDeviceDetail.runtime.propertyCount', { count: properties.length }) }}</span>
        </div>
        <div class="runtime-toolbar">
          <a-input
            class="runtime-search"
            :value="keyword"
            :placeholder="$t('IotDeviceDetail.runtime.searchPlaceholder')"
            allow-clear
            @update:value="(value) => emit('update:keyword', value)"
          >
            <template #prefix>
              <AIcon type="SearchOutlined" aria-hidden="true" />
            </template>
          </a-input>

          <a-select
            class="runtime-access-select"
            :value="accessFilter"
            :options="accessFilterOptions"
            @change="(value) => emit('update:accessFilter', value as 'all' | RealtimeAccessMode)"
          />
        </div>
      </header>

      <div class="property-table">
        <div class="table-row table-row--head">
          <span>{{ $t('IotDeviceDetail.runtime.propertyName') }}</span>
          <span>{{ $t('IotDeviceDetail.runtime.identifier') }}</span>
          <span>{{ $t('IotDeviceDetail.runtime.currentValue') }}</span>
          <span>{{ $t('IotDeviceDetail.runtime.type') }}</span>
          <span>{{ $t('IotDeviceDetail.runtime.accessMode') }}</span>
          <span>{{ $t('IotDeviceDetail.runtime.updateTime') }}</span>
          <span>{{ $t('IotDeviceDetail.common.action') }}</span>
        </div>
        <div
          v-for="item in filteredProperties"
          :key="item.id"
          class="table-row"
          :data-tone="item.tone"
        >
          <strong>{{ item.name }}</strong>
          <span class="mono">{{ item.identifier }}</span>
          <span class="value">{{ item.value }}{{ item.unit || '' }}</span>
          <span>{{ item.dataType }}</span>
          <span>
            <em :data-access="item.accessMode">{{ accessModeLabel(item.accessMode) }}</em>
          </span>
          <time>{{ item.updatedAt }}</time>
          <span class="row-actions">
            <a-button type="default" size="small" class="shell-compact-action" @click="openHistoryDrawer(item)">{{ $t('IotDeviceDetail.runtime.historyData') }}</a-button>
            <a-button type="default" size="small" class="shell-compact-action">{{ $t('IotDeviceDetail.runtime.read') }}</a-button>
            <a-button v-if="item.writable" type="default" size="small" class="shell-compact-action">{{ $t('IotDeviceDetail.runtime.set') }}</a-button>
          </span>
        </div>
      </div>
    </article>

    <div class="runtime-grid">
      <article class="runtime-panel">
        <header class="runtime-head">
          <div>
            <AIcon type="LineChartOutlined" aria-hidden="true" />
            <h3>{{ $t('IotDeviceDetail.runtime.deviceEvents') }}</h3>
          </div>
        </header>
        <div class="compact-table">
          <div class="compact-row compact-row--head">
            <span>{{ $t('IotDeviceDetail.runtime.eventName') }}</span>
            <span>{{ $t('IotDeviceDetail.runtime.level') }}</span>
            <span>{{ $t('IotDeviceDetail.runtime.time') }}</span>
          </div>
          <div v-for="event in events" :key="event.id" class="compact-row">
            <strong>{{ event.name }}</strong>
            <em :data-level="event.level">{{ eventLevelLabel(event.level) }}</em>
            <time>{{ event.time }}</time>
          </div>
        </div>
      </article>
    </div>
  </section>
</template>

<script setup lang="ts">
import type { RealtimeAccessMode } from './iotDeviceDetail.types'
import JlDrawerShell from '@jetlinks-web-core/components/JlDrawerShell/index.vue'
import { useIotDeviceRuntimeTab, IotDeviceRuntimeTabProps, type IotDeviceRuntimeTabEvents } from './useIotDeviceRuntimeTab'
defineProps(IotDeviceRuntimeTabProps)
const emit = defineEmits<IotDeviceRuntimeTabEvents>()
const { $t, historyDrawerOpen, selectedHistoryProperty, historyPage, historyPageSize, antHistoryPageSizeOptions, accessFilterOptions, historyRows, pagedHistoryRows, historyDrawerTitle, historyDrawerSub, accessModeLabel, showHistoryTotal, eventLevelLabel, openHistoryDrawer } = useIotDeviceRuntimeTab(emit)
</script>

<style scoped src="./IotDeviceRuntimeTab.css"></style>
