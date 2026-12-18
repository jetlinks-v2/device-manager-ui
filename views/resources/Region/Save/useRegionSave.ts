import {reactive, ref, watch} from 'vue';
import {updateRegion, validateName, validateCode,getRegionList} from '@device-manager-ui/api/geo/region';
import {cloneDeep, omit} from "lodash-es";
import { onlyMessage } from "@jetlinks-web/utils";
import {useRegion, type RegionForm} from "../hooks";
import {syncChildren} from "../util";
import { i18nText } from '@jetlinks-web-core/components'
import { useI18n } from 'vue-i18n';
import { useWeatherLocations } from '../weather/useWeatherLocations'

export function useRegionSave(props: { data: Record<string, any>; treeData: any[]; areaTree: any[]; mode: 'add' | 'edit' }, emit: (event: 'close' | 'save', data?: Record<string, any>) => void) {

  const weatherLocations = useWeatherLocations()



  const { t: $t, locale } = useI18n();



  const areaList = ref<Record<string, any>[]>([]);
  const loading = ref<boolean>(false);
  const geoJsonVisible = ref<boolean>(false);

  const formRef = ref();
  const regionState = useRegion()

  const init = {
    parentId: undefined,
    id: undefined,
    name: undefined,
    description: undefined,
    i18nMessages: {},
    code: undefined,
    features: undefined,
    children: [],
    properties: {
      weatherLocationId: undefined,
      type: 'builtin',
      partition: 'none',
      sync: true,
      syncAll: false,
    },
    sortIndex: props.data.sortIndex || 1,
    geoJson: undefined,
  };

  const modelRef = reactive<RegionForm>({
    parentId: undefined,
    id: undefined,
    name: undefined,
    description: undefined,
    i18nMessages: {},
    code: undefined,
    features: undefined,
    children: [],
    properties: {
      weatherLocationId: undefined,
      type: 'builtin',
      partition: 'none',
      sync: true,
      syncAll: false,
    },
    sortIndex: props.data.sortIndex || 1,
    geoJson: undefined,
  });

  const updateGeoJson = (json?: Record<string, any>) => {
    modelRef.geoJson = json
    geoJsonVisible.value = false
  }

  const handleCancel = (data?: Record<string, any>) => {
    if (modelRef.properties.type === 'custom') {
      if (props.mode === 'add') {
        regionState.mapInit()
      } else {
        regionState.mapReadOnly(modelRef.geoJson)
      }
    }
    regionState.showGeoJson = true
    emit('close', data);
  };

  const typeChange = (type: string) => {
    modelRef.geoJson = undefined
    modelRef.children = []
    modelRef.properties.sync =false
  }

  const traceEdit = () => {
    const newData: any = {
      ...props.data,
      ...modelRef,
    }

    handleCancel(newData)
  }

  const showEditMap = (type: boolean) => {
    regionState.treeMask = true
    regionState.saveCache = modelRef
    regionState.showTool()
    regionState.showGeoJson = false

    if (type) {
      regionState.layerSetData(modelRef.geoJson)
    } else { // 新增
      regionState.type = undefined
    }

    regionState.editType = props.mode

    emit('close')
  }
  // 异步加载子节点数据
  const onLoadData = async (treeNode: any) => {
    return new Promise<void>(async (resolve) => {
      // 如果节点已经有子节点且不为空数组，则不需要加载
      if (treeNode.children && treeNode.children.length > 0) {
        resolve();
        return;
      }

      try {
        const params = {
          paging: false,
          sorts: [{ name: "sortIndex", order: "asc" }],
          terms: [{
            column: 'parentId',
            value: treeNode.id,
            termType: "eq",
          }],
        };

        const resp = await getRegionList(params);
        if (resp.success) {
          const children = (resp.result || []).map((item: any) => ({
            ...item,
            key: item.id,
            title: i18nText(item.name, item.i18nMessages?.name, locale.value),
            value: item.id,
            disabled: item.state?.value === 'disabled',
            isLeaf: false, // 默认都不是叶子节点，允许展开查询
            children: undefined, // 设置为 undefined，表示可以异步加载
          }));

          // 递归更新树节点
          const updateTreeNode = (nodes: any[], targetId: string, newChildren: any[]): any[] => {
            return nodes.map(node => {
              if (node.id === targetId) {
                return {
                  ...node,
                  children: newChildren.length > 0 ? newChildren : undefined,
                  isLeaf: newChildren.length === 0
                };
              }
              if (node.children && node.children.length > 0) {
                return {
                  ...node,
                  children: updateTreeNode(node.children, targetId, newChildren)
                };
              }
              return node;
            });
          };

          // 更新树数据
          areaList.value = updateTreeNode(areaList.value, treeNode.id, children);
        }
      } catch (error) {
        console.error('加载子节点失败:', error);
      }

      resolve();
    });
  };
  const treeSelect = (id: string, label: unknown[], extra: any) => {
    let children: any[]
    if (extra) {
      children = extra?.triggerNode?.props.children || []
    } else {
      children = props.treeData
    }
    const lastItem = children.length ? children[children.length - 1] : {}
    modelRef.sortIndex = lastItem.sortIndex ? lastItem.sortIndex + 1 : 1
  }

  const handleSave = () => {
    formRef.value
      .validate()
      .then(async (_data: any) => {
        const newData: any = {
          ...omit(props.data, ['parentFullName', 'parentId', 'state']),
          ...omit(modelRef, ['state']),
        }
        newData.fullName = props.data.parentFullName ? props.data.parentFullName + modelRef.name : modelRef.name
        newData.parentId = newData.parentId || ''
        if (newData.properties.type === 'builtin') {
          const findCatalogLevel = (nodes: Record<string, any>[]): number | undefined => {
            for (const node of nodes) {
              if (node.code === newData.code) return node.level
              const level = findCatalogLevel(node.children || [])
              if (level != null) return level
            }
          }
          newData.properties.catalogLevel = newData.properties.catalogLevel
            ?? (newData.id && props.data.level ? props.data.level + 1 : findCatalogLevel(props.areaTree))
        }

        if(props.mode === 'edit'){
          newData.fullName  = props.data.fullName
        }

        if (newData.properties.sync) {
          const existing = newData.id ? await getRegionList({ paging: false, terms: [{ column: 'parentId', termType: 'eq', value: newData.id }] }) : { success: true, result: [] }
          if (!existing.success) throw new Error('Existing child regions unavailable')
          const arr = cloneDeep(props.areaTree)
          const _syncChildren = syncChildren(newData.code, arr, newData.properties.syncAll)

          const different = _syncChildren.filter(item => {
            if (existing.result.some((oldItem: { code: string }) => oldItem.code === item.code)) {
              return false
            }

            if (!item.fullName) {
              item.fullName = newData.fullName + item.name
            }

            return true
          })

          const fromCatalog = (item: Record<string, any>): Record<string, any> => {
            const { id, children, state, ...extra } = item
            return { ...extra, properties: { ...item.properties, type: 'builtin', catalogLevel: item.level },
              children: children?.map(fromCatalog) }
          }
          newData.children = different.map(fromCatalog)
        } else delete newData.children

        loading.value = true;
        const resp = await updateRegion(newData).finally(() => {
          loading.value = false;
          regionState.showGeoJson = true
        });
        if (resp.status === 200) {
          regionState.stateInit()
          onlyMessage($t('Save.index.968210-20'));
          emit('save');
        }
        regionState.showGeoJson = true
      })
      .catch((err: any) => {
      })
  }

  const vailName = async (_: Record<string, any>, value: string) => {
    if (!props?.data?.id && value) {
      const resp = await validateName(value, props.data.id);
      if (resp.status === 200 && !resp.result?.passed) {
        return Promise.reject($t('Save.index.968210-21'));
      } else {
        return Promise.resolve();
      }
    } else {
      return Promise.resolve();
    }
  };

  const vailCode = async (_: Record<string, any>, value: string) => {
    if (!props?.data?.id && value) {
      const resp = await validateCode(value, props.data.id);
      if (resp.status === 200 && !resp.result?.passed) {
        return Promise.reject($t('Save.index.968210-22'));
      } else {
        return Promise.resolve();
      }
    } else {
      return Promise.resolve();
    }
  };

  const onChange = () => {
    modelRef.features = undefined;
  };

  watch(
    () => JSON.stringify(props.data),
    (val) => {

      if (props.mode === 'add') {
        // 添加子
        Object.assign(modelRef, init, JSON.parse(val || '{}'));
      } else if (props.mode === 'edit') {
        // 编辑
        Object.assign(modelRef, JSON.parse(val || '{}'));
      } else {
        Object.assign(modelRef, init);
      }
      modelRef.properties = { ...init.properties, ...modelRef.properties }
    },
    {immediate: true},
  );


  // 处理树数据，为异步加载设置正确的属性
  const processTreeData = (data: any[]): any[] => {
    return data.map(item => ({
      ...item,
      key: item.id,
      title: i18nText(item.name, item.i18nMessages?.name, locale.value),
      value: item.id,
      disabled: item.state?.value === 'disabled',
      isLeaf: false, // 默认都不是叶子节点，允许展开查询
      children: item.children && item.children.length > 0 ? processTreeData(item.children) : undefined, // 如果有子节点则递归处理，否则设为 undefined 以触发异步加载
    }));
  };

  watch([() => JSON.stringify(props.treeData), locale], () => {
    areaList.value = processTreeData(JSON.parse(JSON.stringify(props.treeData)))
    // if (props.mode === 'add' && modelRef.properties.sync) {
    //   // modelRef.children = props.areaTree?.[0]?.children
    // }
  }, {immediate: true})
  return { areaList, loading, geoJsonVisible, formRef, modelRef, updateGeoJson, handleCancel, typeChange, showEditMap, onLoadData, treeSelect, handleSave, weatherLocations }
}
