import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bike,
  Store,
  MapPin,
  Settings2,
  Plus,
  Edit3,
  Trash2,
  Copy,
  ExternalLink,
  RefreshCw,
  CheckCircle,
  AlertCircle,
  X,
  Save,
  Printer,
  Clock,
  CheckCheck,
  Ban,
  Search,
  PackageCheck,
  Navigation,
  Phone,
} from 'lucide-react';
import {
  BairroDelivery,
  ConfiguracaoDelivery,
  ConfiguracaoLoja,
  ExcecaoRuaDelivery,
  PedidoDelivery,
  StatusPedidoDelivery,
} from '../../types';
import {
  atualizarStatusPedidoDelivery,
  concluirPedidoDelivery,
  CONFIG_DELIVERY_PADRAO,
  excluirBairroDelivery,
  excluirExcecaoRuaDelivery,
  getBairrosDelivery,
  getConfiguracaoDelivery,
  getPedidosDelivery,
  salvarBairroDelivery,
  salvarConfiguracaoDelivery,
  salvarExcecaoRuaDelivery,
} from '../../lib/storage/delivery';
import {
  buildPublicStorefrontUrl,
  getSupabase,
  getSupabaseConfig,
  hasEnvSupabaseConfig,
  isSupabaseConfigured,
  syncPublicConfigToServer,
} from '../../lib/supabase/client';
import { formatCurrency, formatDateTime, playBeep } from '../../utils/formatters';
import { ConfirmDialog } from '../common/ConfirmDialog';

interface DeliveryAdminScreenProps {
  configLoja: ConfiguracaoLoja;
  operadorNome?: string;
  onOpenStorefrontPreview: () => void;
  onPendingCountChange?: (count: number) => void;
}

const STATUS_BADGE: Record<StatusPedidoDelivery, { label: string; classes: string }> = {
  NOVO: {
    label: 'Novo Pedido',
    classes: 'bg-amber-950 text-amber-300 border-amber-700',
  },
  EM_SEPARACAO: {
    label: 'Em Separação',
    classes: 'bg-sky-950 text-sky-300 border-sky-700',
  },
  SAIU_ENTREGA: {
    label: 'Saiu para Entrega',
    classes: 'bg-indigo-950 text-indigo-300 border-indigo-700',
  },
  PRONTO_RETIRADA: {
    label: 'Pronto p/ Retirada',
    classes: 'bg-teal-950 text-teal-300 border-teal-700',
  },
  CONCLUIDO: {
    label: 'Concluído',
    classes: 'bg-emerald-950 text-emerald-300 border-emerald-700',
  },
  CANCELADO: {
    label: 'Cancelado',
    classes: 'bg-rose-950 text-rose-300 border-rose-800',
  },
};

export const DeliveryAdminScreen: React.FC<DeliveryAdminScreenProps> = ({
  configLoja,
  operadorNome = 'Operador',
  onOpenStorefrontPreview,
  onPendingCountChange,
}) => {
  const [subTab, setSubTab] = useState<'pedidos' | 'bairros' | 'config'>('pedidos');
  const [pedidos, setPedidos] = useState<PedidoDelivery[]>([]);
  const [bairros, setBairros] = useState<BairroDelivery[]>([]);
  const [configDelivery, setConfigDelivery] = useState<ConfiguracaoDelivery>(
    CONFIG_DELIVERY_PADRAO
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  // Filtros de pedidos
  const [statusFiltro, setStatusFiltro] = useState<'ATIVOS' | 'TODOS' | StatusPedidoDelivery>(
    'ATIVOS'
  );
  const [searchPedido, setSearchPedido] = useState<string>('');
  const [processingPedidoId, setProcessingPedidoId] = useState<string | null>(null);

  // Impressão de Ticket 80mm
  const [printingPedido, setPrintingPedido] = useState<PedidoDelivery | null>(null);

  // Cancelamento de pedido
  const [cancelPedidoTarget, setCancelPedidoTarget] = useState<PedidoDelivery | null>(null);
  const [cancelMotivo, setCancelMotivo] = useState<string>('Cancelado pelo estabelecimento');

  // Modal Bairro
  const [isBairroModalOpen, setIsBairroModalOpen] = useState<boolean>(false);
  const [editingBairroId, setEditingBairroId] = useState<string | null>(null);
  const [bairroNome, setBairroNome] = useState<string>('');
  const [bairroTaxa, setBairroTaxa] = useState<string>('5.00');
  const [bairroTempo, setBairroTempo] = useState<string>('30 a 45 min');
  const [bairroAtivo, setBairroAtivo] = useState<boolean>(true);
  const [savingBairro, setSavingBairro] = useState<boolean>(false);
  const [deleteBairroTarget, setDeleteBairroTarget] = useState<BairroDelivery | null>(null);

  // Modal Exceção de Rua
  const [isExcecaoModalOpen, setIsExcecaoModalOpen] = useState<boolean>(false);
  const [editingExcecaoId, setEditingExcecaoId] = useState<string | null>(null);
  const [excecaoBairroId, setExcecaoBairroId] = useState<string>('');
  const [excecaoRua, setExcecaoRua] = useState<string>('');
  const [excecaoTaxa, setExcecaoTaxa] = useState<string>('0.00');
  const [excecaoObs, setExcecaoObs] = useState<string>('');
  const [excecaoAtivo, setExcecaoAtivo] = useState<boolean>(true);
  const [savingExcecao, setSavingExcecao] = useState<boolean>(false);

  // Config form
  const [savingConfig, setSavingConfig] = useState<boolean>(false);

  const prevNovoCountRef = useRef<number | null>(null);

  const loadAll = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [pedRes, baiRes, cfgRes] = await Promise.all([
        getPedidosDelivery(),
        getBairrosDelivery(),
        getConfiguracaoDelivery(),
      ]);

      setPedidos(pedRes.pedidos);
      setBairros(baiRes.bairros);
      setConfigDelivery(cfgRes.config);

      const ativosCount = pedRes.pedidos.filter(
        (p) =>
          p.status === 'NOVO' ||
          p.status === 'EM_SEPARACAO' ||
          p.status === 'SAIU_ENTREGA' ||
          p.status === 'PRONTO_RETIRADA'
      ).length;
      if (onPendingCountChange) {
        onPendingCountChange(ativosCount);
      }

      const novosCount = pedRes.pedidos.filter((p) => p.status === 'NOVO').length;
      if (prevNovoCountRef.current !== null && novosCount > prevNovoCountRef.current) {
        playBeep('success');
      }
      prevNovoCountRef.current = novosCount;

      if (!silent && (pedRes.error || baiRes.error)) {
        setBanner({
          type: 'error',
          text: pedRes.error || baiRes.error || 'Erro ao carregar dados do delivery.',
        });
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();

    // Atualização automática a cada 15s para receber novos pedidos
    const interval = setInterval(() => {
      loadAll(true);
    }, 15000);

    // Escuta em tempo real se Supabase Realtime estiver ativo
    let channel: any = null;
    if (isSupabaseConfigured()) {
      const client = getSupabase();
      if (client) {
        channel = client
          .channel('pedidos_delivery_changes')
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'pedidos_delivery' },
            () => {
              loadAll(true);
            }
          )
          .subscribe();
      }
    }

    return () => {
      clearInterval(interval);
      if (channel) {
        const client = getSupabase();
        if (client) client.removeChannel(channel);
      }
    };
  }, []);

  const kpis = useMemo(() => {
    const novos = pedidos.filter((p) => p.status === 'NOVO').length;
    const separacao = pedidos.filter((p) => p.status === 'EM_SEPARACAO').length;
    const rota = pedidos.filter(
      (p) => p.status === 'SAIU_ENTREGA' || p.status === 'PRONTO_RETIRADA'
    ).length;
    const faturamentoConcluido = pedidos
      .filter((p) => p.status === 'CONCLUIDO')
      .reduce((acc, p) => acc + p.total_pedido, 0);

    return { novos, separacao, rota, faturamentoConcluido };
  }, [pedidos]);

  const filteredPedidos = useMemo(() => {
    const term = searchPedido.trim().toLowerCase();
    return pedidos.filter((p) => {
      if (statusFiltro === 'ATIVOS') {
        if (p.status === 'CONCLUIDO' || p.status === 'CANCELADO') return false;
      } else if (statusFiltro !== 'TODOS' && p.status !== statusFiltro) {
        return false;
      }

      if (term) {
        const matchNum = String(p.numero_pedido).includes(term);
        const matchCod = p.codigo_acompanhamento.toLowerCase().includes(term);
        const matchCli = p.cliente_nome.toLowerCase().includes(term);
        const matchTel = p.cliente_telefone.toLowerCase().includes(term);
        const matchBai = (p.bairro_nome || '').toLowerCase().includes(term);
        if (!matchNum && !matchCod && !matchCli && !matchTel && !matchBai) return false;
      }

      return true;
    });
  }, [pedidos, statusFiltro, searchPedido]);

  const handleCopyStoreLink = async () => {
    if (!hasEnvSupabaseConfig() && isSupabaseConfigured()) {
      const cfg = getSupabaseConfig();
      if (cfg.url && cfg.anonKey) {
        await syncPublicConfigToServer(cfg.url, cfg.anonKey);
      }
    }
    const shareUrl = buildPublicStorefrontUrl(configLoja.nome_fantasia);
    navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setBanner({
      type: 'success',
      text: `Link da Loja Online copiado: ${shareUrl}`,
    });
    setTimeout(() => setCopiedLink(false), 3000);
  };

  const handleToggleLojaAberta = async () => {
    const nextCfg = { ...configDelivery, loja_aberta: !configDelivery.loja_aberta };
    setConfigDelivery(nextCfg);
    const res = await salvarConfiguracaoDelivery(nextCfg);
    if (res.success) {
      setBanner({
        type: 'success',
        text: nextCfg.loja_aberta
          ? 'Loja Online ABERTA para novos pedidos!'
          : 'Loja Online FECHADA temporariamente.',
      });
    } else {
      setBanner({ type: 'error', text: res.error || 'Erro ao alterar status da loja.' });
    }
  };

  const handleAvancarStatus = async (pedido: PedidoDelivery, nextStatus: StatusPedidoDelivery) => {
    setProcessingPedidoId(pedido.id);
    try {
      const res = await atualizarStatusPedidoDelivery(pedido.id, nextStatus);
      if (res.success) {
        await loadAll(true);
      } else {
        setBanner({ type: 'error', text: res.error || 'Erro ao atualizar status.' });
      }
    } finally {
      setProcessingPedidoId(null);
    }
  };

  const handleConcluirPedido = async (pedido: PedidoDelivery) => {
    setProcessingPedidoId(pedido.id);
    try {
      const res = await concluirPedidoDelivery(pedido, operadorNome);
      if (res.success) {
        setBanner({
          type: 'success',
          text: `Pedido #${pedido.numero_pedido} concluído! Estoque baixado e entrada de ${formatCurrency(
            pedido.total_pedido
          )} lançada no Fluxo de Caixa.`,
        });
        await loadAll(true);
      } else {
        setBanner({ type: 'error', text: res.error || 'Falha ao concluir pedido.' });
      }
    } finally {
      setProcessingPedidoId(null);
    }
  };

  const handleConfirmCancelarPedido = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelPedidoTarget) return;
    setProcessingPedidoId(cancelPedidoTarget.id);
    try {
      const res = await atualizarStatusPedidoDelivery(
        cancelPedidoTarget.id,
        'CANCELADO',
        cancelMotivo.trim() || 'Cancelado pelo estabelecimento'
      );
      if (res.success) {
        setCancelPedidoTarget(null);
        setBanner({
          type: 'success',
          text: `Pedido #${cancelPedidoTarget.numero_pedido} cancelado.`,
        });
        await loadAll(true);
      } else {
        setBanner({ type: 'error', text: res.error || 'Erro ao cancelar pedido.' });
      }
    } finally {
      setProcessingPedidoId(null);
    }
  };

  // Bairros CRUD
  const openNovoBairro = () => {
    setEditingBairroId(null);
    setBairroNome('');
    setBairroTaxa('5.00');
    setBairroTempo('30 a 45 min');
    setBairroAtivo(true);
    setIsBairroModalOpen(true);
  };

  const openEditarBairro = (b: BairroDelivery) => {
    setEditingBairroId(b.id);
    setBairroNome(b.nome_bairro);
    setBairroTaxa(b.taxa_entrega.toFixed(2));
    setBairroTempo(b.tempo_estimado);
    setBairroAtivo(b.ativo);
    setIsBairroModalOpen(true);
  };

  const handleSaveBairro = async (e: React.FormEvent) => {
    e.preventDefault();
    const taxaNum = parseFloat(bairroTaxa.replace(',', '.'));
    if (!bairroNome.trim() || isNaN(taxaNum) || taxaNum < 0) {
      setBanner({ type: 'error', text: 'Informe o nome do bairro e uma taxa válida.' });
      return;
    }

    setSavingBairro(true);
    try {
      const res = await salvarBairroDelivery({
        id: editingBairroId || undefined,
        nome_bairro: bairroNome.trim(),
        taxa_entrega: Number(taxaNum.toFixed(2)),
        tempo_estimado: bairroTempo.trim() || '30 a 45 min',
        ativo: bairroAtivo,
      });
      if (res.success) {
        setIsBairroModalOpen(false);
        setBanner({
          type: 'success',
          text: editingBairroId ? 'Bairro atualizado.' : 'Bairro atendido cadastrado.',
        });
        await loadAll(true);
      } else {
        setBanner({ type: 'error', text: res.error || 'Erro ao salvar bairro.' });
      }
    } finally {
      setSavingBairro(false);
    }
  };

  const handleConfirmDeleteBairro = async () => {
    if (!deleteBairroTarget) return;
    const res = await excluirBairroDelivery(deleteBairroTarget.id);
    setDeleteBairroTarget(null);
    if (res.success) {
      setBanner({ type: 'success', text: 'Bairro removido da área de atendimento.' });
      await loadAll(true);
    } else {
      setBanner({ type: 'error', text: res.error || 'Erro ao excluir bairro.' });
    }
  };

  // Exceções por Rua CRUD
  const openNovaExcecaoRua = (bairroId: string) => {
    setEditingExcecaoId(null);
    setExcecaoBairroId(bairroId);
    setExcecaoRua('');
    setExcecaoTaxa('0.00');
    setExcecaoObs('');
    setExcecaoAtivo(true);
    setIsExcecaoModalOpen(true);
  };

  const openEditarExcecaoRua = (exc: ExcecaoRuaDelivery) => {
    setEditingExcecaoId(exc.id);
    setExcecaoBairroId(exc.bairro_id);
    setExcecaoRua(exc.nome_rua);
    setExcecaoTaxa(exc.taxa_entrega.toFixed(2));
    setExcecaoObs(exc.observacao || '');
    setExcecaoAtivo(exc.ativo);
    setIsExcecaoModalOpen(true);
  };

  const handleSaveExcecaoRua = async (e: React.FormEvent) => {
    e.preventDefault();
    const taxaNum = parseFloat(excecaoTaxa.replace(',', '.'));
    if (!excecaoRua.trim() || isNaN(taxaNum) || taxaNum < 0) {
      setBanner({ type: 'error', text: 'Informe o nome da rua e uma taxa válida.' });
      return;
    }

    setSavingExcecao(true);
    try {
      const res = await salvarExcecaoRuaDelivery({
        id: editingExcecaoId || undefined,
        bairro_id: excecaoBairroId,
        nome_rua: excecaoRua.trim(),
        taxa_entrega: Number(taxaNum.toFixed(2)),
        observacao: excecaoObs.trim() || undefined,
        ativo: excecaoAtivo,
      });
      if (res.success) {
        setIsExcecaoModalOpen(false);
        setBanner({ type: 'success', text: 'Exceção de taxa por rua salva.' });
        await loadAll(true);
      } else {
        setBanner({ type: 'error', text: res.error || 'Erro ao salvar exceção de rua.' });
      }
    } finally {
      setSavingExcecao(false);
    }
  };

  const handleDeleteExcecaoRua = async (bairroId: string, excecaoId: string) => {
    const res = await excluirExcecaoRuaDelivery(bairroId, excecaoId);
    if (res.success) {
      await loadAll(true);
    } else {
      setBanner({ type: 'error', text: res.error || 'Erro ao remover exceção.' });
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      const res = await salvarConfiguracaoDelivery(configDelivery);
      if (res.success) {
        setBanner({ type: 'success', text: 'Configurações da Loja Online salvas!' });
      } else {
        setBanner({ type: 'error', text: res.error || 'Erro ao salvar configurações.' });
      }
    } finally {
      setSavingConfig(false);
    }
  };

  return (
    <div className="flex-1 p-6 overflow-y-auto space-y-6 bg-slate-950">
      {/* Cabeçalho e Ações da Loja Online */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight">
            Painel de Pedidos & Loja Online (Delivery)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Receba pedidos dos clientes sem login, controle bairros atendidos com exceções por rua e integre ao estoque e caixa
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleToggleLojaAberta}
            className={`px-3 py-2 rounded-lg text-xs font-bold border transition-colors flex items-center gap-1.5 ${
              configDelivery.loja_aberta
                ? 'bg-emerald-950 border-emerald-700 text-emerald-300 hover:bg-emerald-900'
                : 'bg-rose-950 border-rose-800 text-rose-300 hover:bg-rose-900'
            }`}
          >
            <Store className="w-3.5 h-3.5" />
            <span>{configDelivery.loja_aberta ? 'Loja Aberta' : 'Loja Fechada'}</span>
          </button>

          <button
            type="button"
            onClick={handleCopyStoreLink}
            className="px-3 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-lg text-xs font-semibold text-slate-200 flex items-center gap-1.5"
          >
            <Copy className="w-3.5 h-3.5 text-emerald-400" />
            <span>{copiedLink ? 'Link Copiado!' : 'Copiar Link da Loja'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenStorefrontPreview}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-emerald-950"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Abrir Loja Online</span>
          </button>

          <button
            type="button"
            onClick={() => loadAll()}
            disabled={loading}
            className="px-3 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-lg text-xs font-medium text-slate-300 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Sub-Navegação */}
      <div className="inline-flex rounded-lg bg-slate-900 border border-slate-800 p-1">
        <button
          type="button"
          onClick={() => setSubTab('pedidos')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 ${
            subTab === 'pedidos'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Bike className="w-3.5 h-3.5" />
          <span>Pedidos ({pedidos.filter((p) => p.status !== 'CONCLUIDO' && p.status !== 'CANCELADO').length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('bairros')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 ${
            subTab === 'bairros'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <MapPin className="w-3.5 h-3.5" />
          <span>Bairros & Ruas ({bairros.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('config')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 ${
            subTab === 'config'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Settings2 className="w-3.5 h-3.5" />
          <span>Config. Loja Online</span>
        </button>
      </div>

      {banner && (
        <div
          className={`p-3.5 rounded-xl text-xs flex items-center justify-between border ${
            banner.type === 'success'
              ? 'bg-emerald-950/80 border-emerald-800 text-emerald-200'
              : 'bg-rose-950/80 border-rose-800 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'success' ? (
              <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* SUB-ABA 1: PEDIDOS */}
      {subTab === 'pedidos' && (
        <div className="space-y-5">
          {/* KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-slate-900 border border-amber-900/60">
              <div className="text-xs text-amber-300 font-medium">Novos (Aguardando)</div>
              <div className="text-2xl font-bold text-white mt-1.5 font-mono tabular-nums">
                {kpis.novos}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-slate-900 border border-sky-900/60">
              <div className="text-xs text-sky-300 font-medium">Em Separação</div>
              <div className="text-2xl font-bold text-white mt-1.5 font-mono tabular-nums">
                {kpis.separacao}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-slate-900 border border-indigo-900/60">
              <div className="text-xs text-indigo-300 font-medium">Em Entrega / Retirada</div>
              <div className="text-2xl font-bold text-white mt-1.5 font-mono tabular-nums">
                {kpis.rota}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
              <div className="text-xs text-emerald-300 font-medium">Faturamento Concluído</div>
              <div className="text-2xl font-bold text-emerald-400 mt-1.5 font-mono tabular-nums">
                {formatCurrency(kpis.faturamentoConcluido)}
              </div>
            </div>
          </div>

          {/* Filtros */}
          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-col lg:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchPedido}
                onChange={(e) => setSearchPedido(e.target.value)}
                placeholder="Buscar por nº pedido, código (MP-XXXX), cliente, telefone ou bairro..."
                className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-hidden focus:border-emerald-500"
              />
            </div>

            <select
              value={statusFiltro}
              onChange={(e) => setStatusFiltro(e.target.value as any)}
              className="px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200 focus:outline-hidden focus:border-emerald-500"
            >
              <option value="ATIVOS">Em Andamento (Ativos)</option>
              <option value="TODOS">Todos os Pedidos</option>
              <option value="NOVO">Somente Novos</option>
              <option value="EM_SEPARACAO">Em Separação</option>
              <option value="SAIU_ENTREGA">Saiu para Entrega</option>
              <option value="PRONTO_RETIRADA">Pronto p/ Retirada</option>
              <option value="CONCLUIDO">Concluídos</option>
              <option value="CANCELADO">Cancelados</option>
            </select>
          </div>

          {/* Lista / Cards de Pedidos */}
          {filteredPedidos.length === 0 ? (
            <div className="p-12 rounded-2xl bg-slate-900 border border-slate-800 text-center text-slate-400 text-xs space-y-2">
              <Bike className="w-10 h-10 mx-auto text-slate-600" />
              <p>Nenhum pedido encontrado neste filtro.</p>
              <p className="text-[11px] text-slate-500">
                Compartilhe o link da Loja Online com seus clientes ou clique em “Abrir Loja Online” para testar um pedido.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {filteredPedidos.map((p) => {
                const badge = STATUS_BADGE[p.status];
                const isBusy = processingPedidoId === p.id;
                return (
                  <div
                    key={p.id}
                    className="p-5 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      {/* Topo do Card */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                        <div className="flex items-center gap-2.5">
                          <span className="text-base font-extrabold font-mono text-white">
                            #{p.numero_pedido}
                          </span>
                          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                            {p.codigo_acompanhamento}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${badge.classes}`}
                          >
                            {badge.label}
                          </span>
                        </div>

                        <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>{formatDateTime(p.created_at)}</span>
                        </div>
                      </div>

                      {/* Dados do Cliente e Entrega */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="space-y-1">
                          <div className="font-bold text-white">{p.cliente_nome}</div>
                          <div className="text-slate-400 flex items-center gap-1">
                            <Phone className="w-3 h-3 text-emerald-400" />
                            <span>{p.cliente_telefone}</span>
                          </div>
                          <div className="text-slate-300">
                            Pgto: <strong>{p.forma_pagamento}</strong>
                            {p.forma_pagamento === 'DINHEIRO' && p.troco_para
                              ? ` (Troco p/ ${formatCurrency(p.troco_para)})`
                              : ''}
                          </div>
                        </div>

                        <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                          <div className="font-bold text-emerald-300 flex items-center gap-1">
                            {p.tipo_entrega === 'ENTREGA' ? (
                              <>
                                <Bike className="w-3.5 h-3.5" />
                                <span>Entrega — {p.bairro_nome}</span>
                              </>
                            ) : (
                              <>
                                <Store className="w-3.5 h-3.5" />
                                <span>Retirada no Mercadinho</span>
                              </>
                            )}
                          </div>
                          {p.tipo_entrega === 'ENTREGA' && (
                            <div className="text-[11px] text-slate-300">
                              {p.endereco_rua}, {p.endereco_numero}
                              {p.endereco_complemento ? ` - ${p.endereco_complemento}` : ''}
                              {p.ponto_referencia ? (
                                <div className="text-slate-400">Ref: {p.ponto_referencia}</div>
                              ) : null}
                            </div>
                          )}
                          {p.regra_taxa_aplicada && (
                            <div className="text-[10px] text-slate-400">
                              {p.regra_taxa_aplicada} ({formatCurrency(p.taxa_entrega)})
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Itens */}
                      <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-1 text-xs">
                        {p.itens.map((it, idx) => (
                          <div key={idx} className="flex justify-between text-slate-300">
                            <span>
                              <strong className="text-white font-mono">{it.quantidade}x</strong>{' '}
                              {it.nome_produto}
                            </span>
                            <span className="font-mono text-slate-300">
                              {formatCurrency(it.subtotal)}
                            </span>
                          </div>
                        ))}
                        {p.observacoes && (
                          <div className="pt-1.5 mt-1.5 border-t border-slate-800 text-[11px] text-amber-300">
                            Obs: {p.observacoes}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Rodapé: Total + Botões de Fluxo */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800">
                      <div>
                        <div className="text-[11px] text-slate-400">Total do Pedido</div>
                        <div className="text-lg font-extrabold font-mono text-emerald-400 tabular-nums">
                          {formatCurrency(p.total_pedido)}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPrintingPedido(p)}
                          title="Imprimir ticket 80mm"
                          className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                        >
                          <Printer className="w-4 h-4" />
                        </button>

                        {p.status === 'NOVO' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAvancarStatus(p, 'EM_SEPARACAO')}
                            className="px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold disabled:opacity-50"
                          >
                            Aceitar e Separar
                          </button>
                        )}

                        {p.status === 'EM_SEPARACAO' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleAvancarStatus(
                                p,
                                p.tipo_entrega === 'ENTREGA' ? 'SAIU_ENTREGA' : 'PRONTO_RETIRADA'
                              )
                            }
                            className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold disabled:opacity-50"
                          >
                            {p.tipo_entrega === 'ENTREGA'
                              ? 'Saiu para Entrega'
                              : 'Pronto p/ Retirada'}
                          </button>
                        )}

                        {(p.status === 'EM_SEPARACAO' ||
                          p.status === 'SAIU_ENTREGA' ||
                          p.status === 'PRONTO_RETIRADA') && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleConcluirPedido(p)}
                            className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <PackageCheck className="w-4 h-4" />
                            <span>Concluir e Baixar Caixa</span>
                          </button>
                        )}

                        {p.status !== 'CONCLUIDO' && p.status !== 'CANCELADO' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setCancelPedidoTarget(p);
                              setCancelMotivo('Cancelado pelo estabelecimento');
                            }}
                            title="Cancelar pedido"
                            className="p-2 rounded-lg bg-slate-800 hover:bg-rose-950 text-slate-400 hover:text-rose-300"
                          >
                            <Ban className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-ABA 2: BAIRROS ATENDIDOS & EXCEÇÕES POR RUA */}
      {subTab === 'bairros' && (
        <div className="space-y-5">
          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-300 space-y-1">
              <div className="font-bold text-white">
                Controle de Bairros Atendidos e Exceções por Rua
              </div>
              <p className="text-slate-400">
                A Loja Online bloqueia automaticamente entregas para bairros fora desta lista (ou inativos). Dentro de cada bairro, você pode cadastrar exceções com taxa diferenciada por rua.
              </p>
            </div>

            <button
              type="button"
              onClick={openNovoBairro}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Novo Bairro Atendido</span>
            </button>
          </div>

          {bairros.length === 0 ? (
            <div className="p-10 rounded-xl bg-slate-900 border border-slate-800 text-center text-slate-400 text-xs">
              Nenhum bairro cadastrado. Adicione os bairros atendidos para liberar entregas na Loja Online.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {bairros.map((b) => (
                <div
                  key={b.id}
                  className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-bold text-white">{b.nome_bairro}</h3>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            b.ativo
                              ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {b.ativo ? 'Ativo' : 'Bloqueado / Inativo'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-400 mt-1 flex items-center gap-3">
                        <span>
                          Taxa padrão:{' '}
                          <strong className="text-emerald-400 font-mono">
                            {formatCurrency(b.taxa_entrega)}
                          </strong>
                        </span>
                        <span>·</span>
                        <span>Prazo: {b.tempo_estimado}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditarBairro(b)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteBairroTarget(b)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950 text-slate-400 hover:text-rose-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Exceções por Rua */}
                  <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                        <Navigation className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Exceções de Valor por Rua ({b.excecoes_rua?.length || 0})</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => openNovaExcecaoRua(b.id)}
                        className="text-[11px] text-emerald-400 hover:text-emerald-300 font-bold flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Adicionar Rua</span>
                      </button>
                    </div>

                    {!b.excecoes_rua || b.excecoes_rua.length === 0 ? (
                      <p className="text-[11px] text-slate-500">
                        Nenhuma exceção cadastrada. Todas as ruas deste bairro usam a taxa padrão ({formatCurrency(b.taxa_entrega)}).
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {b.excecoes_rua.map((exc) => (
                          <div
                            key={exc.id}
                            className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-200 truncate">
                                {exc.nome_rua}
                                {!exc.ativo && (
                                  <span className="ml-2 text-[10px] text-slate-500">(Inativa)</span>
                                )}
                              </div>
                              {exc.observacao && (
                                <div className="text-[10px] text-slate-400 truncate">
                                  {exc.observacao}
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono font-bold text-emerald-400">
                                {exc.taxa_entrega === 0
                                  ? 'Grátis'
                                  : formatCurrency(exc.taxa_entrega)}
                              </span>
                              <button
                                type="button"
                                onClick={() => openEditarExcecaoRua(exc)}
                                className="p-1 text-slate-400 hover:text-white"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteExcecaoRua(b.id, exc.id)}
                                className="p-1 text-slate-400 hover:text-rose-400"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUB-ABA 3: CONFIGURAÇÕES DA LOJA ONLINE */}
      {subTab === 'config' && (
        <form
          onSubmit={handleSaveConfig}
          className="p-6 rounded-2xl bg-slate-900 border border-slate-800 max-w-3xl space-y-5"
        >
          <h3 className="text-base font-bold text-white border-b border-slate-800 pb-3">
            Preferências da Loja Online & Delivery
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-white">Loja Online Aberta</div>
                <div className="text-[11px] text-slate-400">
                  Permite que clientes enviem novos pedidos
                </div>
              </div>
              <input
                type="checkbox"
                checked={configDelivery.loja_aberta}
                onChange={(e) =>
                  setConfigDelivery({ ...configDelivery, loja_aberta: e.target.checked })
                }
                className="w-4 h-4 rounded text-emerald-600 bg-slate-900 border-slate-700"
              />
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-white">Aceitar Retirada no Mercadinho</div>
                <div className="text-[11px] text-slate-400">
                  Libera retirada sem taxa para o cliente
                </div>
              </div>
              <input
                type="checkbox"
                checked={configDelivery.aceita_retirada}
                onChange={(e) =>
                  setConfigDelivery({ ...configDelivery, aceita_retirada: e.target.checked })
                }
                className="w-4 h-4 rounded text-emerald-600 bg-slate-900 border-slate-700"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Pedido Mínimo em Produtos (R$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={configDelivery.pedido_minimo}
                onChange={(e) =>
                  setConfigDelivery({
                    ...configDelivery,
                    pedido_minimo: parseFloat(e.target.value) || 0,
                  })
                }
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Tempo Estimado p/ Retirada
              </label>
              <input
                type="text"
                value={configDelivery.tempo_retirada}
                onChange={(e) =>
                  setConfigDelivery({ ...configDelivery, tempo_retirada: e.target.value })
                }
                placeholder="Ex: 15 a 25 min"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                WhatsApp da Loja
              </label>
              <input
                type="text"
                value={configDelivery.whatsapp_loja}
                onChange={(e) =>
                  setConfigDelivery({ ...configDelivery, whatsapp_loja: e.target.value })
                }
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Chave Pix para Exibir na Loja (opcional)
              </label>
              <input
                type="text"
                value={configDelivery.chave_pix || ''}
                onChange={(e) =>
                  setConfigDelivery({ ...configDelivery, chave_pix: e.target.value })
                }
                placeholder="CNPJ, celular ou chave aleatória"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Mensagem de Boas-Vindas da Vitrine
              </label>
              <input
                type="text"
                value={configDelivery.mensagem_boas_vindas}
                onChange={(e) =>
                  setConfigDelivery({ ...configDelivery, mensagem_boas_vindas: e.target.value })
                }
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingConfig}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-2 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{savingConfig ? 'Salvando...' : 'Salvar Configurações'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Modal Novo / Editar Bairro */}
      {isBairroModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                {editingBairroId ? 'Editar Bairro Atendido' : 'Novo Bairro Atendido'}
              </h3>
              <button
                type="button"
                onClick={() => setIsBairroModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBairro} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Nome do Bairro *
                </label>
                <input
                  type="text"
                  required
                  value={bairroNome}
                  onChange={(e) => setBairroNome(e.target.value)}
                  placeholder="Ex: Centro, Costeira, Bockmann..."
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Taxa Padrão (R$) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={bairroTaxa}
                    onChange={(e) => setBairroTaxa(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Tempo Estimado
                  </label>
                  <input
                    type="text"
                    value={bairroTempo}
                    onChange={(e) => setBairroTempo(e.target.value)}
                    placeholder="30 a 45 min"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  id="bairro-ativo"
                  type="checkbox"
                  checked={bairroAtivo}
                  onChange={(e) => setBairroAtivo(e.target.checked)}
                  className="w-4 h-4 rounded bg-slate-950 border-slate-700 text-emerald-600"
                />
                <label htmlFor="bairro-ativo" className="text-xs text-slate-300 cursor-pointer">
                  Liberar entregas para este bairro na Loja Online
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsBairroModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingBairro}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                >
                  {savingBairro ? 'Salvando...' : 'Salvar Bairro'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Nova / Editar Exceção por Rua */}
      {isExcecaoModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                {editingExcecaoId ? 'Editar Exceção de Rua' : 'Nova Exceção de Taxa por Rua'}
              </h3>
              <button
                type="button"
                onClick={() => setIsExcecaoModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveExcecaoRua} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Nome da Rua / Avenida *
                </label>
                <input
                  type="text"
                  required
                  value={excecaoRua}
                  onChange={(e) => setExcecaoRua(e.target.value)}
                  placeholder="Ex: Rua Julia da Costa, Av. Paranaguá..."
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                />
                <span className="text-[10px] text-slate-400 mt-1 block">
                  A comparação ignora acentos e maiúsculas/minúsculas.
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Taxa Especial para Esta Rua (R$) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={excecaoTaxa}
                  onChange={(e) => setExcecaoTaxa(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Observação (opcional)
                </label>
                <input
                  type="text"
                  value={excecaoObs}
                  onChange={(e) => setExcecaoObs(e.target.value)}
                  placeholder="Ex: Rua da loja (grátis) ou trecho distante"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  id="exc-ativo"
                  type="checkbox"
                  checked={excecaoAtivo}
                  onChange={(e) => setExcecaoAtivo(e.target.checked)}
                  className="w-4 h-4 rounded bg-slate-950 border-slate-700 text-emerald-600"
                />
                <label htmlFor="exc-ativo" className="text-xs text-slate-300 cursor-pointer">
                  Regra ativa
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsExcecaoModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingExcecao}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                >
                  {savingExcecao ? 'Salvando...' : 'Salvar Exceção'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Cancelar Pedido */}
      {cancelPedidoTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-rose-800/70 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                Cancelar Pedido #{cancelPedidoTarget.numero_pedido}
              </h3>
              <button
                type="button"
                onClick={() => setCancelPedidoTarget(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmCancelarPedido} className="p-5 space-y-4">
              <p className="text-xs text-slate-300">
                Cliente: <strong>{cancelPedidoTarget.cliente_nome}</strong> (
                {formatCurrency(cancelPedidoTarget.total_pedido)})
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Motivo do Cancelamento
                </label>
                <input
                  type="text"
                  required
                  value={cancelMotivo}
                  onChange={(e) => setCancelMotivo(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setCancelPedidoTarget(null)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold"
                >
                  Confirmar Cancelamento
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Ticket Térmico 80mm para Separação / Entrega */}
      {printingPedido && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPrintingPedido(null)}
        >
          <div
            className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                Ticket de Separação / Entrega #{printingPedido.numero_pedido}
              </h3>
              <button
                type="button"
                onClick={() => setPrintingPedido(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto bg-slate-950 flex justify-center">
              <div
                id="printable-receipt"
                className="w-full max-w-[340px] bg-white text-black p-4 rounded-lg font-mono text-[11px] leading-tight"
              >
                <div className="text-center pb-2 border-b border-dashed border-neutral-400">
                  <div className="font-bold text-xs uppercase">{configLoja.nome_fantasia}</div>
                  <div className="font-bold text-xs mt-1">
                    PEDIDO DELIVERY #{printingPedido.numero_pedido}
                  </div>
                  <div className="text-[10px]">
                    CÓD: {printingPedido.codigo_acompanhamento} ·{' '}
                    {formatDateTime(printingPedido.created_at)}
                  </div>
                </div>

                <div className="py-2 border-b border-dashed border-neutral-400 space-y-0.5 text-[10px]">
                  <div>
                    <strong>CLIENTE:</strong> {printingPedido.cliente_nome}
                  </div>
                  <div>
                    <strong>FONE:</strong> {printingPedido.cliente_telefone}
                  </div>
                  <div>
                    <strong>MODALIDADE:</strong>{' '}
                    {printingPedido.tipo_entrega === 'ENTREGA'
                      ? `ENTREGA (${printingPedido.bairro_nome})`
                      : 'RETIRADA NA LOJA'}
                  </div>
                  {printingPedido.tipo_entrega === 'ENTREGA' && (
                    <>
                      <div>
                        <strong>ENDEREÇO:</strong> {printingPedido.endereco_rua},{' '}
                        {printingPedido.endereco_numero}
                        {printingPedido.endereco_complemento
                          ? ` (${printingPedido.endereco_complemento})`
                          : ''}
                      </div>
                      {printingPedido.ponto_referencia && (
                        <div>
                          <strong>REF:</strong> {printingPedido.ponto_referencia}
                        </div>
                      )}
                    </>
                  )}
                </div>

                <div className="py-2 border-b border-dashed border-neutral-400 space-y-1 text-[10px]">
                  <div className="font-bold">ITENS DO PEDIDO:</div>
                  {printingPedido.itens.map((it, idx) => (
                    <div key={idx} className="flex justify-between">
                      <span>
                        {it.quantidade}x {it.nome_produto}
                      </span>
                      <span className="font-bold">{formatCurrency(it.subtotal)}</span>
                    </div>
                  ))}
                </div>

                <div className="py-2 border-b border-dashed border-neutral-400 space-y-0.5 text-[10px]">
                  <div className="flex justify-between">
                    <span>PRODUTOS:</span>
                    <span>{formatCurrency(printingPedido.subtotal_produtos)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>TAXA ENTREGA:</span>
                    <span>{formatCurrency(printingPedido.taxa_entrega)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-xs pt-1">
                    <span>TOTAL:</span>
                    <span>{formatCurrency(printingPedido.total_pedido)}</span>
                  </div>
                  <div className="pt-1">
                    <strong>PAGAMENTO:</strong> {printingPedido.forma_pagamento}
                    {printingPedido.forma_pagamento === 'DINHEIRO' && printingPedido.troco_para
                      ? ` | TROCO P/ ${formatCurrency(printingPedido.troco_para)} (LEVAR ${formatCurrency(
                          printingPedido.troco_para - printingPedido.total_pedido
                        )})`
                      : ''}
                  </div>
                  {printingPedido.observacoes && (
                    <div>
                      <strong>OBS:</strong> {printingPedido.observacoes}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="p-4 bg-slate-950 border-t border-slate-800 flex gap-3">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2"
              >
                <Printer className="w-4 h-4" />
                <span>Imprimir Ticket</span>
              </button>
              <button
                type="button"
                onClick={() => setPrintingPedido(null)}
                className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteBairroTarget)}
        title="Excluir Bairro Atendido"
        description={
          deleteBairroTarget
            ? `Deseja excluir "${deleteBairroTarget.nome_bairro}" e todas as suas exceções de rua? Clientes deste bairro não conseguirão mais pedir entrega.`
            : ''
        }
        variant="danger"
        confirmLabel="Sim, Excluir Bairro"
        onConfirm={handleConfirmDeleteBairro}
        onCancel={() => setDeleteBairroTarget(null)}
      />
    </div>
  );
};
