<template>
  <div class="trace-chain-list">
    <div class="trace-chain-layout">
      <TraceToolPanel
        v-if="!readOnly"
        class="trace-chain-layout__debug"
        @trace-match="onTraceMatch"
      />
      <div class="trace-chain-layout__main">
    <div class="trace-hint">
      <p class="trace-hint__text">
        <InfoCircleOutlined class="trace-hint__icon" aria-hidden="true" />
        {{ $t('InstanceDeviceAccess.952800-20') }}
      </p>
      <span class="trace-hint__count" aria-live="polite">
        {{
          mode === 'history'
            ? $t('InstanceDeviceAccess.debugLog.historyHintCount', { n: receivedTotal })
            : $t('InstanceDeviceAccess.traceHintCount', { n: receivedTotal })
        }}
      </span>
    </div>
    <div class="list-wrap">
      <div
        v-if="rows.length"
        ref="listRef"
        class="trace-list-body"
        @scroll.passive="onListScroll"
      >
        <div
          class="trace-list-virtual"
          :style="{ height: `${totalVirtualHeight}px` }"
        >
          <div
            class="trace-list-virtual__window"
            :style="{ transform: `translate3d(0, ${virtualOffsetY}px, 0)` }"
          >
            <button
              v-for="row in visibleRows"
              :key="row.traceKey"
              v-memo="[
                row.traceKey,
                row.lastTime,
                row.flowKind,
                row.payloadPreview,
                row.firstOpLabel,
                row.messageTypeRaw,
                row.lastLogPreview,
                row.hasError,
                row.spanChainText,
                selectedKey === row.traceKey,
              ]"
              type="button"
              class="trace-item"
              :data-trace-key="row.traceKey"
              :class="[
                { 'trace-item--selected': selectedKey === row.traceKey },
                { 'trace-item--matched': matchedFlashKey === row.traceKey },
                `trace-item--flow-${row.flowKind}`,
              ]"
              @click="openDetail(row.traceKey)"
            >
              <div class="trace-item__flow-line">
                <span
                  class="flow-dir"
                  :class="{
                    'flow-dir--up': row.flowKind === 'uplink',
                    'flow-dir--down': row.flowKind === 'downlink',
                    'flow-dir--unknown': row.flowKind === 'unknown',
                  }"
                  :aria-label="flowAriaLabel(row)"
                >
                  <ArrowUpOutlined v-if="row.flowKind === 'uplink'" aria-hidden="true" />
                  <ArrowDownOutlined v-else-if="row.flowKind === 'downlink'" aria-hidden="true" />
                  <BranchesOutlined v-else aria-hidden="true" />
                </span>
                <span class="trace-item__chain" :title="listPrimaryLine(row)">
                  {{ listPrimaryLine(row) }}
                </span>
              </div>
              <div class="trace-item__payload-line">
                <span class="trace-item__plabel">{{
                  row.payloadPreview?.trim()
                    ? $t('InstanceDeviceAccess.traceListRaw')
                    : $t('InstanceDeviceAccess.traceListDesc')
                }}</span>
                <span
                  class="trace-item__pval"
                  :class="{ 'trace-item__pval--hint': !row.payloadPreview?.trim() }"
                  :title="fullPayloadTitle(row)"
                >{{ payloadOrHintLine(row) }}</span>
                <template v-if="row.lastLogPreview">
                  <span class="trace-item__psep">|</span>
                  <a-tag
                    :color="lastLogLevelTagColor(row)"
                    class="trace-item__log-tag"
                  >
                    {{ lastLogLevelLabel(row) }}
                  </a-tag>
                  <span class="trace-item__pval trace-item__pval--log" :title="row.lastLogPreview">{{
                    row.lastLogPreview
                  }}</span>
                </template>
              </div>
              <div class="trace-item__meta">
                <a-tag :color="row.hasError ? 'error' : 'success'" class="meta-tag">
                  {{ row.hasError ? $t('InstanceDeviceAccess.952800-22') : $t('InstanceDeviceAccess.952800-21') }}
                </a-tag>
                <span class="meta-time">
                  <ClockCircleOutlined class="meta-time__icon" aria-hidden="true" />
                  {{ formatTime(row.lastTime) }}
                </span>
                <a-button type="link" size="small" class="meta-action" @click.stop="openDetail(row.traceKey)">
                  {{ $t('InstanceDeviceAccess.952800-24') }}
                  <RightOutlined class="meta-action__arrow" aria-hidden="true" />
                </a-button>
              </div>
            </button>
          </div>
        </div>
        <div
          v-if="mode === 'history'"
          class="trace-history-footer"
          :class="{ 'trace-history-footer--disabled': historyLoading || !historyHasMore }"
          @click="requestHistoryMore"
        >
          <a-spin v-if="historyLoading" size="small" />
          <span v-else>{{ historyHasMore ? $t('InstanceDeviceAccess.debugLog.loadMore') : $t('InstanceDeviceAccess.debugLog.noMore') }}</span>
        </div>
      </div>
      <div v-else class="trace-empty">
        <j-empty>
          <template #description>
            {{
              mode === 'history'
                ? $t('InstanceDeviceAccess.debugLog.historyEmpty')
                : $t('InstanceDeviceAccess.952800-5')
            }}
          </template>
        </j-empty>
      </div>
    </div>
      </div>
    </div>

    <TraceChainDetailDrawer
      v-model:open="detailOpen"
      :group="detailGroup"
      :device-id="deviceId"
    />
  </div>
</template>

<script setup lang="ts">
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  BranchesOutlined,
  ClockCircleOutlined,
  InfoCircleOutlined,
  RightOutlined,
} from '@ant-design/icons-vue'
import TraceChainDetailDrawer from './TraceChainDetailDrawer.vue'
import TraceToolPanel from './TraceToolPanel.vue'
import { useTraceChainList, type TraceChainListProps, type TraceChainListEvents } from './useTraceChainList'
const props = defineProps<TraceChainListProps>()
const emit = defineEmits<TraceChainListEvents>()
const { $t, detailOpen, detailGroup, selectedKey, matchedFlashKey, listRef, rows, visibleRows, virtualOffsetY, totalVirtualHeight, onListScroll, requestHistoryMore, listPrimaryLine, payloadOrHintLine, flowAriaLabel, lastLogLevelLabel, lastLogLevelTagColor, formatTime, fullPayloadTitle, openDetail, onTraceMatch } = useTraceChainList(props, emit)
</script>

<style lang="less" scoped src="./TraceChainList.less"></style>
