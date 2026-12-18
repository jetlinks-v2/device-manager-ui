export * from '@jetlinks-web-core/components/Metadata/SectionEditor/model'
import {canEditModelItem as canEdit,collectModelGroups as groups} from '@jetlinks-web-core/components/Metadata/SectionEditor/model'
import type {ThingModelContext,ThingModelItem} from './types'
const inherited=(context:Pick<ThingModelContext,'target'>)=>(item:ThingModelItem)=>context.target==='device'&&!!item.expands?.isProduct
export function canEditModelItem(item:ThingModelItem,context:ThingModelContext,existing?:boolean){return canEdit(item,{...context,isInherited:inherited(context)},existing)}
export function collectModelGroups(items:ThingModelItem[],context:Pick<ThingModelContext,'kind'|'target'>){return groups(items,{kind:context.kind,isInherited:inherited(context)})}
