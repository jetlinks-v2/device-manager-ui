<template>
  <a-modal
    open
    :title="$t('Detail.index.805835-0')"
    width="min(1200px, calc(100vw - 48px))"
    :closable="true"
    :mask-closable="false"
    @cancel="$emit('closeDetail')"
  >
    <a-alert
      v-if="failed"
      class="detail-alert"
      type="error"
      show-icon
      :message="$t('Save.index.912481-23')"
    >
      <template #action>
        <a-button size="small" @click="queryHistoryList">
          {{ $t('Product.directory.retry') }}
        </a-button>
      </template>
    </a-alert>

    <div class="generalInfo">
      <div class="body-header">
        <a-space>
          <div class="header-title">
            <j-ellipsis>
              {{ data.name || '--' }}
            </j-ellipsis>
          </div>
          <StatusTag
            v-if="data.state?.text || data.state?.value"
            :status="resolveFirmwareStatusTone(data.state?.value)"
            :text="data.state?.text || data.state?.value"
            :bordered="false"
          />
        </a-space>
        <a-space wrap>
          <span class="detail-tabular">
            {{ formatTime(data.createTime) }}
          </span>
          <div class="body-count">
            <div>
              <a-space>
                <AIcon type="icon-chanpin1" class="body-count__icon" />
                <label class="body-count__label">{{ $t('Save.index.646914-7') }}</label>
                <span class="body-count__value">{{ data.mode?.text || '--' }}</span>
              </a-space>
            </div>
          </div>
        </a-space>
      </div>
      <div v-if="data.description" class="detail-description">
        <j-ellipsis>{{ data.description }}</j-ellipsis>
      </div>
      <div class="progress">
        <div class="progress__track">
          <div class="progress--warp" :style="progressStyles"></div>
        </div>
      </div>
      <div class="detail-metrics">
        <a-space size="large" wrap>
          <a-space
            v-for="item in taskState.filter((stateItem) => data[stateItem.value])"
            :key="item.value"
          >
            <AIcon
              :type="iconMap[item.value]"
              :style="{ color: colorMap[item.value] || 'var(--text-color-secondary)' }"
            />
            <label>{{ item.label }}</label>
            <span class="detail-tabular">{{ data[item.value] }}</span>
          </a-space>
        </a-space>
      </div>
      <div class="allOperation">
        <a-space wrap>
          <template v-if="['product', 'firmware'].includes(types)">
            <j-permission-button
              @click="stopAll"
              :disabled="busy || !historyList?.some((item) => item.state?.value === 'waiting')"
              has-permission="device/Firmware:update"
            >
              <template #icon><AIcon type="PauseOutlined" /></template>
              {{ $t('Detail.index.805835-1') }}
            </j-permission-button>
            <j-permission-button
              has-permission="device/Firmware:update"
              :disabled="busy || !historyList?.some((item) => item.state?.value === 'canceled')"
              @click="startAll"
            >
              <template #icon><AIcon type="CaretRightOutlined" /></template>
              {{ $t('Detail.index.805835-2') }}
            </j-permission-button>
            <j-permission-button
              :disabled="busy || !historyList?.some((item) => item.state?.value === 'failed')"
              has-permission="device/Firmware:update"
              @click="batchRetry"
            >
              <template #icon><AIcon type="RedoOutlined" /></template>
              {{ $t('Detail.index.805835-3') }}
            </j-permission-button>
          </template>
          <j-permission-button
            has-permission="device/Firmware:view"
            :loading="loading"
            @click="refreshState"
          >
            <template #icon><AIcon type="RedoOutlined" /></template>
            {{ $t('Detail.index.805835-4') }}
          </j-permission-button>
        </a-space>
        <a-space class="allOperation__right">
          <j-permission-button
            v-if="types === 'firmware'"
            has-permission="device/Firmware:update"
            :disabled="busy || historyList?.some((item) => ['waiting', 'processing'].includes(item.state?.value || ''))"
            danger
            :popConfirm="{
              title: $t('Instance.index.133466-3'),
              onConfirm: () => emit('delete', data.id),
            }"
          >
            <template #icon><AIcon type="DeleteOutlined" /></template>
            {{ $t('Save.index.646914-24') }}
          </j-permission-button>
          <div v-if="types === 'device'" class="detail-device-tip">
            <AIcon type="InfoCircleOutlined" />
            {{ $t('Firmware.index.858355-14') }}
          </div>
        </a-space>
      </div>
    </div>

    <a-table
      class="detail-table"
      row-key="id"
      :columns="columns"
      :data-source="historyList"
      :loading="loading"
      :pagination="false"
      :row-class-name="rowClassName"
      :scroll="{ x: 1000, y: 400 }"
    >
      <template #bodyCell="{ column, text, record }">
        <template v-if="column.dataIndex === 'deviceName' || column.dataIndex === 'productName'">
          <j-ellipsis style="width: 100%">{{ text || '--' }}</j-ellipsis>
        </template>
        <template v-if="column.dataIndex === 'createTime' || column.dataIndex === 'completeTime'">
          <j-ellipsis class="detail-tabular" style="width: 100%">{{ formatTime(text) }}</j-ellipsis>
        </template>
        <template v-if="column.dataIndex === 'responseTimeoutSeconds' || column.dataIndex === 'timeoutSeconds'">
          <span class="detail-tabular">{{ text ?? '--' }}</span>
        </template>
        <template v-if="column.dataIndex === 'state'">
          <span :style="{ color: colorMap[text?.value] || 'var(--text-color-secondary)' }">
            <a-space>
              <AIcon v-if="text?.value && iconMap[text.value]" :type="iconMap[text.value]" />
              <span>{{ text?.text || text?.value || '--' }}</span>
            </a-space>
            <span v-if="text?.value === 'failed' && record.errorReason">: {{ record.errorReason }}</span>
            <span
              v-else-if="text?.value && !['waiting', 'canceled', 'failed'].includes(text.value) && record.progress !== undefined && record.progress !== null"
              class="detail-tabular"
            >: {{ record.progress }}%</span>
          </span>
        </template>
        <template v-if="column.dataIndex === 'version'">
          <j-ellipsis>{{ text || '--' }}</j-ellipsis>
        </template>
        <template v-if="column.dataIndex === 'action'">
          <template v-if="['waiting', 'processing'].includes(record.state?.value || '')">
            <j-permission-button
              type="link"
              :disabled="busy"
              has-permission="device/Firmware:update"
              :tooltip="{ title: $t('Task.index.219743-11') }"
              :aria-label="$t('Task.index.219743-11')"
              @click="stopUpgrades(record.id)"
            >
              <template #icon><AIcon type="PauseCircleOutlined" /></template>
            </j-permission-button>
          </template>
          <template v-if="record.state?.value === 'canceled'">
            <j-permission-button
              type="link"
              :disabled="busy"
              has-permission="device/Firmware:update"
              :tooltip="{ title: $t('Task.index.219743-12') }"
              :aria-label="$t('Task.index.219743-12')"
              @click="startUpgrades(record.id)"
            >
              <template #icon><AIcon type="PlayCircleOutlined" /></template>
            </j-permission-button>
          </template>
          <template v-if="record.state?.value === 'failed'">
            <j-permission-button
              type="link"
              :disabled="busy"
              :tooltip="{ title: $t('Task.index.219743-13') }"
              :aria-label="$t('Task.index.219743-13')"
              has-permission="device/Firmware:update"
              @click="startUpgrades(record.id)"
            >
              <template #icon><AIcon type="RedoOutlined" /></template>
            </j-permission-button>
          </template>
          <j-permission-button
            type="link"
            danger
            :disabled="busy || ['waiting', 'processing'].includes(record.state?.value || '')"
            has-permission="device/Firmware:update"
            :tooltip="{ title: $t('Task.index.219743-14') }"
            :aria-label="$t('Task.index.219743-14')"
            :popConfirm="{
              title: $t('Instance.index.133466-3'),
              onConfirm: () => deleteUpgrades(record.id),
            }"
          >
            <template #icon><AIcon type="DeleteOutlined" /></template>
          </j-permission-button>
        </template>
      </template>
    </a-table>

    <template #footer>
      <span class="tip">{{ $t('Detail.index.805835-8') }}</span>
      <a-button type="primary" @click="$emit('closeDetail')">
        {{ $t('Detail.index.805835-9') }}
      </a-button>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
import { StatusTag } from '@jetlinks-web-core/components'
import { useFirmwareTaskDetail, FirmwareTaskDetailProps } from './useFirmwareTaskDetail'

defineOptions({ name: 'TaskDetail' })

const props = defineProps(FirmwareTaskDetailProps)
const emit = defineEmits(['closeDetail', 'refresh', 'delete'])

const {
  failed,
  loading,
  busy,
  $t,
  columns,
  historyList,
  rowClassName,
  colorMap,
  iconMap,
  progressStyles,
  queryHistoryList,
  refreshState,
  startAll,
  batchRetry,
  stopAll,
  startUpgrades,
  stopUpgrades,
  deleteUpgrades,
  formatTime,
  resolveFirmwareStatusTone,
} = useFirmwareTaskDetail(props, emit)
</script>

<style lang="less" scoped src="./FirmwareTaskDetail.less"></style>
