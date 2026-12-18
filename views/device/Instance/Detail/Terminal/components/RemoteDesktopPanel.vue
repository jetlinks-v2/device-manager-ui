<template>
  <div class="remote-desktop-panel">
    <div ref="contentRef" class="remote-desktop-content">
      <div v-if="!online" class="remote-desktop-mask">
        <div class="remote-desktop-mask-title">{{ $t('Terminal.index.remote-31') }}</div>
      </div>
      <div
        v-show="online"
        ref="screenContainerRef"
        class="remote-desktop-screen"
        :class="{ 'is-scroll-mode': viewMode === 'scroll' && connected }"
      />
      <!-- 未连接：画面中上部展示地址与连接 -->
      <div v-if="online && !connected" class="addr-os-panel">
        <div class="addr-os-card">
          <div class="addr-os-header">
            <div class="addr-os-avatar">
              <AIcon type="DesktopOutlined" />
            </div>
            <span class="addr-os-title">{{ $t('Terminal.index.remote-51') }}</span>
          </div>
          <div class="addr-os-row">
            <input
              v-model.trim="vncHost"
              type="text"
              class="addr-os-input"
              :placeholder="$t('Terminal.index.remote-26')"
              :disabled="connecting"
              autocomplete="off"
              spellcheck="false"
            />
            <span class="addr-os-sep">:</span>
            <input
              v-model.number="vncPort"
              type="number"
              min="1"
              max="65535"
              class="addr-os-input addr-os-port"
              :placeholder="$t('Terminal.index.remote-27')"
              :disabled="connecting"
            />
          </div>
          <div v-if="connectionError" class="addr-os-error" role="alert">
            {{ connectionError }}
          </div>
          <div class="addr-os-footer">
            <a-tooltip :title="$t('Terminal.index.remote-48')">
              <button type="button" class="addr-os-icon-btn" tabindex="-1">
                <AIcon type="QuestionCircleOutlined" />
              </button>
            </a-tooltip>
            <button
              type="button"
              class="addr-os-btn addr-os-btn-primary"
              :disabled="!canConnect || connecting"
              @click="handleConnect"
            >
              {{ connecting ? '…' : $t('Terminal.index.remote-28') }}
            </button>
          </div>
        </div>
      </div>
      <!-- 已连接：右上角单按钮，按住拖动 / 点击展开（全屏、缩放、关闭） -->
      <div
        v-if="online && connected"
        ref="dockRef"
        class="remote-desktop-dock"
        :style="dockStyle"
      >
        <a-tooltip :title="dockExpanded ? $t('Terminal.index.remote-57') : $t('Terminal.index.remote-56')">
          <button
            type="button"
            class="dock-trigger"
            @pointerdown="onDockPointerDown"
            @click.prevent
          >
            <AIcon :type="dockExpanded ? 'MenuFoldOutlined' : 'ControlOutlined'" />
          </button>
        </a-tooltip>
        <Transition name="dock-slide">
          <div v-show="dockExpanded" class="dock-panel" @pointerdown.stop>
            <div class="dock-toolbar" role="toolbar">
              <div class="dock-toolbar-group">
                <a-tooltip :title="$t('Terminal.index.remote-46-hint')">
                  <button
                    type="button"
                    class="screen-tool-btn"
                    :class="{ 'is-active': viewMode === 'fit' }"
                    :aria-pressed="viewMode === 'fit'"
                    @click="viewMode = 'fit'"
                  >
                    <AIcon type="ExpandOutlined" />
                  </button>
                </a-tooltip>
                <a-tooltip :title="$t('Terminal.index.remote-47-hint')">
                  <button
                    type="button"
                    class="screen-tool-btn"
                    :class="{ 'is-active': viewMode === 'scroll' }"
                    :aria-pressed="viewMode === 'scroll'"
                    @click="viewMode = 'scroll'"
                  >
                    <AIcon type="BorderOuterOutlined" />
                  </button>
                </a-tooltip>
              </div>
              <span class="dock-toolbar-divider" aria-hidden="true" />
              <div class="dock-toolbar-group">
                <a-tooltip :title="isFullscreen ? $t('Terminal.index.remote-42') : $t('Terminal.index.remote-41')">
                  <button type="button" class="screen-tool-btn" @click="toggleFullscreen">
                    <AIcon :type="isFullscreen ? 'FullscreenExitOutlined' : 'FullscreenOutlined'" />
                  </button>
                </a-tooltip>
                <a-tooltip :title="$t('Terminal.index.remote-52')">
                  <button
                    type="button"
                    class="screen-tool-btn screen-tool-btn-close"
                    :disabled="disconnecting"
                    @click="handleDisconnect"
                  >
                    <AIcon type="CloseOutlined" />
                  </button>
                </a-tooltip>
              </div>
            </div>
          </div>
        </Transition>
      </div>
      <!-- 认证：覆盖在远程画面上，样式接近系统登录 -->
      <Transition name="auth-fade">
        <div
          v-if="authModalVisible && online"
          class="auth-os-overlay"
          role="dialog"
          aria-modal="true"
          @keydown.esc.prevent="cancelCredentials"
        >
          <div class="auth-os-backdrop" />
          <div class="auth-os-card">
            <div class="auth-os-avatar-wrap">
              <div class="auth-os-avatar">
                <AIcon type="DesktopOutlined" />
              </div>
            </div>
            <div class="auth-os-title">{{ $t('Terminal.index.remote-35') }}</div>
            <p class="auth-os-desc">{{ $t('Terminal.index.remote-36') }}</p>
            <div class="auth-os-fields">
              <input
                v-if="needUsername"
                v-model="authUsername"
                type="text"
                class="auth-os-input"
                :placeholder="$t('Terminal.index.remote-37')"
                autocomplete="username"
                @keydown.enter.prevent="focusPasswordOrSubmit"
              />
              <input
                v-if="needPassword"
                ref="authPasswordInputRef"
                v-model="authPassword"
                type="password"
                class="auth-os-input"
                :placeholder="$t('Terminal.index.remote-38')"
                autocomplete="current-password"
                @keydown.enter.prevent="submitCredentials"
              />
            </div>
            <div class="auth-os-actions">
              <button type="button" class="auth-os-btn auth-os-btn-secondary" @click="cancelCredentials">
                {{ $t('Terminal.index.remote-43') }}
              </button>
              <button
                type="button"
                class="auth-os-btn auth-os-btn-primary"
                :disabled="authSubmitting"
                @click="submitCredentials"
              >
                {{ authSubmitting ? '…' : $t('Terminal.index.remote-44') }}
              </button>
            </div>
          </div>
        </div>
      </Transition>
    </div>
  </div>
</template>

<script setup lang="ts">

import { useRemoteDesktopPanel, RemoteDesktopPanelProps } from './useRemoteDesktopPanel'
const props = defineProps<RemoteDesktopPanelProps>()

const { $t, dockRef, dockExpanded, dockStyle, vncHost, vncPort, connecting, disconnecting, connected, connectionError, authModalVisible, authSubmitting, authUsername, authPassword, screenContainerRef, contentRef, authPasswordInputRef, isFullscreen, viewMode, needUsername, needPassword, onDockPointerDown, canConnect, focusPasswordOrSubmit, submitCredentials, cancelCredentials, handleConnect, handleDisconnect, toggleFullscreen } = useRemoteDesktopPanel(props)
</script>

<style scoped lang="less" src="./RemoteDesktopPanel.less"></style>
