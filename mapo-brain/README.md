# 🧠 Mapo Brain - MCP Plugin

Um plugin MCP (Model Context Protocol) que alimenta o Mapo com conhecimento extraído de código-fonte.

## Arquitetura

```
┌────────────────────────────────────────────────────────────────┐
│  IDE (Cursor/VS Code)                                          │
│  ┌──────────────────────────────────────────────────────────┐ │
│  │ Agente IA (Claude/GPT)                                   │ │
│  │                                                          │ │
│  │ 1. Obtém prompt de extração (mapo_get_extraction_prompt) │ │
│  │ 2. Lê e analisa o código do projeto                      │ │
│  │ 3. Extrai insights seguindo o perfil                     │ │
│  │ 4. Submete para o Mapo (mapo_submit_insights)            │ │
│  │                                                          │ │
│  │ 🆓 Usa tokens da IDE (que você já paga!)                 │ │
│  └──────────────────────────────────────────────────────────┘ │
│                              │                                 │
│  ┌───────────────────────────▼──────────────────────────────┐ │
│  │ MCP (mapo-brain)                                         │ │
│  │ - Fornece prompts de extração baseados em perfis         │ │
│  │ - Envia insights estruturados para o Mapo                │ │
│  │ 📤 Apenas coordena, não processa!                        │ │
│  └──────────────────────────────────────────────────────────┘ │
└────────────────────────────────────────────────────────────────┘
```

## Ferramentas Disponíveis

| Ferramenta | Descrição |
|------------|-----------|
| `mapo_list_profiles` | Lista perfis de extração disponíveis |
| `mapo_get_extraction_prompt` | Obtém prompt formatado para análise |
| `mapo_submit_insights` | Envia insights extraídos para o Mapo |
| `mapo_create_profile` | Cria novo perfil de extração |
| `mapo_health_check` | Verifica se o Mapo Service está online |

## Fluxo de Uso

### 1. Listar Perfis Disponíveis

```
"Liste os perfis de extração do Mapo"
```

### 2. Obter Prompt de Extração

```
"Obtenha o prompt de extração do perfil business_discovery"
```

O agente receberá um prompt detalhado com:
- Categorias para extração
- Formato de saída esperado (JSON)
- Instruções de análise

### 3. Analisar o Projeto

O agente usa o prompt recebido para analisar o código:
- Lê os arquivos do projeto
- Identifica padrões nas categorias definidas
- Extrai evidências (trechos de código)
- Avalia confiança de cada insight

### 4. Submeter Insights

```
"Envie os insights extraídos para o Mapo"
```

O agente enviará um JSON estruturado:
```json
{
  "project_name": "Nome do Projeto",
  "project_path": "/caminho/do/projeto",
  "profile_id": "business_discovery",
  "summary": "Resumo da análise",
  "insights": [
    {
      "category": "BUSINESS_RULE",
      "summary": "Descrição do insight",
      "evidence": "código.fonte.aqui()",
      "file": "src/domain/service.ts",
      "line": 42,
      "confidence": 0.85,
      "topics": ["validação", "pedido"]
    }
  ]
}
```

## Instalação

```bash
cd mapo-plugins/mapo-brain
npm install
npm run build
```

## Configuração no Cursor

Adicione ao arquivo `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "mapo-brain": {
      "command": "node",
      "args": ["C:/git/mapo/mapo-plugins/mapo-brain/dist/index.js"],
      "env": {
        "MAPO_BASE_URL": "http://localhost:8000"
      }
    }
  }
}
```

## Perfis de Extração

### business_discovery
Foco em regras de negócio e domínio:
- `BUSINESS_RULE` - Regras de negócio
- `DOMAIN_ENTITY` - Entidades do domínio
- `WORKFLOW` - Fluxos de trabalho
- `INTEGRATION` - Integrações externas
- `CONSTRAINT` - Restrições e validações
- `TERMINOLOGY` - Termos do domínio
- `CALCULATION` - Cálculos e fórmulas
- `PERMISSION` - Permissões e autorizações

### code_audit
Foco em qualidade técnica:
- `SECURITY_RISK` - Vulnerabilidades
- `PERFORMANCE_ISSUE` - Problemas de performance
- `REFACTORING_NEEDED` - Código que precisa refatoração
- `ARCHITECTURAL_DECISION` - Decisões de arquitetura
- `DEPRECATED_LIB` - Bibliotecas obsoletas
- `TEST_COVERAGE` - Cobertura de testes
- `HARDCODED_SECRET` - Segredos no código

## Vantagens

✅ **Economia de tokens** - Usa a IA da IDE, não do backend  
✅ **Análise inteligente** - O agente entende o contexto completo  
✅ **Flexível** - Perfis customizáveis para diferentes necessidades  
✅ **Rastreável** - Cada insight tem evidência do código-fonte  

## Requisitos

- Node.js 18+
- Mapo Service rodando (porta 8000)
- Cursor IDE ou cliente MCP compatível
