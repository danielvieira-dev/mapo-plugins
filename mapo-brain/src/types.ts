/**
 * Types for Mapo Brain MCP
 * 
 * Arquitetura simplificada: O MCP fornece prompts para o agente da IDE
 * processar e depois recebe os insights estruturados para enviar ao Mapo.
 */

// =============================================================================
// Extraction Profile (vem do Mapo Service)
// =============================================================================

export interface ExtractionProfile {
  id: string;
  name: string;
  description: string;
  system_prompt_template: string;
  categories: Record<string, string>; // { CATEGORY_NAME: "descrição" }
}

// =============================================================================
// Insight Types (estrutura que o agente deve gerar)
// =============================================================================

export interface ExtractedInsight {
  category: string;
  summary: string;
  evidence: string;      // Trecho exato do código
  file: string;          // Caminho do arquivo
  line?: number;         // Linha (opcional)
  confidence: number;    // 0.0 a 1.0
  topics?: string[];     // Tags relacionadas
  reasoning?: string;    // Justificativa da extração
}

export interface ProjectAnalysis {
  project_name: string;
  project_path: string;
  profile_id: string;
  summary?: string;
  insights: ExtractedInsight[];
  analyzed_at: string;   // ISO timestamp
}

// =============================================================================
// Mapo API Types
// =============================================================================

export interface SubmitInsightsRequest {
  project_name: string;
  project_path: string;
  profile_id: string;
  summary?: string;
  insights: ExtractedInsight[];
  department?: string;
}

export interface SubmitInsightsResponse {
  success: boolean;
  project_id: string;
  project_title: string;
  total_insights: number;
  insights_by_category: Record<string, number>;
  message: string;
}

// =============================================================================
// Chat Types
// =============================================================================

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface ChatRequest {
  message: string;
  session_id?: string;
  history?: ChatMessage[];
  project_context?: string;
}

export interface ChatReference {
  id: string;
  type: string;
  title: string;
  preview: string;
}

export interface ChatResponse {
  message: string;
  session_id: string;
  references: ChatReference[];
  context_used: number;
}

// =============================================================================
// Plugin Configuration (simplificado)
// =============================================================================

export interface MapoConfig {
  baseUrl: string;
  timeout?: number;
}

export interface PluginConfig {
  mapo: MapoConfig;
}
