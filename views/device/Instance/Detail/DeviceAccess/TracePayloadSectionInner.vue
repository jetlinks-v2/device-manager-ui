<template>
  <div class="payload-section-inner">
    <!-- 设备消息 + 物模型：只读分块，避免表格 / Descriptions 表单感 -->
    <div
      v-if="
        section.deviceInfo &&
          (sectionModes[sIdx] ?? 'structured') === 'structured' &&
          canStructured(section)
      "
      class="payload-structured"
    >
      <template v-if="isPropertyRelatedMessage(section.deviceInfo)">
        <div class="sect-hd">{{ t('InstanceDeviceAccess.payloadView.properties') }}</div>
        <div
          v-if="structuredSummary"
          class="trace-structured-lede"
        >{{ structuredSummary }}</div>
        <ul
          v-if="propertyTableRows(section.deviceInfo).length"
          class="trace-kv-list trace-kv-list--props"
        >
          <li
            v-for="row in propertyTableRows(section.deviceInfo)"
            :key="row.key"
            class="trace-kv-item"
            :class="{ 'trace-kv-item--extra': !row.inModel }"
          >
            <div class="trace-kv-item__meta">
              <template v-if="row.inModel">
                <template v-if="row.name !== row.id">
                  <span class="trace-kv-item__name">{{ row.name }}</span>
                  <code class="trace-kv-item__id">{{ row.id }}</code>
                </template>
                <code
                  v-else
                  class="trace-kv-item__id trace-kv-item__id--solo"
                >{{ row.id }}</code>
              </template>
              <template v-else>
                <code class="trace-kv-item__id trace-kv-item__id--solo">{{ row.id }}</code>
                <a-tag
                  color="warning"
                  class="trace-kv-item__badge"
                  :title="t('InstanceDeviceAccess.payloadView.propertyNotInModelTip')"
                >
                  {{ t('InstanceDeviceAccess.payloadView.propertyNotInModel') }}
                </a-tag>
              </template>
            </div>
            <div class="trace-kv-item__val">{{ row.value }}</div>
          </li>
        </ul>
        <div
          v-else-if="section.deviceInfo.propertyIds?.length"
          class="property-ids"
        >
          <a-tag
            v-for="pid in section.deviceInfo.propertyIds"
            :key="pid"
            :color="isPropertyDefinedInModel(pid) ? 'default' : 'warning'"
            :title="
              isPropertyDefinedInModel(pid)
                ? undefined
                : t('InstanceDeviceAccess.payloadView.propertyNotInModelTip')
            "
          >
            {{ propertyDisplayName(pid) }}
            <span class="id-sub">({{ pid }})</span>
          </a-tag>
        </div>
      </template>

      <template v-else-if="isFunctionRelatedMessage(section.deviceInfo)">
        <div class="sect-hd">{{ t('InstanceDeviceAccess.payloadView.function') }}</div>
        <div
          v-if="structuredSummary"
          class="trace-structured-lede"
        >{{ structuredSummary }}</div>
        <section class="trace-read-block">
          <div
            v-if="section.deviceInfo.functionId"
            class="trace-read-line"
          >
            <span class="trace-read-line__k">{{ t('InstanceDeviceAccess.payloadView.functionId') }}</span>
            <span class="trace-read-line__v">
              {{ functionDisplayName(section.deviceInfo.functionId) }}
              <code class="id-inline">({{ section.deviceInfo.functionId }})</code>
            </span>
          </div>
          <div
            v-if="section.deviceInfo.inputs != null"
            class="trace-read-chunk"
          >
            <div class="trace-read-chunk__lbl">{{ t('InstanceDeviceAccess.payloadView.inputs') }}</div>
            <pre class="trace-read-chunk__pre">{{ formatValue(section.deviceInfo.inputs) }}</pre>
          </div>
          <div
            v-if="section.deviceInfo.output != null"
            class="trace-read-chunk"
          >
            <div class="trace-read-chunk__lbl">{{ t('InstanceDeviceAccess.payloadView.output') }}</div>
            <pre class="trace-read-chunk__pre">{{ formatValue(section.deviceInfo.output) }}</pre>
          </div>
        </section>
      </template>

      <template v-else-if="isEventRelatedMessage(section.deviceInfo)">
        <div class="sect-hd">{{ t('InstanceDeviceAccess.payloadView.event') }}</div>
        <div
          v-if="structuredSummary"
          class="trace-structured-lede"
        >{{ structuredSummary }}</div>
        <section class="trace-read-block">
          <div
            v-if="section.deviceInfo.event"
            class="trace-read-line"
          >
            <span class="trace-read-line__k">{{ t('InstanceDeviceAccess.payloadView.eventId') }}</span>
            <span class="trace-read-line__v">
              {{ eventDisplayName(section.deviceInfo.event) }}
              <code class="id-inline">({{ section.deviceInfo.event }})</code>
            </span>
          </div>
          <div
            v-if="section.deviceInfo.data != null"
            class="trace-read-chunk"
          >
            <div class="trace-read-chunk__lbl">{{ t('InstanceDeviceAccess.payloadView.eventData') }}</div>
            <pre class="trace-read-chunk__pre">{{ formatValue(section.deviceInfo.data) }}</pre>
          </div>
        </section>
      </template>

      <div v-else class="fallback-json">
        <pre class="wf-pre json-pre">{{ prettyJson(section.parsed) }}</pre>
      </div>
    </div>

    <!-- Hex: dump 原样 vs 字节流 -->
    <div
      v-else-if="section.format === 'hex_dump' && (hexModes[sIdx] ?? 'dump') === 'stream'"
      class="payload-hex-stream"
    >
      <pre class="wf-pre hex-stream-pre">{{ hexStreamText(section.raw) }}</pre>
    </div>

    <!-- JSON 非设备消息 -->
    <div v-else-if="section.format === 'json' && section.parsed != null" class="payload-json">
      <pre class="wf-pre json-pre">{{ prettyJson(section.parsed) }}</pre>
    </div>

    <!-- 默认：原始文本；可解析为 JSON 时做 pretty -->
    <div v-else class="payload-raw">
      <pre class="wf-pre">{{ displayRawPretty(section.raw) }}</pre>
    </div>
  </div>
</template>

<script setup lang="ts">

import { useTracePayloadSectionInner, TracePayloadSectionInnerProps } from './useTracePayloadSectionInner'
const props = defineProps<TracePayloadSectionInnerProps>()

const { t, sectionModes, hexModes, propertyTableRows, propertyDisplayName, isPropertyDefinedInModel, functionDisplayName, eventDisplayName, formatValue, prettyJson, displayRawPretty, hexStreamText, canStructured, isPropertyRelatedMessage, isFunctionRelatedMessage, isEventRelatedMessage, structuredSummary } = useTracePayloadSectionInner(props)
</script>

<style lang="less" scoped src="./TracePayloadSectionInner.less"></style>
