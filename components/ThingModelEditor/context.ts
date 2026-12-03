import {getEventLevels} from '../../views/device/data'
import {getMetadataItemByType} from '../Metadata/defaults'
import type {ThingModelContext} from './types'
import type {ThingModelContext as CoreContext} from '@jetlinks-web-core/components/Metadata/SectionEditor/types'

/** Product/device policy stays here; shared editors only receive metadata and explicit capabilities. */
export function deviceMetadataContext(context:ThingModelContext,t:(key:string)=>string):CoreContext{
  const {target,...shared}=context
  return {...shared,scope:`${target}:${context.scope}`,showFavorite:true,showAccessModes:true,
    isInherited:item=>target==='device'&&!!item.expands?.isProduct,
    inheritedLabel:t('ThingModelEditor.inherited'),inheritedHint:t('ThingModelEditor.inheritedHint'),
    eventLevelOptions:getEventLevels(t),createItem:getMetadataItemByType,
    sourceOptions:context.sourceOptions||[{value:'device',label:t('device.data.751276-13')},{value:'manual',label:t('device.data.751276-14')}],
    copyItem:item=>{const {isProduct,...expands}=item.expands||{};return {...item,expands}},
    onSourceChange:(item,source)=>{item.expands={...item.expands,type:source==='manual'?['write']:['report']}},
  }
}
