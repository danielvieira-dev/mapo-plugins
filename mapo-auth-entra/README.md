# Mapo Auth Entra ID

Plugin de autenticação SSO com Azure Entra ID (antigo Azure AD) para o Mapo.

## Instalação

```bash
pip install mapo-auth-entra
```

Ou adicione ao requirements.txt do mapo-service:
```
./mapo-plugins/mapo-auth-entra
```

## Configuração no Azure

### 1. Criar App Registration

1. Acesse [Azure Portal](https://portal.azure.com)
2. Vá para **Microsoft Entra ID** > **App registrations**
3. Clique em **New registration**
4. Configure:
   - **Name**: Mapo SSO
   - **Supported account types**: Single tenant (ou Multi-tenant se necessário)
   - **Redirect URI**: `https://seu-mapo.com/auth/callback/mapo-auth-entra`

### 2. Configurar Client Secret

1. No App Registration, vá para **Certificates & secrets**
2. Clique em **New client secret**
3. Defina uma descrição e expiração
4. **COPIE O VALUE** - você não verá novamente!

### 3. Configurar Permissões (API Permissions)

Adicione as seguintes permissões delegadas para Microsoft Graph:
- `openid`
- `profile`
- `email`
- `User.Read`

### 4. Obter IDs necessários

No **Overview** do App Registration, copie:
- **Application (client) ID**
- **Directory (tenant) ID**

## Configuração no Mapo

Na página de Plugins do Mapo, configure:

| Campo | Descrição |
|-------|-----------|
| Tenant ID | Directory (tenant) ID do Azure |
| Client ID | Application (client) ID |
| Client Secret | O secret criado no passo 2 |
| Redirect URI | URL de callback do seu Mapo |

## Uso

Após configurado, os usuários verão a opção "Login com Azure AD" na tela de login do Mapo.

## Segurança

- O Client Secret é armazenado encriptado no banco de dados
- Tokens são validados via Microsoft Graph API
- Suporte a refresh token para sessões longas

## Troubleshooting

### Erro: AADSTS50011
O redirect_uri não está configurado no Azure. Verifique se a URL está correta no App Registration.

### Erro: AADSTS7000218
Client secret expirado. Gere um novo no Azure Portal.

### Erro: AADSTS65001
O usuário não consentiu. Configure as permissões como "Grant admin consent" ou peça ao usuário consentir.
