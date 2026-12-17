<template>
  <div class="trace-payload-viewer">
    <div
      v-for="(section, sIdx) in sections"
      :key="sIdx"
      class="payload-section"
      :class="{ 'payload-text-frame': toolbarMode === 'minimal' }"
    >
      <div
        v-if="toolbarMode === 'full' || sectionNeedsChrome(section)"
        :class="toolbarMode === 'full' ? 'payload-toolbar' : 'payload-text-frame__head'"
      >
        <a-space wrap size="small">
          <a-tag v-if="toolbarMode === 'full'" :color="formatTagColor(section.format)">{{ formatLabel(section.format) }}</a-tag>
          <template v-if="canStructured(section)">
            <a-tag v-if="showErrorHint" color="error">{{ $t('InstanceDeviceAccess.952800-22') }}</a-tag>
            <a-tooltip v-if="showErrorHint && errorText" :title="errorText">
              <span class="payload-error-text">{{ errorText }}</span>
            </a-tooltip>
            <span v-if="showErrorHint" class="payload-sep">|</span>
            <a-segmented
              size="small"
              :value="sectionModes[sIdx] ?? 'structured'"
              :options="segmentOptions"
              @update:value="setSectionMode(sIdx, $event as 'structured' | 'raw')"
            />
          </template>
          <a-segmented
            v-else-if="section.format === 'hex_dump'"
            size="small"
            :value="hexModes[sIdx] ?? 'dump'"
            :options="hexSegmentOptions"
            @update:value="setHexMode(sIdx, $event as 'dump' | 'stream')"
          />
          <a-button v-if="toolbarMode === 'full'" type="text" size="small" class="copy-btn" @click="copySection(section.raw)">
            <CopyOutlined />
            {{ $t('InstanceDeviceAccess.payloadView.copy') }}
          </a-button>
        </a-space>
      </div>
      <div v-if="section.truncated" class="payload-truncated-hint">
        {{ $t('InstanceDeviceAccess.payloadView.truncated') }}
      </div>
      <div :class="{ 'payload-text-frame__body': toolbarMode === 'minimal' }">
        <a-button
          v-if="toolbarMode === 'minimal'"
          type="text"
          size="small"
          class="payload-text-frame__copy-float"
          :title="$t('InstanceDeviceAccess.payloadView.copy')"
          :aria-label="$t('InstanceDeviceAccess.payloadView.copy')"
          @click="copySection(section.raw)"
        >
          <CopyOutlined />
        </a-button>
        <PayloadSectionInner :section="section" :s-idx="sIdx" />
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import PayloadSectionInner from './TracePayloadSectionInner.vue'
import { CopyOutlined } from '@ant-design/icons-vue'
import { MAX_TRACE_PAYLOAD_CHARS } from './tracePayloadFormat'
import { useTracePayloadViewer } from './composables/useTracePayloadViewer'

const props = withDefaults(
  defineProps<{
    content: string
    maxChars?: number
    hasError?: boolean
    errorText?: string
    /** full：类型+复制+切换；minimal：顶栏仅切换，复制悬浮在正文区右上角 */
    toolbarMode?: 'full' | 'minimal'
  }>(),
  { maxChars: MAX_TRACE_PAYLOAD_CHARS, toolbarMode: 'full', hasError: false, errorText: '' },
)

const {
  $t, sections, sectionModes, hexModes, setSectionMode, setHexMode, segmentOptions,
  hexSegmentOptions, showErrorHint, formatTagColor, formatLabel, canStructured,
  sectionNeedsChrome, copySection,
} = useTracePayloadViewer(props)
</script>

<style lang="less" scoped src="./TracePayloadViewer.less"></style>
