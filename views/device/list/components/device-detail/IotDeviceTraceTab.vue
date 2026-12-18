<template>
  <section class="trace-tab" :aria-label="$t('IotDeviceDetail.trace.aria')">
    <IotDeviceTraceSessions :device="device" :hide-session="hideSession" :refresh-key="refreshKey" />
    <IotDeviceTraceDebug :device="device" :properties="properties" :commands="commands" @focus="focusMessageTrace" />
    <section class="trace-list-panel">
      <header class="trace-list-panel__head">
        <div>
          <AIcon type="BranchesOutlined" aria-hidden="true" />
          <span>{{ $t('IotDeviceDetail.trace.communicationTrace') }}</span>
          <DocumentHelp code="iot-user-device-list" help-key="access.communicationTrace" />
          <em>{{ $t('IotDeviceDetail.trace.receivedCount', { count: displayedTraceTotal }) }}</em>
        </div>
        <a-space size="small">
          <a-segmented
            v-if="debugLogSupport"
            v-model:value="traceMode"
            size="small"
            :options="traceModeOptions"
          />
          <a-popconfirm
            v-if="debugLogSupport"
            :title="debugLogConfig.deviceEnabled
              ? $t('InstanceDeviceAccess.debugLog.disableConfirm')
              : $t('InstanceDeviceAccess.debugLog.enableConfirm')"
            :disabled="!debugLogConfig.enabled || debugLogLoading"
            @confirm="toggleDebugLog(!debugLogConfig.deviceEnabled)"
          >
            <a-tooltip :title="$t('InstanceDeviceAccess.debugLog.saveTip')">
              <a-space size="small">
                <span>{{ $t('InstanceDeviceAccess.debugLog.save') }}</span>
                <a-switch
                  size="small"
                  :checked="debugLogConfig.deviceEnabled"
                  :disabled="!debugLogConfig.enabled"
                  :loading="debugLogLoading"
                />
              </a-space>
            </a-tooltip>
          </a-popconfirm>
          <a-popconfirm :title="$t('IotDeviceDetail.trace.clearConfirm')" @confirm="clearTraces">
            <a-button size="small" :disabled="!activeTraceGroups.length">
              {{ $t('IotDeviceDetail.trace.clear') }}
            </a-button>
          </a-popconfirm>
          <a-button size="small" type="primary" @click="toggleSubscribe">
	          {{ subscribed ? $t('IotDeviceDetail.trace.pause') : $t('IotDeviceDetail.trace.resume') }}
          </a-button>
        </a-space>
      </header>

      <a-alert v-if="error" type="error" show-icon :message="error" />
      <div class="trace-list">
        <div
          v-for="group in sortedGroups"
          :key="group.key"
          class="trace-row"
          :class="{ 'is-active': detailGroup?.key === group.key, 'is-matched': matchedTraceKey === group.key }"
          @click="openDetail(group)"
        >
          <span class="trace-row__dir" :data-direction="group.direction">
            <AIcon :type="group.direction === 'downlink' ? 'ArrowDownOutlined' : 'ArrowUpOutlined'" aria-hidden="true" />
          </span>
          <strong :title="group.title">{{ group.title }}</strong>
          <span :title="group.preview">{{ group.preview }}</span>
          <em :data-error="group.hasError">{{ group.hasError ? $t('IotDeviceDetail.trace.failed') : $t('IotDeviceDetail.trace.success') }}</em>
          <time>{{ formatShortTime(group.lastTime) }}</time>
        </div>
        <CloudEmpty
          v-if="!error && !debugHistoryLoading && !sortedGroups.length"
          class="trace-empty"
          :description="$t('IotDeviceDetail.trace.emptyTrace')"
        />
        <div v-if="traceMode === 'history' && (historyHasMore || debugHistoryLoading)" class="trace-history-more">
          <a-button size="small" :loading="debugHistoryLoading" @click="loadDebugHistory">
            {{ $t('InstanceDeviceAccess.debugLog.loadMore') }}
          </a-button>
        </div>
      </div>
    </section>

    <JlDrawerShell
      :open="detailOpen"
      :width="760"
      icon="BranchesOutlined"
      :title="$t('IotDeviceDetail.trace.detailTitle')"
      :sub="detailGroup?.traceId || ''"
      @update:open="detailOpen = $event"
    >
      <section v-if="detailGroup" class="trace-detail">
        <div class="trace-detail__meta">
          <span>traceId</span>
          <code>{{ detailGroup.traceId === '_no_trace_' ? '-' : detailGroup.traceId }}</code>
        </div>
        <div class="trace-detail__summary">
          <span>{{ detailGroup.direction === 'downlink' ? $t('IotDeviceDetail.trace.downlink') : $t('IotDeviceDetail.trace.uplink') }}</span>
          <em :data-error="detailGroup.hasError">{{ detailGroup.hasError ? $t('IotDeviceDetail.trace.failed') : $t('IotDeviceDetail.trace.success') }}</em>
          <span>{{ $t('IotDeviceDetail.trace.stepCount', { count: detailGroup.spanCount }) }}</span>
          <span>{{ $t('IotDeviceDetail.trace.logCount', { count: detailGroup.logCount }) }}</span>
          <span v-if="detailGroup.elapsed">{{ $t('IotDeviceDetail.trace.elapsed', { time: detailGroup.elapsed }) }}</span>
        </div>
        <ol class="trace-event-list">
          <li v-for="event in detailGroup.events" :key="event.key" :data-error="event.error">
            <span />
            <article>
              <header>
                <strong>
                  <template v-if="deviceHintParts(event).primary">
                    <span>{{ deviceHintParts(event).primary }}</span>
                    <small v-if="deviceHintParts(event).suffix">{{ deviceHintParts(event).suffix }}</small>
                    <small v-if="event.operation" class="trace-event__op">{{ traceObservationStepLabel(event, operationLabel, $t) }}</small>
                  </template>
                  <template v-else>
                    {{ traceObservationStepLabel(event, operationLabel, $t) }}
                  </template>
                </strong>
                <time>{{ formatEventTime(event) }}{{ formatEventDuration(event) ? ` · ${formatEventDuration(event)}` : '' }}</time>
              </header>
              <DeviceTraceObservation :observation="event.observation" />
              <p v-if="event.message">{{ event.message }}</p>
              <div v-if="propertyRows(event).length" class="trace-property-block">
                <div class="trace-property-block__head">
                  <strong>{{ $t('IotDeviceDetail.trace.property') }}</strong>
                  <span>{{ $t('IotDeviceDetail.trace.propertyCount', { count: propertyRows(event).length }) }}</span>
                </div>
                <div class="trace-property-list">
                  <div v-for="row in propertyRows(event)" :key="row.id" class="trace-property-item">
                    <strong>{{ row.name }}</strong>
                    <code>{{ row.id }}</code>
                    <span>{{ row.value }}</span>
                  </div>
                </div>
              </div>
              <div v-if="event.detail" class="trace-payload-sections">
                <div
                  v-for="(section, index) in payloadSectionRows(event.detail)"
                  :key="index"
                  class="trace-payload-section"
                  :data-format="section.format"
                >
                  <div class="trace-payload-section__head">
                    <span>{{ section.label }}</span>
                    <em v-if="section.format === 'json'">{{ $t('IotDeviceDetail.trace.formatted') }}</em>
                  </div>
                  <pre>{{ section.text }}</pre>
                </div>
              </div>
            </article>
          </li>
        </ol>
      </section>
    </JlDrawerShell>

  </section>
</template>

<script setup lang="ts">
import DocumentHelp from '@jetlinks-web-core/components/DocumentHelp'
import JlDrawerShell from '@jetlinks-web-core/components/JlDrawerShell/index.vue'
import DeviceTraceObservation from '../../../../../components/DeviceTraceObservation.vue'
import { traceObservationStepLabel } from '../../../../../utils/deviceTraceObservation'
import IotDeviceTraceSessions from './IotDeviceTraceSessions.vue'
import IotDeviceTraceDebug from './IotDeviceTraceDebug.vue'
import { useIotDeviceTraceWorkspace } from './useIotDeviceTraceWorkspace'
import type { TraceProps } from './iotDeviceTrace.types'
const props = withDefaults(defineProps<TraceProps>(), {hideSession: false})
const { $t, subscribed, activeTraceGroups, displayedTraceTotal, sortedGroups, detailOpen, detailGroup, matchedTraceKey, refreshKey, toggleSubscribe, clearTraces, openDetail, focusMessageTrace, traceMode, traceModeOptions, debugLogSupport, debugLogConfig, debugLogLoading, debugHistoryLoading, historyHasMore, toggleDebugLog, loadDebugHistory, operationLabel, payloadSectionRows, propertyRows, deviceHintParts, formatShortTime, formatEventTime, formatEventDuration, error } = useIotDeviceTraceWorkspace(props)
</script>
<style scoped src="./IotDeviceTraceTab.css"></style>
