<template>
    <aside class="trace-debug">
      <a-alert v-if="error" type="error" show-icon :message="error" />
      <header class="trace-debug__head">
        <AIcon type="SendOutlined" aria-hidden="true" />
        <div>
          <strong>{{ $t('IotDeviceDetail.trace.remoteDebug') }}</strong>
          <span>{{ $t('IotDeviceDetail.trace.remoteDebugDesc') }}</span>
        </div>
      </header>

      <a-alert
        v-if="!isOnline"
        class="trace-debug__alert"
        type="warning"
        show-icon
        :message="$t('IotDeviceDetail.trace.commandOfflineWarning')"
      />

      <a-segmented
        v-model:value="mode"
        class="trace-debug__mode"
        block
        size="small"
        :options="modeOptions"
      >
        <template #label="{ value }">
          <span>{{ modeOptions.find(option => option.value === value)?.label }}<span @click.stop.prevent @keydown.stop @keyup.stop><DocumentHelp code="iot-user-device-list" :help-key="`debug.${value}`" /></span></span>
        </template>
      </a-segmented>

      <div class="trace-debug__body">
        <div v-if="!isOnline" class="trace-debug__offline">
          {{ $t('IotDeviceDetail.trace.offlineCommandTip') }}
        </div>

        <CloudEmpty
          v-else-if="!hasAnyCapability"
          :description="$t('IotDeviceDetail.trace.emptyCapability')"
        />

        <a-form v-else layout="vertical" class="trace-debug-form">
          <template v-if="mode === 'read'">
            <a-form-item :label="$t('IotDeviceDetail.trace.property')">
              <a-select
                v-model:value="readPropertyIds"
                mode="multiple"
                allow-clear
                :options="readPropertyOptions"
                :placeholder="$t('IotDeviceDetail.trace.selectReadProperty')"
              />
            </a-form-item>
          </template>

          <template v-else-if="mode === 'write'">
            <a-form-item :label="$t('IotDeviceDetail.trace.property')">
              <a-select
                v-model:value="writePropertyId"
                allow-clear
                :options="writePropertyOptions"
                :placeholder="$t('IotDeviceDetail.trace.selectWriteProperty')"
                @change="onWritePropertyChange"
              />
            </a-form-item>
            <a-form-item :label="$t('IotDeviceDetail.trace.value')">
              <a-select
                v-if="writeValueOptions?.length"
                :value="selectInputValue(writeValue)"
                :options="selectInputOptions(writeValueOptions)"
                @change="setWriteSelection"
                :placeholder="$t('IotDeviceDetail.trace.selectPropertyValue')"
              />
              <a-switch
                v-else-if="writeValueType === 'boolean'"
                :checked="booleanInputValue(writeValue)" @change="setWriteValue"
              />
              <a-input-number
                v-else-if="isNumberType(writeValueType)"
                :value="numericInputValue(writeValue)" @update:value="setWriteValue"
                style="width: 100%"
              />
              <a-textarea
                v-else-if="writeValueType === 'object' || writeValueType === 'array'"
                :value="textInputValue(writeValue)" @update:value="setWriteValue"
                :rows="4"
                :placeholder="$t('IotDeviceDetail.trace.inputJson')"
              />
              <a-input
                v-else
                :value="textInputValue(writeValue)" @update:value="setWriteValue"
                :placeholder="$t('IotDeviceDetail.trace.inputPropertyValue')"
              />
            </a-form-item>
          </template>

          <template v-else>
            <a-form-item :label="$t('IotDeviceDetail.trace.function')">
              <a-select
                v-model:value="functionId"
                allow-clear
                :options="functionOptions"
                :placeholder="$t('IotDeviceDetail.trace.selectFunction')"
                @change="onFunctionChange"
              />
            </a-form-item>
            <a-segmented
              v-if="selectedFunction"
              v-model:value="invokeInputMode"
              class="trace-debug__invoke-mode"
              size="small"
              :options="invokeModeOptions"
            />
            <template v-if="selectedFunction && invokeInputMode === 'form'">
              <a-form-item
                v-for="input in invokeInputDefs"
                :key="input.id"
                :label="input.name || input.id"
                :required="Boolean(input.expands?.required)"
              >
                <a-select
                  v-if="getValueOptions(input.valueType)?.length"
                  :value="selectInputValue(invokeFormValues[input.id])"
                  :options="selectInputOptions(getValueOptions(input.valueType))"
                  @change="setFunctionSelection(input.id, $event, input.valueType)"
                  allow-clear
                />
                <a-switch
                  v-else-if="input.valueType?.type === 'boolean'"
                  :checked="booleanInputValue(invokeFormValues[input.id])" @change="invokeFormValues[input.id] = $event"
                />
                <a-input-number
                  v-else-if="isNumberType(input.valueType?.type)"
                  :value="numericInputValue(invokeFormValues[input.id])" @update:value="invokeFormValues[input.id] = $event"
                  style="width: 100%"
                />
                <a-textarea
                  v-else-if="input.valueType?.type === 'object' || input.valueType?.type === 'array'"
                  :value="textInputValue(invokeFormValues[input.id])" @update:value="invokeFormValues[input.id] = $event"
                  :rows="3"
                  :placeholder="$t('IotDeviceDetail.trace.inputJson')"
                />
                <a-input
                  v-else
                  :value="textInputValue(invokeFormValues[input.id])" @update:value="invokeFormValues[input.id] = $event"
                />
              </a-form-item>
            </template>
            <a-form-item v-else-if="selectedFunction" :label="$t('IotDeviceDetail.trace.inputParamsJson')">
              <a-textarea
                v-model:value="invokeJsonText"
                :rows="8"
                spellcheck="false"
              />
            </a-form-item>
          </template>
        </a-form>
      </div>

      <footer class="trace-debug__foot">
        <a-button
          type="primary"
          block
          :loading="loading"
          :disabled="!canSend"
          @click="send"
        >
          {{ $t('IotDeviceDetail.trace.sendCommand') }}
        </a-button>
        <div v-if="invokeResult" class="trace-debug-result" :data-success="invokeResult.success">
          <strong>{{ invokeResult.success ? $t('IotDeviceDetail.trace.sendSuccess') : $t('IotDeviceDetail.trace.sendFailed') }}</strong>
          <span>{{ invokeResult.time }}</span>
          <a-button
            v-if="invokeResult.messageId"
            type="default"
            size="small" class="shell-compact-action"
            @click="emit('focus', invokeResult.messageId)"
          >
            {{ $t('IotDeviceDetail.trace.viewTrace') }}
          </a-button>
          <pre>{{ invokeResult.payload }}</pre>
        </div>
      </footer>
    </aside>


</template>
<script setup lang="ts">
import DocumentHelp from '@jetlinks-web-core/components/DocumentHelp'
import { useIotDeviceTraceDebug } from './useIotDeviceTraceDebug'
import type { TraceProps } from './iotDeviceTrace.types'
const props = defineProps<Pick<TraceProps,'device'|'properties'|'commands'>>()
const emit = defineEmits<{focus: [messageId: string]}>()
const { error, textInputValue, numericInputValue, booleanInputValue, selectInputValue, selectInputOptions, setWriteValue, setWriteSelection, setFunctionSelection, $t, mode, readPropertyIds, writePropertyId, writeValue, functionId, invokeInputMode, invokeFormValues, invokeJsonText, modeOptions, invokeModeOptions, isOnline, readPropertyOptions, writePropertyOptions, functionOptions, selectedFunction, invokeInputDefs, writeValueType, writeValueOptions, hasAnyCapability, getValueOptions, isNumberType, onWritePropertyChange, onFunctionChange, loading, canSend, invokeResult, send } = useIotDeviceTraceDebug(props)
</script>
<style scoped src="./IotDeviceTraceTab.css"></style>
