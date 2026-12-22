import { computed, onMounted, reactive, ref, watch } from 'vue'
import {useI18n} from 'vue-i18n'
import {usePermissionContext} from '@jetlinks-web/hooks'
import {categories,fixture} from './transport'
import {useProductFilters} from '../../views/device/Product/hooks/useProductFilters'
import {buildQueryFilter, type ConditionFilterTerm} from '@jetlinks-web-core/components/ConditionFilter'
import type {ProductDirectoryItem} from '../../views/device/Product/hooks/useProductDirectory'
import type {ProductListAction} from '../../views/device/Product/services/productListRequest'
import {useUnifiedDeviceRows} from '../../views/device/list/unified/useUnifiedDeviceRows'
import type {UnifiedDevice} from '../../deviceListProvider'
import type {UnifiedDeviceResultsModel} from '../../views/device/list/unified/deviceListPresentation'

/** 生产组件的测试组合，接口与宿主上下文由隔离 transport 提供。 */
export function useManagementFixture() {
  const {locale}=useI18n(), view=ref<'product'|'device'>('product'), width=ref(1100), revision=ref(0), mode=ref(1)
  const productsMounted=ref(true)
  const save=ref<{show:(value?:ProductDirectoryItem)=>Promise<void>}>(), categoryTree=ref(categories)
  const filters=useProductFilters(categoryTree,false)
  const rows=ref<UnifiedDevice[]>([]), selectedIds=ref<string[]>([]),status=ref('all'),saved=ref(0)
  // 记录生产组件发出的操作及目标行，夹具不提交设备变更。
  const deviceEvents: Array<[string, string]> = []
  const deviceListeners = {
    edit: (row: UnifiedDevice) => deviceEvents.push(['edit', row.id]),
    toggle: (row: UnifiedDevice) => deviceEvents.push(['toggle', row.id]),
    remove: (row: UnifiedDevice) => deviceEvents.push(['remove', row.id]),
  }
  const state=useUnifiedDeviceRows({rows,prepare:async()=>{},context:()=>({type:'all',terms:[],baseTerms:[]}),classify:()=> 'device',onRows:()=>{},errorMessage:()=> '设备加载失败'})
  const model=computed<UnifiedDeviceResultsModel>(()=>({
    ...state, rows:rows.value,total:fixture.deviceCount,selectedIds:selectedIds.value,loading:state.loading.value,loadingMore:state.loadingMore.value,
    hasMore:state.hasMore.value,error:state.error.value,appendError:state.appendError.value,details:state.details.value,runtime:state.runtime.value,revision:state.revision.value,
    hasSearch:false,readingIndex:0,readingOffset:0,activeType:'all',showCategory:false,categoryLabels:{device:'设备'},showArea:false,showChannel:false,
    monitorMetrics:{},stateAction:{allowed:fixture.allowed,disabled:!!selectedIds.value.length},
    rowActions:{disabled:!!selectedIds.value.length,canEdit:()=>fixture.allowed,canToggle:()=>fixture.allowed,canDeletePermission:()=>fixture.allowed,canDelete:device=>device.connectionStatus==='disabled'},
    scopeEditor:{allowed:false,disabled:false,loading:false,error:'',areas:[],groups:[],save:async()=>{}},
  }))
  usePermissionContext({hasPermission:()=>fixture.allowed})
  const actions=(product:ProductDirectoryItem):ProductListAction[]=>[{key:'update',text:'编辑',icon:'EditOutlined',permission:'device/Product:update',onClick:()=>edit(product)}]
  async function create(){mode.value=1;await save.value?.show()}
  async function edit(product:ProductDirectoryItem){mode.value=2;await save.value?.show(product)}
  function success(){saved.value++;revision.value++}
  function statusChanged(value:string|number){
    status.value=String(value)
    const terms=filters.filterTerms.value.filter(term=>term.column!=='state')
    if(value!=='all')terms.push({column:'state',termType:'eq',value:Number(value)})
    filters.handleFilterTermsUpdate(terms)
    filters.handleFilterSearch({filter:buildQueryFilter(terms,filters.filterFields.value),terms} as Parameters<typeof filters.handleFilterSearch>[0])
  }
  function reloadDevices(){selectedIds.value=[];void state.reload()}
  watch(view,value=>{if(value==='device')reloadDevices()})
  onMounted(()=>{Object.assign(window,{management:{fixture,view,width,revision,filters,rows,state,deviceEvents,selectedIds,saved,locale,productsMounted}})})
  return {fixture,view,width,revision,mode,save,productsMounted,categoryTree,...filters,status,model,deviceListeners,actions,create,edit,success,statusChanged,saved,selectedIds,reloadDevices,state,locale}
}
