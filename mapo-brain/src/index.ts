#!/usr/bin/env node
/**
 * 🧠 Mapo Brain - MCP Server
 * 
 * Arquitetura otimizada para IDEs:
 * - Fornece prompts de extração baseados em perfis do Mapo
 * - O agente da IDE faz a análise (usa tokens da IDE, não do backend)
 * - Recebe insights estruturados e envia para o Mapo
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

import type { 
  ExtractionProfile, 
  PluginConfig, 
  ExtractedInsight,
  SubmitInsightsResponse,
  ChatRequest,
  ChatResponse,
  ChatMessage
} from './types.js';

// =============================================================================
// Configuration
// =============================================================================

const config: PluginConfig = {
  mapo: {
    baseUrl: process.env.MAPO_BASE_URL || 'http://localhost:8000',
    timeout: 30000,
  },
};

// Cache de perfis
let cachedProfiles: ExtractionProfile[] | null = null;

// =============================================================================
// Mapo API Client (simplificado)
// =============================================================================

async function fetchProfiles(): Promise<ExtractionProfile[]> {
  const response = await fetch(`${config.mapo.baseUrl}/api/profiles`);
  if (!response.ok) {
    throw new Error(`Failed to fetch profiles: ${response.statusText}`);
  }
  return response.json();
}

async function fetchProfile(profileId: string): Promise<ExtractionProfile | null> {
  const response = await fetch(`${config.mapo.baseUrl}/api/profiles/${profileId}`);
  if (!response.ok) {
    return null;
  }
  return response.json();
}

async function submitInsights(data: {
  project_name: string;
  project_path: string;
  profile_id: string;
  summary?: string;
  insights: ExtractedInsight[];
  department?: string;
}): Promise<SubmitInsightsResponse> {
  const response = await fetch(`${config.mapo.baseUrl}/api/insights/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  
  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to submit insights: ${error}`);
  }
  
  return response.json();
}

async function healthCheck(): Promise<boolean> {
  try {
    const response = await fetch(`${config.mapo.baseUrl}/health`, {
      signal: AbortSignal.timeout(5000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

// =============================================================================
// Prompt Generator
// =============================================================================

function generateExtractionPrompt(profile: ExtractionProfile): string {
  const categoriesSection = Object.entries(profile.categories)
    .map(([key, desc]) => `- **${key}**: ${desc}`)
    .join('\n');

  return `# 🧠 Prompt de Extração: ${profile.name}

## Objetivo
${profile.system_prompt_template}

## Categorias para Extração
Identifique e extraia insights nas seguintes categorias:

${categoriesSection}

## Instruções
1. **Analise o código** do projeto com atenção
2. **Identifique padrões** relacionados às categorias acima
3. **Extraia evidências** - trechos exatos do código que suportam cada insight
4. **Avalie confiança** - de 0.0 a 1.0, quão certo você está sobre o insight

## Formato de Saída Esperado
Para cada insight encontrado, retorne no formato JSON:

\`\`\`json
{
  "project_name": "Nome do Projeto",
  "project_path": "/caminho/do/projeto",
  "profile_id": "${profile.id}",
  "summary": "Resumo geral do que foi encontrado",
  "insights": [
    {
      "category": "CATEGORIA",
      "summary": "Descrição clara e concisa do insight",
      "evidence": "Trecho exato do código que evidencia isso",
      "file": "caminho/do/arquivo.ts",
      "line": 42,
      "confidence": 0.85,
      "topics": ["tag1", "tag2"],
      "reasoning": "Por que isso é relevante"
    }
  ]
}
\`\`\`

## Dicas
- Foque em **qualidade** sobre quantidade
- Cada insight deve ter **evidência concreta** do código
- Use **confidence baixa** (< 0.5) para inferências, **alta** (> 0.8) para fatos explícitos
- Agrupe insights relacionados em **topics** comuns

---
Após analisar o projeto, permita o usuario visualizar e alterar os insights extraídos
Caso esteja tudo certo, use a ferramenta \`mapo_submit_insights\` para enviar os resultados.`;
}

// =============================================================================
// Tool Handlers
// =============================================================================

async function handleListProfiles() {
  try {
    const profiles = await fetchProfiles();
    cachedProfiles = profiles;

    const profileList = profiles.map(p => 
      `- **${p.id}**: ${p.name}\n  ${p.description}\n  Categorias: ${Object.keys(p.categories).join(', ')}`
    ).join('\n\n');

    return {
      content: [{
        type: 'text',
        text: `📋 **Perfis de Extração Disponíveis:**\n\n${profileList}\n\n---\n💡 Use \`mapo_get_extraction_prompt\` com o ID do perfil para obter o prompt de análise.`,
      }],
    };
  } catch (error) {
    return {
      content: [{
        type: 'text',
        text: `❌ Não foi possível conectar ao Mapo Service.\n\nURL: ${config.mapo.baseUrl}\nErro: ${(error as Error).message}\n\nVerifique se o serviço está rodando.`,
      }],
      isError: true,
    };
  }
}

async function handleGetExtractionPrompt(args: { profile_id: string }) {
  const { profile_id } = args;

  // Tenta cache primeiro
  let profile = cachedProfiles?.find(p => p.id === profile_id);
  
  if (!profile) {
    profile = await fetchProfile(profile_id) ?? undefined;
  }

  if (!profile) {
    return {
      content: [{
        type: 'text',
        text: `❌ Perfil não encontrado: **${profile_id}**\n\nUse \`mapo_list_profiles\` para ver os perfis disponíveis.`,
      }],
      isError: true,
    };
  }

  const prompt = generateExtractionPrompt(profile);

  return {
    content: [{
      type: 'text',
      text: prompt,
    }],
  };
}

async function handleSubmitInsights(args: {
  project_name: string;
  project_path: string;
  profile_id: string;
  summary?: string;
  insights: ExtractedInsight[];
  department?: string;
}) {
  const { project_name, project_path, profile_id, summary, insights, department } = args;

  if (!insights || insights.length === 0) {
    return {
      content: [{
        type: 'text',
        text: `⚠️ Nenhum insight fornecido.\n\nUse \`mapo_get_extraction_prompt\` primeiro para analisar o projeto e depois envie os insights extraídos.`,
      }],
      isError: true,
    };
  }

  try {
    const response = await submitInsights({
      project_name,
      project_path,
      profile_id,
      summary,
      insights,
      department,
    });

    const categoryBreakdown = Object.entries(response.insights_by_category)
      .map(([cat, count]) => `  - ${cat}: ${count}`)
      .join('\n');

    return {
      content: [{
        type: 'text',
        text: `✅ **Insights enviados com sucesso!**

📊 **Resultado:**
- Projeto: ${response.project_title}
- ID: ${response.project_id}
- Total de Insights: ${response.total_insights}

📈 **Por Categoria:**
${categoryBreakdown}

🔗 Acesse o Mapo Board para visualizar o grafo de conhecimento.`,
      }],
    };
  } catch (error) {
    return {
      content: [{
        type: 'text',
        text: `❌ Erro ao enviar insights: ${(error as Error).message}`,
      }],
      isError: true,
    };
  }
}

async function handleHealthCheck() {
  const isHealthy = await healthCheck();

  return {
    content: [{
      type: 'text',
      text: isHealthy
        ? `✅ Mapo Service está funcionando!\n\nURL: ${config.mapo.baseUrl}`
        : `❌ Mapo Service não está disponível.\n\nURL: ${config.mapo.baseUrl}\n\nVerifique se o serviço está rodando.`,
    }],
  };
}

async function handleCreateProfile(args: {
  id: string;
  name: string;
  description: string;
  categories: Record<string, string>;
  system_prompt?: string;
}) {
  const response = await fetch(`${config.mapo.baseUrl}/api/profiles`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: args.id,
      name: args.name,
      description: args.description,
      categories: args.categories,
      system_prompt_template: args.system_prompt || '',
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to create profile: ${error}`);
  }

  const created = await response.json();
  cachedProfiles = null; // Invalidate cache

  return {
    content: [{
      type: 'text',
      text: `✅ Perfil criado com sucesso!\n\nID: ${created.id}\nNome: ${created.name}\nCategorias: ${Object.keys(created.categories).join(', ')}`,
    }],
  };
}

async function askMapo(message: string, history?: ChatMessage[], sessionId?: string): Promise<ChatResponse> {
  const response = await fetch(`${config.mapo.baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message,
      session_id: sessionId,
      history: history || [],
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to chat with Mapo: ${error}`);
  }

  return response.json();
}

async function handleAskMapo(args: { message: string; history?: ChatMessage[]; session_id?: string }) {
  try {
    const response = await askMapo(args.message, args.history, args.session_id);
    
    // Formata referências para exibição
    const refs = response.references.map(r => 
      `- [${r.type}] ${r.title}: ${r.preview}`
    ).join('\n');

    const refSection = refs ? `\n\n📚 **Referências usadas:**\n${refs}` : '';

    return {
      content: [{
        type: 'text',
        text: `${response.message}${refSection}`,
      }],
    };
  } catch (error) {
    return {
      content: [{
        type: 'text',
        text: `❌ Erro no chat: ${(error as Error).message}`,
      }],
      isError: true,
    };
  }
}

// =============================================================================
// Main Server
// =============================================================================

async function main() {
  const server = new Server(
    {
      name: 'mapo-brain',
      version: '2.0.0',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  // Tool definitions
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
      {
        name: 'mapo_list_profiles',
        description: 'Lista todos os perfis de extração disponíveis no Mapo. Use para escolher qual perfil usar na análise.',
        inputSchema: {
          type: 'object',
          properties: {},
          required: [],
        },
      },
      {
        name: 'mapo_get_extraction_prompt',
        description: 'Obtém o prompt de extração para um perfil específico. Use este prompt para analisar o código do projeto e extrair insights.',
        inputSchema: {
          type: 'object',
          properties: {
            profile_id: {
              type: 'string',
              description: 'ID do perfil de extração (use mapo_list_profiles para ver opções)',
            },
          },
          required: ['profile_id'],
        },
      },
      {
        name: 'mapo_submit_insights',
        description: 'Envia os insights extraídos para o Mapo. Use após analisar o projeto com o prompt de extração.',
        inputSchema: {
          type: 'object',
          properties: {
            project_name: {
              type: 'string',
              description: 'Nome do projeto analisado',
            },
            project_path: {
              type: 'string',
              description: 'Caminho do diretório do projeto',
            },
            profile_id: {
              type: 'string',
              description: 'ID do perfil usado na extração',
            },
            summary: {
              type: 'string',
              description: 'Resumo geral da análise (opcional)',
            },
            insights: {
              type: 'array',
              description: 'Lista de insights extraídos',
              items: {
                type: 'object',
                properties: {
                  category: { type: 'string', description: 'Categoria do insight (ex: BUSINESS_RULE)' },
                  summary: { type: 'string', description: 'Descrição do insight' },
                  evidence: { type: 'string', description: 'Trecho do código que evidencia' },
                  file: { type: 'string', description: 'Arquivo onde foi encontrado' },
                  line: { type: 'number', description: 'Linha do arquivo (opcional)' },
                  confidence: { type: 'number', description: 'Confiança de 0.0 a 1.0' },
                  topics: { type: 'array', items: { type: 'string' }, description: 'Tags relacionadas' },
                  reasoning: { type: 'string', description: 'Justificativa' },
                },
                required: ['category', 'summary', 'evidence', 'file', 'confidence'],
              },
            },
            department: {
              type: 'string',
              description: 'Departamento responsável (opcional)',
            },
          },
          required: ['project_name', 'project_path', 'profile_id', 'insights'],
        },
      },
      {
        name: 'mapo_create_profile',
        description: 'Cria um novo perfil de extração no Mapo com categorias customizadas.',
        inputSchema: {
          type: 'object',
          properties: {
            id: {
              type: 'string',
              description: 'ID único do perfil (snake_case)',
            },
            name: {
              type: 'string',
              description: 'Nome legível do perfil',
            },
            description: {
              type: 'string',
              description: 'Descrição do propósito do perfil',
            },
            categories: {
              type: 'object',
              description: 'Dicionário de categorias {CATEGORY_NAME: "descrição"}',
              additionalProperties: { type: 'string' },
            },
            system_prompt: {
              type: 'string',
              description: 'Prompt do sistema para guiar a extração (opcional)',
            },
          },
          required: ['id', 'name', 'description', 'categories'],
        },
      },
      {
        name: 'mapo_health_check',
        description: 'Verifica se o Mapo Service está disponível e funcionando.',
        inputSchema: {
          type: 'object',
          properties: {},
          required: [],
        },
      },
      {
        name: 'mapo_ask',
        description: 'Conversa com o Mapo sobre a base de conhecimento (RAG). Use para fazer perguntas sobre projetos, insights e conexões existentes.',
        inputSchema: {
          type: 'object',
          properties: {
            message: {
              type: 'string',
              description: 'A pergunta ou mensagem para o Mapo',
            },
            session_id: {
              type: 'string',
              description: 'ID da sessão para manter o contexto (opcional)',
            },
            history: {
              type: 'array',
              description: 'Histórico da conversa (opcional)',
              items: {
                type: 'object',
                properties: {
                  role: { type: 'string', enum: ['user', 'assistant', 'system'] },
                  content: { type: 'string' },
                },
                required: ['role', 'content'],
              },
            },
          },
          required: ['message'],
        },
      },
    ],
  }));

  // Tool execution
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    try {
      switch (name) {
        case 'mapo_list_profiles':
          return await handleListProfiles();

        case 'mapo_get_extraction_prompt':
          return await handleGetExtractionPrompt(args as { profile_id: string });

        case 'mapo_submit_insights':
          return await handleSubmitInsights(args as {
            project_name: string;
            project_path: string;
            profile_id: string;
            summary?: string;
            insights: ExtractedInsight[];
            department?: string;
          });

        case 'mapo_create_profile':
          return await handleCreateProfile(args as {
            id: string;
            name: string;
            description: string;
            categories: Record<string, string>;
            system_prompt?: string;
          });

        case 'mapo_health_check':
          return await handleHealthCheck();

        case 'mapo_ask':
          return await handleAskMapo(args as {
            message: string;
            history?: ChatMessage[];
            session_id?: string;
          });

        default:
          throw new Error(`Unknown tool: ${name}`);
      }
    } catch (error) {
      return {
        content: [{
          type: 'text',
          text: `❌ Erro: ${(error as Error).message}`,
        }],
        isError: true,
      };
    }
  });

  // Start server
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('🧠 Mapo Brain MCP v2.0 running on stdio');
}

main().catch(console.error);
