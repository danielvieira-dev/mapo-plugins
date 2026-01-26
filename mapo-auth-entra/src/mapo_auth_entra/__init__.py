"""
Mapo Auth Entra ID Plugin

Plugin de autenticação SSO com Azure Entra ID (Azure AD) para o Mapo.
"""

from mapo_auth_entra.plugin import AzureEntraIDPlugin

__version__ = "1.0.0"
__all__ = ["AzureEntraIDPlugin"]


def register():
    """
    Registra o plugin no PluginHost.
    
    Chamado automaticamente quando o módulo é importado pelo Mapo.
    """
    try:
        from src.plugins.plugin_host import get_plugin_host
        host = get_plugin_host()
        host.register(AzureEntraIDPlugin)
    except ImportError:
        # Pode ser que esteja rodando fora do contexto do Mapo
        pass
