<template>
  <div class="access-guide">
    <a-alert v-if="error" type="error" :message="error" show-icon>
      <template #action
        ><a-button size="small" @click="retry">{{ $t('LatestValue.help.retry') }}</a-button></template
      >
    </a-alert>
    <a-alert v-if="auxiliaryError" type="warning" :message="auxiliaryError" show-icon>
      <template #action
        ><a-button size="small" @click="retry">{{ $t('LatestValue.help.retry') }}</a-button></template
      >
    </a-alert>
    <j-empty v-if="empty && !loading && !error">
      <template #description>
        <span>{{ $t('InstanceDeviceAccess.952800-9') }}</span>
      </template>
    </j-empty>
    <a-spin v-else :spinning="loading">
      <div v-if="pluginOnly">
        <a-button type="link" @click="jumpProduct">
          {{ $t('InstanceDeviceAccess.952800-8') }}
        </a-button>
      </div>

      <template v-else-if="access?.id">
        <div class="access-guide-layout" :class="{ 'access-guide-layout--with-doc': showProtocolDoc }">
          <!-- 左侧：接入方式 / 接入地址 / 配置 / 身份 -->
          <div class="access-guide-main">
            <a-list class="access-item-list" item-layout="vertical" :split="true" size="small">
              <a-list-item class="access-list-item">
                <a-list-item-meta>
                  <template #title>
                    <div class="access-meta-title">
                      <div class="title-before" aria-hidden="true" />
                      <span>{{ $t('DeviceAccess.index.594346-4') }}</span>
                    </div>
                  </template>
                  <template #description>
                    <div class="item-style">
                      <div>{{ access?.name }}</div>
                      <div>{{ access?.description || providerDesc }}</div>
                    </div>
                  </template>
                </a-list-item-meta>
              </a-list-item>

              <a-list-item class="access-list-item">
                <a-list-item-meta>
                  <template #title>
                    <div class="access-meta-title">
                      <div class="title-before" aria-hidden="true" />
                      <span>{{ $t('InstanceDeviceAccess.itemAccessAddress') }}</span>
                    </div>
                  </template>
                  <template #description>
                    <div v-if="(access?.channelInfo?.addresses?.length || 0) > 0">
                      <div v-for="addr in access?.channelInfo?.addresses" :key="addr.address">
                        <a-badge :color="addr.health === -1 ? 'red' : 'green'" :text="addr.address" />
                      </div>
                    </div>
                    <div v-else>
                      {{ $t('DeviceAccess.index.594346-8') }}
                    </div>
                  </template>
                </a-list-item-meta>
              </a-list-item>

              <Config variant="item" @saved="onConfigSaved" />
              <Principal variant="item" ref="principalRef" />
            </a-list>
          </div>

          <!-- 右侧：设备接入详情返回的 Markdown 说明 -->
          <aside v-if="showProtocolDoc" class="access-guide-doc">
            <div class="access-guide-doc__sticky">
              <div class="access-guide-doc__title">
                {{ $t('InstanceDeviceAccess.952800-34') }}
              </div>
              <div ref="protocolDocBodyRef" class="access-guide-doc__body" @click="onProtocolDocClick">
                <MarkdownPreview :content="protocolDocument" />
              </div>
            </div>
          </aside>
        </div>
      </template>
    </a-spin>
  </div>
</template>

<script setup lang="ts">
import { MarkdownPreview } from '@jetlinks-web-core/components'
import Config from '../Info/components/Config/index.vue'
import Principal from '../Info/components/Principal/index.vue'
import { useInstanceAccessGuide } from './useInstanceAccessGuide'

const {
  $t,
  loading,
  error,
  auxiliaryError,
  retry,
  empty,
  pluginOnly,
  access,
  protocolDocument,
  principalRef,
  protocolDocBodyRef,
  showProtocolDoc,
  providerDesc,
  onProtocolDocClick,
  onConfigSaved,
  jumpProduct,
} = useInstanceAccessGuide()
</script>

<style lang="less" scoped src="./InstanceAccessGuide.less"></style>
