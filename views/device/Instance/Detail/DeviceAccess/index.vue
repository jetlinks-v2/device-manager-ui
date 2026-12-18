<template>
  <div class="instance-device-access">
    <a-alert
      v-if="isOffline || isOnline"
      :type="isOffline ? 'warning' : 'success'"
      show-icon
      class="offline-alert"
    >
      <template #message>
        <template v-if="isOffline">
          {{ $t('InstanceDeviceAccess.952800-0') }}
          <a-button
            type="link"
            size="small"
            class="session-diagnose-btn"
            @click="diagnoseOpen = true"
          >
            {{ $t('InstanceDeviceAccess.952800-1') }}
          </a-button>
        </template>
        <template v-else>
          <div class="session-detail">
            <span>设备当前已在线</span>
            <a-spin :spinning="sessionsLoading" style="margin: 0 4px" />
            <span v-if="connectionCountHint">，{{ connectionCountHint }}</span>
            <a-button
              v-if="showConnectionsDropdown"
              type="text"
              size="small"
              class="session-conn-switch"
              @click="connectionExpanded = !connectionExpanded"
            >
              <AIcon :type="connectionExpanded ? 'UpOutlined' : 'DownOutlined'" />
            </a-button>
            <template v-if="displaySession">
              <a-divider type="vertical" />
              <span>连接地址：{{ displayAddress || '-' }}</span>
              <a-divider type="vertical" />
              <span>接入方式：{{ displaySession.transport || '-' }}</span>
              <a-divider type="vertical" />
              <span>连接时间：{{ formatTime(displayConnectTime) || '-' }}</span>
              <a-divider type="vertical" />
              <span>最后通信时间：{{ formatTime(displayLastCommTime) || '-' }}</span>
              <template v-if="displayPendingMessages != null">
                <a-divider type="vertical" />
                <span>待处理消息：{{ displayPendingMessages }}</span>
              </template>
            </template>
            <a-tooltip title="刷新连接信息">
              <a-button
                type="text"
                size="small"
                class="session-refresh-btn"
                @click="loadSessions(true)"
              >
                <AIcon type="ReloadOutlined" />
              </a-button>
            </a-tooltip>
          </div>
          <div
            v-if="showConnectionsDropdown && connectionExpanded"
            class="session-conn-list"
          >
            <div
              v-for="(conn, idx) in connectionList"
              :key="`${conn.address || 'conn'}-${idx}`"
              class="session-conn-row"
              :class="{ 'session-conn-row--active': idx === selectedConnectionIndex }"
              @click="selectConnection(idx)"
            >
              <span>连接{{ idx + 1 }}</span>
              <span>地址：{{ conn.address || '-' }}</span>
              <span>待处理：{{ conn.pendingMessages ?? conn.metrics?.pendingMessages ?? '-' }}</span>
              <span v-if="conn.metrics">读：{{ formatBytes(conn.metrics.readBytes) }}</span>
              <span v-if="conn.metrics">写：{{ formatBytes(conn.metrics.writeBytes) }}</span>
              <span v-if="conn.metrics">丢弃：{{ conn.metrics.droppedMessages ?? '-' }}</span>
              <span v-if="conn.metrics">连接时间：{{ formatTime(conn.metrics.connectTime) || '-' }}</span>
              <span v-if="conn.metrics">最后通信：{{ formatTime(conn.metrics.lastCommTime) || '-' }}</span>
            </div>
          </div>
        </template>
      </template>
    </a-alert>

    <a-tabs
      v-model:activeKey="innerTab"
      class="device-access-tabs"
      :destroy-inactive-tab-pane="false"
    >
      <template #rightExtra>
        <a-space
          v-if="innerTab === 'trace'"
          size="small"
          class="trace-tab-actions"
        >
          <a-popconfirm
            :title="$t('Metadata.index.838029-0')"
            :disabled="traceGroups.length === 0"
            @confirm="onClearTrace"
          >
            <a-button
              size="small"
              :disabled="traceGroups.length === 0"
            >
              <AIcon type="ReloadOutlined" />
              {{ $t('components.Source.418270-2') }}
            </a-button>
          </a-popconfirm>
          <a-segmented
            v-if="debugLogSupport"
            v-model:value="traceMode"
            size="small"
            class="trace-mode-switch"
            :options="traceModeOptions"
            @change="handleTraceModeChange"
          />
          <a-button
            v-if="canShowCodecSimulator"
            size="small"
            @click="codecSimulatorOpen = true"
          >
            <AIcon type="ExperimentOutlined" />
            {{ $t('InstanceDeviceAccess.codecDebug.title') }}
          </a-button>
          <span v-if="debugLogSupport" class="trace-save-switch">
            {{ $t('InstanceDeviceAccess.debugLog.save') }}
            <a-tooltip :title="$t('InstanceDeviceAccess.debugLog.saveTip')">
              <AIcon type="QuestionCircleOutlined" class="trace-save-switch__help" />
            </a-tooltip>
            <a-popconfirm
              :title="debugLogConfig.deviceEnabled
                ? $t('InstanceDeviceAccess.debugLog.disableConfirm')
                : $t('InstanceDeviceAccess.debugLog.enableConfirm')"
              :disabled="!debugLogConfig.enabled || debugLogLoading"
              @confirm="toggleDebugLog(!debugLogConfig.deviceEnabled)"
            >
              <a-switch
                size="small"
                :checked="debugLogConfig.deviceEnabled"
                :disabled="!debugLogConfig.enabled"
                :loading="debugLogLoading"
              />
            </a-popconfirm>
          </span>
          <a-button
            type="primary"
            size="small"
            @click="onToggleSubscribe"
          >
            <AIcon :type="isSubscribed ? 'PauseOutlined' : 'PlayCircleOutlined'" />
            {{
              isSubscribed
                ? $t('Apply.installing.6794613-12')
                : $t('Apply.installing.6794613-13')
            }}
          </a-button>
        </a-space>
      </template>
      <a-tab-pane
        key="access"
        class="device-access-tab-pane device-access-tab-pane--access"
        :tab="$t('InstanceDeviceAccess.952800-33')"
      >
        <div class="tab-pane-inner tab-pane-inner--access">
          <InstanceAccessGuide />
        </div>
      </a-tab-pane>
      <a-tab-pane
        key="trace"
        class="device-access-tab-pane device-access-tab-pane--trace"
      >
        <template #tab>
          <span class="trace-tab-label">
            <span>{{ $t('InstanceDeviceAccess.952800-32') }}</span>
            <a-badge
              class="trace-tab-badge"
              :count="displayedTraceTotal"
              :overflow-count="999"
              :show-zero="true"
              :number-style="{
                minWidth: '18px',
                height: '18px',
                lineHeight: '18px',
                padding: '0 5px',
                fontSize: '11px',
                borderRadius: '9px',
                boxShadow: 'none',
              }"
            />
          </span>
        </template>
        <div class="tab-pane-inner tab-pane-inner--trace">
            <TraceChainList
              :trace-groups="traceGroups"
              :device-id="deviceId"
              :received-total="displayedTraceTotal"
              :mode="traceMode"
              :history-loading="debugHistoryLoading"
              :history-has-more="historyHasMore"
              @history-load-more="loadDebugHistory"
            />
        </div>
      </a-tab-pane>
    </a-tabs>

    <a-drawer
      v-model:open="diagnoseOpen"
      :width="720"
      :title="$t('InstanceDeviceAccess.952800-2')"
      destroy-on-close
      placement="right"
    >
      <Status
        v-if="diagnoseOpen"
        :provider-type="providerType"
      />
    </a-drawer>
    <a-drawer
      v-if="canShowCodecSimulator"
      v-model:open="codecSimulatorOpen"
      :width="1180"
      :title="$t('InstanceDeviceAccess.codecDebug.title')"
      destroy-on-close
      placement="right"
      :body-style="{ padding: 0, height: '100%' }"
    >
      <CodecSimulatorPanel
        v-if="codecSimulatorOpen && deviceId"
        :device-id="deviceId"
        :metadata="instanceStore.current?.metadata"
        :product-metadata="instanceStore.current?.productMetadata"
        :transport="instanceStore.current?.transport"
      />
    </a-drawer>
  </div>
</template>

<script lang="ts" setup>
import Status from '../Diagnose/Status/index'
import InstanceAccessGuide from './InstanceAccessGuide.vue'
import TraceChainList from './TraceChainList.vue'
import CodecSimulatorPanel from './CodecSimulatorPanel.vue'
import { useInstanceDeviceAccess } from './composables/useInstanceDeviceAccess'

const {
  $t, instanceStore, deviceId, traceMode, traceGroups, traceModeOptions,
  displayedTraceTotal, isSubscribed, diagnoseOpen, codecSimulatorOpen, debugLogSupport,
  canShowCodecSimulator, debugLogLoading, debugHistoryLoading, historyHasMore,
  debugLogConfig, isOnline, isOffline, innerTab, sessionsLoading, selectedConnectionIndex,
  connectionExpanded, connectionList, showConnectionsDropdown, selectConnection,
  displaySession, displayAddress, displayPendingMessages, displayConnectTime,
  displayLastCommTime, connectionCountHint, formatTime, formatBytes, loadSessions,
  providerType, onClearTrace, toggleDebugLog, loadDebugHistory, handleTraceModeChange,
  onToggleSubscribe,
} = useInstanceDeviceAccess()
</script>

<style lang="less" scoped src="./InstanceDeviceAccess.less"></style>
