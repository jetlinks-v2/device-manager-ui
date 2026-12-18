<template>

    <div class="container">
      <a-alert v-if="failed" type="error" show-icon :message="$t('Product.directory.loadFailed')"><template #action><a-button size="small" @click="model.handleRefresh">{{ $t('Product.directory.retry') }}</a-button></template></a-alert>
      <div class="header">
        <div>
          <a-switch :disabled="saving" v-model:checked="_checked" @change="onChange"/>
          <span class="header-action-text">{{ $t('Child.index.135369-0') }}</span>
          <span class="header-action-desc">{{ $t('Child.index.135369-1') }}</span>
        </div>
        <a-space>
          <a-button v-if="!_checked" :loading="saving" type="primary" @click="onSaveAll"
          >{{ $t('Child.index.135369-2') }}
          </a-button
          >
        </a-space>
      </div>
      <div class="content">
        <GatewayCloudMappingList :model="model" />
        <div class="fold">
          <div
              class="fold-item"
              :style="fold ? { left: '12px' } : { left: '8px' }"
              @click="onFold"
          >
            <AIcon
                :type="
                            fold ? 'CaretLeftOutlined' : 'CaretRightOutlined'
                        "
                style="font-size: 24px"
            />
          </div>
        </div>
        <div v-if="!fold" class="right">
          <div class="right-title">
            <span>{{ $t('Child.index.135369-13') }}</span>
            <ConditionFilter
                :columns="rightSearchColumns"
                @search="onRightSearch"
            />
          </div>
          <div class="right-list">
            <template v-if="edgeList.length">
              <a-spin :spinning="dropLoading">
                <div
                    v-for="item in edgeList"
                    class="right-item"
                    :draggable="true"
                    @dragstart="() => onStart(item)"
                    @click="onDetail(item)"
                >
                  <div class="item-header">
                    <div class="item-name"><j-ellipsis>{{ item.name }}</j-ellipsis></div>
<!--                    <div class="item-tag">节点名称XXXX</div>-->
                  </div>
                  <div class="item-info">
                                    <span>
                                        <j-ellipsis
                                        >ID:{{ item.id }}</j-ellipsis
                                        >
                                    </span>
                    <span
                        style="
                                            display: flex;
                                            align-items: center;
                                        "
                    >
                                        <j-ellipsis
                                        >{{ $t('Child.index.135369-15') }}{{
                                            item.productName
                                          }}</j-ellipsis
                                        >
                                        <AIcon
                                            v-if="item.masterProductId"
                                            type="CloudOutlined"
                                            style="
                                                color: #4096ff;
                                                margin-left: 3px;
                                            "
                                        />
                                    </span>
                    <span>
                                        <j-ellipsis
                                        >{{ $t('Child.index.135369-16') }}{{
                                            item.describe || '--'
                                          }}</j-ellipsis
                                        >
                                    </span>
                  </div>
                </div>
              </a-spin>
              <div class="right-pagination"></div>
            </template>
            <template v-else>
              <div style="margin-top: 30%">
                <j-empty>
                    <template #description>
                        <p>{{ $t('comm.table.empty') }}</p>
                        <span style="color: #999">请点击右上角「刷新按钮」，同步网关状态</span>
                    </template>
                </j-empty>
              </div>
            </template>
          </div>
          <div class="right-bottom">
            <AIcon type="CloudOutlined" style="color: #4096ff"/>
            <span style="color: #646c73; font-size: 12px">
                        {{ $t('Child.index.135369-17') }}
                    </span>
          </div>
        </div>
        <div v-else class="right-fold"></div>
      </div>
    </div>
        <Save v-if="!isSaaS && createVisible" @close="onClose" />
        <Bind
            v-if="bindVisible"
            :parentIds="parentIds"
            :title="$t('Child.index.135369-18')"
            @change="onClose"
        />
        <ActionModal
            v-if="actionRef.visible"
            :type="actionRef.type"
            :rows="actionRef.rows"
            :batch="actionRef.batch"
            :is-map="isMap"
            @close="onClose"
        />
<!--        <DeviceDetail-->
<!--            v-if="edgeVisible"-->
<!--            :data="edgeCurrent"-->
<!--            type="edge"-->
<!--            :edgeId="route.params.id"-->
<!--            @close="onDetailClose"-->
<!--        />-->
</template>

<script setup lang="ts">
import { reactive, toRefs } from 'vue'
import ConditionFilter from '@jetlinks-web-core/components/ConditionFilter'
import Bind from '../ChildDevice/BindChildDevice/index.vue'
import Save from './Save/index.vue'
import ActionModal from './actionModal.vue'
import GatewayCloudMappingList from './GatewayCloudMappingList.vue'
import { useGatewayChildMapping, type GatewayChildMappingProps } from './useGatewayChildMapping'
defineOptions({ name: 'Child' })
const props = defineProps<GatewayChildMappingProps>()
const model = useGatewayChildMapping(props)
const { $t, _checked, saving, onChange, onSaveAll, fold, onFold, rightSearchColumns, onRightSearch, edgeList, dropLoading, onStart, onDetail,
  isSaaS, createVisible, onClose, bindVisible, parentIds, actionRef, isMap, failed, loading } = toRefs(reactive(model))
defineExpose({ handleRefresh: model.handleRefresh, beforeLeave: model.TabsChange })
</script>

<style lang="less" scoped>
@import './index.less';
</style>
