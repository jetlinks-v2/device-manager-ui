<template>
  <div :class="['codec-simulator-item', type]">
    <div class="codec-simulator-item__header">
      <div class="codec-simulator-item__main">
        <a-tag :color="type === 'uplink' ? 'blue' : 'purple'">
          {{ type === 'uplink' ? $t('InstanceDeviceAccess.codecDebug.uplinkTag') : $t('InstanceDeviceAccess.codecDebug.downlinkTag') }}
        </a-tag>
        <template v-if="type === 'uplink'">
          <template v-if="isMqttTransport">
            <a-input v-model:value="model.topic" size="small" :aria-label="$t('InstanceDeviceAccess.codecDebug.topic')" class="codec-simulator-item__topic" :placeholder="$t('InstanceDeviceAccess.codecDebug.topicPlaceholder')" />
            <a-select v-model:value="model.encoding" :options="encodingOptions" size="small" class="codec-simulator-item__select-sm" />
            <a-select v-model:value="model.qos" :options="qosOptions" size="small" class="codec-simulator-item__select-sm" />
          </template>
          <template v-else>
            <a-select
              v-if="isWebSocketTransport"
              v-model:value="model.webSocketType"
              :options="webSocketTypeOptions"
              size="small"
              class="codec-simulator-item__select-md"
            />
            <a-select v-model:value="model.encoding" :options="encodingOptions" size="small" class="codec-simulator-item__select-sm" />
          </template>
        </template>
        <template v-else>
          <a-select v-model:value="model.commandType" :options="commandTypeOptions" size="small" class="codec-simulator-item__select-md" />
          <a-select
            v-model:value="model.commandId"
            :options="commandOptions"
            size="small"
            show-search
            :disabled="!commandOptions.length"
            :placeholder="commandOptions.length ? $t('InstanceDeviceAccess.codecDebug.commandPlaceholder') : $t('InstanceDeviceAccess.codecDebug.noCommand')"
            :filter-option="filterOption"
            class="codec-simulator-item__select-lg"
          />
        </template>
      </div>
      <div class="codec-simulator-item__actions">
        <a-tooltip v-for="action in itemActions" :key="action.event" :title="$t(action.label)">
          <a-button type="text" size="small" :class="{ 'codec-simulator-item__delete': action.event === 'delete' }" :aria-label="$t(action.label)" @click="action.run()">
            <template #icon><AIcon :type="action.icon" /></template>
          </a-button>
        </a-tooltip>
      </div>
    </div>

    <div class="codec-simulator-item__body">
      <div class="codec-simulator-item__label">
        {{ type === 'uplink' ? $t('InstanceDeviceAccess.codecDebug.deviceMessageSource') : $t('InstanceDeviceAccess.codecDebug.platformParamSource') }}
      </div>
      <div class="codec-simulator-item__editor">
        <a-textarea
          v-if="model.encoding === 'Hex' && type === 'uplink'"
          :value="model.payload"
          :rows="4"
          class="codec-simulator-item__textarea"
          :placeholder="$t('InstanceDeviceAccess.codecDebug.hexPlaceholder')"
          @input="onHexInput"
        />
        <div v-else-if="isReadOnlyParam" class="codec-simulator-item__readonly">
          {{ $t('InstanceDeviceAccess.codecDebug.readNoParams') }}
        </div>
        <a-table
          v-else-if="isDownlinkTableMode"
          size="small"
          :columns="tableColumns"
          :data-source="tableRows"
          :pagination="false"
          rowKey="key"
          class="codec-simulator-item__table"
        >
          <template #bodyCell="{ column, record, index }">
            <template v-if="column.dataIndex === 'property'">
              <span>{{ record.property || '--' }}</span>
            </template>
            <template v-else-if="column.dataIndex === 'value'">
              <j-value-item
                valueFormat="YYYY-MM-DD HH:mm:ss"
                :modelValue="record.value"
                :itemType="record.itemType"
                :options="record.options"
                style="width: 100%"
                @update:modelValue="(value: unknown) => onParamValueInput(index, value)"
              />
            </template>
          </template>
        </a-table>
        <a-textarea
          v-else
          v-model:value="model.payload"
          :rows="4"
          class="codec-simulator-item__textarea"
          :placeholder="type === 'uplink' ? $t('InstanceDeviceAccess.codecDebug.payloadPlaceholder') : $t('InstanceDeviceAccess.codecDebug.paramsPlaceholder')"
        />
      </div>
      <div class="codec-simulator-item__footer">
        <span>{{ byteCount }} Bytes</span>
        <a-button type="primary" size="small" @click="handleSend">
          <template #icon><AIcon type="SendOutlined" /></template>
          {{ $t('InstanceDeviceAccess.codecDebug.sendShort') }}
        </a-button>
      </div>

      <div v-if="model.isExecuted" class="codec-simulator-item__arrow">
        <AIcon type="DownOutlined" />
      </div>

      <div v-if="model.isExecuted" class="codec-simulator-item__target">
        <div class="codec-simulator-item__label">
          {{ type === 'uplink' ? $t('InstanceDeviceAccess.codecDebug.platformTarget') : $t('InstanceDeviceAccess.codecDebug.deviceTarget') }}
        </div>
        <pre>{{ targetResult }}</pre>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">

import { useCodecSimulatorItem, CodecSimulatorItemProps, type CodecSimulatorItemEvents } from './useCodecSimulatorItem'
const props = defineProps<CodecSimulatorItemProps>()
const emit = defineEmits<CodecSimulatorItemEvents>()
const { $t, itemActions, model, encodingOptions, qosOptions, webSocketTypeOptions, commandTypeOptions, tableColumns, commandOptions, tableRows, isMqttTransport, isWebSocketTransport, isReadOnlyParam, isDownlinkTableMode, byteCount, targetResult, filterOption, onParamValueInput, onHexInput, handleSend } = useCodecSimulatorItem(props, emit)
</script>
