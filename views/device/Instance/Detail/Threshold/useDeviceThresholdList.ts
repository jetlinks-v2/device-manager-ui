import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useInstanceStore } from '../../../../../store/instance'
import { queryDeviceThresholdList, queryProductThresholdList } from '../../../../../api/instance'
import { extractRows } from '../../../../../utils/managementRecords'
import { normalizeThreshold, thresholdRangeText as thresholdText, type ThresholdProperty, type ThresholdDefinition, type ThresholdRow } from '../../../shared/standard-model/thresholdDefinition'
export interface DeviceThresholdRow extends ThresholdRow { source: 'none' | 'product' | 'device'; configured?: boolean }

/** 设备列表先按物模型分页，再合并当前页的产品继承配置和设备覆盖配置。 */
export function useDeviceThresholdList() {
const { t: $t } = useI18n()
const instanceStore = useInstanceStore()
const tableRef = ref<{ reload: () => void }>()
const columns = computed(() => [
  { title: 'ID', dataIndex: 'propertyId', key: 'propertyId' },
  { title: $t('Threshold.index.000001-8'), dataIndex: 'propertyName', key: 'propertyName' },
  { title: $t('Threshold.index.000001-18'), dataIndex: 'configured', key: 'configured', scopedSlots: true, width: 120 },
  { title: $t('Threshold.index.000001-14'), dataIndex: 'source', key: 'source', width: 120 },
  { title: $t('Properties.OtherSetting.237457-13'), dataIndex: 'mode', key: 'mode' },
  { title: $t('Product.index.660348-11'), dataIndex: 'action', key: 'action', scopedSlots: true, width: 140 },
]);

const modeOptions = computed(() => [
  { label: $t('Properties.OtherSetting.237457-14'), value: 'ignore' },
  { label: $t('Properties.OtherSetting.237457-15'), value: 'device-record' },
  { label: $t('Properties.OtherSetting.237457-16'), value: 'device-alarm' },
  { label: $t('Properties.OtherSetting.237457-33'), value: 'record-alarm' },
]);

const metadataRef = computed<{ properties?: ThresholdProperty[] }>(() => {
  if (instanceStore.current?.metadata) {
    return JSON.parse(instanceStore.current.metadata);
  }
  if (instanceStore.current?.productMetadata) {
    return JSON.parse(instanceStore.current.productMetadata);
  }
  return {};
});

const propertyMap = computed(() => {
  const map = new Map<string, ThresholdProperty>();
  (metadataRef.value?.properties || []).forEach((item: ThresholdProperty) => {
    map.set(item.id, item);
  });
  return map;
});

const metadataProperties = computed(() => {
  const allowedType = ['int', 'long', 'float', 'double', 'file'];
  return (metadataRef.value?.properties || [])
    .filter((item) => allowedType.includes(item?.valueType?.type || ''))
    .map((item) => ({
      propertyId: item.id,
      propertyName: item.name || item.id,
      dataType: item?.valueType?.type || '',
      configured: false,
      source: 'none' as const,
      type: '',
      lower: undefined,
      upper: undefined,
      mode: '',
    }));
});

const queryThresholdList = async (params: { pageIndex?: number; pageSize?: number }) => {
  if (!instanceStore.current?.id || !instanceStore.current?.productId) {
    return {
      status: 200,
      result: {
        data: [],
        total: 0,
        pageIndex: params?.pageIndex || 0,
        pageSize: params?.pageSize || 12,
      },
    };
  }
  const allRows = metadataProperties.value;
  const pageSize = params?.pageSize || 12;
  const pageIndex = params?.pageIndex || 0;
  const start = pageIndex * pageSize;
  const end = start + pageSize;
  const pageRows = allRows.slice(start, end);
  const propertyIds = pageRows.map((item) => item.propertyId);

  if (!propertyIds.length) {
    return {
      status: 200,
      result: {
        data: [],
        total: allRows.length,
        pageIndex,
        pageSize,
      },
    };
  }

  const queryParams = {
    paging: false,
    sorts: [{ name: 'id', order: 'desc' }],
    terms: [
      {
        column: 'property',
        termType: 'in',
        value: propertyIds,
      },
    ],
  };

  const [deviceResp, productResp] = await Promise.all([
    queryDeviceThresholdList(
      instanceStore.current.productId,
      instanceStore.current.id,
      queryParams,
    ),
    queryProductThresholdList(instanceStore.current.productId, queryParams),
  ]);

  const deviceList = extractRows<ThresholdDefinition>(deviceResp?.result);
  const productList = extractRows<ThresholdDefinition>(productResp?.result);

  const productData = productList.map((item) =>
    ({ ...normalizeThreshold(item, propertyMap.value), source: 'product' as const }),
  );
  const deviceData = deviceList.map((item) =>
    ({ ...normalizeThreshold(item, propertyMap.value), source: 'device' as const }),
  );
  const productMap = new Map<string, DeviceThresholdRow>();
  const deviceMap = new Map<string, any>();
  productData.forEach((item) => productMap.set(item.propertyId, item));
  deviceData.forEach((item) => deviceMap.set(item.propertyId, item));
  const data = pageRows.map((item) => {
    const deviceConfig = deviceMap.get(item.propertyId);
    if (deviceConfig) {
      return {
        ...item,
        ...deviceConfig,
        configured: true,
      };
    }
    const productConfig = productMap.get(item.propertyId);
    if (productConfig) {
      return {
        ...item,
        ...productConfig,
        configured: true,
      };
    }
    return item;
  });

  return {
    ...(deviceResp || {}),
    result: {
      ...(deviceResp?.result || {}),
      total: allRows.length,
      pageIndex,
      pageSize,
      data,
    },
  };
};

const modeText = (mode: string) => {
  return modeOptions.value.find((item) => item.value === mode)?.label || '-';
};

const sourceText = (source: string) => {
  if (source === 'device') {
    return $t('Threshold.index.000001-15');
  }
  if (source === 'product') {
    return $t('Threshold.index.000001-16');
  }
  return '-';
};


watch(() => `${instanceStore.current?.id}/${instanceStore.current?.productId}`, () => tableRef.value?.reload())
return { $t, instanceStore, tableRef, columns, modeOptions, propertyMap, metadataRef, queryThresholdList, modeText, thresholdText, sourceText }
}
