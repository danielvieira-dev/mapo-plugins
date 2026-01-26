"""
Azure Entra ID Plugin - Implementação do auth provider.

Este plugin implementa SSO com Azure Entra ID (antigo Azure AD)
usando o protocolo OAuth2/OIDC via biblioteca MSAL.
"""

import logging
from typing import Optional, Dict, Any

import httpx
import msal

from src.plugins.contracts import (
    AuthProviderPlugin,
    PluginManifest,
    PluginType,
    PluginContext,
    AuthResult,
    UserInfo,
    TokenPair,
)

logger = logging.getLogger(__name__)


class AzureEntraIDPlugin(AuthProviderPlugin):
    """
    Plugin de SSO com Azure Entra ID (Azure AD).
    
    Implementa fluxo OAuth2/OIDC para autenticação federada
    com Microsoft Entra ID (antigo Azure Active Directory).
    
    Configurações requeridas:
    - tenant_id: ID do tenant Azure
    - client_id: Application (client) ID
    - client_secret: Client secret (encriptado)
    - redirect_uri: URI de callback
    """
    
    def __init__(self):
        self._app: Optional[msal.ConfidentialClientApplication] = None
        self._context: Optional[PluginContext] = None
        self._http_client: Optional[httpx.AsyncClient] = None
    
    @property
    def manifest(self) -> PluginManifest:
        return PluginManifest(
            id="mapo-auth-entra",
            name="Azure Entra ID (SSO)",
            version="1.0.0",
            type=PluginType.AUTH_PROVIDER,
            description="Single Sign-On com Microsoft Entra ID (Azure AD). Permite login federado com contas Microsoft corporativas.",
            author="Mapo Team",
            icon="🔐",
            requires_config=[
                "tenant_id",
                "client_id",
                "client_secret",
                "redirect_uri"
            ],
            secret_fields=[
                "client_secret"
            ],
            permissions=[
                "auth:sso",
                "auth:validate"
            ],
            ui_config_component="EntraIDConfigForm"
        )
    
    async def initialize(self, context: PluginContext) -> bool:
        """
        Inicializa o plugin com as configurações do tenant.
        
        Cria o cliente MSAL e HTTP client para Graph API.
        """
        self._context = context
        
        tenant_id = context.config.get("tenant_id")
        client_id = context.config.get("client_id")
        client_secret = context.config.get("client_secret")
        
        if not all([tenant_id, client_id, client_secret]):
            logger.error("Missing required config: tenant_id, client_id, or client_secret")
            return False
        
        try:
            authority = f"https://login.microsoftonline.com/{tenant_id}"
            
            self._app = msal.ConfidentialClientApplication(
                client_id=client_id,
                client_credential=client_secret,
                authority=authority
            )
            
            self._http_client = httpx.AsyncClient(timeout=30.0)
            
            logger.info(f"Azure Entra ID plugin initialized for tenant {tenant_id}")
            return True
            
        except Exception as e:
            logger.error(f"Failed to initialize Azure Entra ID plugin: {e}")
            return False
    
    async def health_check(self) -> Dict[str, Any]:
        """
        Verifica conectividade com Azure AD.
        
        Tenta obter um token de aplicação para validar as credenciais.
        """
        if not self._app:
            return {
                "status": "unhealthy",
                "error": "Plugin not initialized"
            }
        
        try:
            # Tenta obter token de app (client credentials)
            result = self._app.acquire_token_for_client(
                scopes=["https://graph.microsoft.com/.default"]
            )
            
            if "access_token" in result:
                tenant_id = self._context.config.get("tenant_id", "unknown")
                return {
                    "status": "healthy",
                    "tenant_id": tenant_id,
                    "message": "Connected to Azure Entra ID"
                }
            else:
                return {
                    "status": "unhealthy",
                    "error": result.get("error_description", "Unknown error"),
                    "error_code": result.get("error")
                }
                
        except Exception as e:
            return {
                "status": "unhealthy",
                "error": str(e)
            }
    
    async def shutdown(self) -> None:
        """Encerra recursos do plugin."""
        if self._http_client:
            await self._http_client.aclose()
            self._http_client = None
        
        self._app = None
        self._context = None
        
        logger.debug("Azure Entra ID plugin shut down")
    
    async def get_login_url(
        self, 
        redirect_uri: str, 
        state: Optional[str] = None
    ) -> str:
        """
        Gera URL de autorização para login SSO.
        
        Args:
            redirect_uri: URI de callback após autenticação.
            state: Estado opcional para CSRF protection.
            
        Returns:
            URL completa para redirecionar o usuário.
        """
        if not self._app:
            raise RuntimeError("Plugin not initialized")
        
        # Usa redirect_uri da config se não fornecido
        if not redirect_uri:
            redirect_uri = self._context.config.get("redirect_uri", "")
        
        scopes = ["openid", "profile", "email", "User.Read"]
        
        auth_url = self._app.get_authorization_request_url(
            scopes=scopes,
            redirect_uri=redirect_uri,
            state=state or "mapo_auth"
        )
        
        return auth_url
    
    async def handle_callback(
        self,
        code: str,
        state: Optional[str] = None,
        redirect_uri: Optional[str] = None
    ) -> AuthResult:
        """
        Processa callback do OAuth após autorização.
        
        Troca o código de autorização por tokens e extrai info do usuário.
        """
        if not self._app:
            return AuthResult(
                success=False,
                error="Plugin not initialized"
            )
        
        # Usa redirect_uri da config se não fornecido
        if not redirect_uri:
            redirect_uri = self._context.config.get("redirect_uri", "")
        
        try:
            # Troca código por tokens
            result = self._app.acquire_token_by_authorization_code(
                code=code,
                scopes=["openid", "profile", "email", "User.Read"],
                redirect_uri=redirect_uri
            )
            
            if "access_token" not in result:
                return AuthResult(
                    success=False,
                    error=result.get("error_description", "Failed to acquire token"),
                    error_code=result.get("error")
                )
            
            # Extrai claims do ID token
            id_token_claims = result.get("id_token_claims", {})
            
            # Monta UserInfo
            user_info = UserInfo(
                id=id_token_claims.get("oid") or id_token_claims.get("sub", ""),
                email=id_token_claims.get("preferred_username") or id_token_claims.get("email", ""),
                name=id_token_claims.get("name", ""),
                picture=None,  # Azure AD não retorna foto no ID token
                groups=id_token_claims.get("groups", []),
                raw_claims=id_token_claims
            )
            
            # Monta TokenPair
            tokens = TokenPair(
                access_token=result["access_token"],
                refresh_token=result.get("refresh_token"),
                id_token=result.get("id_token"),
                token_type=result.get("token_type", "Bearer"),
                expires_in=result.get("expires_in", 3600),
                scope=" ".join(result.get("scope", []))
            )
            
            logger.info(f"User authenticated: {user_info.email}")
            
            return AuthResult(
                success=True,
                user_info=user_info,
                tokens=tokens
            )
            
        except Exception as e:
            logger.error(f"Auth callback error: {e}")
            return AuthResult(
                success=False,
                error=str(e)
            )
    
    async def validate_token(self, token: str) -> Optional[UserInfo]:
        """
        Valida token de acesso via Microsoft Graph API.
        
        Faz uma chamada ao /me endpoint para validar e obter dados do usuário.
        """
        if not self._http_client:
            return None
        
        try:
            response = await self._http_client.get(
                "https://graph.microsoft.com/v1.0/me",
                headers={"Authorization": f"Bearer {token}"}
            )
            
            if response.status_code != 200:
                logger.warning(f"Token validation failed: {response.status_code}")
                return None
            
            data = response.json()
            
            return UserInfo(
                id=data.get("id", ""),
                email=data.get("userPrincipalName") or data.get("mail", ""),
                name=data.get("displayName", ""),
                picture=None,
                groups=[],  # Precisaria de outra chamada para grupos
                raw_claims=data
            )
            
        except Exception as e:
            logger.error(f"Token validation error: {e}")
            return None
    
    async def refresh_token(self, refresh_token: str) -> Optional[TokenPair]:
        """
        Renova tokens usando refresh token.
        """
        if not self._app:
            return None
        
        try:
            result = self._app.acquire_token_by_refresh_token(
                refresh_token=refresh_token,
                scopes=["openid", "profile", "email", "User.Read"]
            )
            
            if "access_token" not in result:
                logger.warning(f"Token refresh failed: {result.get('error_description')}")
                return None
            
            return TokenPair(
                access_token=result["access_token"],
                refresh_token=result.get("refresh_token"),
                id_token=result.get("id_token"),
                token_type=result.get("token_type", "Bearer"),
                expires_in=result.get("expires_in", 3600),
                scope=" ".join(result.get("scope", []))
            )
            
        except Exception as e:
            logger.error(f"Token refresh error: {e}")
            return None
    
    async def logout(self, token: str) -> bool:
        """
        Revoga sessão no Azure AD.
        
        Nota: Azure AD não suporta revogação de token via API.
        O logout é feito limpando os tokens no cliente.
        """
        # Azure AD não tem endpoint de revogação de token
        # O logout real acontece no frontend limpando os tokens
        logger.debug("Logout requested (Azure AD doesn't support token revocation)")
        return True
    
    async def get_user_groups(self, token: str) -> list:
        """
        Obtém grupos do usuário via Microsoft Graph.
        
        Útil para controle de acesso baseado em grupos do Azure AD.
        """
        if not self._http_client:
            return []
        
        try:
            response = await self._http_client.get(
                "https://graph.microsoft.com/v1.0/me/memberOf",
                headers={"Authorization": f"Bearer {token}"}
            )
            
            if response.status_code != 200:
                return []
            
            data = response.json()
            groups = []
            
            for item in data.get("value", []):
                if item.get("@odata.type") == "#microsoft.graph.group":
                    groups.append({
                        "id": item.get("id"),
                        "name": item.get("displayName")
                    })
            
            return groups
            
        except Exception as e:
            logger.error(f"Get user groups error: {e}")
            return []
