import type { Component } from 'vue'
import type { AgentConversationMarkdownLinkHandler } from '@jetlinks-web-core/layout/components/AiChat/agentConversationContracts'
import type { AiClientToolDefinition } from '@jetlinks-web-core/layout/components/AiChat/clientTools'
import { moduleRegistry } from '@jetlinks-web-core/utils/module-registry'

export const deviceDocumentLibraryId = 'device-docs'
type ContextObject = { type: 'device' | 'product'; id: string }
export type DeviceDocumentAgent<TContext> = { tools: AiClientToolDefinition<TContext>[]; systemPrompt: string; markdownLinkHandler: AgentConversationMarkdownLinkHandler; Panels: Component }

type KnowledgeExtension<TContext> = (options: () => {
  contextObject: ContextObject; libraryIds: readonly string[]; scopeKey?: string; resourcesOnly?: boolean
}) => DeviceDocumentAgent<TContext>

export type DeviceDocumentSearchHit = { knowledge: { id: string; name?: string }; snippet?: string }
type DocumentSearch = (request: {
  text: string; limit: string; resourcesOnly: true
  params: { contextObject: ContextObject; libraryIds: string[] }
}, signal: AbortSignal) => Promise<{ results: DeviceDocumentSearchHit[] }>

export const deviceDocumentAgentExtension = <TContext = Record<string, unknown>>() => moduleRegistry.getResourceItem<KnowledgeExtension<TContext>>(
  'jetlinks-knowledge-ui', 'hooks', 'useKnowledgeAgentExtension',
)
export const deviceDocumentSearch = () => moduleRegistry.getResourceItem<DocumentSearch>(
  'jetlinks-knowledge-ui', 'apis', 'searchKnowledge',
)
export const deviceDocumentResourcePreview = () => moduleRegistry.getResourceItem<Component>(
  'jetlinks-knowledge-ui', 'components', 'KnowledgeResourcePreview',
)
