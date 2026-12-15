import React, { useEffect, useState, useRef } from 'react';
import {
  FileUp,
  FileCode2,
  Plus,
  ShoppingBag,
  CheckCircle,
  AlertCircle,
  RefreshCw,
  Eye,
  X,
  Trash2,
  Calendar,
  Building2,
  Sparkles,
} from 'lucide-react';
import {
  Compra,
  FormaPagamento,
  Fornecedor,
  Produto,
} from '../../types';
import { getProdutos, salvarProduto } from '../../lib/storage';
import {
  garantirFornecedorPorCnpj,
  getCompras,
  getFornecedores,
  registrarCompra,
} from '../../lib/storage/phase2';
import { NfeParsed, parseNfeXml } from '../../utils/nfeParser';
import { formatCurrency, formatDate, formatDateTime } from '../../utils/formatters';

interface ComprasScreenProps {
  operadorNome?: string;
}

interface ConferenciaItem {
  key: string;
  produto_id: string;
  codigo_fornecedor: string;
  codigo_barras: string;
  nome_produto: string;
  ncm: string;
  unidade: string;
  quantidade: number;
  preco_unitario: number;
  subtotal: number;
  numero_lote: string;
  data_validade: string;
  novo_preco_venda: string;
  isMatched: boolean;
}

export const ComprasScreen: React.FC<ComprasScreenProps> = ({
  operadorNome = 'Operador',
}) => {
  const [compras, setCompras] = useState<Compra[]>([]);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Estado da Conferência de NF-e XML ou Compra Manual
  const [activeMode, setActiveMode] = useState<'historico' | 'xml' | 'manual'>('historico');
  const [nfeParsed, setNfeParsed] = useState<NfeParsed | null>(null);
  const [conferenciaItens, setConferenciaItens] = useState<ConferenciaItem[]>([]);
  const [gerarContaPagar, setGerarContaPagar] = useState<boolean>(true);
  const [vencimentoConta, setVencimentoConta] = useState<string>('');
  const [formaPgtoConta, setFormaPgtoConta] = useState<FormaPagamento>('BOLETO');
  const [jaPago, setJaPago] = useState<boolean>(false);
  const [observacoesCompra, setObservacoesCompra] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [creatingProductKey, setCreatingProductKey] = useState<string | null>(null);

  // Estado de Compra Manual
  const [manualNota, setManualNota] = useState<string>('');
  const [manualFornecedorId, setManualFornecedorId] = useState<string>('');
  const [manualDataEmissao, setManualDataEmissao] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [manualFrete, setManualFrete] = useState<string>('0');
  const [manualDesconto, setManualDesconto] = useState<string>('0');
  const [manualItemProdId, setManualItemProdId] = useState<string>('');
  const [manualItemQtd, setManualItemQtd] = useState<string>('1');
  const [manualItemCusto, setManualItemCusto] = useState<string>('');
  const [manualItemLote, setManualItemLote] = useState<string>('');
  const [manualItemValidade, setManualItemValidade] = useState<string>('');

  // Modal de Detalhes de Compra
  const [viewingCompra, setViewingCompra] = useState<Compra | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadAll();
  }, []);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [compRes, prodRes, fornRes] = await Promise.all([
        getCompras(),
        getProdutos(),
        getFornecedores(),
      ]);
      setCompras(compRes.compras);
      setProdutos(prodRes.produtos);
      setFornecedores(fornRes.fornecedores);
      if (compRes.error) {
        setBanner({ type: 'error', text: compRes.error });
      }
      if (prodRes.produtos.length > 0 && !manualItemProdId) {
        setManualItemProdId(prodRes.produtos[0].id);
        setManualItemCusto(prodRes.produtos[0].preco_custo.toFixed(2));
      }
    } finally {
      setLoading(false);
    }
  };

  // Processar arquivo XML de NF-e
  const handleXmlFile = async (file: File) => {
    setBanner(null);
    try {
      const text = await file.text();
      const parsed = parseNfeXml(text);
      setNfeParsed(parsed);

      const { produtos: latestProds } = await getProdutos();
      setProdutos(latestProds);

      const mapped: ConferenciaItem[] = parsed.itens.map((item, idx) => {
        const match = latestProds.find(
          (p) =>
            p.codigo_barras === item.codigo_barras ||
            p.codigo_interno.toLowerCase() === item.codigo_fornecedor.toLowerCase()
        );
        return {
          key: `xml-${idx}-${Date.now()}`,
          produto_id: match?.id || '',
          codigo_fornecedor: item.codigo_fornecedor,
          codigo_barras: item.codigo_barras,
          nome_produto: item.nome_produto,
          ncm: item.ncm,
          unidade: item.unidade,
          quantidade: item.quantidade,
          preco_unitario: item.preco_unitario,
          subtotal: item.subtotal,
          numero_lote: item.numero_lote || '',
          data_validade: item.data_validade || '',
          novo_preco_venda: match
            ? match.preco_venda.toFixed(2)
            : (item.preco_unitario * 1.35).toFixed(2),
          isMatched: Boolean(match),
        };
      });

      setConferenciaItens(mapped);
      setGerarContaPagar(true);
      setVencimentoConta(
        parsed.duplicatas[0]?.data_vencimento ||
          new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
      );
      setFormaPgtoConta('BOLETO');
      setJaPago(false);
      setObservacoesCompra(`Importação XML NF-e ${parsed.numero_nota}`);
      setActiveMode('xml');
    } catch (err: unknown) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao ler arquivo XML da NF-e.',
      });
    }
  };

  // Criar produto automaticamente a partir de um item da NF-e
  const handleCriarProdutoDeItem = async (item: ConferenciaItem) => {
    setCreatingProductKey(item.key);
    setBanner(null);
    try {
      const precoVendaSugerido =
        parseFloat(item.novo_preco_venda.replace(',', '.')) ||
        Number((item.preco_unitario * 1.35).toFixed(2));
      const codigoInterno =
        item.codigo_fornecedor || `NFE-${Math.floor(1000 + Math.random() * 9000)}`;

      const res = await salvarProduto({
        nome: item.nome_produto.slice(0, 200),
        codigo_barras: item.codigo_barras,
        codigo_interno: `${codigoInterno}-${Date.now().toString().slice(-3)}`,
        categoria: 'Mercearia',
        preco_custo: Number(item.preco_unitario.toFixed(2)),
        preco_venda: Number(precoVendaSugerido.toFixed(2)),
        estoque_atual: 0, // A compra adicionará a quantidade ao confirmar
        estoque_minimo: 5,
        unidade: item.unidade || 'UN',
        ativo: true,
      });

      if (res.success && res.produto) {
        const novo = res.produto;
        setProdutos((prev) => [...prev, novo]);
        setConferenciaItens((prev) =>
          prev.map((it) =>
            it.key === item.key
              ? { ...it, produto_id: novo.id, isMatched: true }
              : it
          )
        );
        setBanner({
          type: 'success',
          text: `Produto "${novo.nome}" cadastrado no catálogo e vinculado ao item da NF-e.`,
        });
      } else {
        setBanner({
          type: 'error',
          text: res.error || 'Não foi possível cadastrar o produto automaticamente.',
        });
      }
    } finally {
      setCreatingProductKey(null);
    }
  };

  // Criar todos os produtos ainda não vinculados em lote
  const handleCriarTodosPendentes = async () => {
    const pendentes = conferenciaItens.filter((it) => !it.produto_id);
    for (const item of pendentes) {
      await handleCriarProdutoDeItem(item);
    }
  };

  const handleConfirmarCompraXml = async () => {
    if (!nfeParsed) return;

    const semVinculo = conferenciaItens.filter((it) => !it.produto_id);
    if (semVinculo.length > 0) {
      setBanner({
        type: 'error',
        text: `Existem ${semVinculo.length} item(ns) sem produto vinculado no catálogo. Vincule ou clique em "Cadastrar" antes de finalizar.`,
      });
      return;
    }

    setIsSubmitting(true);
    setBanner(null);

    try {
      const fornRes = await garantirFornecedorPorCnpj({
        cnpj: nfeParsed.emitente.cnpj,
        razao_social: nfeParsed.emitente.razao_social,
        nome_fantasia: nfeParsed.emitente.nome_fantasia,
        inscricao_estadual: nfeParsed.emitente.inscricao_estadual,
        telefone: nfeParsed.emitente.telefone,
        endereco: nfeParsed.emitente.endereco,
      });

      const res = await registrarCompra({
        numero_nota: nfeParsed.numero_nota,
        serie_nota: nfeParsed.serie_nota,
        chave_nfe: nfeParsed.chave_nfe,
        fornecedor_id: fornRes.fornecedor?.id || null,
        fornecedor_nome: nfeParsed.emitente.nome_fantasia,
        fornecedor_cnpj: nfeParsed.emitente.cnpj,
        data_emissao: nfeParsed.data_emissao,
        valor_produtos: nfeParsed.totais.valor_produtos,
        valor_frete: nfeParsed.totais.valor_frete,
        valor_desconto: nfeParsed.totais.valor_desconto,
        valor_total: nfeParsed.totais.valor_total,
        operador_nome: operadorNome,
        observacoes: observacoesCompra,
        itens: conferenciaItens.map((it) => ({
          produto_id: it.produto_id,
          codigo_fornecedor: it.codigo_fornecedor,
          codigo_barras: it.codigo_barras,
          nome_produto: it.nome_produto,
          ncm: it.ncm,
          unidade: it.unidade,
          quantidade: it.quantidade,
          preco_unitario: it.preco_unitario,
          subtotal: it.subtotal,
          numero_lote: it.numero_lote || undefined,
          data_validade: it.data_validade || undefined,
          novo_preco_venda: parseFloat(it.novo_preco_venda.replace(',', '.')) || 0,
        })),
        gerar_conta_pagar: gerarContaPagar,
        data_vencimento_conta: vencimentoConta,
        forma_pagamento_conta: formaPgtoConta,
        ja_pago: jaPago,
      });

      if (res.success) {
        setBanner({
          type: 'success',
          text: `NF-e ${nfeParsed.numero_nota} importada! Estoque atualizado${
            conferenciaItens.some((i) => i.data_validade) ? ', lotes gerados' : ''
          }${gerarContaPagar ? ' e lançamento financeiro criado' : ''}.`,
        });
        setNfeParsed(null);
        setConferenciaItens([]);
        setActiveMode('historico');
        await loadAll();
      } else {
        setBanner({ type: 'error', text: res.error || 'Erro ao registrar compra.' });
      }
    } catch (err: unknown) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao importar NF-e.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Compra Manual: iniciar e adicionar itens
  const handleStartManual = () => {
    setManualNota(`COMP-${Date.now().toString().slice(-5)}`);
    setManualDataEmissao(new Date().toISOString().slice(0, 10));
    setManualFrete('0');
    setManualDesconto('0');
    setConferenciaItens([]);
    setGerarContaPagar(true);
    setVencimentoConta(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
    setFormaPgtoConta('BOLETO');
    setJaPago(false);
    setObservacoesCompra('');
    if (fornecedores.length > 0) setManualFornecedorId(fornecedores[0].id);
    setActiveMode('manual');
  };

  const handleAddManualItem = () => {
    const prod = produtos.find((p) => p.id === manualItemProdId);
    if (!prod) return;
    const qtd = parseFloat(manualItemQtd.replace(',', '.')) || 0;
    const custo = parseFloat(manualItemCusto.replace(',', '.')) || 0;
    if (qtd <= 0) return;

    const novo: ConferenciaItem = {
      key: `man-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      produto_id: prod.id,
      codigo_fornecedor: prod.codigo_interno,
      codigo_barras: prod.codigo_barras,
      nome_produto: prod.nome,
      ncm: '',
      unidade: prod.unidade,
      quantidade: qtd,
      preco_unitario: custo,
      subtotal: Number((qtd * custo).toFixed(2)),
      numero_lote: manualItemLote.trim(),
      data_validade: manualItemValidade,
      novo_preco_venda: prod.preco_venda.toFixed(2),
      isMatched: true,
    };

    setConferenciaItens((prev) => [...prev, novo]);
    setManualItemQtd('1');
    setManualItemLote('');
    setManualItemValidade('');
  };

  const handleConfirmarCompraManual = async () => {
    if (!manualNota.trim()) {
      setBanner({ type: 'error', text: 'Informe o número da nota ou documento de compra.' });
      return;
    }
    if (conferenciaItens.length === 0) {
      setBanner({ type: 'error', text: 'Adicione ao menos um item na compra.' });
      return;
    }

    const forn = fornecedores.find((f) => f.id === manualFornecedorId);
    const valorProdutos = conferenciaItens.reduce((acc, it) => acc + it.subtotal, 0);
    const frete = parseFloat(manualFrete.replace(',', '.')) || 0;
    const desconto = parseFloat(manualDesconto.replace(',', '.')) || 0;
    const valorTotal = Math.max(0, valorProdutos + frete - desconto);

    setIsSubmitting(true);
    setBanner(null);
    try {
      const res = await registrarCompra({
        numero_nota: manualNota.trim(),
        serie_nota: '1',
        fornecedor_id: forn?.id || null,
        fornecedor_nome: forn?.nome_fantasia || 'Compra Avulsa / Fornecedor Diverso',
        fornecedor_cnpj: forn?.cnpj || '',
        data_emissao: manualDataEmissao,
        valor_produtos: valorProdutos,
        valor_frete: frete,
        valor_desconto: desconto,
        valor_total: valorTotal,
        operador_nome: operadorNome,
        observacoes: observacoesCompra,
        itens: conferenciaItens.map((it) => ({
          produto_id: it.produto_id,
          codigo_fornecedor: it.codigo_fornecedor,
          codigo_barras: it.codigo_barras,
          nome_produto: it.nome_produto,
          unidade: it.unidade,
          quantidade: it.quantidade,
          preco_unitario: it.preco_unitario,
          subtotal: it.subtotal,
          numero_lote: it.numero_lote || undefined,
          data_validade: it.data_validade || undefined,
          novo_preco_venda: parseFloat(it.novo_preco_venda.replace(',', '.')) || 0,
        })),
        gerar_conta_pagar: gerarContaPagar,
        data_vencimento_conta: vencimentoConta,
        forma_pagamento_conta: formaPgtoConta,
        ja_pago: jaPago,
      });

      if (res.success) {
        setBanner({
          type: 'success',
          text: `Compra #${manualNota} registrada com entrada de estoque confirmada.`,
        });
        setConferenciaItens([]);
        setActiveMode('historico');
        await loadAll();
      } else {
        setBanner({ type: 'error', text: res.error || 'Erro ao registrar compra.' });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const totalPendentesVinculo = conferenciaItens.filter((it) => !it.produto_id).length;

  return (
    <div className="flex-1 p-6 overflow-y-auto space-y-6 bg-slate-950">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight">
            Compras & Importação de NF-e (XML)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Importe notas fiscais eletrônicas para atualizar estoque, custos, lotes com validade e contas a pagar
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xml,text/xml,application/xml"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleXmlFile(f);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition-colors flex items-center gap-2 shadow-md shadow-emerald-950"
          >
            <FileUp className="w-4 h-4" />
            <span>Importar XML de NF-e</span>
          </button>

          <button
            type="button"
            onClick={handleStartManual}
            className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>Nova Compra Manual</span>
          </button>

          {activeMode !== 'historico' && (
            <button
              type="button"
              onClick={() => setActiveMode('historico')}
              className="px-3 py-2.5 bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 rounded-lg text-xs font-medium"
            >
              Voltar ao Histórico
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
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
          <button onClick={() => setBanner(null)} className="p-1 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* MODO 1: CONFERÊNCIA DE NF-e XML */}
      {activeMode === 'xml' && nfeParsed && (
        <div className="space-y-6">
          {/* Resumo da Nota Fiscal */}
          <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <FileCode2 className="w-5 h-5 text-emerald-400" />
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Conferência NF-e Nº {nfeParsed.numero_nota} (Série {nfeParsed.serie_nota})
                  </h3>
                  <p className="text-[11px] font-mono text-slate-400">
                    Chave: {nfeParsed.chave_nfe || 'Não informada'}
                  </p>
                </div>
              </div>
              <span className="text-xs font-mono text-slate-300">
                Emissão: {formatDate(nfeParsed.data_emissao)}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
              <div className="md:col-span-2 p-3 rounded-lg bg-slate-950 border border-slate-800">
                <span className="text-slate-400 flex items-center gap-1.5 mb-1">
                  <Building2 className="w-3.5 h-3.5 text-emerald-400" />
                  Fornecedor Emitente
                </span>
                <div className="font-bold text-white">{nfeParsed.emitente.nome_fantasia}</div>
                <div className="text-slate-400 font-mono text-[11px]">
                  CNPJ: {nfeParsed.emitente.cnpj}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                <span className="text-slate-400 block mb-1">Produtos / Frete / Desc.</span>
                <div className="font-mono text-slate-200 tabular-nums">
                  {formatCurrency(nfeParsed.totais.valor_produtos)}
                </div>
                <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                  Frete: {formatCurrency(nfeParsed.totais.valor_frete)} · Desc:{' '}
                  {formatCurrency(nfeParsed.totais.valor_desconto)}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                <span className="text-slate-400 block mb-1">Total da NF-e</span>
                <div className="text-lg font-bold font-mono text-emerald-400 tabular-nums">
                  {formatCurrency(nfeParsed.totais.valor_total)}
                </div>
                <span className="text-[11px] text-slate-400">
                  {conferenciaItens.length} item(ns) na nota
                </span>
              </div>
            </div>
          </div>

          {/* Aviso de Itens sem vínculo */}
          {totalPendentesVinculo > 0 && (
            <div className="p-4 rounded-xl bg-amber-950/40 border border-amber-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="text-xs text-amber-200">
                <strong>{totalPendentesVinculo} item(ns)</strong> desta NF-e ainda não existem no seu catálogo. Vincule a um produto existente ou cadastre automaticamente.
              </div>
              <button
                type="button"
                onClick={handleCriarTodosPendentes}
                className="px-3.5 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Cadastrar Todos os Novos ({totalPendentesVinculo})</span>
              </button>
            </div>
          )}

          {/* Tabela de Conferência dos Itens */}
          <div className="rounded-xl bg-slate-900 border border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="px-3 py-3">Produto na NF-e</th>
                    <th className="px-3 py-3 min-w-[230px]">Vínculo no Catálogo</th>
                    <th className="px-3 py-3 text-right">Qtd</th>
                    <th className="px-3 py-3 text-right">Custo Unit.</th>
                    <th className="px-3 py-3 text-right">Preço Venda (R$)</th>
                    <th className="px-3 py-3">Lote</th>
                    <th className="px-3 py-3">Validade</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {conferenciaItens.map((item) => (
                    <tr key={item.key} className="hover:bg-slate-950/40">
                      <td className="px-3 py-3">
                        <div className="font-semibold text-white">{item.nome_produto}</div>
                        <div className="font-mono text-[11px] text-slate-400">
                          EAN: {item.codigo_barras} · NCM: {item.ncm || '-'}
                        </div>
                      </td>

                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1.5">
                          <select
                            value={item.produto_id}
                            onChange={(e) => {
                              const pid = e.target.value;
                              const p = produtos.find((pr) => pr.id === pid);
                              setConferenciaItens((prev) =>
                                prev.map((it) =>
                                  it.key === item.key
                                    ? {
                                        ...it,
                                        produto_id: pid,
                                        isMatched: Boolean(pid),
                                        novo_preco_venda: p
                                          ? p.preco_venda.toFixed(2)
                                          : it.novo_preco_venda,
                                      }
                                    : it
                                )
                              );
                            }}
                            className={`flex-1 px-2.5 py-1.5 bg-slate-950 border rounded-lg text-xs text-white focus:outline-hidden ${
                              item.produto_id ? 'border-emerald-700' : 'border-amber-600'
                            }`}
                          >
                            <option value="">-- Selecionar produto --</option>
                            {produtos.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.nome} ({p.codigo_barras})
                              </option>
                            ))}
                          </select>

                          {!item.produto_id && (
                            <button
                              type="button"
                              onClick={() => handleCriarProdutoDeItem(item)}
                              disabled={creatingProductKey === item.key}
                              className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-bold whitespace-nowrap"
                            >
                              {creatingProductKey === item.key ? '...' : 'Cadastrar'}
                            </button>
                          )}
                        </div>
                      </td>

                      <td className="px-3 py-3 text-right font-mono font-bold text-slate-200 tabular-nums whitespace-nowrap">
                        {item.quantidade} {item.unidade}
                      </td>

                      <td className="px-3 py-3 text-right font-mono text-slate-300 tabular-nums whitespace-nowrap">
                        {formatCurrency(item.preco_unitario)}
                      </td>

                      <td className="px-3 py-3 text-right">
                        <input
                          type="number"
                          step="0.01"
                          value={item.novo_preco_venda}
                          onChange={(e) => {
                            const val = e.target.value;
                            setConferenciaItens((prev) =>
                              prev.map((it) =>
                                it.key === item.key ? { ...it, novo_preco_venda: val } : it
                              )
                            );
                          }}
                          className="w-24 px-2 py-1 bg-slate-950 border border-slate-700 rounded text-right font-mono text-emerald-400 font-bold"
                        />
                      </td>

                      <td className="px-3 py-3">
                        <input
                          type="text"
                          value={item.numero_lote}
                          onChange={(e) => {
                            const val = e.target.value;
                            setConferenciaItens((prev) =>
                              prev.map((it) =>
                                it.key === item.key ? { ...it, numero_lote: val } : it
                              )
                            );
                          }}
                          placeholder="Opcional"
                          className="w-24 px-2 py-1 bg-slate-950 border border-slate-700 rounded font-mono text-xs text-white"
                        />
                      </td>

                      <td className="px-3 py-3">
                        <input
                          type="date"
                          value={item.data_validade}
                          onChange={(e) => {
                            const val = e.target.value;
                            setConferenciaItens((prev) =>
                              prev.map((it) =>
                                it.key === item.key ? { ...it, data_validade: val } : it
                              )
                            );
                          }}
                          className="px-2 py-1 bg-slate-950 border border-slate-700 rounded font-mono text-xs text-white"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Integração Financeira (Gerar Conta a Pagar) */}
          <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2.5 text-sm font-bold text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={gerarContaPagar}
                  onChange={(e) => setGerarContaPagar(e.target.checked)}
                  className="w-4 h-4 rounded bg-slate-950 border-slate-700"
                />
                <span>Gerar lançamento automático em Contas a Pagar / Fluxo de Caixa</span>
              </label>
            </div>

            {gerarContaPagar && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">
                    Data de Vencimento
                  </label>
                  <input
                    type="date"
                    value={vencimentoConta}
                    onChange={(e) => setVencimentoConta(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">
                    Forma de Pagamento
                  </label>
                  <select
                    value={formaPgtoConta}
                    onChange={(e) => setFormaPgtoConta(e.target.value as FormaPagamento)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                  >
                    <option value="BOLETO">Boleto Bancário</option>
                    <option value="PIX">Pix</option>
                    <option value="TRANSFERENCIA">Transferência</option>
                    <option value="DINHEIRO">Dinheiro</option>
                    <option value="CREDITO">Cartão de Crédito</option>
                  </select>
                </div>

                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={jaPago}
                      onChange={(e) => setJaPago(e.target.checked)}
                      className="w-4 h-4 rounded bg-slate-950 border-slate-700"
                    />
                    <span>Já quitado agora (lançar saída imediata no caixa)</span>
                  </label>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setActiveMode('historico')}
                className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold"
              >
                Cancelar Importação
              </button>
              <button
                type="button"
                onClick={handleConfirmarCompraXml}
                disabled={isSubmitting || totalPendentesVinculo > 0}
                className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-2 shadow-lg shadow-emerald-950 disabled:opacity-40"
              >
                <CheckCircle className="w-4 h-4" />
                <span>
                  {isSubmitting
                    ? 'Processando Entrada...'
                    : 'Confirmar Entrada da NF-e no Estoque'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODO 2: LANÇAMENTO MANUAL DE COMPRA */}
      {activeMode === 'manual' && (
        <div className="space-y-6">
          <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
            <h3 className="text-sm font-bold text-white border-b border-slate-800 pb-3">
              Dados da Nota / Pedido de Compra
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">
                  Número da Nota *
                </label>
                <input
                  type="text"
                  value={manualNota}
                  onChange={(e) => setManualNota(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono"
                />
              </div>

              <div className="lg:col-span-2">
                <label className="block text-xs font-semibold text-slate-400 mb-1">
                  Fornecedor
                </label>
                <select
                  value={manualFornecedorId}
                  onChange={(e) => setManualFornecedorId(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                >
                  <option value="">Fornecedor Avulso / Sem cadastro</option>
                  {fornecedores.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nome_fantasia} ({f.cnpj})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">
                  Data Emissão
                </label>
                <input
                  type="date"
                  value={manualDataEmissao}
                  onChange={(e) => setManualDataEmissao(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">
                  Frete / Desconto (R$)
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    step="0.01"
                    value={manualFrete}
                    onChange={(e) => setManualFrete(e.target.value)}
                    placeholder="Frete"
                    className="w-full px-2 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono"
                  />
                  <input
                    type="number"
                    step="0.01"
                    value={manualDesconto}
                    onChange={(e) => setManualDesconto(e.target.value)}
                    placeholder="Desc."
                    className="w-full px-2 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Adicionar Item Manual */}
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
              <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                Adicionar Produto à Compra
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-6 gap-3 items-end">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] text-slate-400 mb-1">Produto</label>
                  <select
                    value={manualItemProdId}
                    onChange={(e) => {
                      const p = produtos.find((pr) => pr.id === e.target.value);
                      setManualItemProdId(e.target.value);
                      if (p) setManualItemCusto(p.preco_custo.toFixed(2));
                    }}
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
                  >
                    {produtos.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Qtd</label>
                  <input
                    type="number"
                    step="0.001"
                    value={manualItemQtd}
                    onChange={(e) => setManualItemQtd(e.target.value)}
                    className="w-full px-2.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Custo Unit. (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={manualItemCusto}
                    onChange={(e) => setManualItemCusto(e.target.value)}
                    className="w-full px-2.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Lote / Validade</label>
                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={manualItemLote}
                      onChange={(e) => setManualItemLote(e.target.value)}
                      placeholder="Lote"
                      className="w-20 px-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono"
                    />
                    <input
                      type="date"
                      value={manualItemValidade}
                      onChange={(e) => setManualItemValidade(e.target.value)}
                      className="flex-1 px-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleAddManualItem}
                  className="py-2 px-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Incluir</span>
                </button>
              </div>
            </div>

            {/* Itens Adicionados */}
            {conferenciaItens.length > 0 && (
              <div className="rounded-lg border border-slate-800 overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="px-3 py-2">Produto</th>
                      <th className="px-3 py-2 text-right">Qtd</th>
                      <th className="px-3 py-2 text-right">Custo Unit.</th>
                      <th className="px-3 py-2 text-right">Subtotal</th>
                      <th className="px-3 py-2">Lote / Validade</th>
                      <th className="px-3 py-2 w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {conferenciaItens.map((it) => (
                      <tr key={it.key}>
                        <td className="px-3 py-2 font-medium text-white">{it.nome_produto}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {it.quantidade} {it.unidade}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {formatCurrency(it.preco_unitario)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-emerald-400 tabular-nums">
                          {formatCurrency(it.subtotal)}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-400">
                          {it.numero_lote || '-'} ·{' '}
                          {it.data_validade ? formatDate(it.data_validade) : 'Sem validade'}
                        </td>
                        <td className="px-3 py-2 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              setConferenciaItens((prev) => prev.filter((x) => x.key !== it.key))
                            }
                            className="text-slate-400 hover:text-rose-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Opção Financeira e Confirmação */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pt-3 border-t border-slate-800">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={gerarContaPagar}
                  onChange={(e) => setGerarContaPagar(e.target.checked)}
                  className="w-4 h-4 rounded bg-slate-950 border-slate-700"
                />
                <span>Gerar Conta a Pagar (Vencimento: {formatDate(vencimentoConta)})</span>
              </label>

              <button
                type="button"
                onClick={handleConfirmarCompraManual}
                disabled={isSubmitting || conferenciaItens.length === 0}
                className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-2 disabled:opacity-40"
              >
                <CheckCircle className="w-4 h-4" />
                <span>{isSubmitting ? 'Salvando...' : 'Finalizar Entrada de Compra'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODO 3: HISTÓRICO DE COMPRAS */}
      {activeMode === 'historico' && (
        <div className="space-y-4">
          {/* Dropzone rápido para XML */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) handleXmlFile(f);
            }}
            onClick={() => fileInputRef.current?.click()}
            className="p-6 rounded-xl border-2 border-dashed border-slate-800 hover:border-emerald-500/70 bg-slate-900/50 hover:bg-slate-900 transition-colors cursor-pointer flex flex-col sm:flex-row items-center justify-between gap-4"
          >
            <div className="flex items-center gap-4">
              <div className="w-11 h-11 rounded-xl bg-emerald-950/70 border border-emerald-800 flex items-center justify-center text-emerald-400 shrink-0">
                <FileCode2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">
                  Arraste aqui o arquivo XML da NF-e ou clique para selecionar
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Lê automaticamente fornecedor, CNPJ, itens, quantidades, custos, lotes e duplicatas (SEFAZ padrão 4.00)
                </p>
              </div>
            </div>

            <span className="px-3.5 py-2 bg-slate-800 text-emerald-400 rounded-lg text-xs font-bold whitespace-nowrap">
              Selecionar .XML
            </span>
          </div>

          {/* Tabela de Compras */}
          <div className="rounded-xl bg-slate-900 border border-slate-800 overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-800 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Notas Fiscais e Compras Lançadas
              </span>
              <button
                onClick={loadAll}
                disabled={loading}
                className="text-xs text-slate-400 hover:text-white flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Atualizar</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              {loading ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  Carregando histórico de compras...
                </div>
              ) : compras.length === 0 ? (
                <div className="p-12 text-center text-slate-500 space-y-2">
                  <ShoppingBag className="w-10 h-10 mx-auto text-slate-600" />
                  <p className="text-sm font-medium text-slate-300">
                    Nenhuma compra ou NF-e importada ainda
                  </p>
                  <p className="text-xs text-slate-400">
                    Importe um arquivo XML de Nota Fiscal ou lance uma compra manual acima.
                  </p>
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="px-4 py-3">NF / Série</th>
                      <th className="px-4 py-3">Data Entrada</th>
                      <th className="px-4 py-3">Fornecedor</th>
                      <th className="px-4 py-3">Itens</th>
                      <th className="px-4 py-3 text-right">Valor Total</th>
                      <th className="px-4 py-3 text-center">Detalhes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {compras.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-950/40">
                        <td className="px-4 py-3 font-mono font-bold text-white">
                          NF {c.numero_nota} / {c.serie_nota || '1'}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-400 whitespace-nowrap">
                          {formatDateTime(c.data_entrada)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-200">{c.fornecedor_nome}</div>
                          {c.fornecedor_cnpj && (
                            <div className="font-mono text-[10px] text-slate-500">
                              {c.fornecedor_cnpj}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-300">
                          {c.itens?.length || 0} item(ns)
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-emerald-400 tabular-nums">
                          {formatCurrency(c.valor_total)}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <button
                            type="button"
                            onClick={() => setViewingCompra(c)}
                            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal de Detalhes da Compra */}
      {viewingCompra && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          onClick={() => setViewingCompra(null)}
        >
          <div
            className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white">
                  NF {viewingCompra.numero_nota} · {viewingCompra.fornecedor_nome}
                </h3>
                <span className="text-[11px] text-slate-400 font-mono">
                  Emissão: {formatDate(viewingCompra.data_emissao)} · Chave:{' '}
                  {viewingCompra.chave_nfe || 'Manual'}
                </span>
              </div>
              <button
                onClick={() => setViewingCompra(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="rounded-lg border border-slate-800 overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="px-3 py-2">Produto</th>
                      <th className="px-3 py-2 text-right">Qtd</th>
                      <th className="px-3 py-2 text-right">Custo Unit.</th>
                      <th className="px-3 py-2 text-right">Subtotal</th>
                      <th className="px-3 py-2">Lote / Validade</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {viewingCompra.itens.map((it, i) => (
                      <tr key={i}>
                        <td className="px-3 py-2 font-medium text-slate-200">{it.nome_produto}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {it.quantidade} {it.unidade}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {formatCurrency(it.preco_unitario)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-emerald-400 tabular-nums">
                          {formatCurrency(it.subtotal)}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-400">
                          {it.numero_lote || '-'} ·{' '}
                          {it.data_validade ? formatDate(it.data_validade) : '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-between items-center p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs">
                <span className="text-slate-400 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  Entrada: {formatDateTime(viewingCompra.data_entrada)}
                </span>
                <span className="font-mono font-bold text-sm text-emerald-400 tabular-nums">
                  Total: {formatCurrency(viewingCompra.valor_total)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
