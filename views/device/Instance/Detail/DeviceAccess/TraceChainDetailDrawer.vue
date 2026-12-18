<template>
  <a-drawer
    :open="open"
    :width="drawerWidth"
    :title="$t('InstanceDeviceAccess.952800-15')"
    destroy-on-close
    placement="right"
    class="trace-detail-drawer"
    @close="emit('update:open', false)"
  >
    <template v-if="group">
      <div class="drawer-head">
        <div class="drawer-meta">
          <span class="label">traceId</span>
          <a-typography-paragraph
            v-if="group.traceId !== '_no_trace_'"
            class="trace-id"
            :copyable="{ text: group.traceId }"
          >
            <template #copyableTooltip="{ copied }">
              {{ $t(copied ? 'InstanceDeviceAccess.952800-7' : 'InstanceDeviceAccess.952800-6') }}
            </template>
            {{ group.traceId }}
          </a-typography-paragraph>
          <span v-else>—</span>
        </div>
        <a-space wrap>
          <a-tag :color="summary.hasError ? 'error' : 'success'">
            {{
              summary.hasError
                ? $t('InstanceDeviceAccess.952800-22')
                : $t('InstanceDeviceAccess.952800-21')
            }}
          </a-tag>
          <a-tag v-if="summary.isUpstream === true">{{ $t('InstanceDeviceAccess.952800-11') }}</a-tag>
          <a-tag v-else-if="summary.isUpstream === false">{{ $t('InstanceDeviceAccess.952800-12') }}</a-tag>
          <span class="muted">
            {{ summary.spanCount }} {{ $t('InstanceDeviceAccess.952800-18') }} ·
            {{ summary.logCount }} {{ $t('InstanceDeviceAccess.952800-19') }}
            <template v-if="groupWallElapsedLabel">
              · {{ $t('InstanceDeviceAccess.traceDrawer.wallElapsed', { time: groupWallElapsedLabel }) }}
              <a-tooltip
                :overlay-inner-style="{ maxWidth: '380px', whiteSpace: 'normal' }"
                :title="$t('InstanceDeviceAccess.traceDrawer.wallElapsedHelp')"
              >
                <QuestionCircleOutlined
                  class="trace-wall-elapsed-help"
                  :aria-label="$t('InstanceDeviceAccess.traceDrawer.wallElapsedHelpAria')"
                  role="img"
                  tabindex="0"
                />
              </a-tooltip>
            </template>
          </span>
        </a-space>
      </div>

      <div class="waterfall">
        <div
          v-for="ev in eventsSorted"
          :key="ev.key"
          class="wf-row"
          :class="{ 'wf-row--error': ev.error, 'wf-row--log': ev.type === 'log' }"
        >
          <div class="wf-rail-cell" aria-hidden="true">
            <span class="wf-rail-dot" />
          </div>
          <a-collapse
            v-model:activeKey="panelActiveKeys[ev.key]"
            class="wf-body-collapse"
            :bordered="false"
            expand-icon-position="end"
          >
            <a-collapse-panel :key="ev.key">
              <template #header>
                <div class="wf-head-inline">
                  <div class="wf-head-main">
                    <template v-if="ev.type === 'log'">
                      <a-tag
                        :color="logLevelTagColor(ev)"
                        class="wf-log-tag"
                      >
                        {{ logLevelTagText(ev) }}
                      </a-tag>
                    </template>
                    <template v-else>
                      <a-badge
                        :color="ev.error ? '#E50012' : '#24B276'"
                        class="wf-dot"
                      />
                      <!-- 有设备消息类型时：强化消息类型，弱化链路步骤名（如「处理解析结果」） -->
                      <template v-if="ev.detail && deviceHintParts(ev.detail).primary">
                        <span class="wf-msg-type">
                          <template v-for="p in [deviceHintParts(ev.detail)]" :key="`${ev.key}-hint`">
                            <span class="wf-msg-type__primary">{{ p.primary }}</span>
                            <span v-if="p.suffix" class="wf-msg-type__suffix">{{ p.suffix }}</span>
                          </template>
                        </span>
                        <span
                          class="wf-op"
                          :class="{ 'wf-op--weak': ev.operation === 'handle' }"
                        >{{ traceObservationStepLabel(ev, labelOp, $t) }}</span>
                      </template>
                      <template v-else>
                        <span
                          class="wf-op"
                          :class="{ 'wf-op--weak': ev.operation === 'handle' }"
                        >{{ traceObservationStepLabel(ev, labelOp, $t) }}</span>
                      </template>
                    </template>
                    <template v-if="ev.detail && showPayloadFormatTag(ev.detail, ev.operation)">
                      <a-tag :color="payloadTagColor(ev.detail)" class="wf-fmt-tag">
                        {{ payloadFormatLabel(ev.detail) }}
                      </a-tag>
                    </template>
                  </div>
                  <div class="wf-head-right">
                    <span class="wf-time-inline">{{ formatDisplayEventTime(ev) }}</span>
                    <span
                      v-if="formatTraceDurationParen(ev)"
                      class="wf-duration"
                    >{{ formatTraceDurationParen(ev) }}</span>
                  </div>
                </div>
              </template>
              <DeviceTraceObservation :observation="ev.observation" />
              <div
                v-if="ev.detail"
                class="wf-detail"
              >
                <div
                  v-if="sessionBlockText(ev)"
                  class="wf-session-block"
                >
                  <div class="wf-session-block__title">
                    {{ $t('InstanceDeviceAccess.traceDrawer.sessionInfo') }}
                  </div>
                  <pre class="wf-session-block__pre">{{ sessionBlockText(ev) }}</pre>
                </div>
                <!-- 仅展开时挂载解析器；会话步骤仅展示 address 时不重复展示同一段 -->
                <TracePayloadViewer
                  v-if="stepPanelExpanded(ev.key) && !hidePayloadWhenSessionLineShown(ev)"
                  :content="ev.detail"
                  :has-error="!!ev.error"
                  :error-text="resolveTraceErrorText(ev)"
                  toolbar-mode="minimal"
                />
              </div>
              <div
                v-if="ev.error && resolveTraceErrorText(ev)"
                class="wf-error-message"
              >
                <a-alert
                  type="error"
                  show-icon
                  :message="resolveTraceErrorText(ev)"
                />
              </div>
            </a-collapse-panel>
          </a-collapse>
        </div>
      </div>
    </template>
  </a-drawer>
</template>

<script setup lang="ts">
import { QuestionCircleOutlined } from '@ant-design/icons-vue'
import TracePayloadViewer from './TracePayloadViewer.vue'
import DeviceTraceObservation from '../../../../../components/DeviceTraceObservation.vue'
import { useTraceChainDetailDrawer, type TraceChainDetailDrawerProps, type TraceChainDetailDrawerEvents } from './useTraceChainDetailDrawer'
const props = defineProps<TraceChainDetailDrawerProps>()
const emit = defineEmits<TraceChainDetailDrawerEvents>()
const { traceObservationStepLabel,formatDisplayEventTime,formatTraceDurationParen, $t, drawerWidth, labelOp, summary, groupWallElapsedLabel, eventsSorted, panelActiveKeys, stepPanelExpanded, payloadTagColor, payloadFormatLabel, showPayloadFormatTag, deviceHintParts, logLevelTagText, logLevelTagColor, sessionBlockText, hidePayloadWhenSessionLineShown, resolveTraceErrorText } = useTraceChainDetailDrawer(props, emit)
</script>

<style lang="less" scoped src="./TraceChainDetailDrawer.less"></style>
