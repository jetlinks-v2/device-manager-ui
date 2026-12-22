<template>
  <div class="terminal-panel">
    <div class="terminal" ref="terminalRef"></div>
    <div v-if="!started" class="terminal-mask">
      <div class="terminal-mask-title">{{ $t('Terminal.index.remote-13') }}</div>
      <div class="terminal-mask-desc">{{ $t('Terminal.index.remote-14') }}</div>
      <a-button type="primary" :loading="starting" @click="startTerminal">
        {{ $t('Terminal.index.remote-15') }}
      </a-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useTerminalSession, TerminalSessionProps } from './useTerminalSession'
const props = defineProps<TerminalSessionProps>()

const { fitTerminal, $t, terminalRef, started, starting, startTerminal } = useTerminalSession(props)
defineExpose({ fitTerminal })
</script>

<style scoped lang="less" src="./TerminalSession.less"></style>
