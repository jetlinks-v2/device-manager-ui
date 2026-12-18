<template>
  <a-alert v-if="failed || trafficFailed" type="error" show-icon :message="$t('Product.directory.loadFailed')"><template #action><a-button size="small" @click="failed ? initialize() : retryTraffic()">{{ $t('Product.directory.retry') }}</a-button></template></a-alert>
  <a-skeleton v-if="detailLoading && !detail.id" active />
  <div v-else-if="cardId" class="iot-card-detail">
    <Save
      v-if="visible"
      :type="saveType"
      :data="current"
      @change="saveChange"
    />
    <a-row :gutter="[16, 16]">
      <a-col :span="24">
        <IotCardSummary :detail="detail" :deactivate-data="deactivateData" :marks="marks" @edit="openEdit" @pool="onClick" />
      </a-col>
      <a-col :span="24">
        <a-row :gutter="[16, 16]">
          <a-col :xs="24" :lg="16">
            <SectionCard
              class="iot-card-detail__section iot-card-detail__section--traffic"
              icon="LineChartOutlined"
              :title="$t('IotCard.index.369962-16')"
            >
              <template #actions>
                <TimeSelect
                  :type="'week'"
                  :quickBtnList="quickBtnList"
                  @change="getEcharts"
                  :isShowTime="false"
                />
              </template>
              <LineChart
                :showX="true"
                :showY="true"
                class="iot-card-detail__traffic-chart"
                :chartData="flowData"
              />
            </SectionCard>
          </a-col>
          <a-col :xs="24" :lg="8">
            <SectionCard
              class="iot-card-detail__section iot-card-detail__section--statistics"
              icon="BarChartOutlined"
              :title="$t('IotCard.index.369962-17')"
            >
              <template #actions>
                <a-button type="link" @click="onSyncRecord">{{ $t('Detail.index.427958-29') }}</a-button>
              </template>
              <div class="static-info">
                <div class="data-statistics-item">
                  <div class="flow-info">
                    <div class="label">
                      {{ $t('IotCard.index.369962-18') }}
                    </div>
                    <a-tooltip placement="bottomLeft">
                      <template #title>
                        <span>
                          {{ dayTotal }} M
                        </span>
                      </template>
                      <div class="value">
                        {{ dayTotal }}
                        <span class="unit">M</span>
                      </div>
                    </a-tooltip>
                  </div>
                  <LineChart
                    color="#FBA500"
                    :chartData="dayOptions"
                  />
                </div>
                <div class="data-statistics-item">
                  <div class="flow-info">
                    <div class="label">
                      {{ $t('IotCard.index.369962-19') }}
                    </div>
                    <a-tooltip placement="bottomLeft">
                      <template #title>
                        <span>
                          {{ monthTotal }}M
                        </span>
                      </template>
                      <div class="value">
                        {{ monthTotal }}
                        <span class="unit">M</span>
                      </div>
                    </a-tooltip>
                  </div>
                  <LineChart :chartData="monthOptions" />
                </div>
                <div class="data-statistics-item">
                  <div class="flow-info">
                    <div class="label">
                      {{ $t('IotCard.index.369962-20') }}
                    </div>
                    <a-tooltip placement="bottomLeft">
                      <template #title>
                        <span>
                          {{ yearTotal }} M
                        </span>
                      </template>
                      <div class="value">
                        {{ yearTotal }}
                        <span class="unit">M</span>
                      </div>
                    </a-tooltip>
                  </div>
                  <LineChart
                    color="#58E1D3"
                    :chartData="yearOptions"
                  />
                </div>
              </div>
            </SectionCard>
          </a-col>
        </a-row>
      </a-col>
      <a-col :span="24" v-if="detail.platformType?.value !== 'unicom'">
        <SectionCard
          class="iot-card-detail__section iot-card-detail__section--location"
          icon="EnvironmentOutlined"
          :title="$t('Detail.index.427958-30')"
        >
          <a-spin :spinning="loading">
            <div class="iot-card-detail__location-map">
              <RealTimeMap :marks="marks" :isShow="true"/>
              <div class="actions">
                <a-tooltip :title="$t('Detail.index.427958-31')">
                  <a-button type="primary" ghost @click="getPositions(cardId)">
                    <AIcon type="WifiOutlined"/>
                    {{ $t('Detail.index.427958-28') }}
                  </a-button>
                </a-tooltip>
              </div>
            </div>
          </a-spin>
        </SectionCard>
      </a-col>
    </a-row>
  </div>
  <JEmpty v-else-if="!failed"></JEmpty>
  <SyncRecord
      v-if="sync.visible"
      @close="sync.visible = false"
      :data="sync.data"
  />
</template>

<script setup lang="ts">
import Save from './Save.vue'
import TimeSelect from './TimeSelect.vue'
import LineChart from './LineChart.vue'
import RealTimeMap from './RealTimeMap.vue'
import SyncRecord from './SyncRecord/index.vue'
import IotCardSummary from './IotCardSummary.vue'
import { useIotCardDetail, type IotCardDetailProps } from './useIotCardDetail'
defineOptions({ name: 'CardDetail' })
const props = withDefaults(defineProps<IotCardDetailProps>(), { type: 'card' })
const { $t, cardId, visible, current, saveType, detail, marks, loading, detailLoading, failed, deactivateData, sync, flowData, dayOptions, monthOptions, yearOptions, dayTotal, monthTotal, yearTotal, quickBtnList, getEcharts, trafficFailed, retryTraffic, getPositions, openEdit, saveChange, onSyncRecord, onClick, initialize } = useIotCardDetail(props)
</script>
<style scoped lang="less" src="./iotCardDetail.less"></style>
