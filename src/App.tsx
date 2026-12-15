import React, { useState, useEffect, useCallback } from 'react';
import { Session } from '@supabase/supabase-js';
import { Sidebar } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { PDVScreen } from './components/pdv/PDVScreen';
import { DashboardScreen } from './components/dashboard/DashboardScreen';
import { ProdutosScreen } from './components/produtos/ProdutosScreen';
import { EstoqueScreen } from './components/estoque/EstoqueScreen';
import { VendasScreen } from './components/vendas/VendasScreen';
import { ComprasScreen } from './components/compras/ComprasScreen';
import { LotesScreen } from './components/lotes/LotesScreen';
import { FinanceiroScreen } from './components/financeiro/FinanceiroScreen';
import { DeliveryAdminScreen } from './components/delivery/DeliveryAdminScreen';
import { LojaOnlineScreen } from './components/delivery/LojaOnlineScreen';
import { ConfiguracoesScreen } from './components/configuracoes/ConfiguracoesScreen';
import { AuthScreen } from './components/auth/AuthScreen';
import { ConfiguracaoLoja, Venda } from './types';
import { CONFIG_PADRAO, getConfiguracoesLoja } from './lib/storage';
import { getPedidosDelivery } from './lib/storage/delivery';
import {
  getOperatorDisplayName,
  getSupabase,
  getSupabaseConfig,
  hasEnvSupabaseConfig,
  isSupabaseConfigured,
  signOutSupabase,
  syncPublicConfigToServer,
} from './lib/supabase/client';
import { AlertCircle, ArrowRight } from 'lucide-react';

function isStorefrontQueryActive(): boolean {
  if (typeof window === 'undefined') return false;
  const search = window.location.search || '';
  const pathname = window.location.pathname || '/';
  const params = new URLSearchParams(search);

  if (params.has('loja') || window.location.hash === '#/loja') {
    return true;
  }
  // Detecta sufixo direto pelo nome fantasia na query (ex: ?mercadinho-paranagua)
  if (/^\?[a-z0-9][a-z0-9-]*$/i.test(search)) {
    return true;
  }
  // Detecta também se acessado via caminho amigável (ex: /mercadinho-paranagua)
  if (pathname !== '/' && pathname !== '/index.html' && !pathname.includes('.')) {
    return true;
  }
  return false;
}

export default function App() {
  const [storefrontMode, setStorefrontMode] = useState<boolean>(() => isStorefrontQueryActive());
  const [storefrontOpenedFromPanel, setStorefrontOpenedFromPanel] = useState<boolean>(false);
  const [currentTab, setCurrentTab] = useState<string>('pdv');
  const [configLoja, setConfigLoja] = useState<ConfiguracaoLoja>(CONFIG_PADRAO);
  const [selectedVendaToView, setSelectedVendaToView] = useState<Venda | null>(null);
  const [cartCount, setCartCount] = useState<number>(0);
  const [deliveryPendingCount, setDeliveryPendingCount] = useState<number>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  // Estado de Conexão e Autenticação Supabase
  const [supabaseConfigured, setSupabaseConfigured] = useState<boolean>(() =>
    isSupabaseConfigured()
  );
  const [session, setSession] = useState<Session | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(() => isSupabaseConfigured());
  const [showLocalBanner, setShowLocalBanner] = useState<boolean>(() => !isSupabaseConfigured());

  const syncAuthAndConfig = useCallback(async () => {
    const configured = isSupabaseConfigured();
    setSupabaseConfigured(configured);
    setShowLocalBanner(!configured);

    if (!configured) {
      setSession(null);
      setAuthChecking(false);
      const localCfg = await getConfiguracoesLoja();
      setConfigLoja(localCfg);
      return;
    }

    const client = getSupabase();
    if (!client) {
      setSession(null);
      setAuthChecking(false);
      return;
    }

    setAuthChecking(true);
    try {
      const { data } = await client.auth.getSession();
      setSession(data.session ?? null);
      if (data.session) {
        const cfg = await getConfiguracoesLoja();
        setConfigLoja(cfg);
        if (!hasEnvSupabaseConfig()) {
          const sbCfg = getSupabaseConfig();
          if (sbCfg.url && sbCfg.anonKey) {
            void syncPublicConfigToServer(sbCfg.url, sbCfg.anonKey);
          }
        }
      }
    } finally {
      setAuthChecking(false);
    }
  }, []);

  useEffect(() => {
    syncAuthAndConfig();
  }, [syncAuthAndConfig]);

  useEffect(() => {
    if (!supabaseConfigured) return;
    const client = getSupabase();
    if (!client) return;

    const { data: subscription } = client.auth.onAuthStateChange(
      async (_event, nextSession) => {
        setSession(nextSession ?? null);
        if (nextSession) {
          const cfg = await getConfiguracoesLoja();
          setConfigLoja(cfg);
        }
      }
    );

    return () => {
      subscription.subscription.unsubscribe();
    };
  }, [supabaseConfigured]);

  // Atalhos de navegação globais do sistema
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      const isInput = activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';

      if (!isInput) {
        if (e.key === 'F1') {
          e.preventDefault();
          setCurrentTab('dashboard');
        } else if (e.key === 'F3') {
          e.preventDefault();
          setCurrentTab('produtos');
        } else if (e.key === 'F5') {
          e.preventDefault();
          setCurrentTab('estoque');
        } else if (e.key === 'F6') {
          e.preventDefault();
          setCurrentTab('vendas');
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, []);

  const handleViewVenda = (venda: Venda) => {
    setSelectedVendaToView(venda);
    setCurrentTab('vendas');
  };

  const handleLogout = async () => {
    await signOutSupabase();
    setSession(null);
    setCartCount(0);
  };

  useEffect(() => {
    if (storefrontMode) return;
    if (supabaseConfigured && !session) return;

    const refreshDeliveryBadge = async () => {
      const { pedidos } = await getPedidosDelivery();
      const active = pedidos.filter(
        (p) =>
          p.status === 'NOVO' ||
          p.status === 'EM_SEPARACAO' ||
          p.status === 'SAIU_ENTREGA' ||
          p.status === 'PRONTO_RETIRADA'
      ).length;
      setDeliveryPendingCount(active);
    };

    refreshDeliveryBadge();
    const timer = setInterval(refreshDeliveryBadge, 20000);
    return () => clearInterval(timer);
  }, [storefrontMode, supabaseConfigured, session]);

  const handleOpenStorefrontPreview = () => {
    setStorefrontOpenedFromPanel(true);
    setStorefrontMode(true);
  };

  const handleExitStorefront = () => {
    setStorefrontMode(false);
    setStorefrontOpenedFromPanel(false);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.pathname = '/';
      url.search = '';
      url.hash = '';
      window.history.replaceState({}, '', url.toString());
    }
  };

  // Loja Online pública para clientes (sem exigir login; sem botão de voltar ao painel quando acessada externamente)
  if (storefrontMode) {
    return (
      <LojaOnlineScreen
        onExitStorefront={storefrontOpenedFromPanel ? handleExitStorefront : undefined}
      />
    );
  }

  if (authChecking) {
    return (
      <div className="h-screen w-screen bg-slate-950 text-slate-300 flex flex-col items-center justify-center gap-3">
        <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs font-medium text-slate-400">
          Verificando autenticação no Supabase...
        </p>
      </div>
    );
  }

  // Quando Supabase está configurado e RLS exige autenticação, exibe a tela de login antes de liberar os módulos
  if (supabaseConfigured && !session) {
    return (
      <AuthScreen
        onAuthSuccess={syncAuthAndConfig}
        onSupabaseConfigChanged={syncAuthAndConfig}
      />
    );
  }

  const isAuthenticated = Boolean(supabaseConfigured && session);
  const operadorNome = isAuthenticated
    ? getOperatorDisplayName(session?.user)
    : 'Caixa 01';
  const operadorEmail = session?.user?.email;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-950 text-slate-100 font-sans antialiased">
      {/* Menu Lateral de Navegação (Sidebar) */}
      <Sidebar
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        cartCount={cartCount}
        deliveryPendingCount={deliveryPendingCount}
        operadorNome={operadorNome}
        operadorEmail={operadorEmail}
        isAuthenticated={isAuthenticated}
        onLogout={handleLogout}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* Conteúdo Principal */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Barra Superior (Header) */}
        <Header
          currentTab={currentTab}
          onNavigateToConfig={() => setCurrentTab('configuracoes')}
          onOpenPDV={() => setCurrentTab('pdv')}
          onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)}
          cartCount={cartCount}
          supabaseConfigured={supabaseConfigured}
          isAuthenticated={isAuthenticated}
          operadorNome={operadorNome}
        />

        {/* Banner Informativo quando operando em Modo Local */}
        {showLocalBanner && currentTab !== 'configuracoes' && (
          <div className="px-6 py-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between text-xs text-slate-300 shrink-0">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong>Mercadinho Paranaguá em Modo Local:</strong> Conecte seu projeto Supabase em Configurações para usar o banco PostgreSQL autenticado com RLS.
              </span>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setCurrentTab('configuracoes')}
                className="text-emerald-400 hover:text-emerald-300 font-semibold flex items-center gap-1 hover:underline"
              >
                <span>Configurar Supabase</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setShowLocalBanner(false)}
                className="text-slate-500 hover:text-slate-300 text-[11px]"
              >
                Ocultar
              </button>
            </div>
          </div>
        )}

        {/* Telas Dinâmicas de acordo com o menu */}
        <main className="flex-1 flex flex-col min-h-0 overflow-hidden relative">
          {currentTab === 'pdv' && (
            <PDVScreen
              configLoja={configLoja}
              operadorNome={operadorNome}
              onCartCountChange={setCartCount}
              onVendaConcluida={() => {}}
            />
          )}

          {currentTab === 'dashboard' && (
            <DashboardScreen
              onNavigateToPDV={() => setCurrentTab('pdv')}
              onNavigateToEstoque={() => setCurrentTab('estoque')}
              onNavigateToVendas={() => setCurrentTab('vendas')}
              onViewVenda={handleViewVenda}
            />
          )}

          {currentTab === 'produtos' && <ProdutosScreen />}

          {currentTab === 'estoque' && <EstoqueScreen />}

          {currentTab === 'vendas' && (
            <VendasScreen
              configLoja={configLoja}
              selectedVendaFromExternal={selectedVendaToView}
              onClearExternalVenda={() => setSelectedVendaToView(null)}
            />
          )}

          {currentTab === 'delivery' && (
            <DeliveryAdminScreen
              configLoja={configLoja}
              operadorNome={operadorNome}
              onOpenStorefrontPreview={handleOpenStorefrontPreview}
              onPendingCountChange={setDeliveryPendingCount}
            />
          )}

          {currentTab === 'compras' && <ComprasScreen operadorNome={operadorNome} />}

          {currentTab === 'lotes' && <LotesScreen />}

          {currentTab === 'financeiro' && <FinanceiroScreen operadorNome={operadorNome} />}

          {currentTab === 'configuracoes' && (
            <ConfiguracoesScreen
              configLoja={configLoja}
              onUpdateConfig={(newCfg) => setConfigLoja(newCfg)}
              onSupabaseConfigChanged={syncAuthAndConfig}
              isAuthenticated={isAuthenticated}
              operadorEmail={operadorEmail}
            />
          )}
        </main>
      </div>
    </div>
  );
}
