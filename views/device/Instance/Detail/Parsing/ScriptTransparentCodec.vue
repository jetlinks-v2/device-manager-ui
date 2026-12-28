<template>
  <div class="parsing-script">
    <a-alert v-if="error" type="error" :message="error" show-icon>
      <template #action
        ><a-button size="small" @click="retry">{{ $t('LatestValue.help.retry') }}</a-button></template
      >
    </a-alert>
    <div class="script-toolbar">
      <div class="script-toolbar-hint">
        <AIcon type="ExclamationCircleOutlined" />
        <template v-if="topTitle === 'rest'">
          {{ $t('Parsing.index.217769-0') }}
          <j-permission-button
            type="link"
            hasPermission="device/Instance:update"
            @click="rest()"
            :loading="savingConfig"
          >
            {{ $t('Parsing.index.217769-1') }}
          </j-permission-button>
          {{ $t('Parsing.index.217769-2') }}
        </template>
        <template v-else>
          {{ $t('Parsing.index.217769-3') }}
          <j-permission-button
            type="link"
            hasPermission="device/Instance:update"
            @click="readOnly = false"
            :style="color"
          >
            {{ $t('Parsing.index.217769-4') }}
          </j-permission-button>
          {{ $t('Parsing.index.217769-5') }}
        </template>
      </div>
      <AIcon type="ExpandOutlined" class="script-toolbar-expand" @click="toggle" />
    </div>

    <div class="edit" ref="el">
      <div
        v-show="readOnly"
        class="edit-only"
        @click="
          () => {
            message.warning({
              key: 1,
              content: () => $t('Parsing.index.217769-7'),
              style: { marginTop: '260px' },
            })
          }
        "
      />
      <monaco-editor
        language="javascript"
        style="height: 100%"
        theme="vs"
        v-model:modelValue="editorValue"
        :registrationTypescript="typescriptTip"
        :init="editorInit"
      />
    </div>

    <div class="bottom">
      <div style="width: 49.5%">
        <div class="bottom-title">
          <div class="bottom-title-text">{{ $t('Parsing.index.217769-8') }}</div>
          <div class="bottom-title-topic">
            <template v-if="instanceStore.current.transport === 'MQTT'">
              <div style="margin-right: 5px">Topic:</div>
              <a-auto-complete
                :placeholder="$t('Parsing.index.217769-9')"
                style="width: 300px"
                :options="topicList"
                :allowClear="true"
                :filterOption="filterOption"
                v-model:value="topic"
              />
            </template>
            <template v-else>
              <div style="margin-right: 5px">URL:</div>
              <a-input :placeholder="$t('Parsing.index.217769-10')" v-model:value="url" style="width: 300px" />
            </template>
          </div>
        </div>
        <a-textarea
          :rows="5"
          placeholder="// 二进制数据以0x开头的十六进制输入，字符串数据输入原始字符串"
          style="margin-top: 10px"
          v-model:value="simulation"
        />
      </div>
      <div style="width: 49.5%">
        <div class="bottom-title">
          <div class="bottom-title-text">{{ $t('Parsing.index.217769-11') }}</div>
        </div>
        <a-textarea :value="resultDisplay" :readonly="true" :autoSize="{ minRows: 5 }" :style="resStyle" />
      </div>
    </div>

    <div class="script-actions">
      <a-button v-if="loading" @click="cancelTest">{{ $t('ModbusMapping.ui.cancel') }}</a-button>
      <j-permission-button
        type="primary"
        hasPermission="device/Instance:update"
        :loading="loading"
        :disabled="isDisabled"
        @click="debug()"
        :tooltip="{ title: $t('Parsing.index.217769-12') }"
      >
        {{ $t('Parsing.index.217769-13') }}
      </j-permission-button>
    </div>
  </div>
</template>

<script setup lang="ts">
defineOptions({ name: 'ScriptTransparentCodec' })
import { useDeviceScriptCodec, DeviceScriptCodecProps, type DeviceScriptCodecEvents } from './useDeviceScriptCodec'
const props = defineProps<DeviceScriptCodecProps>()
const emit = defineEmits<DeviceScriptCodecEvents>()
const {
  message,
  saveCodec,
  savingConfig,
  $t,
  el,
  toggle,
  instanceStore,
  topTitle,
  readOnly,
  url,
  topic,
  topicList,
  simulation,
  loading,
  editorValue,
  typescriptTip,
  color,
  resStyle,
  filterOption,
  isDisabled,
  resultDisplay,
  editorInit,
  rest,
  debug,
  error,
  retry,
  cancelTest,
} = useDeviceScriptCodec(props, emit)
defineExpose({ saveCodec, savingConfig, readOnly })
</script>

<style scoped lang="less" src="./DeviceScriptCodec.less"></style>
