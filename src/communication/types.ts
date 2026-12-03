export interface Peer {
  id: string; provider: 'chatgpt' | 'codex' | 'claude-code'; label: string; agentId: string; sessionId: string; runId: string
  status: 'pending' | 'connected' | 'offline'; joinedAt: string; lastSeen: string
}
export interface AgentMessage {
  id: string; clientMessageId: string; from: string; to: string; kind: 'task' | 'message' | 'result'
  text: string; replyTo?: string; createdAt: string; expiresAt: string; acknowledgedAt?: string
}
export interface CommunicationSnapshot {
  peers: Peer[]; messages: AgentMessage[]
}
