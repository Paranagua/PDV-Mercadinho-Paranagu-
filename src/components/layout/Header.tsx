import React, { useEffect, useState } from 'react';
import { ShoppingCart, Database, AlertCircle, CheckCircle2, Clock, Menu } from 'lucide-react';

interface HeaderProps {
  currentTab: string;
  onNavigateToConfig: () => void;
  onOpenPDV: () => void;
  onToggleMobileMenu?: () => void;
  cartCount?: number;
  supabaseConfigured: boolean;
  isAuthenticated: boolean;
  operadorNome: string;
}

const TAB_TITLES: Record<string, string> = {
  pdv: 'Frente de Caixa (PDV)',
  delivery: 'Pedidos & Loja Online (Delivery)',
  dashboard: 'Visão Geral & Indicadores',
  produtos: 'Cadastro & Consulta de Produtos',
  estoque: 'Controle de Estoque & Movimentações',
  vendas: 'Histórico de Vendas',
  compras: 'Compras & Importação de NF-e (XML)',
  lotes: 'Controle de Lotes, Validade & Fornecedores',
  financeiro: 'Contas a Pagar/Receber & Fluxo de Caixa',
  configuracoes: 'Configurações & Integração Supabase',
};

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  onNavigateToConfig,
  onOpenPDV,
  onToggleMobileMenu,
  cartCount = 0,
  supabaseConfigured,
  isAuthenticated,
  operadorNome,
}) => {
  const [currentTime, setCurrentTime] = useState<string>('');

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setCurrentTime(
        new Intl.DateTimeFormat('pt-BR', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }).format(now)
      );
    };

    updateClock();
    const interval = setInterval(updateClock, 1000);

    return () => clearInterval(interval);
  }, []);

  const isConnectedAndAuth = supabaseConfigured && isAuthenticated;

  return (
    <header className="h-16 px-4 sm:px-6 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-4 sm:gap-6 shrink-0 z-20">
      {/* Zona 1: Botão Menu Mobile + Título contextual da tela */}
      <div className="flex items-center gap-3 min-w-0">
        {onToggleMobileMenu && (
          <button
            type="button"
            onClick={onToggleMobileMenu}
            aria-label="Abrir menu lateral"
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 md:hidden shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}
        <h1 className="text-sm sm:text-base font-semibold text-slate-100 truncate">
          {TAB_TITLES[currentTab] || 'Mercadinho Paranaguá'}
        </h1>
        <span className="hidden sm:inline text-xs text-slate-500">·</span>
        <span className="hidden sm:inline text-xs text-slate-400 truncate max-w-[180px]">
          {operadorNome}
        </span>
      </div>

      {/* Zona 2: Relógio em tempo real */}
      <div className="hidden lg:flex items-center gap-2 text-xs text-slate-300 font-mono tabular-nums">
        <Clock className="w-3.5 h-3.5 text-slate-400" />
        <span>{currentTime}</span>
      </div>

      {/* Zona 3: Ações e Status da Conexão */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <button
          onClick={onNavigateToConfig}
          title={
            isConnectedAndAuth
              ? 'Supabase Conectado e Autenticado'
              : 'Configurar conexão Supabase'
          }
          className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
            isConnectedAndAuth
              ? 'bg-emerald-950/50 border-emerald-800 text-emerald-300 hover:bg-emerald-900/50'
              : 'bg-amber-950/50 border-amber-800 text-amber-300 hover:bg-amber-900/50'
          }`}
        >
          <Database className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">
            {isConnectedAndAuth ? 'Supabase Conectado' : 'Modo Local'}
          </span>
          {isConnectedAndAuth ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
          )}
        </button>

        {currentTab !== 'pdv' && (
          <button
            onClick={onOpenPDV}
            className="flex items-center gap-2 px-3 sm:px-4 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-500 transition-colors whitespace-nowrap shadow-sm shadow-emerald-950"
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Abrir Caixa [F8]</span>
            <span className="sm:hidden">PDV</span>
            {cartCount > 0 && (
              <span className="px-1.5 py-0.2 bg-emerald-800 rounded text-[11px] font-mono tabular-nums">
                {cartCount}
              </span>
            )}
          </button>
        )}
      </div>
    </header>
  );
};
