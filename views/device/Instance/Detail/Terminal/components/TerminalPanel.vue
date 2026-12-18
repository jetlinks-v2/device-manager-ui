<template>
  <div class="terminal-wrapper">
    <a-tabs
      v-model:activeKey="activeKey"
      type="editable-card"
      @edit="onEdit"
      :destroyInactiveTabPane="false"
      :animated="false"
      :forceRender="true"
    >
      <a-tab-pane v-for="tab in tabs" :key="tab.key" :tab="tab.title">
        <TerminalSession
          :ref="(el) => setSessionRef(el, tab.key)"
          :device-id="deviceId"
          :online="online"
          :active="activeKey === tab.key"
        />
      </a-tab-pane>
    </a-tabs>
  </div>
</template>

<script setup lang="ts">
import TerminalSession from './TerminalSession.vue'
import { useTerminalPanel, TerminalPanelProps } from './useTerminalPanel'
const props = defineProps<TerminalPanelProps>()

const { fitActiveSession,fitAfterVisible,tabs, activeKey, setSessionRef, onEdit } = useTerminalPanel(props)
defineExpose({fitActiveSession,fitAfterVisible})
</script>

<style scoped lang="less" src="./TerminalPanel.less"></style>
