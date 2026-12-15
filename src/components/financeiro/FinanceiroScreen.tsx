import React, { useEffect, useMemo, useState } from 'react';
import {
  Wallet,
  ArrowUpCircle,
  ArrowDownCircle,
  Plus,
  Minus,
  RefreshCw,
  Search,
  CheckCircle,
  AlertCircle,
  X,
  Save,
  Ban,
  CheckCheck,
  Clock,
  Edit3,
  Receipt,
} from 'lucide-react';
import {
  ContaFinanceira,
  FormaPagamento,
  Fornecedor,
  MovimentacaoCaixa,
  OrigemMovimentacaoCaixa,
  StatusContaFinanceira,
  TipoContaFinanceira,
  TipoMovimentacaoCaixa,
} from '../../types';
import {
  baixarContaFinanceira,
  cancelarContaFinanceira,
  getContasFinanceiras,
  getFornecedores,
  getMovimentacoesCaixa,
  lancarMovimentacaoCaixa,
  salvarContaFinanceira,
} from '../../lib/storage/phase2';
import { formatCurrency, formatDate, formatDateTime } from '../../utils/formatters';
import { ConfirmDialog } from '../common/ConfirmDialog';

interface FinanceiroScreenProps {
  operadorNome?: string;
}

const ORIGEM_LABELS: Record<OrigemMovimentacaoCaixa, string> = {
  VENDA_PDV: 'Venda PDV',
  CONTA_PAGAR: 'Conta a Pagar',
  CONTA_RECEBER: 'Conta a Receber',
  COMPRA: 'Compra / NF-e',
  SANGRIA: 'Sangria',
  SUPRIMENTO: 'Suprimento',
  OUTROS: 'Outros',
};

const FORMA_LABELS: Record<FormaPagamento, string> = {
  DINHEIRO: 'Dinheiro',
  PIX: 'Pix',
  DEBITO: 'Débito',
  CREDITO: 'Crédito',
  BOLETO: 'Boleto',
  TRANSFERENCIA: 'Transferência',
};

const CATEGORIAS_CONTAS = [
  'Compra de Mercadorias',
  'Energia / Água / Internet',
  'Aluguel / Condomínio',
  'Salários / Encargos',
  'Impostos / Taxas',
  'Manutenção / Equipamentos',
  'Fiado / Clientes',
  'Vendas a Prazo',
  'Operacional',
];

export const FinanceiroScreen: React.FC<FinanceiroScreenProps> = ({
  operadorNome = 'Operador',
}) => {
  const [subTab, setSubTab] = useState<'fluxo' | 'pagar' | 'receber'>('fluxo');
  const [movimentacoes, setMovimentacoes] = useState<MovimentacaoCaixa[]>([]);
  const [contas, setContas] = useState<ContaFinanceira[]>([]);
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filtros Fluxo de Caixa
  const [periodoFiltro, setPeriodoFiltro] = useState<'HOJE' | '7DIAS' | 'MES' | 'TODOS'>('MES');
  const [tipoCaixaFiltro, setTipoCaixaFiltro] = useState<'TODOS' | TipoMovimentacaoCaixa>('TODOS');
  const [origemFiltro, setOrigemFiltro] = useState<'TODAS' | OrigemMovimentacaoCaixa>('TODAS');

  // Filtros Contas
  const [searchConta, setSearchConta] = useState<string>('');
  const [statusContaFiltro, setStatusContaFiltro] = useState<'TODAS' | StatusContaFinanceira>('TODAS');

  // Modal Nova / Editar Conta
  const [isContaModalOpen, setIsContaModalOpen] = useState<boolean>(false);
  const [editingContaId, setEditingContaId] = useState<string | null>(null);
  const [contaTipo, setContaTipo] = useState<TipoContaFinanceira>('PAGAR');
  const [contaDescricao, setContaDescricao] = useState<string>('');
  const [contaCategoria, setContaCategoria] = useState<string>('Operacional');
  const [contaPessoa, setContaPessoa] = useState<string>('');
  const [contaFornecedorId, setContaFornecedorId] = useState<string>('');
  const [contaDocumento, setContaDocumento] = useState<string>('');
  const [contaEmissao, setContaEmissao] = useState<string>(new Date().toISOString().slice(0, 10));
  const [contaVencimento, setContaVencimento] = useState<string>(new Date().toISOString().slice(0, 10));
  const [contaValor, setContaValor] = useState<string>('');
  const [contaForma, setContaForma] = useState<FormaPagamento>('BOLETO');
  const [contaObs, setContaObs] = useState<string>('');
  const [isSavingConta, setIsSavingConta] = useState<boolean>(false);

  // Modal Baixar / Quitar Conta
  const [baixaConta, setBaixaConta] = useState<ContaFinanceira | null>(null);
  const [baixaValorPago, setBaixaValorPago] = useState<string>('');
  const [baixaFormaPgto, setBaixaFormaPgto] = useState<FormaPagamento>('PIX');
  const [baixaDataPgto, setBaixaDataPgto] = useState<string>(new Date().toISOString().slice(0, 10));
  const [isBaixandoConta, setIsBaixandoConta] = useState<boolean>(false);

  // Modal Lançamento Manual de Caixa (Suprimento / Sangria)
  const [isCaixaModalOpen, setIsCaixaModalOpen] = useState<boolean>(false);
  const [caixaTipo, setCaixaTipo] = useState<TipoMovimentacaoCaixa>('ENTRADA');
  const [caixaOrigem, setCaixaOrigem] = useState<OrigemMovimentacaoCaixa>('SUPRIMENTO');
  const [caixaDescricao, setCaixaDescricao] = useState<string>('');
  const [caixaForma, setCaixaForma] = useState<FormaPagamento>('DINHEIRO');
  const [caixaValor, setCaixaValor] = useState<string>('');
  const [isSavingCaixa, setIsSavingCaixa] = useState<boolean>(false);

  // Confirmação de cancelamento de conta
  const [cancelTarget, setCancelTarget] = useState<ContaFinanceira | null>(null);

  useEffect(() => {
    loadAll();
  }, []);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [movRes, contasRes, fornRes] = await Promise.all([
        getMovimentacoesCaixa(),
        getContasFinanceiras(),
        getFornecedores(),
      ]);
      setMovimentacoes(movRes.movimentacoes);
      setContas(contasRes.contas);
      setFornecedores(fornRes.fornecedores);

      if (movRes.error || contasRes.error) {
        setBanner({
          type: 'error',
          text: movRes.error || contasRes.error || 'Erro ao carregar dados financeiros.',
        });
      }
    } finally {
      setLoading(false);
    }
  };

  // Filtrar movimentações de caixa por período
  const movimentacoesNoPeriodo = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const sevenDaysAgo = startOfToday - 6 * 24 * 60 * 60 * 1000;
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    return movimentacoes.filter((m) => {
      const ts = new Date(m.data_movimentacao).getTime();
      if (periodoFiltro === 'HOJE' && ts < startOfToday) return false;
      if (periodoFiltro === '7DIAS' && ts < sevenDaysAgo) return false;
      if (periodoFiltro === 'MES' && ts < startOfMonth) return false;
      return true;
    });
  }, [movimentacoes, periodoFiltro]);

  const filteredMovimentacoes = useMemo(() => {
    return movimentacoesNoPeriodo.filter((m) => {
      if (tipoCaixaFiltro !== 'TODOS' && m.tipo !== tipoCaixaFiltro) return false;
      if (origemFiltro !== 'TODAS' && m.origem !== origemFiltro) return false;
      return true;
    });
  }, [movimentacoesNoPeriodo, tipoCaixaFiltro, origemFiltro]);

  // KPIs
  const kpis = useMemo(() => {
    const entradas = movimentacoesNoPeriodo
      .filter((m) => m.tipo === 'ENTRADA')
      .reduce((acc, m) => acc + m.valor, 0);
    const saidas = movimentacoesNoPeriodo
      .filter((m) => m.tipo === 'SAIDA')
      .reduce((acc, m) => acc + m.valor, 0);

    const aPagarAberto = contas
      .filter((c) => c.tipo === 'PAGAR' && (c.status === 'PENDENTE' || c.status === 'ATRASADO'))
      .reduce((acc, c) => acc + c.valor_original, 0);
    const aReceberAberto = contas
      .filter((c) => c.tipo === 'RECEBER' && (c.status === 'PENDENTE' || c.status === 'ATRASADO'))
      .reduce((acc, c) => acc + c.valor_original, 0);
    const contasAtrasadasCount = contas.filter((c) => c.status === 'ATRASADO').length;

    return {
      entradas,
      saidas,
      saldo: entradas - saidas,
      aPagarAberto,
      aReceberAberto,
      contasAtrasadasCount,
    };
  }, [movimentacoesNoPeriodo, contas]);

  const filteredContas = useMemo(() => {
    const targetTipo: TipoContaFinanceira = subTab === 'receber' ? 'RECEBER' : 'PAGAR';
    const term = searchConta.trim().toLowerCase();

    return contas.filter((c) => {
      if (c.tipo !== targetTipo) return false;
      if (statusContaFiltro !== 'TODAS' && c.status !== statusContaFiltro) return false;
      if (term) {
        const matchDesc = c.descricao.toLowerCase().includes(term);
        const matchPessoa = c.pessoa_nome.toLowerCase().includes(term);
        const matchDoc = (c.numero_documento || '').toLowerCase().includes(term);
        const matchCat = c.categoria.toLowerCase().includes(term);
        if (!matchDesc && !matchPessoa && !matchDoc && !matchCat) return false;
      }
      return true;
    });
  }, [contas, subTab, statusContaFiltro, searchConta]);

  // Ações de Contas
  const openNovaContaModal = (tipo: TipoContaFinanceira) => {
    setEditingContaId(null);
    setContaTipo(tipo);
    setContaDescricao('');
    setContaCategoria(tipo === 'PAGAR' ? 'Compra de Mercadorias' : 'Fiado / Clientes');
    setContaPessoa('');
    setContaFornecedorId('');
    setContaDocumento('');
    const hoje = new Date().toISOString().slice(0, 10);
    setContaEmissao(hoje);
    setContaVencimento(hoje);
    setContaValor('');
    setContaForma(tipo === 'PAGAR' ? 'BOLETO' : 'PIX');
    setContaObs('');
    setIsContaModalOpen(true);
  };

  const openEditarContaModal = (c: ContaFinanceira) => {
    setEditingContaId(c.id);
    setContaTipo(c.tipo);
    setContaDescricao(c.descricao);
    setContaCategoria(c.categoria);
    setContaPessoa(c.pessoa_nome);
    setContaFornecedorId(c.fornecedor_id || '');
    setContaDocumento(c.numero_documento || '');
    setContaEmissao(c.data_emissao);
    setContaVencimento(c.data_vencimento);
    setContaValor(c.valor_original.toFixed(2));
    setContaForma(c.forma_pagamento || 'BOLETO');
    setContaObs(c.observacoes || '');
    setIsContaModalOpen(true);
  };

  const handleSaveConta = async (e: React.FormEvent) => {
    e.preventDefault();
    const valorNum = parseFloat(contaValor.replace(',', '.'));
    if (!contaDescricao.trim() || !contaPessoa.trim() || isNaN(valorNum) || valorNum <= 0) {
      setBanner({
        type: 'error',
        text: 'Preencha descrição, nome do fornecedor/cliente e um valor válido.',
      });
      return;
    }

    setIsSavingConta(true);
    try {
      const res = await salvarContaFinanceira({
        id: editingContaId || undefined,
        tipo: contaTipo,
        descricao: contaDescricao.trim(),
        categoria: contaCategoria,
        pessoa_nome: contaPessoa.trim(),
        fornecedor_id: contaFornecedorId || null,
        numero_documento: contaDocumento.trim() || undefined,
        data_emissao: contaEmissao,
        data_vencimento: contaVencimento,
        valor_original: Number(valorNum.toFixed(2)),
        valor_pago: 0,
        forma_pagamento: contaForma,
        status: 'PENDENTE',
        observacoes: contaObs.trim() || undefined,
      });

      if (res.success) {
        setIsContaModalOpen(false);
        setBanner({
          type: 'success',
          text: editingContaId ? 'Conta atualizada.' : 'Conta lançada com sucesso.',
        });
        await loadAll();
      } else {
        setBanner({ type: 'error', text: res.error || 'Erro ao salvar conta.' });
      }
    } finally {
      setIsSavingConta(false);
    }
  };

  const openBaixaContaModal = (c: ContaFinanceira) => {
    setBaixaConta(c);
    setBaixaValorPago(c.valor_original.toFixed(2));
    setBaixaFormaPgto(c.forma_pagamento || 'PIX');
    setBaixaDataPgto(new Date().toISOString().slice(0, 10));
  };

  const handleConfirmBaixaConta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!baixaConta) return;
    const valorNum = parseFloat(baixaValorPago.replace(',', '.'));
    if (isNaN(valorNum) || valorNum <= 0) {
      setBanner({ type: 'error', text: 'Informe o valor pago válido.' });
      return;
    }

    setIsBaixandoConta(true);
    try {
      const res = await baixarContaFinanceira({
        conta: baixaConta,
        valor_pago: Number(valorNum.toFixed(2)),
        forma_pagamento: baixaFormaPgto,
        data_pagamento: baixaDataPgto,
        operador_nome: operadorNome,
      });

      if (res.success) {
        setBaixaConta(null);
        setBanner({
          type: 'success',
          text: 'Conta quitada e lançada automaticamente no Fluxo de Caixa.',
        });
        await loadAll();
      } else {
        setBanner({ type: 'error', text: res.error || 'Falha ao baixar conta.' });
      }
    } finally {
      setIsBaixandoConta(false);
    }
  };

  const handleConfirmCancelarConta = async () => {
    if (!cancelTarget) return;
    const res = await cancelarContaFinanceira(cancelTarget.id);
    setCancelTarget(null);
    if (res.success) {
      setBanner({ type: 'success', text: 'Conta cancelada.' });
      await loadAll();
    } else {
      setBanner({ type: 'error', text: res.error || 'Erro ao cancelar conta.' });
    }
  };

  // Ações Caixa Manual
  const openCaixaModal = (tipo: TipoMovimentacaoCaixa) => {
    setCaixaTipo(tipo);
    setCaixaOrigem(tipo === 'ENTRADA' ? 'SUPRIMENTO' : 'SANGRIA');
    setCaixaDescricao(
      tipo === 'ENTRADA' ? 'Suprimento de troco no caixa' : 'Sangria / retirada de caixa'
    );
    setCaixaForma('DINHEIRO');
    setCaixaValor('');
    setIsCaixaModalOpen(true);
  };

  const handleSaveCaixa = async (e: React.FormEvent) => {
    e.preventDefault();
    const valorNum = parseFloat(caixaValor.replace(',', '.'));
    if (!caixaDescricao.trim() || isNaN(valorNum) || valorNum <= 0) {
      setBanner({ type: 'error', text: 'Informe descrição e valor maior que zero.' });
      return;
    }

    setIsSavingCaixa(true);
    try {
      const res = await lancarMovimentacaoCaixa({
        tipo: caixaTipo,
        origem: caixaOrigem,
        descricao: caixaDescricao.trim(),
        forma_pagamento: caixaForma,
        valor: Number(valorNum.toFixed(2)),
        operador_nome: operadorNome,
      });

      if (res.success) {
        setIsCaixaModalOpen(false);
        setBanner({
          type: 'success',
          text: `${caixaTipo === 'ENTRADA' ? 'Entrada' : 'Saída'} registrada no fluxo de caixa.`,
        });
        await loadAll();
      } else {
        setBanner({ type: 'error', text: res.error || 'Falha ao lançar movimentação.' });
      }
    } finally {
      setIsSavingCaixa(false);
    }
  };

  const renderContaStatusBadge = (status: StatusContaFinanceira) => {
    if (status === 'PAGO') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-950 text-emerald-300 border border-emerald-800">
          <CheckCheck className="w-3 h-3" />
          Quitada
        </span>
      );
    }
    if (status === 'ATRASADO') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-950 text-rose-300 border border-rose-800">
          <AlertCircle className="w-3 h-3" />
          Atrasada
        </span>
      );
    }
    if (status === 'CANCELADO') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-800 text-slate-400">
          Cancelada
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-950 text-amber-300 border border-amber-800">
        <Clock className="w-3 h-3" />
        Em Aberto
      </span>
    );
  };

  return (
    <div className="flex-1 p-6 overflow-y-auto space-y-6 bg-slate-950">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight">
            Financeiro, Contas & Fluxo de Caixa
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Conciliação automática com vendas do PDV, compras de NF-e, contas a pagar/receber, suprimentos e sangrias
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-900 border border-slate-800 p-1">
            <button
              type="button"
              onClick={() => setSubTab('fluxo')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                subTab === 'fluxo'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>Fluxo de Caixa</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('pagar')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                subTab === 'pagar'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ArrowDownCircle className="w-3.5 h-3.5" />
              <span>Contas a Pagar</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('receber')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                subTab === 'receber'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ArrowUpCircle className="w-3.5 h-3.5" />
              <span>Contas a Receber</span>
            </button>
          </div>

          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="px-3 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-lg text-xs font-medium text-slate-300 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </button>
        </div>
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

      {/* KPIs Financeiros */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Entradas no Período</span>
            <ArrowUpCircle className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-xl font-bold text-emerald-400 mt-2 font-mono tabular-nums">
            {formatCurrency(kpis.entradas)}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Vendas PDV, recebimentos e suprimentos</p>
        </div>

        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Saídas no Período</span>
            <ArrowDownCircle className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-xl font-bold text-rose-400 mt-2 font-mono tabular-nums">
            {formatCurrency(kpis.saidas)}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Contas pagas, compras, sangrias e estornos</p>
        </div>

        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Saldo Líquido (Caixa)</span>
            <Wallet className="w-4 h-4 text-slate-300" />
          </div>
          <div
            className={`text-xl font-bold mt-2 font-mono tabular-nums ${
              kpis.saldo >= 0 ? 'text-white' : 'text-rose-400'
            }`}
          >
            {formatCurrency(kpis.saldo)}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Diferença entre entradas e saídas</p>
        </div>

        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Contas em Aberto</span>
            <Receipt className="w-4 h-4 text-amber-400" />
          </div>
          <div className="mt-2 space-y-0.5 text-xs font-mono tabular-nums">
            <div className="flex items-center justify-between">
              <span className="text-slate-400 font-sans">A Pagar:</span>
              <span className="font-bold text-rose-300">{formatCurrency(kpis.aPagarAberto)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400 font-sans">A Receber:</span>
              <span className="font-bold text-emerald-300">
                {formatCurrency(kpis.aReceberAberto)}
              </span>
            </div>
          </div>
          {kpis.contasAtrasadasCount > 0 && (
            <p className="text-[11px] text-rose-400 mt-1 font-medium">
              {kpis.contasAtrasadasCount} conta(s) vencida(s)
            </p>
          )}
        </div>
      </div>

      {/* Conteúdo Dinâmico */}
      {subTab === 'fluxo' ? (
        <div className="space-y-4">
          {/* Toolbar Fluxo de Caixa */}
          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={periodoFiltro}
                onChange={(e) => setPeriodoFiltro(e.target.value as any)}
                className="px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200 focus:outline-hidden focus:border-emerald-500"
              >
                <option value="HOJE">Hoje</option>
                <option value="7DIAS">Últimos 7 dias</option>
                <option value="MES">Mês Atual</option>
                <option value="TODOS">Todo o Histórico</option>
              </select>

              <select
                value={tipoCaixaFiltro}
                onChange={(e) => setTipoCaixaFiltro(e.target.value as any)}
                className="px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200 focus:outline-hidden focus:border-emerald-500"
              >
                <option value="TODOS">Entradas e Saídas</option>
                <option value="ENTRADA">Somente Entradas</option>
                <option value="SAIDA">Somente Saídas</option>
              </select>

              <select
                value={origemFiltro}
                onChange={(e) => setOrigemFiltro(e.target.value as any)}
                className="px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200 focus:outline-hidden focus:border-emerald-500"
              >
                <option value="TODAS">Todas as Origens</option>
                <option value="VENDA_PDV">Vendas PDV</option>
                <option value="COMPRA">Compras / NF-e</option>
                <option value="CONTA_PAGAR">Contas a Pagar</option>
                <option value="CONTA_RECEBER">Contas a Receber</option>
                <option value="SUPRIMENTO">Suprimentos</option>
                <option value="SANGRIA">Sangrias</option>
                <option value="OUTROS">Outros</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openCaixaModal('ENTRADA')}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Suprimento (Entrada)</span>
              </button>
              <button
                type="button"
                onClick={() => openCaixaModal('SAIDA')}
                className="px-3.5 py-2 bg-rose-950 hover:bg-rose-900 border border-rose-800 text-rose-200 rounded-lg text-xs font-bold flex items-center gap-1.5"
              >
                <Minus className="w-3.5 h-3.5" />
                <span>Sangria / Despesa (Saída)</span>
              </button>
            </div>
          </div>

          {/* Tabela do Fluxo de Caixa */}
          <div className="rounded-xl bg-slate-900 border border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-950/70 border-b border-slate-800 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    <th className="py-3 px-4">Data / Hora</th>
                    <th className="py-3 px-4">Tipo</th>
                    <th className="py-3 px-4">Origem</th>
                    <th className="py-3 px-4">Descrição</th>
                    <th className="py-3 px-4">Forma</th>
                    <th className="py-3 px-4 text-right">Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-xs">
                  {filteredMovimentacoes.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        Nenhuma movimentação registrada neste período.
                      </td>
                    </tr>
                  ) : (
                    filteredMovimentacoes.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-4 font-mono text-slate-300 whitespace-nowrap">
                          {formatDateTime(m.data_movimentacao)}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                              m.tipo === 'ENTRADA'
                                ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                                : 'bg-rose-950 text-rose-300 border border-rose-800'
                            }`}
                          >
                            {m.tipo === 'ENTRADA' ? 'Entrada' : 'Saída'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-300">
                          {ORIGEM_LABELS[m.origem] || m.origem}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-100">{m.descricao}</div>
                          <div className="text-[11px] text-slate-500">Operador: {m.operador_nome}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-300">
                          {FORMA_LABELS[m.forma_pagamento] || m.forma_pagamento}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                            m.tipo === 'ENTRADA' ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {m.tipo === 'ENTRADA' ? '+' : '-'} {formatCurrency(m.valor)}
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
          {/* Toolbar Contas a Pagar / Receber */}
          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row flex-1 gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchConta}
                  onChange={(e) => setSearchConta(e.target.value)}
                  placeholder={
                    subTab === 'pagar'
                      ? 'Buscar por descrição, fornecedor ou documento...'
                      : 'Buscar por descrição, cliente ou documento...'
                  }
                  className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-hidden focus:border-emerald-500"
                />
              </div>

              <select
                value={statusContaFiltro}
                onChange={(e) => setStatusContaFiltro(e.target.value as any)}
                className="px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200 focus:outline-hidden focus:border-emerald-500"
              >
                <option value="TODAS">Todos os Status</option>
                <option value="PENDENTE">Em Aberto</option>
                <option value="ATRASADO">Atrasadas</option>
                <option value="PAGO">Quitadas</option>
                <option value="CANCELADO">Canceladas</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => openNovaContaModal(subTab === 'receber' ? 'RECEBER' : 'PAGAR')}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>
                {subTab === 'receber' ? 'Nova Conta a Receber' : 'Nova Conta a Pagar'}
              </span>
            </button>
          </div>

          {/* Tabela de Contas */}
          <div className="rounded-xl bg-slate-900 border border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-950/70 border-b border-slate-800 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    <th className="py-3 px-4">Vencimento</th>
                    <th className="py-3 px-4">Descrição / Categoria</th>
                    <th className="py-3 px-4">
                      {subTab === 'receber' ? 'Cliente' : 'Fornecedor / Credor'}
                    </th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Valor</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-xs">
                  {filteredContas.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        Nenhuma conta encontrada para os filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    filteredContas.map((c) => {
                      const canSettle = c.status === 'PENDENTE' || c.status === 'ATRASADO';
                      return (
                        <tr key={c.id} className="hover:bg-slate-800/40 transition-colors">
                          <td className="py-3 px-4 font-mono text-slate-200 whitespace-nowrap">
                            <div>{formatDate(c.data_vencimento)}</div>
                            {c.data_pagamento && (
                              <div className="text-[11px] text-emerald-400">
                                Pago: {formatDate(c.data_pagamento)}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-white">{c.descricao}</div>
                            <div className="text-[11px] text-slate-400">
                              {c.categoria}
                              {c.numero_documento ? ` · Doc: ${c.numero_documento}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-300">{c.pessoa_nome}</td>
                          <td className="py-3 px-4">{renderContaStatusBadge(c.status)}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                            <div className="font-bold text-white">
                              {formatCurrency(c.valor_original)}
                            </div>
                            {c.status === 'PAGO' && (
                              <div className="text-[11px] text-emerald-400">
                                Quitado: {formatCurrency(c.valor_pago)}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {canSettle && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openBaixaContaModal(c)}
                                    className="px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1"
                                  >
                                    <CheckCheck className="w-3.5 h-3.5" />
                                    <span>{c.tipo === 'RECEBER' ? 'Receber' : 'Pagar'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openEditarContaModal(c)}
                                    title="Editar conta"
                                    className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setCancelTarget(c)}
                                    title="Cancelar conta"
                                    className="p-1.5 rounded-md bg-slate-800 hover:bg-rose-950 text-slate-400 hover:text-rose-300"
                                  >
                                    <Ban className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal Nova / Editar Conta */}
      {isContaModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                {editingContaId
                  ? 'Editar Conta Financeira'
                  : contaTipo === 'PAGAR'
                  ? 'Nova Conta a Pagar'
                  : 'Nova Conta a Receber'}
              </h3>
              <button
                type="button"
                onClick={() => setIsContaModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveConta} className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Descrição *
                </label>
                <input
                  type="text"
                  required
                  value={contaDescricao}
                  onChange={(e) => setContaDescricao(e.target.value)}
                  placeholder={
                    contaTipo === 'PAGAR'
                      ? 'Ex: Conta de energia, Boleto distribuidora...'
                      : 'Ex: Compra a prazo cliente João...'
                  }
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Categoria
                  </label>
                  <select
                    value={contaCategoria}
                    onChange={(e) => setContaCategoria(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-500"
                  >
                    {CATEGORIAS_CONTAS.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                {contaTipo === 'PAGAR' && fornecedores.length > 0 && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Vincular Fornecedor (opcional)
                    </label>
                    <select
                      value={contaFornecedorId}
                      onChange={(e) => {
                        const fid = e.target.value;
                        setContaFornecedorId(fid);
                        const f = fornecedores.find((fn) => fn.id === fid);
                        if (f) setContaPessoa(f.nome_fantasia);
                      }}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-500"
                    >
                      <option value="">Selecionar ou digitar abaixo...</option>
                      {fornecedores.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.nome_fantasia}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    {contaTipo === 'PAGAR' ? 'Fornecedor / Credor *' : 'Cliente / Devedor *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={contaPessoa}
                    onChange={(e) => setContaPessoa(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Nº Documento / Boleto
                  </label>
                  <input
                    type="text"
                    value={contaDocumento}
                    onChange={(e) => setContaDocumento(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Data de Emissão
                  </label>
                  <input
                    type="date"
                    value={contaEmissao}
                    onChange={(e) => setContaEmissao(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Data de Vencimento *
                  </label>
                  <input
                    type="date"
                    required
                    value={contaVencimento}
                    onChange={(e) => setContaVencimento(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Valor (R$) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={contaValor}
                    onChange={(e) => setContaValor(e.target.value)}
                    placeholder="0,00"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Forma Prevista
                  </label>
                  <select
                    value={contaForma}
                    onChange={(e) => setContaForma(e.target.value as FormaPagamento)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-500"
                  >
                    <option value="BOLETO">Boleto</option>
                    <option value="PIX">Pix</option>
                    <option value="DINHEIRO">Dinheiro</option>
                    <option value="DEBITO">Débito</option>
                    <option value="CREDITO">Crédito</option>
                    <option value="TRANSFERENCIA">Transferência</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Observações
                </label>
                <input
                  type="text"
                  value={contaObs}
                  onChange={(e) => setContaObs(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsContaModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingConta}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSavingConta ? 'Salvando...' : 'Salvar Conta'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Baixar / Quitar Conta */}
      {baixaConta && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-emerald-800/70 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                {baixaConta.tipo === 'RECEBER' ? 'Confirmar Recebimento' : 'Confirmar Pagamento'}
              </h3>
              <button
                type="button"
                onClick={() => setBaixaConta(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmBaixaConta} className="p-5 space-y-4">
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-1">
                <div className="font-semibold text-white">{baixaConta.descricao}</div>
                <div className="text-slate-400">{baixaConta.pessoa_nome}</div>
                <div className="text-slate-400">
                  Valor original:{' '}
                  <strong className="text-white font-mono">
                    {formatCurrency(baixaConta.valor_original)}
                  </strong>{' '}
                  · Vencimento: {formatDate(baixaConta.data_vencimento)}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Valor Pago / Recebido (R$) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={baixaValorPago}
                    onChange={(e) => setBaixaValorPago(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Data do Pagamento *
                  </label>
                  <input
                    type="date"
                    required
                    value={baixaDataPgto}
                    onChange={(e) => setBaixaDataPgto(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Forma de Pagamento *
                </label>
                <select
                  value={baixaFormaPgto}
                  onChange={(e) => setBaixaFormaPgto(e.target.value as FormaPagamento)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-500"
                >
                  <option value="PIX">Pix</option>
                  <option value="DINHEIRO">Dinheiro</option>
                  <option value="DEBITO">Cartão de Débito</option>
                  <option value="CREDITO">Cartão de Crédito</option>
                  <option value="BOLETO">Boleto Bancário</option>
                  <option value="TRANSFERENCIA">Transferência Bancária</option>
                </select>
              </div>

              <p className="text-[11px] text-slate-400">
                Ao confirmar, esta operação gerará automaticamente um lançamento de{' '}
                <strong>{baixaConta.tipo === 'RECEBER' ? 'Entrada' : 'Saída'}</strong> no Fluxo de Caixa.
              </p>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setBaixaConta(null)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isBaixandoConta}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                >
                  {isBaixandoConta ? 'Processando...' : 'Confirmar Quitação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Suprimento / Sangria no Fluxo de Caixa */}
      {isCaixaModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                {caixaTipo === 'ENTRADA'
                  ? 'Registrar Entrada / Suprimento de Caixa'
                  : 'Registrar Saída / Sangria de Caixa'}
              </h3>
              <button
                type="button"
                onClick={() => setIsCaixaModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCaixa} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Origem do Lançamento
                </label>
                <select
                  value={caixaOrigem}
                  onChange={(e) => setCaixaOrigem(e.target.value as OrigemMovimentacaoCaixa)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-500"
                >
                  {caixaTipo === 'ENTRADA' ? (
                    <>
                      <option value="SUPRIMENTO">Suprimento / Reforço de Troco</option>
                      <option value="OUTROS">Outras Entradas</option>
                    </>
                  ) : (
                    <>
                      <option value="SANGRIA">Sangria / Retirada de Caixa</option>
                      <option value="OUTROS">Outras Despesas Imediatas</option>
                    </>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Descrição *
                </label>
                <input
                  type="text"
                  required
                  value={caixaDescricao}
                  onChange={(e) => setCaixaDescricao(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Valor (R$) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={caixaValor}
                    onChange={(e) => setCaixaValor(e.target.value)}
                    placeholder="0,00"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Forma
                  </label>
                  <select
                    value={caixaForma}
                    onChange={(e) => setCaixaForma(e.target.value as FormaPagamento)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-500"
                  >
                    <option value="DINHEIRO">Dinheiro</option>
                    <option value="PIX">Pix</option>
                    <option value="TRANSFERENCIA">Transferência</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsCaixaModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingCaixa}
                  className={`px-4 py-2 text-white rounded-lg text-xs font-bold disabled:opacity-50 ${
                    caixaTipo === 'ENTRADA'
                      ? 'bg-emerald-600 hover:bg-emerald-500'
                      : 'bg-rose-600 hover:bg-rose-500'
                  }`}
                >
                  {isSavingCaixa ? 'Salvando...' : 'Confirmar Lançamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(cancelTarget)}
        title="Cancelar Conta Financeira"
        description={
          cancelTarget
            ? `Deseja cancelar a conta "${cancelTarget.descricao}" no valor de ${formatCurrency(
                cancelTarget.valor_original
              )}?`
            : ''
        }
        variant="danger"
        confirmLabel="Sim, Cancelar Conta"
        onConfirm={handleConfirmCancelarConta}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
};
