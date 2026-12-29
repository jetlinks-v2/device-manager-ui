import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'

import { queryNorthList, queryCloudsProduct, queryProductAccessProviders } from "@device-manager-ui/api/product";

interface NorthSource { id: string; name: string }
interface CloudProduct { id: string; name: string; metadata: string }
/** 云端来源改变后清除旧选择，旧来源的请求不能覆盖当前列表。 */
export function useProductCloudSelection() {
let active = true
const failed = ref(false)
onScopeDispose(() => { active = false })
const northList = ref<NorthSource[]>([]);
const northCurrent = ref<NorthSource>();
const productCurrent = ref<CloudProduct>();
const selectedRowKeys = ref<string[]>([]);
const tableRef = ref<{ reload: () => void }>();
const params = ref<Record<string, unknown>>({});
const providers = ref<{ label: string; value: string }[]>([]);

const columns = computed(() => {
  return [
    {
      dataIndex: 'id',
      title: 'ID',
      search: {
        type: 'string'
      }
    },
    {
      dataIndex: 'name',
      title: '产品名称',
      ellipsis: true,
      search: {
        type: 'string'
      }
    },
    {
      dataIndex: 'accessName',
      title: '接入方式',
      ellipsis: true
    },
    {
      dataIndex: 'state',
      title: '状态',
      scopedSlots: true,
      width: 130,
    },
    {
      dataIndex: "accessProvider",
      title: "网关类型",
      valueType: "accessProvider",
      hideInTable: true,
      search: {
        type: "select",
        options: providers.value,
      },
    },
  ];
});

const getNorth = async () => {
  const res = await queryNorthList({
    sorts: [{ name: "createTime", order: "desc" }],
  });
  if (!active) return
  if (res.success) {
    northList.value = res.result;
    northCurrent.value = res.result?.[0];
  }
};

const onSelect = (data: CloudProduct) => {
  selectedRowKeys.value = [data.id];
  productCurrent.value = data;
};

const onSelectNone = () => {
  selectedRowKeys.value = [];
  productCurrent.value = undefined
}

const queryProduct = async (params: Record<string, unknown>) => {
  if (!northCurrent.value) return { status: 200, success: true, result: { data: [], total: 0 } };
  const source = northCurrent.value.id;
  const res = await queryCloudsProduct(northCurrent.value.id, params);
  if (!active || source !== northCurrent.value?.id) throw new DOMException("Aborted", "AbortError");
  return res;
};
const selectNorth = (data: NorthSource) => {
  northCurrent.value = data;
};

const handleSearch = (e: Record<string, unknown>) => {
  params.value = e;
};

const getProvidersTypes = async () => {
  const res = await queryProductAccessProviders();
  if (!active) return
  if (res.success) {
    providers.value = res.result
      .filter((i: { id: string }) => {
        return i.id !== "child-device";
      })
      .map((item: { id: string; name: string }) => {
        return {
          label: item.name,
          value: item.id,
        };
      });
  }
};

watch(
  () => northCurrent.value?.id,
  () => {
    selectedRowKeys.value = [];
    productCurrent.value = undefined;
    tableRef.value?.reload();
  },
  {
    deep: true,
  }
);

onMounted(() => {
  void Promise.all([getNorth(), getProvidersTypes()]).catch(() => {
    if (active) failed.value = true
  });
});
return { northList, northCurrent, productCurrent, selectedRowKeys, tableRef, params, columns, onSelect, onSelectNone, queryProduct, selectNorth, handleSearch, failed }
}
