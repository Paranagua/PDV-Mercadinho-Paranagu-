import React, { useEffect, useMemo, useState } from 'react';
import {
  Store,
  ShoppingBag,
  Search,
  Plus,
  Minus,
  Trash2,
  MapPin,
  Truck,
  CheckCircle2,
  AlertCircle,
  Clock,
  Phone,
  Sparkles,
  ArrowLeft,
  RefreshCw,
  X,
  ClipboardCheck,
  Navigation,
  Copy,
} from 'lucide-react';
import {
  BairroDelivery,
  ConfiguracaoDelivery,
  FormaPagamento,
  PedidoDelivery,
  ProdutoLojaPublica,
  StatusPedidoDelivery,
  TipoEntregaDelivery,
} from '../../types';
import {
  calcularTaxaEntregaPorBairroERua,
  CONFIG_DELIVERY_PADRAO,
  consultarPedidoDeliveryPublico,
  criarPedidoDeliveryPublico,
  getCatalogoLojaPublico,
  RespostaPedidoPublico,
} from '../../lib/storage/delivery';
import {
  hydratePublicConfigFromServer,
  isSupabaseConfigured,
} from '../../lib/supabase/client';
import { formatCurrency, formatDateTime } from '../../utils/formatters';

interface LojaOnlineScreenProps {
  onExitStorefront?: () => void;
}

interface CartItem {
  produto: ProdutoLojaPublica;
  quantidade: number;
}

const STORAGE_CART_KEY = 'mercadinho_loja_online_cart';
const STORAGE_LAST_TRACK_KEY = 'mercadinho_loja_online_last_order';

const STATUS_LABEL: Record<StatusPedidoDelivery, { label: string; desc: string; step: number }> = {
  NOVO: { label: 'Pedido Recebido', desc: 'Aguardando confirmação do mercadinho', step: 1 },
  EM_SEPARACAO: { label: 'Em Separação', desc: 'Estamos separando seus produtos', step: 2 },
  SAIU_ENTREGA: { label: 'Saiu para Entrega', desc: 'O entregador está a caminho!', step: 3 },
  PRONTO_RETIRADA: { label: 'Pronto para Retirada', desc: 'Pode passar no mercadinho para retirar', step: 3 },
  CONCLUIDO: { label: 'Pedido Concluído', desc: 'Entregue / retirado com sucesso', step: 4 },
  CANCELADO: { label: 'Pedido Cancelado', desc: 'Pedido cancelado pelo estabelecimento', step: 0 },
};

export const LojaOnlineScreen: React.FC<LojaOnlineScreenProps> = ({ onExitStorefront }) => {
  const [loading, setLoading] = useState<boolean>(true);
  const [supabaseReady, setSupabaseReady] = useState<boolean>(() => isSupabaseConfigured());
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lojaNome, setLojaNome] = useState<string>('Mercadinho Paranaguá');
  const [lojaEndereco, setLojaEndereco] = useState<string>('');
  const [lojaTelefone, setLojaTelefone] = useState<string>('');
  const [config, setConfig] = useState<ConfiguracaoDelivery>(CONFIG_DELIVERY_PADRAO);
  const [bairros, setBairros] = useState<BairroDelivery[]>([]);
  const [produtos, setProdutos] = useState<ProdutoLojaPublica[]>([]);

  // Vitrine
  const [search, setSearch] = useState<string>('');
  const [selectedCategoria, setSelectedCategoria] = useState<string>('Todas');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [mobileCartOpen, setMobileCartOpen] = useState<boolean>(false);

  // Checkout (sem login)
  const [tipoEntrega, setTipoEntrega] = useState<TipoEntregaDelivery>('ENTREGA');
  const [clienteNome, setClienteNome] = useState<string>('');
  const [clienteTelefone, setClienteTelefone] = useState<string>('');
  const [bairroId, setBairroId] = useState<string>('');
  const [bairroNaoListadoAviso, setBairroNaoListadoAviso] = useState<boolean>(false);
  const [enderecoRua, setEnderecoRua] = useState<string>('');
  const [enderecoNumero, setEnderecoNumero] = useState<string>('');
  const [enderecoComplemento, setEnderecoComplemento] = useState<string>('');
  const [pontoReferencia, setPontoReferencia] = useState<string>('');
  const [formaPagamento, setFormaPagamento] = useState<FormaPagamento>('PIX');
  const [trocoPara, setTrocoPara] = useState<string>('');
  const [observacoes, setObservacoes] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  // Confirmação e Acompanhamento
  const [pedidoConfirmado, setPedidoConfirmado] = useState<RespostaPedidoPublico | null>(null);
  const [trackModalOpen, setTrackModalOpen] = useState<boolean>(false);
  const [trackNumero, setTrackNumero] = useState<string>('');
  const [trackCodigo, setTrackCodigo] = useState<string>('');
  const [trackLoading, setTrackLoading] = useState<boolean>(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackedPedido, setTrackedPedido] = useState<Partial<PedidoDelivery> | null>(null);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);

  useEffect(() => {
    loadCatalog();

    // Carregar último pedido salvo para acompanhamento rápido
    if (typeof window !== 'undefined') {
      const savedTrack = localStorage.getItem(STORAGE_LAST_TRACK_KEY);
      if (savedTrack) {
        try {
          const parsed = JSON.parse(savedTrack);
          if (parsed.numero_pedido && parsed.codigo_acompanhamento) {
            setTrackNumero(String(parsed.numero_pedido));
            setTrackCodigo(String(parsed.codigo_acompanhamento));
          }
        } catch {
          // ignore
        }
      }
    }
  }, []);

  const loadCatalog = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      if (!isSupabaseConfigured()) {
        await hydratePublicConfigFromServer();
      }
      setSupabaseReady(isSupabaseConfigured());
      const res = await getCatalogoLojaPublico();
      setLojaNome(res.loja.nome_fantasia || 'Mercadinho Paranaguá');
      setLojaEndereco(
        [res.loja.endereco, res.loja.cidade_uf].filter(Boolean).join(' - ')
      );
      setLojaTelefone(res.loja.telefone || '');
      setConfig(res.config);
      setBairros(res.bairros);
      setProdutos(res.produtos);

      if (res.error) {
        setLoadError(res.error);
      }

      if (res.bairros.length === 0 && res.config.aceita_retirada) {
        setTipoEntrega('RETIRADA');
      }

      // Restaurar carrinho salvo filtrando produtos disponíveis
      if (typeof window !== 'undefined') {
        const rawCart = localStorage.getItem(STORAGE_CART_KEY);
        if (rawCart) {
          try {
            const parsed: { id: string; quantidade: number }[] = JSON.parse(rawCart);
            const restored: CartItem[] = [];
            for (const entry of parsed) {
              const p = res.produtos.find((pr) => pr.id === entry.id);
              if (p && p.estoque_disponivel > 0) {
                restored.push({
                  produto: p,
                  quantidade: Math.min(entry.quantidade, p.estoque_disponivel),
                });
              }
            }
            setCart(restored);
          } catch {
            // ignore
          }
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    localStorage.setItem(
      STORAGE_CART_KEY,
      JSON.stringify(cart.map((c) => ({ id: c.produto.id, quantidade: c.quantidade })))
    );
  }, [cart]);

  const categorias = useMemo(() => {
    const set = new Set<string>();
    produtos.forEach((p) => {
      if (p.categoria) set.add(p.categoria);
    });
    return ['Todas', ...Array.from(set).sort()];
  }, [produtos]);

  const filteredProdutos = useMemo(() => {
    const term = search.trim().toLowerCase();
    return produtos.filter((p) => {
      if (selectedCategoria !== 'Todas' && p.categoria !== selectedCategoria) return false;
      if (term) {
        return (
          p.nome.toLowerCase().includes(term) ||
          p.categoria.toLowerCase().includes(term)
        );
      }
      return true;
    });
  }, [produtos, search, selectedCategoria]);

  const bairroSelecionado = useMemo(
    () => bairros.find((b) => b.id === bairroId) || null,
    [bairros, bairroId]
  );

  const calculoFrete = useMemo(() => {
    if (tipoEntrega === 'RETIRADA') {
      return { taxa: 0, regra: 'Retirada no mercadinho', excecaoAplicada: null };
    }
    return calcularTaxaEntregaPorBairroERua(bairroSelecionado, enderecoRua);
  }, [tipoEntrega, bairroSelecionado, enderecoRua]);

  const subtotalProdutos = useMemo(
    () =>
      Number(
        cart
          .reduce((acc, item) => acc + item.produto.preco_venda * item.quantidade, 0)
          .toFixed(2)
      ),
    [cart]
  );

  const totalPedido = useMemo(
    () => Number((subtotalProdutos + calculoFrete.taxa).toFixed(2)),
    [subtotalProdutos, calculoFrete.taxa]
  );

  const totalItensCount = useMemo(
    () => cart.reduce((acc, item) => acc + (Number.isInteger(item.quantidade) ? item.quantidade : 1), 0),
    [cart]
  );

  const getCartQuantity = (produtoId: string): number => {
    return cart.find((c) => c.produto.id === produtoId)?.quantidade || 0;
  };

  const addToCart = (prod: ProdutoLojaPublica) => {
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.produto.id === prod.id);
      const step = prod.unidade.toUpperCase() === 'KG' ? 0.5 : 1;
      if (idx >= 0) {
        const nextQty = Number((prev[idx].quantidade + step).toFixed(3));
        if (nextQty > prod.estoque_disponivel) return prev;
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantidade: nextQty };
        return copy;
      }
      if (prod.estoque_disponivel < step) return prev;
      return [...prev, { produto: prod, quantidade: step }];
    });
  };

  const decrementCart = (prod: ProdutoLojaPublica) => {
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.produto.id === prod.id);
      if (idx < 0) return prev;
      const step = prod.unidade.toUpperCase() === 'KG' ? 0.5 : 1;
      const nextQty = Number((prev[idx].quantidade - step).toFixed(3));
      if (nextQty <= 0) {
        return prev.filter((c) => c.produto.id !== prod.id);
      }
      const copy = [...prev];
      copy[idx] = { ...copy[idx], quantidade: nextQty };
      return copy;
    });
  };

  const removeFromCart = (produtoId: string) => {
    setCart((prev) => prev.filter((c) => c.produto.id !== produtoId));
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError(null);

    if (!config.loja_aberta) {
      setCheckoutError('A loja online está fechada no momento.');
      return;
    }
    if (cart.length === 0) {
      setCheckoutError('Adicione pelo menos um produto ao carrinho.');
      return;
    }
    if (config.pedido_minimo > 0 && subtotalProdutos < config.pedido_minimo) {
      setCheckoutError(
        `O valor mínimo em produtos para pedidos online é ${formatCurrency(config.pedido_minimo)}.`
      );
      return;
    }
    if (clienteNome.trim().length < 2 || clienteTelefone.trim().length < 8) {
      setCheckoutError('Informe seu nome completo e um WhatsApp/telefone válido.');
      return;
    }

    if (tipoEntrega === 'ENTREGA') {
      if (!bairroSelecionado) {
        setCheckoutError(
          'Selecione um dos bairros atendidos para entrega ou escolha Retirada na Loja.'
        );
        return;
      }
      if (enderecoRua.trim().length < 3 || enderecoNumero.trim().length < 1) {
        setCheckoutError('Informe o nome da rua e o número do endereço.');
        return;
      }
    }

    let trocoNum: number | null = null;
    if (formaPagamento === 'DINHEIRO' && trocoPara.trim()) {
      const parsed = parseFloat(trocoPara.replace(',', '.'));
      if (isNaN(parsed) || parsed < totalPedido) {
        setCheckoutError(
          `O valor para troco deve ser maior ou igual ao total (${formatCurrency(totalPedido)}).`
        );
        return;
      }
      trocoNum = parsed;
    }

    setSubmitting(true);
    try {
      const res = await criarPedidoDeliveryPublico({
        tipo_entrega: tipoEntrega,
        cliente_nome: clienteNome.trim(),
        cliente_telefone: clienteTelefone.trim(),
        bairro_id: tipoEntrega === 'ENTREGA' ? bairroSelecionado?.id || null : null,
        endereco_rua: tipoEntrega === 'ENTREGA' ? enderecoRua.trim() : undefined,
        endereco_numero: tipoEntrega === 'ENTREGA' ? enderecoNumero.trim() : undefined,
        endereco_complemento:
          tipoEntrega === 'ENTREGA' ? enderecoComplemento.trim() : undefined,
        ponto_referencia: tipoEntrega === 'ENTREGA' ? pontoReferencia.trim() : undefined,
        forma_pagamento: formaPagamento,
        troco_para: trocoNum,
        observacoes: observacoes.trim() || undefined,
        itens: cart.map((c) => ({
          produto_id: c.produto.id,
          quantidade: c.quantidade,
        })),
      });

      if (!res.success) {
        setCheckoutError(res.error || 'Não foi possível concluir o pedido.');
        return;
      }

      setPedidoConfirmado(res);
      setCart([]);
      setMobileCartOpen(false);

      if (res.numero_pedido && res.codigo_acompanhamento) {
        setTrackNumero(String(res.numero_pedido));
        setTrackCodigo(res.codigo_acompanhamento);
        if (typeof window !== 'undefined') {
          localStorage.setItem(
            STORAGE_LAST_TRACK_KEY,
            JSON.stringify({
              numero_pedido: res.numero_pedido,
              codigo_acompanhamento: res.codigo_acompanhamento,
            })
          );
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleConsultarPedido = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setTrackError(null);
    const num = parseInt(trackNumero.trim(), 10);
    if (isNaN(num) || !trackCodigo.trim()) {
      setTrackError('Informe o número do pedido e o código de acompanhamento (ex: MP-1234).');
      return;
    }

    setTrackLoading(true);
    try {
      const res = await consultarPedidoDeliveryPublico(num, trackCodigo.trim());
      if (res.error) {
        setTrackError(res.error);
        setTrackedPedido(null);
      } else if (!res.found || !res.pedido) {
        setTrackError('Pedido não encontrado. Confira o número e o código informado.');
        setTrackedPedido(null);
      } else {
        setTrackedPedido(res.pedido);
      }
    } finally {
      setTrackLoading(false);
    }
  };

  const renderCheckoutPanel = () => (
    <form onSubmit={handleSubmitOrder} className="flex flex-col h-full">
      <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-white">
        <div className="flex items-center gap-2">
          <ShoppingBag className="w-5 h-5 text-emerald-600" />
          <h3 className="font-bold text-slate-900 text-sm">Seu Carrinho ({totalItensCount})</h3>
        </div>
        {mobileCartOpen && (
          <button
            type="button"
            onClick={() => setMobileCartOpen(false)}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 lg:hidden"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* Lista de Itens */}
        {cart.length === 0 ? (
          <div className="py-10 text-center text-slate-400 text-xs space-y-2">
            <ShoppingBag className="w-10 h-10 mx-auto text-slate-300" />
            <p>Seu carrinho está vazio.</p>
            <p className="text-[11px]">Toque em “Adicionar” nos produtos ao lado para começar.</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {cart.map((item) => (
              <div
                key={item.produto.id}
                className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-slate-900 truncate">
                    {item.produto.nome}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    {formatCurrency(item.produto.preco_venda)} / {item.produto.unidade}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => decrementCart(item.produto)}
                    className="w-7 h-7 rounded-lg bg-white border border-slate-300 flex items-center justify-center text-slate-700 hover:bg-slate-100"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-9 text-center text-xs font-bold font-mono tabular-nums text-slate-900">
                    {item.quantidade}
                  </span>
                  <button
                    type="button"
                    onClick={() => addToCart(item.produto)}
                    disabled={item.quantidade >= item.produto.estoque_disponivel}
                    className="w-7 h-7 rounded-lg bg-white border border-slate-300 flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeFromCart(item.produto.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {cart.length > 0 && (
          <>
            {/* Dados do Cliente */}
            <div className="space-y-3 pt-2 border-t border-slate-200">
              <div className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                1. Seus Dados (Sem Login)
              </div>
              <div className="grid grid-cols-1 gap-2.5">
                <input
                  type="text"
                  required
                  value={clienteNome}
                  onChange={(e) => setClienteNome(e.target.value)}
                  placeholder="Seu nome completo *"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600"
                />
                <input
                  type="tel"
                  required
                  value={clienteTelefone}
                  onChange={(e) => setClienteTelefone(e.target.value)}
                  placeholder="WhatsApp / Telefone * (ex: 41 99999-0000)"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600"
                />
              </div>
            </div>

            {/* Tipo de Entrega */}
            <div className="space-y-3 pt-2 border-t border-slate-200">
              <div className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                2. Como Deseja Receber?
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={bairros.length === 0}
                  onClick={() => setTipoEntrega('ENTREGA')}
                  className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40 ${
                    tipoEntrega === 'ENTREGA'
                      ? 'bg-emerald-50 border-emerald-600 text-emerald-800'
                      : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Truck className="w-4 h-4" />
                  <span>Entrega (Delivery)</span>
                </button>

                <button
                  type="button"
                  disabled={!config.aceita_retirada}
                  onClick={() => {
                    setTipoEntrega('RETIRADA');
                    setBairroNaoListadoAviso(false);
                  }}
                  className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40 ${
                    tipoEntrega === 'RETIRADA'
                      ? 'bg-emerald-50 border-emerald-600 text-emerald-800'
                      : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Store className="w-4 h-4" />
                  <span>Retirar na Loja</span>
                </button>
              </div>

              {tipoEntrega === 'RETIRADA' ? (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                  <div className="font-semibold flex items-center gap-1.5">
                    <Store className="w-3.5 h-3.5" />
                    <span>Retirada Grátis ({config.tempo_retirada})</span>
                  </div>
                  {lojaEndereco && <div className="text-[11px]">{lojaEndereco}</div>}
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Bairro Atendido *
                    </label>
                    <select
                      required
                      value={bairroId}
                      onChange={(e) => {
                        setBairroId(e.target.value);
                        setBairroNaoListadoAviso(false);
                      }}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600"
                    >
                      <option value="">Selecione seu bairro...</option>
                      {bairros.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.nome_bairro} — {formatCurrency(b.taxa_entrega)} ({b.tempo_estimado})
                        </option>
                      ))}
                    </select>

                    <div className="mt-1 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => setBairroNaoListadoAviso((v) => !v)}
                        className="text-[11px] text-amber-700 hover:underline font-medium"
                      >
                        Meu bairro não está na lista
                      </button>
                    </div>

                    {bairroNaoListadoAviso && (
                      <div className="mt-2 p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-[11px] text-amber-900 space-y-1.5">
                        <p className="font-semibold">
                          Área fora da rota de entrega no momento.
                        </p>
                        <p>
                          Para sua segurança e rapidez, realizamos entregas apenas nos bairros cadastrados na lista.
                          {config.aceita_retirada
                            ? ' Você pode selecionar "Retirar na Loja" para fazer seu pedido sem taxa!'
                            : ''}
                        </p>
                        {config.aceita_retirada && (
                          <button
                            type="button"
                            onClick={() => {
                              setTipoEntrega('RETIRADA');
                              setBairroNaoListadoAviso(false);
                            }}
                            className="px-2.5 py-1 bg-amber-600 text-white rounded font-semibold"
                          >
                            Trocar para Retirada na Loja
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {bairroSelecionado && (
                    <>
                      <div className="grid grid-cols-3 gap-2">
                        <div className="col-span-2">
                          <input
                            type="text"
                            required
                            value={enderecoRua}
                            onChange={(e) => setEnderecoRua(e.target.value)}
                            placeholder="Rua / Avenida *"
                            className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600"
                          />
                        </div>
                        <div>
                          <input
                            type="text"
                            required
                            value={enderecoNumero}
                            onChange={(e) => setEnderecoNumero(e.target.value)}
                            placeholder="Nº *"
                            className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={enderecoComplemento}
                          onChange={(e) => setEnderecoComplemento(e.target.value)}
                          placeholder="Casa / Apto (opc.)"
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600"
                        />
                        <input
                          type="text"
                          value={pontoReferencia}
                          onChange={(e) => setPontoReferencia(e.target.value)}
                          placeholder="Ponto de referência"
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600"
                        />
                      </div>

                      {/* Feedback dinâmico de taxa por bairro ou exceção por rua */}
                      <div
                        className={`p-2.5 rounded-xl border text-[11px] flex items-start gap-2 ${
                          calculoFrete.excecaoAplicada
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                            : 'bg-slate-100 border-slate-200 text-slate-700'
                        }`}
                      >
                        <Navigation className="w-3.5 h-3.5 mt-0.5 shrink-0 text-emerald-600" />
                        <div>
                          <div className="font-bold">
                            {calculoFrete.excecaoAplicada
                              ? `Tarifa especial para esta rua: ${
                                  calculoFrete.taxa === 0
                                    ? 'ENTREGA GRÁTIS'
                                    : formatCurrency(calculoFrete.taxa)
                                }`
                              : `Taxa de entrega (${bairroSelecionado.nome_bairro}): ${formatCurrency(
                                  calculoFrete.taxa
                                )}`}
                          </div>
                          <div>
                            Tempo estimado: {bairroSelecionado.tempo_estimado}
                            {calculoFrete.excecaoAplicada?.observacao
                              ? ` · ${calculoFrete.excecaoAplicada.observacao}`
                              : ''}
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Pagamento */}
            <div className="space-y-3 pt-2 border-t border-slate-200">
              <div className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                3. Pagamento na {tipoEntrega === 'ENTREGA' ? 'Entrega' : 'Retirada'}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'PIX', label: 'Pix' },
                    { id: 'DINHEIRO', label: 'Dinheiro' },
                    { id: 'DEBITO', label: 'Cartão Débito' },
                    { id: 'CREDITO', label: 'Cartão Crédito' },
                  ] as { id: FormaPagamento; label: string }[]
                ).map((fp) => (
                  <button
                    key={fp.id}
                    type="button"
                    onClick={() => setFormaPagamento(fp.id)}
                    className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                      formaPagamento === fp.id
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {fp.label}
                  </button>
                ))}
              </div>

              {formaPagamento === 'DINHEIRO' && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Precisa de troco para quanto? (Opcional)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={trocoPara}
                    onChange={(e) => setTrocoPara(e.target.value)}
                    placeholder={`Ex: 100,00 (total ${formatCurrency(totalPedido)})`}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 font-mono focus:outline-hidden focus:border-emerald-600"
                  />
                </div>
              )}

              {formaPagamento === 'PIX' && config.chave_pix && (
                <div className="p-2.5 rounded-lg bg-slate-100 border border-slate-200 text-[11px] text-slate-700">
                  Chave Pix do Mercadinho: <strong className="font-mono">{config.chave_pix}</strong>
                </div>
              )}

              <textarea
                rows={2}
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                placeholder="Observações do pedido (ex: troco, campainha, frutas mais maduras...)"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600"
              />
            </div>
          </>
        )}
      </div>

      {/* Rodapé do Carrinho / Finalização */}
      {cart.length > 0 && (
        <div className="p-4 bg-white border-t border-slate-200 space-y-3">
          {checkoutError && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-300 text-rose-800 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{checkoutError}</span>
            </div>
          )}

          <div className="space-y-1 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal produtos</span>
              <span className="font-mono tabular-nums">{formatCurrency(subtotalProdutos)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Taxa de entrega</span>
              <span className="font-mono tabular-nums">
                {tipoEntrega === 'RETIRADA'
                  ? 'Grátis'
                  : bairroSelecionado
                  ? calculoFrete.taxa === 0
                    ? 'Grátis'
                    : formatCurrency(calculoFrete.taxa)
                  : 'Selecione o bairro'}
              </span>
            </div>
            <div className="flex justify-between text-sm font-bold text-slate-900 pt-1.5 border-t border-slate-200">
              <span>Total do Pedido</span>
              <span className="font-mono tabular-nums text-emerald-700">
                {formatCurrency(totalPedido)}
              </span>
            </div>
          </div>

          {config.pedido_minimo > 0 && subtotalProdutos < config.pedido_minimo && (
            <div className="text-[11px] text-amber-700 font-medium text-center">
              Faltam {formatCurrency(config.pedido_minimo - subtotalProdutos)} para atingir o pedido mínimo.
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !config.loja_aberta}
            className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-colors shadow-sm disabled:opacity-50"
          >
            {!config.loja_aberta
              ? 'Loja Fechada no Momento'
              : submitting
              ? 'Enviando Pedido...'
              : 'Enviar Pedido Agora'}
          </button>
        </div>
      )}
    </form>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Cabeçalho da Loja Online */}
      <header className="bg-slate-950 text-white border-b border-slate-800 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {onExitStorefront && (
              <button
                type="button"
                onClick={onExitStorefront}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Painel</span>
              </button>
            )}

            <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center shrink-0">
              <Store className="w-5 h-5 text-white" />
            </div>

            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight">{lojaNome}</h1>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                    config.loja_aberta
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                  }`}
                >
                  {config.loja_aberta ? 'Aberto' : 'Fechado'}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-3">
                {lojaEndereco && (
                  <span className="flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    {lojaEndereco}
                  </span>
                )}
                {lojaTelefone && (
                  <span className="flex items-center gap-1">
                    <Phone className="w-3 h-3" />
                    {lojaTelefone}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setTrackModalOpen(true);
                if (trackNumero && trackCodigo) {
                  handleConsultarPedido();
                }
              }}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-100 flex items-center gap-1.5"
            >
              <ClipboardCheck className="w-4 h-4 text-emerald-400" />
              <span>Acompanhar Pedido</span>
            </button>
          </div>
        </div>
      </header>

      {/* Banner de Boas-Vindas & Bairros Atendidos */}
      <div className="bg-emerald-700 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-200 shrink-0" />
            <span>{config.mensagem_boas_vindas}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-emerald-100 shrink-0">
            {config.pedido_minimo > 0 && (
              <span>Pedido mínimo: {formatCurrency(config.pedido_minimo)}</span>
            )}
            <span>
              Bairros atendidos:{' '}
              <strong>
                {bairros.length > 0
                  ? bairros.map((b) => b.nome_bairro).join(', ')
                  : 'Somente Retirada'}
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* Aviso se aberta externamente sem conexão ao Supabase */}
      {!loading && !supabaseReady && !onExitStorefront && (
        <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 mt-4">
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>
              <strong>Loja sem vínculo ao banco na nuvem:</strong> em aba anônima ou outro aparelho, copie o link usando o botão <strong>"Copiar Link da Loja"</strong> dentro de <em>Pedidos &amp; Delivery</em> (ou configure <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code> no ambiente).
            </span>
          </div>
        </div>
      )}

      {/* Erro de carregamento */}
      {loadError && (
        <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 mt-4">
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{loadError}</span>
          </div>
        </div>
      )}

      {/* Conteúdo Principal: Vitrine + Carrinho */}
      <div className="max-w-7xl mx-auto w-full flex-1 flex flex-col lg:flex-row gap-6 p-4 sm:p-6 pb-24 lg:pb-6">
        {/* Esquerda: Busca, Categorias e Produtos */}
        <div className="flex-1 min-w-0 space-y-5">
          {/* Busca & Categorias */}
          <div className="space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="O que você procura hoje? (ex: arroz, leite, café, refrigerante...)"
                className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:outline-hidden focus:border-emerald-600 shadow-xs"
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {categorias.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategoria(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                    selectedCategoria === cat
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Grid de Produtos */}
          {loading ? (
            <div className="py-16 text-center text-slate-500 text-sm">
              Carregando produtos disponíveis...
            </div>
          ) : filteredProdutos.length === 0 ? (
            <div className="py-16 text-center bg-white rounded-2xl border border-slate-200 text-slate-500 text-xs">
              Nenhum produto disponível encontrado com este filtro.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {filteredProdutos.map((prod) => {
                const qtyInCart = getCartQuantity(prod.id);
                return (
                  <div
                    key={prod.id}
                    className="p-4 rounded-2xl bg-white border border-slate-200 hover:border-emerald-400 transition-colors flex flex-col justify-between gap-3 shadow-xs"
                  >
                    <div>
                      <div className="text-[11px] font-semibold text-emerald-700 uppercase tracking-wider">
                        {prod.categoria}
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 mt-0.5 leading-snug">
                        {prod.nome}
                      </h3>
                      <div className="text-[11px] text-slate-500 mt-1">
                        Disponível: {prod.estoque_disponivel} {prod.unidade}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                      <div>
                        <div className="text-base font-extrabold text-slate-900 font-mono tabular-nums">
                          {formatCurrency(prod.preco_venda)}
                        </div>
                        <div className="text-[10px] text-slate-500">por {prod.unidade}</div>
                      </div>

                      {qtyInCart > 0 ? (
                        <div className="flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 rounded-xl p-1">
                          <button
                            type="button"
                            onClick={() => decrementCart(prod)}
                            className="w-7 h-7 rounded-lg bg-white text-emerald-700 font-bold flex items-center justify-center shadow-xs"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-8 text-center text-xs font-bold font-mono text-emerald-900">
                            {qtyInCart}
                          </span>
                          <button
                            type="button"
                            onClick={() => addToCart(prod)}
                            disabled={qtyInCart >= prod.estoque_disponivel}
                            className="w-7 h-7 rounded-lg bg-emerald-600 text-white font-bold flex items-center justify-center disabled:opacity-40"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => addToCart(prod)}
                          className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Adicionar</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Direita (Desktop): Painel Fixo do Carrinho & Checkout */}
        <aside className="hidden lg:flex lg:w-[400px] shrink-0 bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden flex-col max-h-[calc(100vh-9rem)] sticky top-20">
          {renderCheckoutPanel()}
        </aside>
      </div>

      {/* Barra Flutuante Mobile */}
      {cart.length > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-30 p-3 bg-white border-t border-slate-200 shadow-2xl lg:hidden">
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-between shadow-md"
          >
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-4 h-4" />
              <span>Ver Carrinho ({totalItensCount} itens)</span>
            </div>
            <span className="font-mono text-sm">{formatCurrency(totalPedido)}</span>
          </button>
        </div>
      )}

      {/* Gaveta Mobile do Carrinho */}
      {mobileCartOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex justify-end lg:hidden">
          <div className="w-full max-w-md bg-white h-full flex flex-col">
            {renderCheckoutPanel()}
          </div>
        </div>
      )}

      {/* Modal de Pedido Confirmado */}
      {pedidoConfirmado && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden border border-emerald-200">
            <div className="p-6 text-center space-y-3 bg-emerald-50 border-b border-emerald-100">
              <div className="w-12 h-12 rounded-full bg-emerald-600 text-white flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h3 className="text-lg font-extrabold text-slate-900">
                Pedido Enviado com Sucesso!
              </h3>
              <p className="text-xs text-slate-600">
                O Mercadinho Paranaguá já recebeu seu pedido e iniciará a separação.
              </p>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-center">
                <div>
                  <div className="text-[11px] text-slate-500">Nº do Pedido</div>
                  <div className="text-lg font-extrabold font-mono text-slate-900">
                    #{pedidoConfirmado.numero_pedido}
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-200">
                  <div className="text-[11px] text-slate-500">Código de Acompanhamento</div>
                  <div className="mt-1 flex items-center justify-center gap-2">
                    <span className="text-xs sm:text-sm font-extrabold font-mono text-emerald-700 break-all">
                      {pedidoConfirmado.codigo_acompanhamento}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (pedidoConfirmado.codigo_acompanhamento) {
                          navigator.clipboard.writeText(pedidoConfirmado.codigo_acompanhamento);
                          setCopiedCode(true);
                          setTimeout(() => setCopiedCode(false), 2500);
                        }
                      }}
                      title="Copiar código"
                      className="p-1.5 rounded-md bg-white border border-slate-300 text-slate-600 hover:text-emerald-700 shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {copiedCode && (
                    <div className="text-[10px] text-emerald-700 font-semibold mt-1">
                      Código copiado!
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1.5 text-slate-700">
                <div className="flex justify-between">
                  <span>Produtos:</span>
                  <span className="font-mono">
                    {formatCurrency(pedidoConfirmado.subtotal_produtos)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Entrega ({pedidoConfirmado.regra_taxa_aplicada}):</span>
                  <span className="font-mono">
                    {formatCurrency(pedidoConfirmado.taxa_entrega)}
                  </span>
                </div>
                <div className="flex justify-between text-sm font-bold text-slate-900 pt-1.5 border-t border-slate-200">
                  <span>Total:</span>
                  <span className="font-mono text-emerald-700">
                    {formatCurrency(pedidoConfirmado.total_pedido)}
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setPedidoConfirmado(null);
                    setTrackModalOpen(true);
                    handleConsultarPedido();
                  }}
                  className="flex-1 py-2.5 px-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold"
                >
                  Acompanhar Status
                </button>
                <button
                  type="button"
                  onClick={() => setPedidoConfirmado(null)}
                  className="flex-1 py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold"
                >
                  Continuar Comprando
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Acompanhar Pedido */}
      {trackModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden border border-slate-200">
            <div className="px-5 py-4 bg-slate-950 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-400" />
                <span>Acompanhar Pedido</span>
              </h3>
              <button
                type="button"
                onClick={() => setTrackModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <form onSubmit={handleConsultarPedido} className="grid grid-cols-12 gap-2">
                <input
                  type="number"
                  required
                  value={trackNumero}
                  onChange={(e) => setTrackNumero(e.target.value)}
                  placeholder="Nº (1001)"
                  className="col-span-4 px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono"
                />
                <input
                  type="text"
                  required
                  value={trackCodigo}
                  onChange={(e) => setTrackCodigo(e.target.value)}
                  placeholder="Código de acompanhamento"
                  className="col-span-6 px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono uppercase"
                />
                <button
                  type="submit"
                  disabled={trackLoading}
                  className="col-span-2 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center justify-center"
                >
                  <RefreshCw className={`w-4 h-4 ${trackLoading ? 'animate-spin' : ''}`} />
                </button>
              </form>

              {trackError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  {trackError}
                </div>
              )}

              {trackedPedido && trackedPedido.status && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">
                      Pedido #{trackedPedido.numero_pedido}
                    </span>
                    <span className="font-mono text-slate-500">
                      {formatDateTime(trackedPedido.created_at)}
                    </span>
                  </div>

                  <div
                    className={`p-3 rounded-lg border ${
                      trackedPedido.status === 'CANCELADO'
                        ? 'bg-rose-50 border-rose-200 text-rose-800'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    }`}
                  >
                    <div className="font-bold text-sm">
                      {STATUS_LABEL[trackedPedido.status].label}
                    </div>
                    <div className="text-[11px] mt-0.5">
                      {trackedPedido.status === 'CANCELADO' && trackedPedido.motivo_cancelamento
                        ? `Motivo: ${trackedPedido.motivo_cancelamento}`
                        : STATUS_LABEL[trackedPedido.status].desc}
                    </div>
                  </div>

                  <div className="space-y-1 pt-2 border-t border-slate-200">
                    {(trackedPedido.itens || []).map((it, idx) => (
                      <div key={idx} className="flex justify-between text-slate-700">
                        <span>
                          {it.quantidade}x {it.nome_produto}
                        </span>
                        <span className="font-mono">{formatCurrency(it.subtotal)}</span>
                      </div>
                    ))}
                    <div className="flex justify-between font-bold text-slate-900 pt-1.5 border-t border-slate-200">
                      <span>Total</span>
                      <span className="font-mono">
                        {formatCurrency(trackedPedido.total_pedido)}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
