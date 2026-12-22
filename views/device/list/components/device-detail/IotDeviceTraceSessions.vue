<template>
    <section v-if="!hideSession" class="trace-session" :data-online="isOnline">
      <a-alert v-if="error" type="error" show-icon :message="error" />
      <a-alert :type="isOnline ? 'success' : 'warning'" show-icon>
        <template #message>
          <div v-if="isOnline" class="trace-session__detail">
            <span>{{ $t('IotDeviceDetail.trace.online') }}</span>
            <a-spin :spinning="sessionsLoading" size="small" />
            <template v-if="connectionCountHint">
              <span>{{ connectionCountHint }}</span>
            </template>
            <template v-if="displaySession">
              <span>{{ $t('IotDeviceDetail.trace.connectionAddress', { address: displayAddress || '-' }) }}</span>
              <span>{{ $t('IotDeviceDetail.trace.transport', { transport: displaySession.transport || '-' }) }}</span>
              <span>{{ $t('IotDeviceDetail.trace.connectTime', { time: formatTime(displayConnectTime) }) }}</span>
              <span>{{ $t('IotDeviceDetail.trace.lastCommTime', { time: formatTime(displayLastCommTime) }) }}</span>
              <span v-if="displayPendingMessages != null">{{ $t('IotDeviceDetail.trace.pendingMessages', { count: displayPendingMessages }) }}</span>
            </template>
            <a-tooltip :title="$t('IotDeviceDetail.trace.refreshConnection')">
              <a-button type="default" size="small" class="trace-session__refresh shell-compact-action" :aria-label="$t('IotDeviceDetail.trace.refreshConnection')" @click="loadSessions(true)">
                <template #icon><AIcon type="ReloadOutlined" aria-hidden="true" /></template>
              </a-button>
            </a-tooltip>
          </div>
          <span v-else>{{ $t('IotDeviceDetail.trace.offlineTip') }}</span>
        </template>
      </a-alert>
      <div v-if="isOnline && connectionList.length > 1" class="trace-session__connections">
        <div
          v-for="(conn, index) in connectionList"
          :key="`${conn.address || 'conn'}-${index}`"
          :class="{ 'is-active': index === selectedConnectionIndex }"
          @click="selectedConnectionIndex = index"
        >
          <span>{{ $t('IotDeviceDetail.trace.connectionIndex', { index: index + 1 }) }}</span>
          <span>{{ $t('IotDeviceDetail.trace.address', { address: conn.address || '-' }) }}</span>
          <span>{{ $t('IotDeviceDetail.trace.pending', { count: conn.pendingMessages ?? conn.metrics?.pendingMessages ?? '-' }) }}</span>
          <span v-if="conn.metrics">{{ $t('IotDeviceDetail.trace.readBytes', { value: formatBytes(conn.metrics.readBytes) }) }}</span>
          <span v-if="conn.metrics">{{ $t('IotDeviceDetail.trace.writeBytes', { value: formatBytes(conn.metrics.writeBytes) }) }}</span>
          <span v-if="conn.metrics">{{ $t('IotDeviceDetail.trace.droppedMessages', { count: conn.metrics.droppedMessages ?? '-' }) }}</span>
        </div>
      </div>
    </section>


</template>
<script setup lang="ts">
import { useIotDeviceTraceSessions } from './useIotDeviceTraceSessions'
import type { IotDevice } from '../../types'
const props = defineProps<{device: IotDevice; hideSession?: boolean; refreshKey: string}>()
const {$t, isOnline, sessionsLoading, error, connectionCountHint, displaySession, displayAddress, displayConnectTime, displayLastCommTime, displayPendingMessages, connectionList, selectedConnectionIndex, loadSessions, formatTime, formatBytes} = useIotDeviceTraceSessions(props)
</script>
<style scoped src="./IotDeviceTraceTab.css"></style>
