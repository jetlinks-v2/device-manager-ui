<template>
    <div class="property-box">
        <div class="property-box-left">
            <a-input-search
                v-model:value="value"
                :placeholder="$t('Running.index.376017-0')"
                style="width: 200px; margin-bottom: 10px"
                @search="onSearch"
                :allowClear="true"
            />
            <a-tabs
                tab-position="left"
                style="height: calc(100% - 32px)"
                v-if="tabList.length"
                v-model:activeKey="activeKey"
                :tabBarStyle="{ width: '200px' }"
                @change="tabChange"
            >
                <a-tab-pane v-for="i in tabList" :key="i.key">
                    <template #tab>
                        <a-tooltip>
                            <template #title>
                                {{ i.tab }}
                            </template>
                            <div style="max-width: 150px" class="tabTitle">
                                {{ i.tab }}
                            </div>
                        </a-tooltip>
                    </template>
                </a-tab-pane>
            </a-tabs>
            <JEmpty v-else style="margin: 180px 0" />
        </div>
        <div class="property-box-right">
            <a-alert
                v-if="showNoneStorageTip"
                type="warning"
                show-icon
                class="property-box-right__storage-alert"
            >
                <template #message>
                    <span>
                        {{ $t('Running.index.storagePolicyNonePrefix') }}
                        <button
                            v-if="canJumpProductConfig"
                            type="button"
                            class="property-box-right__storage-link"
                            @click="jumpProductConfig"
                        >
                            {{ $t('Running.index.storagePolicyLink') }}
                        </button>
                        <span v-else>{{ $t('Running.index.storagePolicyLink') }}</span>
                        {{ $t('Running.index.storagePolicyNoneSuffix') }}
                    </span>
                </template>
            </a-alert>
            <div class="property-box-right__content">
                <Event v-if="type === 'event'" :data="data" :key="activeKey"/>
                <Property v-else-if="type === 'property'" :data="properties" />
                <JEmpty v-else style="margin: 220px 0" />
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
import Event from './Event/index.vue'
import Property from './Property/index.vue'
import { useDeviceRunningTabs } from './useDeviceRunningTabs'
const { activeKey, type, data, value, tabList, properties, canJumpProductConfig, tabChange,
  showNoneStorageTip, onSearch, jumpProductConfig } = useDeviceRunningTabs()
</script>

<style lang="less" scoped>
.property-box {
    display: flex;
    height: 100%;

    .property-box-left {
        width: 200px;
      height: 100%;
    }
    .property-box-right {
        flex: 1;
        min-width: 0;
        height: 100%;
        display: flex;
        flex-direction: column;
        min-height: 0;

      &__storage-alert {
        margin-bottom: 16px;
      }

      &__storage-link {
        padding: 0;
        border: 0;
        background: transparent;
        font: inherit;
        color: #1677ff;
        cursor: pointer;
        text-decoration: underline;
      }

      &__content {
        flex: 1;
        min-height: 0;
      }

      :deep(.ant-spin-nested-loading) {
        height: 100%;
        .ant-spin-container {
          height: 100%;
        }
      }
    }
}
.tabTitle {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
</style>
