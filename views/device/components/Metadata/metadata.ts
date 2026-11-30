import { saveProductMetadata } from "../../../../api/product";
import { saveMetadata } from "../../../../api/instance";
import type { DeviceInstance } from "../../Instance/typings";
import type { DeviceMetadata, MetadataItem, MetadataType, ProductItem } from "../../Product/typings";
import { cloneDeep } from 'lodash-es';


/**
 * 更新物模型
 * @param type 物模型类型 "events" | "functions" | "properties" | "tags"
 * @param item 物模型数据 【{a},{b},{c}】
 // * @param target product、device
 * @param data product 、device [{event:[1,2,3]]
 * @param onEvent 数据更新回调：更新数据库、发送事件等操作
 *
 */
 export const updateMetadata = (
  type: MetadataType,
  item: MetadataItem[],
  // target: 'product' | 'device',
  data: ProductItem | DeviceInstance,
): ProductItem | DeviceInstance => {
  if (!data) return data;
  const metadata = JSON.parse(data.metadata || '{}') as DeviceMetadata;

  metadata[type] = cloneDeep(item || []).sort((a, b) => (b?.sortsIndex || 0) - (a?.sortsIndex || 0)) as any[]
  return { ...cloneDeep(data), metadata: JSON.stringify(metadata) };
};

/**
 * 保存物模型数据到服务器
 * @param type 类型
 * @param data 数据
 */
export const asyncUpdateMetadata = (
  type: 'product' | 'device',
  data: ProductItem | DeviceInstance,
): Promise<any> => {
  switch (type) {
    case 'product':
      return saveProductMetadata(data);
    case 'device':
      const metadata = JSON.parse(data.metadata || '{}')
      const productMetaData = JSON.parse(('productMetadata' in data ? data.productMetadata : '') || '{}')
      const newMetadata = { ...metadata }
      for (const key of ['properties','functions','events','tags']) {
        if (!Array.isArray(metadata[key])) continue
        const productIds = new Set(Array.isArray(productMetaData[key]) ? productMetaData[key].map(item => item.id) : [])
        newMetadata[key] = metadata[key].filter(item => !productIds.has(item.id))
      }
      return saveMetadata(data.id, newMetadata);
  }
};

/**
 * 删除物模型数据
 * @param type 物模型类型
 * @param item 删除的数据
 * @param data 设备/产品数据
 * @param onEvent 回调
 */
export const removeMetadata = (
  type: MetadataType,
  item: MetadataItem[],
  data: ProductItem | DeviceInstance,
  onEvent?: (type: 'remove', item: MetadataItem) => void,
): ProductItem | DeviceInstance => {
  const metadata = JSON.parse(data.metadata || '{}') as DeviceMetadata;
  const config = (metadata[type] || []) as MetadataItem[];
  // @ts-ignore
  metadata[type] = config.filter((i) => !item.map((r) => r.id).includes(i.id));
  onEvent?.('remove', item);
  data.metadata = JSON.stringify(metadata);
  return data;
};
