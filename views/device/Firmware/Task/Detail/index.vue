<template>
  <a-modal
    open
    :title="$t('Detail.index.805835-0')"
    :width="1200"
    :closable="false"
    :maskClosable="false"
  >
    <a-alert v-if="failed" type="error" show-icon :message="$t('Save.index.912481-23')" />
    <div class="generalInfo">
      <div class="body-header">
        <a-space>
          <div class="header-title">
            <j-ellipsis>
              {{ data.name || '--' }}
            </j-ellipsis>
          </div>
          <div class="header-status bg-color-200">
            <j-badge-status
              :text="data.state?.text"
              :status="data.state?.value"
              :statusNames="{
                ...colorMap
              }"
            ></j-badge-status>
          </div>
        </a-space>
        <a-space>
          <div>
            {{ dayjs(data.createTime).format('YYYY-MM-DD HH:mm:ss') }}
          </div>
          <div class="body-count bg-color-200">
            <div>
              <a-space>
                <AIcon
                  type="icon-chanpin1"
                  style="font-size: 16px"
                />
                <label class="text-color-500">{{ $t('Save.index.646914-7') }}</label>
                <span class="text-color-900">{{ data.mode?.text }}</span>
              </a-space>
            </div>
          </div>
        </a-space>
      </div>
      <div>
        <j-ellipsis>{{ data.description }}</j-ellipsis>
      </div>
      <div class="progress">
        <div style="width: 100%">
          <div
            class="progress--warp"
            :style="progressStyles"
          ></div>
        </div>
      </div>
      <div style="margin-bottom: 16px">
        <a-space size="large">
          <a-space
            v-for="item in taskState.filter((item) => data[item.value])"
            :key="item.value"
          >
            <AIcon
              :type="iconMap[item.value]"
              :style="{ color: `${colorMap[item.value] ? colorMap[item.value] : '#646C73'}` }"
            ></AIcon>
            <label>
              {{ item.label }}
            </label>
            <span>
              {{ data[item.value] }}
            </span>
          </a-space>
        </a-space>
      </div>
      <div class="allOperation">
        <a-space>
          <template v-if="['product', 'firmware'].includes(types)">
            <j-permission-button
              @click="stopAll"
              :disabled="!historyList?.some((item) => item.state?.value === 'waiting')"
              hasPermission="device/Firmware:update"
            >
              <template #icon><AIcon type="PauseOutlined" /></template>
              {{ $t('Detail.index.805835-1') }}
            </j-permission-button>
            <j-permission-button
              hasPermission="device/Firmware:update"
              :disabled="!historyList?.some((item) => item.state?.value === 'canceled')"
              @click="startAll"
            >
              <template #icon><AIcon type="CaretRightOutlined" /></template>
              {{ $t('Detail.index.805835-2') }}
            </j-permission-button>
            <j-permission-button
              :disabled="!historyList?.some((item) => item.state?.value === 'failed')"
              hasPermission="device/Firmware:update"
              @click="batchRetry"
            >
              <template #icon><AIcon type="RedoOutlined" /></template>
              {{ $t('Detail.index.805835-3') }}
            </j-permission-button>
          </template>
          <j-permission-button
            hasPermission="device/Firmware:update"
            @click="refreshState"
          >
            <template #icon><AIcon type="RedoOutlined" /></template>
            {{ $t('Detail.index.805835-4') }}
          </j-permission-button>
        </a-space>
        <a-space style="float: right">
          <j-permission-button
            v-if="types === 'firmware'"
            hasPermission="device/Firmware:update"
            style="float: right"
            :disabled="historyList?.some((item) => ['waiting', 'processing'].includes(item.state?.value || ''))"
            danger
            :popConfirm="{
              title: $t('Instance.index.133466-3'),
              onConfirm: () => {
                emit('delete', data.id)
              }
            }"
          >
            <template #icon><AIcon type="DeleteOutlined" /></template>
            {{ $t('Save.index.646914-24') }}
          </j-permission-button>
          <div v-if="types === 'device'">
            <AIcon type="InfoCircleOutlined"></AIcon>
            {{ $t('Firmware.index.858355-14') }}
          </div>
        </a-space>
      </div>
    </div>
    <a-table
      :columns="columns"
      :data-source="historyList"
      :pagination="false"
      :rowClassName="rowClassName"
      :scroll="{
        y: 400
      }"
    >
      <template #bodyCell="{ column, text, record }">
        <template v-if="column.dataIndex === 'deviceName' || column.dataIndex === 'productName'">
          <j-ellipsis style="width: 100%">{{ text }}</j-ellipsis>
        </template>
        <template v-if="column.dataIndex === 'createTime'">
          <j-ellipsis style="width: 100%">{{ dayjs(text).format('YYYY-MM-DD HH:mm:ss') }}</j-ellipsis>
        </template>
        <template v-if="column.dataIndex === 'completeTime'">
          <j-ellipsis style="width: 100%">{{ text ? dayjs(text).format('YYYY-MM-DD HH:mm:ss') : '--' }}</j-ellipsis>
        </template>
        <template v-if="column.dataIndex === 'state'">
          <span :style="{ color: `${colorMap[text.value] ? colorMap[text.value] : '#646C73'}` }">
            <a-space>
              <AIcon :type="iconMap[text.value]"></AIcon>
              <span>{{ text.text }}</span>
            </a-space>
            <span v-if="text.value === 'failed'">：{{ record.errorReason }}</span>
            <span v-else-if="!['waiting', 'canceled'].includes(text.value)">：{{ record.progress }}%</span>
          </span>
        </template>
        <template v-if="column.dataIndex === 'version'">
          <j-ellipsis>
            {{ text || '--' }}
          </j-ellipsis>
        </template>
        <template v-if="column.dataIndex === 'action'">
          <template v-if="['waiting', 'running'].includes(record.state.value)">
            <j-permission-button
              type="link"
              hasPermission="device/Firmware:update"
              :tooltip="{
                title: $t('Task.index.219743-11')
              }"
              @click="stopUpgrades(record.id)"
            >
              <template #icon>
                <AIcon type="PauseCircleOutlined" />
              </template>
            </j-permission-button>
          </template>
          <template v-if="record.state.value === 'canceled'">
            <j-permission-button
              type="link"
              hasPermission="device/Firmware:update"
              :tooltip="{
                title: $t('Task.index.219743-12')
              }"
              @click="startUpgrades(record.id)"
            >
              <template #icon>
                <AIcon type="PlayCircleOutlined" />
              </template>
            </j-permission-button>
          </template>
          <template v-if="record.state.value === 'failed'">
            <j-permission-button
              type="link"
              :tooltip="{
                title: $t('Task.index.219743-13')
              }"
              hasPermission="device/Firmware:update"
              @click="startUpgrades(record.id)"
            >
              <template #icon>
                <AIcon type="RedoOutlined" />
              </template>
            </j-permission-button>
          </template>
          <j-permission-button
            type="link"
            danger
            :disabled="['waiting', 'processing'].includes(record.state.value)"
            hasPermission="device/Firmware:update"
            :tooltip="{
              title: $t('Task.index.219743-14')
            }"
            :popConfirm="{
              title: $t('Instance.index.133466-3'),
              onConfirm: () => {
                deleteUpgrades(record.id)
              }
            }"
          >
            <template #icon>
              <AIcon type="DeleteOutlined"></AIcon>
            </template>
          </j-permission-button>
        </template>
      </template>
    </a-table>
    <template #footer>
      <span class="tip">{{ $t('Detail.index.805835-8') }}</span>
      <a-button
        value="large"
        type="primary"
        @click="$emit('closeDetail')"
      >
        {{ $t('Detail.index.805835-9') }}
      </a-button>
    </template>
  </a-modal>
</template>

<script setup lang="ts">

import { useFirmwareTaskDetail, FirmwareTaskDetailProps, type FirmwareTaskDetailEvents } from './useFirmwareTaskDetail'
const props = defineProps(FirmwareTaskDetailProps)
const emit = defineEmits(['closeDetail', 'refresh', 'delete'])
const { failed, loading, busy, dayjs, $t, columns, historyList, rowClassName, colorMap, iconMap, progressStyles, refreshState, startAll, batchRetry, stopAll, startUpgrades, stopUpgrades, deleteUpgrades } = useFirmwareTaskDetail(props, emit)
defineOptions({ name: 'TaskDetail' })
</script>
<style lang="less" scoped src="./FirmwareTaskDetail.less"></style>
<style src="./FirmwareTaskDetail.css"></style>
