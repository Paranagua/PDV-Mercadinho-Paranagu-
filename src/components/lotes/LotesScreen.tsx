import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  AlertTriangle,
  CheckCircle,
  AlertCircle,
  Search,
  Plus,
  RefreshCw,
  Building2,
  PackageX,
  Edit3,
  X,
  Save,
  Clock,
  ShieldAlert,
} from 'lucide-react';
import { Fornecedor, LoteProduto, Produto } from '../../types';
import { getProdutos } from '../../lib/storage';
import {
  darBaixaPerdaLote,
  getFornecedores,
  getLotesProdutos,
  salvarFornecedor,
  salvarLoteProduto,
} from '../../lib/storage/phase2';
import { formatCurrency, formatDate, formatQuantity } from '../../utils/formatters';

function getDaysUntilExpiry(dateStr: string): number {
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return 9999;
  const expiry = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((expiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

type FiltroValidade = 'TODOS' | 'VENCIDOS' | 'CRITICO_7D' | 'ATENCAO_30D' | 'OK' | 'ESGOTADOS';

export const LotesScreen: React.FC = () => {
  const [subTab, setSubTab] = useState<'lotes' | 'fornecedores'>('lotes');
  const [lotes, setLotes] = useState<LoteProduto[]>([]);
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filtros de Lotes
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [filtroValidade, setFiltroValidade] = useState<FiltroValidade>('TODOS');
  const [filtroFornecedor, setFiltroFornecedor] = useState<string>('TODOS');

  // Filtros de Fornecedores
  const [searchFornecedor, setSearchFornecedor] = useState<string>('');

  // Modal Novo / Editar Lote
  const [isLoteModalOpen, setIsLoteModalOpen] = useState<boolean>(false);
  const [editingLoteId, setEditingLoteId] = useState<string | null>(null);
  const [loteProdutoId, setLoteProdutoId] = useState<string>('');
  const [loteFornecedorId, setLoteFornecedorId] = useState<string>('');
  const [loteNumero, setLoteNumero] = useState<string>('');
  const [loteFabricacao, setLoteFabricacao] = useState<string>('');
  const [loteValidade, setLoteValidade] = useState<string>('');
  const [loteQtdInicial, setLoteQtdInicial] = useState<string>('1');
  const [loteQtdAtual, setLoteQtdAtual] = useState<string>('1');
  const [loteCusto, setLoteCusto] = useState<string>('0.00');
  const [loteObs, setLoteObs] = useState<string>('');
  const [isSavingLote, setIsSavingLote] = useState<boolean>(false);

  // Modal Baixa por Perda / Vencimento
  const [baixaLote, setBaixaLote] = useState<LoteProduto | null>(null);
  const [baixaQtd, setBaixaQtd] = useState<string>('');
  const [baixaMotivo, setBaixaMotivo] = useState<string>('Produto vencido / descarte');
  const [isBaixando, setIsBaixando] = useState<boolean>(false);

  // Modal Novo / Editar Fornecedor
  const [isFornModalOpen, setIsFornModalOpen] = useState<boolean>(false);
  const [editingFornId, setEditingFornId] = useState<string | null>(null);
  const [fornRazao, setFornRazao] = useState<string>('');
  const [fornFantasia, setFornFantasia] = useState<string>('');
  const [fornCnpj, setFornCnpj] = useState<string>('');
  const [fornIe, setFornIe] = useState<string>('');
  const [fornTelefone, setFornTelefone] = useState<string>('');
  const [fornEmail, setFornEmail] = useState<string>('');
  const [fornEndereco, setFornEndereco] = useState<string>('');
  const [fornObs, setFornObs] = useState<string>('');
  const [fornAtivo, setFornAtivo] = useState<boolean>(true);
  const [isSavingForn, setIsSavingForn] = useState<boolean>(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [lotesRes, fornRes, prodRes] = await Promise.all([
        getLotesProdutos(),
        getFornecedores(),
        getProdutos(),
      ]);

      setLotes(lotesRes.lotes);
      setFornecedores(fornRes.fornecedores);
      setProdutos(prodRes.produtos);

      if (lotesRes.error || fornRes.error) {
        setBanner({
          type: 'error',
          text: lotesRes.error || fornRes.error || 'Erro ao carregar lotes.',
        });
      }
    } finally {
      setLoading(false);
    }
  };

  // KPIs de validade considerando apenas lotes com saldo > 0
  const kpis = useMemo(() => {
    let vencidos = 0;
    let critico7 = 0;
    let atencao30 = 0;
    let emDia = 0;
    let unidadesEmRisco = 0;

    for (const l of lotes) {
      if (l.quantidade_atual <= 0) continue;
      const dias = getDaysUntilExpiry(l.data_validade);
      if (dias < 0) {
        vencidos++;
        unidadesEmRisco += l.quantidade_atual;
      } else if (dias <= 7) {
        critico7++;
        unidadesEmRisco += l.quantidade_atual;
      } else if (dias <= 30) {
        atencao30++;
      } else {
        emDia++;
      }
    }

    return { vencidos, critico7, atencao30, emDia, unidadesEmRisco };
  }, [lotes]);

  const filteredLotes = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return lotes.filter((l) => {
      const dias = getDaysUntilExpiry(l.data_validade);
      const hasStock = l.quantidade_atual > 0;

      if (filtroValidade === 'VENCIDOS' && (!hasStock || dias >= 0)) return false;
      if (filtroValidade === 'CRITICO_7D' && (!hasStock || dias < 0 || dias > 7)) return false;
      if (filtroValidade === 'ATENCAO_30D' && (!hasStock || dias <= 7 || dias > 30)) return false;
      if (filtroValidade === 'OK' && (!hasStock || dias <= 30)) return false;
      if (filtroValidade === 'ESGOTADOS' && hasStock) return false;

      if (filtroFornecedor !== 'TODOS' && l.fornecedor_id !== filtroFornecedor) {
        return false;
      }

      if (term) {
        const matchProd = (l.nome_produto || '').toLowerCase().includes(term);
        const matchBarras = (l.codigo_barras || '').toLowerCase().includes(term);
        const matchLote = l.numero_lote.toLowerCase().includes(term);
        const matchForn = (l.nome_fornecedor || '').toLowerCase().includes(term);
        if (!matchProd && !matchBarras && !matchLote && !matchForn) return false;
      }

      return true;
    });
  }, [lotes, searchTerm, filtroValidade, filtroFornecedor]);

  const filteredFornecedores = useMemo(() => {
    const term = searchFornecedor.trim().toLowerCase();
    if (!term) return fornecedores;
    return fornecedores.filter(
      (f) =>
        f.nome_fantasia.toLowerCase().includes(term) ||
        f.razao_social.toLowerCase().includes(term) ||
        f.cnpj.toLowerCase().includes(term)
    );
  }, [fornecedores, searchFornecedor]);

  const openNewLoteModal = () => {
    setEditingLoteId(null);
    const defaultProd = produtos[0];
    setLoteProdutoId(defaultProd?.id || '');
    setLoteFornecedorId('');
    setLoteNumero('');
    setLoteFabricacao('');
    const in30 = new Date();
    in30.setDate(in30.getDate() + 30);
    setLoteValidade(in30.toISOString().slice(0, 10));
    setLoteQtdInicial('1');
    setLoteQtdAtual('1');
    setLoteCusto(defaultProd ? defaultProd.preco_custo.toFixed(2) : '0.00');
    setLoteObs('');
    setIsLoteModalOpen(true);
  };

  const openEditLoteModal = (lote: LoteProduto) => {
    setEditingLoteId(lote.id);
    setLoteProdutoId(lote.produto_id);
    setLoteFornecedorId(lote.fornecedor_id || '');
    setLoteNumero(lote.numero_lote);
    setLoteFabricacao(lote.data_fabricacao || '');
    setLoteValidade(lote.data_validade);
    setLoteQtdInicial(String(lote.quantidade_inicial));
    setLoteQtdAtual(String(lote.quantidade_atual));
    setLoteCusto(Number(lote.preco_custo_lote || 0).toFixed(2));
    setLoteObs(lote.observacoes || '');
    setIsLoteModalOpen(true);
  };

  const handleSaveLote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loteProdutoId || !loteNumero.trim() || !loteValidade) {
      setBanner({ type: 'error', text: 'Preencha produto, número do lote e data de validade.' });
      return;
    }

    const qtdIni = parseFloat(loteQtdInicial.replace(',', '.')) || 0;
    const qtdAtu = editingLoteId
      ? parseFloat(loteQtdAtual.replace(',', '.')) || 0
      : qtdIni;

    setIsSavingLote(true);
    try {
      const res = await salvarLoteProduto({
        id: editingLoteId || undefined,
        produto_id: loteProdutoId,
        fornecedor_id: loteFornecedorId || null,
        numero_lote: loteNumero.trim(),
        data_fabricacao: loteFabricacao || null,
        data_validade: loteValidade,
        quantidade_inicial: qtdIni,
        quantidade_atual: qtdAtu,
        preco_custo_lote: parseFloat(loteCusto.replace(',', '.')) || 0,
        observacoes: loteObs.trim() || undefined,
      });

      if (res.success) {
        setIsLoteModalOpen(false);
        setBanner({
          type: 'success',
          text: editingLoteId ? 'Lote atualizado com sucesso.' : 'Lote cadastrado com sucesso.',
        });
        await loadData();
      } else {
        setBanner({ type: 'error', text: res.error || 'Falha ao salvar lote.' });
      }
    } finally {
      setIsSavingLote(false);
    }
  };

  const openBaixaModal = (lote: LoteProduto) => {
    setBaixaLote(lote);
    setBaixaQtd(String(lote.quantidade_atual));
    const dias = getDaysUntilExpiry(lote.data_validade);
    setBaixaMotivo(
      dias < 0 ? 'Descarte por vencimento de validade' : 'Perda / avaria de mercadoria'
    );
  };

  const handleConfirmBaixa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!baixaLote) return;
    const qtd = parseFloat(baixaQtd.replace(',', '.'));
    if (isNaN(qtd) || qtd <= 0 || qtd > baixaLote.quantidade_atual) {
      setBanner({
        type: 'error',
        text: 'Informe uma quantidade válida até o saldo atual do lote.',
      });
      return;
    }

    setIsBaixando(true);
    try {
      const res = await darBaixaPerdaLote(
        baixaLote,
        qtd,
        baixaMotivo.trim() || 'Baixa de lote'
      );
      if (res.success) {
        setBaixaLote(null);
        setBanner({
          type: 'success',
          text: `Baixa registrada no lote ${baixaLote.numero_lote} e estoque atualizado.`,
        });
        await loadData();
      } else {
        setBanner({ type: 'error', text: res.error || 'Falha ao dar baixa no lote.' });
      }
    } finally {
      setIsBaixando(false);
    }
  };

  const openNewFornModal = () => {
    setEditingFornId(null);
    setFornRazao('');
    setFornFantasia('');
    setFornCnpj('');
    setFornIe('');
    setFornTelefone('');
    setFornEmail('');
    setFornEndereco('');
    setFornObs('');
    setFornAtivo(true);
    setIsFornModalOpen(true);
  };

  const openEditFornModal = (f: Fornecedor) => {
    setEditingFornId(f.id);
    setFornRazao(f.razao_social);
    setFornFantasia(f.nome_fantasia);
    setFornCnpj(f.cnpj);
    setFornIe(f.inscricao_estadual || '');
    setFornTelefone(f.telefone || '');
    setFornEmail(f.email || '');
    setFornEndereco(f.endereco || '');
    setFornObs(f.observacoes || '');
    setFornAtivo(f.ativo);
    setIsFornModalOpen(true);
  };

  const handleSaveFornecedor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fornRazao.trim() || !fornFantasia.trim() || !fornCnpj.trim()) {
      setBanner({
        type: 'error',
        text: 'Razão social, nome fantasia e CNPJ são obrigatórios.',
      });
      return;
    }

    setIsSavingForn(true);
    try {
      const res = await salvarFornecedor({
        id: editingFornId || undefined,
        razao_social: fornRazao.trim(),
        nome_fantasia: fornFantasia.trim(),
        cnpj: fornCnpj.trim(),
        inscricao_estadual: fornIe.trim() || undefined,
        telefone: fornTelefone.trim() || undefined,
        email: fornEmail.trim() || undefined,
        endereco: fornEndereco.trim() || undefined,
        observacoes: fornObs.trim() || undefined,
        ativo: fornAtivo,
      });

      if (res.success) {
        setIsFornModalOpen(false);
        setBanner({
          type: 'success',
          text: editingFornId
            ? 'Fornecedor atualizado com sucesso.'
            : 'Fornecedor cadastrado com sucesso.',
        });
        await loadData();
      } else {
        setBanner({ type: 'error', text: res.error || 'Erro ao salvar fornecedor.' });
      }
    } finally {
      setIsSavingForn(false);
    }
  };

  const renderStatusBadge = (lote: LoteProduto) => {
    if (lote.quantidade_atual <= 0) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-800 text-slate-400">
          Esgotado
        </span>
      );
    }

    const dias = getDaysUntilExpiry(lote.data_validade);
    if (dias < 0) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-950 text-rose-300 border border-rose-800">
          <ShieldAlert className="w-3 h-3" />
          Vencido há {Math.abs(dias)}d
        </span>
      );
    }
    if (dias === 0) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-950 text-rose-300 border border-rose-800">
          <AlertTriangle className="w-3 h-3" />
          Vence hoje
        </span>
      );
    }
    if (dias <= 7) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-950 text-amber-300 border border-amber-800">
          <Clock className="w-3 h-3" />
          Vence em {dias}d
        </span>
      );
    }
    if (dias <= 30) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-yellow-950/70 text-yellow-300 border border-yellow-800/80">
          Vence em {dias}d
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-950 text-emerald-300 border border-emerald-800">
        Em dia ({dias}d)
      </span>
    );
  };

  return (
    <div className="flex-1 p-6 overflow-y-auto space-y-6 bg-slate-950">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight">
            Controle de Lotes, Validades & Fornecedores
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Rastreabilidade por fornecedor e baixa automática FEFO (vence primeiro, sai primeiro) nas vendas do PDV
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-900 border border-slate-800 p-1">
            <button
              type="button"
              onClick={() => setSubTab('lotes')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                subTab === 'lotes'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span>Lotes ({lotes.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('fornecedores')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                subTab === 'fornecedores'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Fornecedores ({fornecedores.length})</span>
            </button>
          </div>

          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="px-3 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-lg text-xs font-medium text-slate-300 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </button>

          {subTab === 'lotes' ? (
            <button
              type="button"
              onClick={openNewLoteModal}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-emerald-950"
            >
              <Plus className="w-4 h-4" />
              <span>Novo Lote</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={openNewFornModal}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-emerald-950"
            >
              <Plus className="w-4 h-4" />
              <span>Novo Fornecedor</span>
            </button>
          )}
        </div>
      </div>

      {/* Banner de feedback */}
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

      {/* KPIs de Validade */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => {
            setSubTab('lotes');
            setFiltroValidade('VENCIDOS');
          }}
          className="text-left p-4 rounded-xl bg-slate-900 border border-rose-900/60 hover:border-rose-700 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-rose-300">Lotes Vencidos</span>
            <ShieldAlert className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-bold text-white mt-2 font-mono tabular-nums">
            {kpis.vencidos}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            Exigem retirada da gôndola e baixa
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setSubTab('lotes');
            setFiltroValidade('CRITICO_7D');
          }}
          className="text-left p-4 rounded-xl bg-slate-900 border border-amber-900/60 hover:border-amber-700 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-amber-300">Crítico (até 7 dias)</span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-white mt-2 font-mono tabular-nums">
            {kpis.critico7}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            Prioridade máxima para giro / promoção
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setSubTab('lotes');
            setFiltroValidade('ATENCAO_30D');
          }}
          className="text-left p-4 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-yellow-300">Atenção (8 a 30 dias)</span>
            <Clock className="w-4 h-4 text-yellow-400" />
          </div>
          <div className="text-2xl font-bold text-white mt-2 font-mono tabular-nums">
            {kpis.atencao30}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            Acompanhar saída nas próximas semanas
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setSubTab('lotes');
            setFiltroValidade('OK');
          }}
          className="text-left p-4 rounded-xl bg-slate-900 border border-slate-800 hover:border-emerald-800 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-emerald-300">Lotes em Dia (&gt; 30d)</span>
            <CheckCircle className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-white mt-2 font-mono tabular-nums">
            {kpis.emDia}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            {fornecedores.length} fornecedores cadastrados
          </p>
        </button>
      </div>

      {/* Conteúdo por Sub-Aba */}
      {subTab === 'lotes' ? (
        <div className="space-y-4">
          {/* Barra de Filtros */}
          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-col lg:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por produto, código de barras, nº do lote ou fornecedor..."
                className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-hidden focus:border-emerald-500"
              />
            </div>

            <select
              value={filtroValidade}
              onChange={(e) => setFiltroValidade(e.target.value as FiltroValidade)}
              className="px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200 focus:outline-hidden focus:border-emerald-500"
            >
              <option value="TODOS">Todos os Status</option>
              <option value="VENCIDOS">Somente Vencidos</option>
              <option value="CRITICO_7D">Vencem em até 7 dias</option>
              <option value="ATENCAO_30D">Vencem entre 8 e 30 dias</option>
              <option value="OK">Em dia (&gt; 30 dias)</option>
              <option value="ESGOTADOS">Lotes Esgotados</option>
            </select>

            <select
              value={filtroFornecedor}
              onChange={(e) => setFiltroFornecedor(e.target.value)}
              className="px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200 focus:outline-hidden focus:border-emerald-500"
            >
              <option value="TODOS">Todos os Fornecedores</option>
              {fornecedores.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome_fantasia}
                </option>
              ))}
            </select>
          </div>

          {/* Tabela de Lotes */}
          <div className="rounded-xl bg-slate-900 border border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-950/70 border-b border-slate-800 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    <th className="py-3 px-4">Produto</th>
                    <th className="py-3 px-4">Nº Lote</th>
                    <th className="py-3 px-4">Fornecedor</th>
                    <th className="py-3 px-4">Validade</th>
                    <th className="py-3 px-4 text-right">Saldo Lote</th>
                    <th className="py-3 px-4 text-right">Custo Unit.</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-xs">
                  {filteredLotes.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500">
                        {loading
                          ? 'Carregando lotes...'
                          : 'Nenhum lote encontrado para os filtros selecionados. Importe uma NF-e XML ou cadastre um novo lote.'}
                      </td>
                    </tr>
                  ) : (
                    filteredLotes.map((l) => (
                      <tr key={l.id} className="hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-100">
                            {l.nome_produto || 'Produto'}
                          </div>
                          {l.codigo_barras && (
                            <div className="text-[11px] font-mono text-slate-400">
                              {l.codigo_barras}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-200">
                          <div>{l.numero_lote}</div>
                          {l.data_fabricacao && (
                            <div className="text-[11px] text-slate-500">
                              Fab: {formatDate(l.data_fabricacao)}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-300">
                          {l.nome_fornecedor || 'Fornecedor não vinculado'}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-mono text-slate-200 mb-1">
                            {formatDate(l.data_validade)}
                          </div>
                          {renderStatusBadge(l)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          <div
                            className={`font-bold ${
                              l.quantidade_atual <= 0 ? 'text-slate-500' : 'text-white'
                            }`}
                          >
                            {formatQuantity(l.quantidade_atual, l.unidade || 'UN')}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Inicial: {formatQuantity(l.quantidade_inicial, l.unidade || 'UN')}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                          {formatCurrency(l.preco_custo_lote)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {l.quantidade_atual > 0 && (
                              <button
                                type="button"
                                onClick={() => openBaixaModal(l)}
                                title="Dar baixa por vencimento ou perda"
                                className="px-2.5 py-1.5 rounded-md bg-rose-950/70 hover:bg-rose-900 text-rose-300 border border-rose-800/70 text-[11px] font-semibold flex items-center gap-1"
                              >
                                <PackageX className="w-3.5 h-3.5" />
                                <span>Baixa</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditLoteModal(l)}
                              title="Editar lote"
                              className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Busca Fornecedor */}
          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
            <div className="relative max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchFornecedor}
                onChange={(e) => setSearchFornecedor(e.target.value)}
                placeholder="Buscar fornecedor por nome fantasia, razão social ou CNPJ..."
                className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-hidden focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Tabela de Fornecedores */}
          <div className="rounded-xl bg-slate-900 border border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-950/70 border-b border-slate-800 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    <th className="py-3 px-4">Fornecedor</th>
                    <th className="py-3 px-4">CNPJ / IE</th>
                    <th className="py-3 px-4">Contato</th>
                    <th className="py-3 px-4">Endereço</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-xs">
                  {filteredFornecedores.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        Nenhum fornecedor cadastrado. Fornecedores também são cadastrados automaticamente ao importar NF-e XML.
                      </td>
                    </tr>
                  ) : (
                    filteredFornecedores.map((f) => (
                      <tr key={f.id} className="hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-white">{f.nome_fantasia}</div>
                          <div className="text-[11px] text-slate-400">{f.razao_social}</div>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-300">
                          <div>{f.cnpj}</div>
                          {f.inscricao_estadual && (
                            <div className="text-[11px] text-slate-500">
                              IE: {f.inscricao_estadual}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-300">
                          <div>{f.telefone || '-'}</div>
                          {f.email && <div className="text-[11px] text-slate-400">{f.email}</div>}
                        </td>
                        <td className="py-3 px-4 text-slate-400 max-w-xs truncate">
                          {f.endereco || '-'}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${
                              f.ativo
                                ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {f.ativo ? 'Ativo' : 'Inativo'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => openEditFornModal(f)}
                            className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal Novo / Editar Lote */}
      {isLoteModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                {editingLoteId ? 'Editar Lote' : 'Cadastrar Novo Lote'}
              </h3>
              <button
                type="button"
                onClick={() => setIsLoteModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveLote} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Produto *
                </label>
                <select
                  required
                  value={loteProdutoId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setLoteProdutoId(pid);
                    const p = produtos.find((pr) => pr.id === pid);
                    if (p && !editingLoteId) {
                      setLoteCusto(p.preco_custo.toFixed(2));
                    }
                  }}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-500"
                >
                  <option value="">Selecione um produto...</option>
                  {produtos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome} ({p.codigo_barras})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Fornecedor
                  </label>
                  <select
                    value={loteFornecedorId}
                    onChange={(e) => setLoteFornecedorId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-500"
                  >
                    <option value="">Não vinculado</option>
                    {fornecedores.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.nome_fantasia}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Número do Lote *
                  </label>
                  <input
                    type="text"
                    required
                    value={loteNumero}
                    onChange={(e) => setLoteNumero(e.target.value)}
                    placeholder="Ex: L2026-09A"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Data de Fabricação
                  </label>
                  <input
                    type="date"
                    value={loteFabricacao}
                    onChange={(e) => setLoteFabricacao(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Data de Validade *
                  </label>
                  <input
                    type="date"
                    required
                    value={loteValidade}
                    onChange={(e) => setLoteValidade(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    {editingLoteId ? 'Quantidade Inicial' : 'Quantidade *'}
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    required
                    value={loteQtdInicial}
                    onChange={(e) => setLoteQtdInicial(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                {editingLoteId ? (
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Saldo Atual
                    </label>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      required
                      value={loteQtdAtual}
                      onChange={(e) => setLoteQtdAtual(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono focus:outline-hidden focus:border-emerald-500"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Custo Unitário (R$)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={loteCusto}
                      onChange={(e) => setLoteCusto(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono focus:outline-hidden focus:border-emerald-500"
                    />
                  </div>
                )}
              </div>

              {editingLoteId && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Custo Unitário (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={loteCusto}
                    onChange={(e) => setLoteCusto(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono focus:outline-hidden focus:border-emerald-500"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Observações
                </label>
                <input
                  type="text"
                  value={loteObs}
                  onChange={(e) => setLoteObs(e.target.value)}
                  placeholder="Opcional: corredor, observação de armazenamento..."
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsLoteModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingLote}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSavingLote ? 'Salvando...' : 'Salvar Lote'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Baixa por Vencimento / Perda */}
      {baixaLote && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-rose-800/70 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-300">
                <PackageX className="w-4 h-4" />
                <h3 className="text-sm font-bold text-white">Baixa por Vencimento / Perda</h3>
              </div>
              <button
                type="button"
                onClick={() => setBaixaLote(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmBaixa} className="p-5 space-y-4">
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-1">
                <div className="font-semibold text-white">{baixaLote.nome_produto}</div>
                <div className="text-slate-400">
                  Lote <strong className="text-slate-200">{baixaLote.numero_lote}</strong> · Validade:{' '}
                  <strong className="text-slate-200">{formatDate(baixaLote.data_validade)}</strong>
                </div>
                <div className="text-slate-400">
                  Saldo disponível no lote:{' '}
                  <strong className="text-emerald-400">
                    {formatQuantity(baixaLote.quantidade_atual, baixaLote.unidade || 'UN')}
                  </strong>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Quantidade para Baixa *
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  max={baixaLote.quantidade_atual}
                  required
                  value={baixaQtd}
                  onChange={(e) => setBaixaQtd(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-hidden focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Motivo da Baixa *
                </label>
                <input
                  type="text"
                  required
                  value={baixaMotivo}
                  onChange={(e) => setBaixaMotivo(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-rose-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setBaixaLote(null)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isBaixando}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                >
                  {isBaixando ? 'Registrando...' : 'Confirmar Baixa de Estoque'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Novo / Editar Fornecedor */}
      {isFornModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                {editingFornId ? 'Editar Fornecedor' : 'Cadastrar Fornecedor'}
              </h3>
              <button
                type="button"
                onClick={() => setIsFornModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveFornecedor} className="p-5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Razão Social *
                  </label>
                  <input
                    type="text"
                    required
                    value={fornRazao}
                    onChange={(e) => setFornRazao(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Nome Fantasia *
                  </label>
                  <input
                    type="text"
                    required
                    value={fornFantasia}
                    onChange={(e) => setFornFantasia(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    CNPJ *
                  </label>
                  <input
                    type="text"
                    required
                    value={fornCnpj}
                    onChange={(e) => setFornCnpj(e.target.value)}
                    placeholder="00.000.000/0001-00"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Inscrição Estadual
                  </label>
                  <input
                    type="text"
                    value={fornIe}
                    onChange={(e) => setFornIe(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Telefone / WhatsApp
                  </label>
                  <input
                    type="text"
                    value={fornTelefone}
                    onChange={(e) => setFornTelefone(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    E-mail
                  </label>
                  <input
                    type="email"
                    value={fornEmail}
                    onChange={(e) => setFornEmail(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Endereço
                  </label>
                  <input
                    type="text"
                    value={fornEndereco}
                    onChange={(e) => setFornEndereco(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Observações
                  </label>
                  <input
                    type="text"
                    value={fornObs}
                    onChange={(e) => setFornObs(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div className="sm:col-span-2 flex items-center gap-2 pt-1">
                  <input
                    id="forn-ativo"
                    type="checkbox"
                    checked={fornAtivo}
                    onChange={(e) => setFornAtivo(e.target.checked)}
                    className="w-4 h-4 rounded bg-slate-950 border-slate-700 text-emerald-600"
                  />
                  <label htmlFor="forn-ativo" className="text-xs text-slate-300 cursor-pointer">
                    Fornecedor ativo para compras
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsFornModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingForn}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSavingForn ? 'Salvando...' : 'Salvar Fornecedor'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
