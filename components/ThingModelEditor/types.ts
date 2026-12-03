import type {ThingModelContext as CoreContext} from '@jetlinks-web-core/components/Metadata/SectionEditor/types'
export * from '@jetlinks-web-core/components/Metadata/SectionEditor/types'
/** Device compatibility context; core consumes explicit host policy instead. */
export interface ThingModelContext extends CoreContext {target:'product'|'device'}
