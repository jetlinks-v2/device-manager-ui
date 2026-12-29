<template>
  <div class="browser-panel">
    <a-tabs
      v-model:activeKey="activeBrowserTabKey"
      type="editable-card"
      @edit="onBrowserTabEdit"
      :destroyInactiveTabPane="false"
      :animated="false"
      :forceRender="true"
    >
      <a-tab-pane v-for="tab in browserTabs" :key="tab.key" :tab="tab.title">
        <div class="browser-toolbar">
          <div class="browser-url-group">
            <a-auto-complete
              v-model:value="tab.inputUrl"
              :options="getBrowserHistoryOptions(tab.inputUrl)"
              :default-active-first-option="false"
              @select="(value: unknown) => onBrowserHistorySelect(tab.key, String(value))"
              class="browser-url-auto"
              style="width: 100%"
            >
              <a-input
                class="browser-url-input"
                :value="tab.inputUrl"
                :placeholder="$t('Terminal.index.remote-2')"
                @update:value="(value) => onBrowserInputChange(tab.key, value)"
                @focus="onBrowserInputFocus(tab.key)"
                @blur="onBrowserInputBlur(tab.key)"
                @keydown.enter.prevent="handleOpenBrowser(tab.key)"
              />
            </a-auto-complete>
            <a-button
              class="browser-url-visit"
              size="small"
              type="primary"
              :loading="tab.loading"
              @click="handleOpenBrowser(tab.key)"
            >
              {{ $t('Terminal.index.remote-3') }}
            </a-button>
          </div>
          <div class="browser-toolbar-actions">
            <a-button size="small" :loading="tab.loading" @click="handleOpenNewWindow(tab.key)">
              {{ $t('Terminal.index.remote-8') }}
            </a-button>
            <a-button size="small" type="link" @click="clearBrowserHistory">
              {{ $t('Terminal.index.remote-19') }}
            </a-button>
          </div>
        </div>
        <div class="browser-content">
          <div v-if="showBrowserMask(tab)" class="browser-mask">
            <div class="browser-mask-title">{{ $t('Terminal.index.remote-9') }}</div>
            <div class="browser-mask-desc">{{ $t('Terminal.index.remote-10') }}</div>
          </div>
          <div v-else-if="tab.error" class="browser-empty">
            <CloudEmpty :description="tab.error" />
          </div>
          <iframe
            v-else
            :key="tab.frameRenderKey"
            :ref="(el) => setBrowserIframeRef(el, tab.key)"
            :src="tab.frameUrl"
            class="browser-iframe"
            @load="handleBrowserFrameLoad(tab.key)"
          />
        </div>
      </a-tab-pane>
    </a-tabs>
  </div>
</template>

<script setup lang="ts">

import { useBrowserPanel, BrowserPanelProps } from './useBrowserPanel'
const props = defineProps<BrowserPanelProps>()

const { $t, browserTabs, activeBrowserTabKey, showBrowserMask, getBrowserHistoryOptions, onBrowserTabEdit, setBrowserIframeRef, clearBrowserHistory, onBrowserInputFocus, onBrowserInputBlur, onBrowserInputChange, onBrowserHistorySelect, handleOpenBrowser, handleOpenNewWindow, handleBrowserFrameLoad } = useBrowserPanel(props)
</script>

<style scoped lang="less" src="./BrowserPanel.less"></style>
