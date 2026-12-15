import {
  BairroDelivery,
  ConfiguracaoDelivery,
  ConfiguracaoLoja,
  ExcecaoRuaDelivery,
  FormaPagamento,
  ItemPedidoDelivery,
  LoteProduto,
  PedidoDelivery,
  ProdutoLojaPublica,
  StatusPedidoDelivery,
  TipoEntregaDelivery,
  Venda,
} from '../../types';
import { getSupabase, isSupabaseConfigured } from '../supabase/client';
import { CONFIG_PADRAO, getProdutos } from './index';
import { registrarMovimentacaoCaixaLocal } from './phase2';

const STORAGE_DELIVERY_CFG = 'mercadinho_paranagua_delivery_cfg';
const STORAGE_DELIVERY_BAIRROS = 'mercadinho_paranagua_delivery_bairros';
const STORAGE_DELIVERY_PEDIDOS = 'mercadinho_paranagua_delivery_pedidos';
const STORAGE_PRODUTOS = 'mercadinho_paranagua_produtos';
const STORAGE_VENDAS = 'mercadinho_paranagua_vendas';
const STORAGE_LOTES = 'mercadinho_paranagua_lotes';

export const CONFIG_DELIVERY_PADRAO: ConfiguracaoDelivery = {
  loja_aberta: true,
  aceita_retirada: true,
  pedido_minimo: 0,
  tempo_retirada: '15 a 25 min',
  whatsapp_loja: '(41) 99999-0000',
  mensagem_boas_vindas:
    'Faça seu pedido online e receba fresquinho em casa ou retire no mercadinho!',
  chave_pix: '',
};

const BAIRROS_INICIAIS_LOCAIS: BairroDelivery[] = [
  {
    id: 'bairro-centro',
    nome_bairro: 'Centro',
    taxa_entrega: 5,
    tempo_estimado: '25 a 40 min',
    ativo: true,
    excecoes_rua: [
      {
        id: 'exc-1',
        bairro_id: 'bairro-centro',
        nome_rua: 'Rua Julia da Costa',
        taxa_entrega: 0,
        ativo: true,
        observacao: 'Entrega grátis (próximo ao mercadinho)',
      },
    ],
  },
  {
    id: 'bairro-costeira',
    nome_bairro: 'Costeira',
    taxa_entrega: 7,
    tempo_estimado: '30 a 45 min',
    ativo: true,
    excecoes_rua: [],
  },
  {
    id: 'bairro-raia',
    nome_bairro: 'Raia',
    taxa_entrega: 8,
    tempo_estimado: '35 a 50 min',
    ativo: true,
    excecoes_rua: [],
  },
];

export function normalizarTextoDelivery(texto: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function calcularTaxaEntregaPorBairroERua(
  bairro: BairroDelivery | undefined | null,
  nomeRua: string
): { taxa: number; regra: string; excecaoAplicada: ExcecaoRuaDelivery | null } {
  if (!bairro) {
    return { taxa: 0, regra: 'Bairro não selecionado', excecaoAplicada: null };
  }

  const ruaNorm = normalizarTextoDelivery(nomeRua);
  if (ruaNorm.length >= 3 && bairro.excecoes_rua && bairro.excecoes_rua.length > 0) {
    const excecoesAtivas = bairro.excecoes_rua
      .filter((e) => e.ativo)
      .sort((a, b) => b.nome_rua.length - a.nome_rua.length);

    for (const exc of excecoesAtivas) {
      const excNorm = normalizarTextoDelivery(exc.nome_rua);
      if (
        excNorm.length >= 3 &&
        (ruaNorm === excNorm || ruaNorm.includes(excNorm) || excNorm.includes(ruaNorm))
      ) {
        return {
          taxa: Number(exc.taxa_entrega),
          regra: `Exceção de rua: ${exc.nome_rua}`,
          excecaoAplicada: exc,
        };
      }
    }
  }

  return {
    taxa: Number(bairro.taxa_entrega),
    regra: `Taxa padrão do bairro ${bairro.nome_bairro}`,
    excecaoAplicada: null,
  };
}

async function getAuthenticatedSupabase() {
  if (!isSupabaseConfigured()) return { client: null, isRemote: false, error: undefined };
  const client = getSupabase();
  if (!client) return { client: null, isRemote: false, error: undefined };

  const { data } = await client.auth.getSession();
  if (!data.session) {
    return {
      client: null,
      isRemote: true,
      error: 'Sessão não autenticada. Faça login para gerenciar o delivery.',
    };
  }
  return { client, isRemote: true, error: undefined };
}

function getLocalItem<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  const raw = localStorage.getItem(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function saveLocalItem<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(key, JSON.stringify(value));
}

function newId(prefix: string): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
}

function gerarCodigoAcompanhamento64Bits(): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
    return `MP-${hex}`;
  }
  return `MP-${Date.now().toString(16).toUpperCase()}${Math.random()
    .toString(16)
    .slice(2, 10)
    .toUpperCase()}`;
}

// =============================================================================
// 1. LOJA ONLINE PÚBLICA (SEM LOGIN OBRIGATÓRIO)
// =============================================================================
export interface CatalogoLojaPublico {
  loja: Pick<ConfiguracaoLoja, 'nome_fantasia' | 'telefone' | 'endereco' | 'cidade_uf'>;
  config: ConfiguracaoDelivery;
  bairros: BairroDelivery[];
  produtos: ProdutoLojaPublica[];
  error?: string;
}

export async function getCatalogoLojaPublico(): Promise<CatalogoLojaPublico> {
  if (isSupabaseConfigured()) {
    const client = getSupabase();
    if (!client) {
      return {
        loja: CONFIG_PADRAO,
        config: CONFIG_DELIVERY_PADRAO,
        bairros: [],
        produtos: [],
        error: 'Cliente Supabase indisponível.',
      };
    }

    const { data, error } = await client.rpc('obter_catalogo_loja_publico');
    if (error) {
      return {
        loja: CONFIG_PADRAO,
        config: CONFIG_DELIVERY_PADRAO,
        bairros: [],
        produtos: [],
        error:
          error.code === '42883'
            ? 'Loja Online ainda não ativada no Supabase. Execute o script da Etapa 3 (Delivery) em Configurações.'
            : error.message,
      };
    }

    const bairros: BairroDelivery[] = (data?.bairros || []).map((b: any) => ({
      ...b,
      taxa_entrega: Number(b.taxa_entrega || 0),
      excecoes_rua: (b.excecoes_rua || []).map((er: any) => ({
        ...er,
        taxa_entrega: Number(er.taxa_entrega || 0),
      })),
    }));

    const produtos: ProdutoLojaPublica[] = (data?.produtos || []).map((p: any) => ({
      ...p,
      preco_venda: Number(p.preco_venda || 0),
      estoque_disponivel: Number(p.estoque_disponivel || 0),
    }));

    return {
      loja: data?.loja || CONFIG_PADRAO,
      config: {
        ...CONFIG_DELIVERY_PADRAO,
        ...(data?.config || {}),
        pedido_minimo: Number(data?.config?.pedido_minimo || 0),
      },
      bairros,
      produtos,
    };
  }

  // Modo local
  const lojaLocal = getLocalItem<ConfiguracaoLoja>('mercadinho_paranagua_config', CONFIG_PADRAO);
  const cfgLocal = getLocalItem<ConfiguracaoDelivery>(STORAGE_DELIVERY_CFG, CONFIG_DELIVERY_PADRAO);
  const bairrosLocal = getLocalItem<BairroDelivery[]>(
    STORAGE_DELIVERY_BAIRROS,
    BAIRROS_INICIAIS_LOCAIS
  );
  if (typeof window !== 'undefined' && !localStorage.getItem(STORAGE_DELIVERY_BAIRROS)) {
    saveLocalItem(STORAGE_DELIVERY_BAIRROS, BAIRROS_INICIAIS_LOCAIS);
  }
  const { produtos } = await getProdutos();

  return {
    loja: {
      nome_fantasia: lojaLocal.nome_fantasia,
      telefone: lojaLocal.telefone,
      endereco: lojaLocal.endereco,
      cidade_uf: lojaLocal.cidade_uf,
    },
    config: cfgLocal,
    bairros: bairrosLocal.filter((b) => b.ativo),
    produtos: produtos
      .filter((p) => p.ativo && p.estoque_atual > 0)
      .map((p) => ({
        id: p.id,
        nome: p.nome,
        categoria: p.categoria,
        preco_venda: Number(p.preco_venda),
        unidade: p.unidade,
        estoque_disponivel: Number(p.estoque_atual),
      })),
  };
}

export interface CriarPedidoPublicoPayload {
  tipo_entrega: TipoEntregaDelivery;
  cliente_nome: string;
  cliente_telefone: string;
  bairro_id?: string | null;
  endereco_rua?: string;
  endereco_numero?: string;
  endereco_complemento?: string;
  ponto_referencia?: string;
  forma_pagamento: FormaPagamento;
  troco_para?: number | null;
  observacoes?: string;
  itens: { produto_id: string; quantidade: number }[];
}

export interface RespostaPedidoPublico {
  success: boolean;
  numero_pedido?: number;
  codigo_acompanhamento?: string;
  taxa_entrega?: number;
  regra_taxa_aplicada?: string;
  subtotal_produtos?: number;
  total_pedido?: number;
  status?: StatusPedidoDelivery;
  error?: string;
}

export async function criarPedidoDeliveryPublico(
  payload: CriarPedidoPublicoPayload
): Promise<RespostaPedidoPublico> {
  if (isSupabaseConfigured()) {
    const client = getSupabase();
    if (!client) return { success: false, error: 'Supabase não disponível.' };

    const { data, error } = await client.rpc('criar_pedido_delivery_publico', {
      p_pedido: {
        tipo_entrega: payload.tipo_entrega,
        cliente_nome: payload.cliente_nome,
        cliente_telefone: payload.cliente_telefone,
        bairro_id: payload.bairro_id || '',
        endereco_rua: payload.endereco_rua || '',
        endereco_numero: payload.endereco_numero || '',
        endereco_complemento: payload.endereco_complemento || '',
        ponto_referencia: payload.ponto_referencia || '',
        forma_pagamento: payload.forma_pagamento,
        troco_para: payload.troco_para ? String(payload.troco_para) : '',
        observacoes: payload.observacoes || '',
      },
      p_itens: payload.itens,
    });

    if (error) {
      return { success: false, error: error.message };
    }

    return {
      success: true,
      numero_pedido: Number(data.numero_pedido),
      codigo_acompanhamento: data.codigo_acompanhamento,
      taxa_entrega: Number(data.taxa_entrega || 0),
      regra_taxa_aplicada: data.regra_taxa_aplicada,
      subtotal_produtos: Number(data.subtotal_produtos || 0),
      total_pedido: Number(data.total_pedido || 0),
      status: data.status,
    };
  }

  // Modo Local
  const cfg = getLocalItem<ConfiguracaoDelivery>(STORAGE_DELIVERY_CFG, CONFIG_DELIVERY_PADRAO);
  if (!cfg.loja_aberta) {
    return { success: false, error: 'A loja online está fechada no momento.' };
  }
  if (payload.tipo_entrega === 'RETIRADA' && !cfg.aceita_retirada) {
    return { success: false, error: 'Retirada na loja está temporariamente desativada.' };
  }

  const bairros = getLocalItem<BairroDelivery[]>(STORAGE_DELIVERY_BAIRROS, BAIRROS_INICIAIS_LOCAIS);
  let taxaEntrega = 0;
  let regraTaxa = 'Retirada na loja';
  let bairroNome: string | undefined;

  if (payload.tipo_entrega === 'ENTREGA') {
    const bairro = bairros.find((b) => b.id === payload.bairro_id && b.ativo);
    if (!bairro) {
      return { success: false, error: 'Infelizmente ainda não realizamos entregas para este bairro.' };
    }
    if (!payload.endereco_rua?.trim() || !payload.endereco_numero?.trim()) {
      return { success: false, error: 'Informe a rua e o número para entrega.' };
    }
    const calc = calcularTaxaEntregaPorBairroERua(bairro, payload.endereco_rua);
    taxaEntrega = calc.taxa;
    regraTaxa = calc.regra;
    bairroNome = bairro.nome_bairro;
  }

  const { produtos } = await getProdutos();
  const itensPedido: ItemPedidoDelivery[] = [];
  let subtotalProdutos = 0;

  for (const reqItem of payload.itens) {
    const prod = produtos.find((p) => p.id === reqItem.produto_id && p.ativo);
    if (!prod) {
      return { success: false, error: 'Produto indisponível no momento.' };
    }
    if (prod.estoque_atual < reqItem.quantidade) {
      return {
        success: false,
        error: `Estoque insuficiente para "${prod.nome}" (disponível: ${prod.estoque_atual}).`,
      };
    }
    const sub = Number((prod.preco_venda * reqItem.quantidade).toFixed(2));
    subtotalProdutos += sub;
    itensPedido.push({
      produto_id: prod.id,
      nome_produto: prod.nome,
      unidade: prod.unidade,
      quantidade: reqItem.quantidade,
      preco_unitario: prod.preco_venda,
      subtotal: sub,
    });
  }

  if (cfg.pedido_minimo > 0 && subtotalProdutos < cfg.pedido_minimo) {
    return {
      success: false,
      error: `O pedido mínimo em produtos é R$ ${cfg.pedido_minimo.toFixed(2).replace('.', ',')}.`,
    };
  }

  const pedidos = getLocalItem<PedidoDelivery[]>(STORAGE_DELIVERY_PEDIDOS, []);
  const maxNum = pedidos.reduce((m, p) => Math.max(m, p.numero_pedido), 1000);
  const numeroPedido = maxNum + 1;
  const codigo = gerarCodigoAcompanhamento64Bits();
  const totalPedido = Number((subtotalProdutos + taxaEntrega).toFixed(2));

  const novoPedido: PedidoDelivery = {
    id: newId('ped'),
    numero_pedido: numeroPedido,
    codigo_acompanhamento: codigo,
    tipo_entrega: payload.tipo_entrega,
    status: 'NOVO',
    cliente_nome: payload.cliente_nome.trim(),
    cliente_telefone: payload.cliente_telefone.trim(),
    bairro_id: payload.bairro_id || null,
    bairro_nome: bairroNome,
    endereco_rua: payload.endereco_rua?.trim(),
    endereco_numero: payload.endereco_numero?.trim(),
    endereco_complemento: payload.endereco_complemento?.trim(),
    ponto_referencia: payload.ponto_referencia?.trim(),
    taxa_entrega: taxaEntrega,
    regra_taxa_aplicada: regraTaxa,
    subtotal_produtos: Number(subtotalProdutos.toFixed(2)),
    total_pedido: totalPedido,
    forma_pagamento: payload.forma_pagamento,
    troco_para: payload.troco_para || null,
    observacoes: payload.observacoes?.trim(),
    itens: itensPedido,
    created_at: new Date().toISOString(),
  };

  pedidos.unshift(novoPedido);
  saveLocalItem(STORAGE_DELIVERY_PEDIDOS, pedidos);

  return {
    success: true,
    numero_pedido: numeroPedido,
    codigo_acompanhamento: codigo,
    taxa_entrega: taxaEntrega,
    regra_taxa_aplicada: regraTaxa,
    subtotal_produtos: Number(subtotalProdutos.toFixed(2)),
    total_pedido: totalPedido,
    status: 'NOVO',
  };
}

export async function consultarPedidoDeliveryPublico(
  numeroPedido: number,
  codigoAcompanhamento: string
): Promise<{ found: boolean; pedido?: Partial<PedidoDelivery>; error?: string }> {
  if (isSupabaseConfigured()) {
    const client = getSupabase();
    if (!client) return { found: false, error: 'Supabase indisponível.' };

    const { data, error } = await client.rpc('consultar_pedido_delivery_publico', {
      p_numero_pedido: numeroPedido,
      p_codigo_acompanhamento: codigoAcompanhamento,
    });

    if (error) return { found: false, error: error.message };
    if (!data?.found) return { found: false };

    return {
      found: true,
      pedido: {
        numero_pedido: Number(data.numero_pedido),
        codigo_acompanhamento: data.codigo_acompanhamento,
        status: data.status,
        tipo_entrega: data.tipo_entrega,
        bairro_nome: data.bairro_nome,
        taxa_entrega: Number(data.taxa_entrega || 0),
        subtotal_produtos: Number(data.subtotal_produtos || 0),
        total_pedido: Number(data.total_pedido || 0),
        forma_pagamento: data.forma_pagamento,
        motivo_cancelamento: data.motivo_cancelamento,
        created_at: data.created_at,
        updated_at: data.updated_at,
        itens: data.itens || [],
      },
    };
  }

  const pedidos = getLocalItem<PedidoDelivery[]>(STORAGE_DELIVERY_PEDIDOS, []);
  const found = pedidos.find(
    (p) =>
      p.numero_pedido === numeroPedido &&
      p.codigo_acompanhamento.toUpperCase() === codigoAcompanhamento.trim().toUpperCase()
  );

  if (!found) return { found: false };
  return { found: true, pedido: found };
}

// =============================================================================
// 2. PAINEL DO PROPRIETÁRIO (AUTENTICADO) — CONFIGURAÇÕES, BAIRROS E PEDIDOS
// =============================================================================
export async function getConfiguracaoDelivery(): Promise<{
  config: ConfiguracaoDelivery;
  error?: string;
}> {
  const { client, isRemote, error: authErr } = await getAuthenticatedSupabase();

  if (isRemote) {
    if (!client) return { config: CONFIG_DELIVERY_PADRAO, error: authErr };
    const { data, error } = await client
      .from('configuracoes_delivery')
      .select('*')
      .limit(1)
      .maybeSingle();

    if (error) return { config: CONFIG_DELIVERY_PADRAO, error: error.message };
    if (!data) return { config: CONFIG_DELIVERY_PADRAO };

    return {
      config: {
        id: data.id,
        loja_aberta: Boolean(data.loja_aberta),
        aceita_retirada: Boolean(data.aceita_retirada),
        pedido_minimo: Number(data.pedido_minimo || 0),
        tempo_retirada: data.tempo_retirada || '15 a 25 min',
        whatsapp_loja: data.whatsapp_loja || '',
        mensagem_boas_vindas: data.mensagem_boas_vindas || CONFIG_DELIVERY_PADRAO.mensagem_boas_vindas,
        chave_pix: data.chave_pix || '',
      },
    };
  }

  return { config: getLocalItem<ConfiguracaoDelivery>(STORAGE_DELIVERY_CFG, CONFIG_DELIVERY_PADRAO) };
}

export async function salvarConfiguracaoDelivery(
  cfg: ConfiguracaoDelivery
): Promise<{ success: boolean; config?: ConfiguracaoDelivery; error?: string }> {
  const { client, isRemote, error: authErr } = await getAuthenticatedSupabase();

  if (isRemote) {
    if (!client) return { success: false, error: authErr };

    const { data: existing } = await client
      .from('configuracoes_delivery')
      .select('id')
      .limit(1)
      .maybeSingle();

    const payload = {
      loja_aberta: cfg.loja_aberta,
      aceita_retirada: cfg.aceita_retirada,
      pedido_minimo: Number(cfg.pedido_minimo || 0),
      tempo_retirada: cfg.tempo_retirada,
      whatsapp_loja: cfg.whatsapp_loja,
      mensagem_boas_vindas: cfg.mensagem_boas_vindas,
      chave_pix: cfg.chave_pix || '',
      updated_at: new Date().toISOString(),
    };

    const res = existing?.id
      ? await client
          .from('configuracoes_delivery')
          .update(payload)
          .eq('id', existing.id)
          .select('*')
          .single()
      : await client.from('configuracoes_delivery').insert(payload).select('*').single();

    if (res.error) return { success: false, error: res.error.message };
    return {
      success: true,
      config: {
        ...res.data,
        pedido_minimo: Number(res.data.pedido_minimo || 0),
      },
    };
  }

  saveLocalItem(STORAGE_DELIVERY_CFG, cfg);
  return { success: true, config: cfg };
}

export async function getBairrosDelivery(): Promise<{
  bairros: BairroDelivery[];
  error?: string;
}> {
  const { client, isRemote, error: authErr } = await getAuthenticatedSupabase();

  if (isRemote) {
    if (!client) return { bairros: [], error: authErr };
    const { data, error } = await client
      .from('bairros_delivery')
      .select(
        `
        *,
        excecoes_rua:excecoes_rua_delivery (*)
      `
      )
      .order('nome_bairro', { ascending: true });

    if (error) return { bairros: [], error: error.message };

    const bairros: BairroDelivery[] = (data || []).map((b: any) => ({
      ...b,
      taxa_entrega: Number(b.taxa_entrega || 0),
      excecoes_rua: (b.excecoes_rua || [])
        .map((e: any) => ({
          ...e,
          taxa_entrega: Number(e.taxa_entrega || 0),
        }))
        .sort((a: ExcecaoRuaDelivery, b2: ExcecaoRuaDelivery) =>
          a.nome_rua.localeCompare(b2.nome_rua)
        ),
    }));

    return { bairros };
  }

  if (typeof window !== 'undefined' && !localStorage.getItem(STORAGE_DELIVERY_BAIRROS)) {
    saveLocalItem(STORAGE_DELIVERY_BAIRROS, BAIRROS_INICIAIS_LOCAIS);
  }
  return {
    bairros: getLocalItem<BairroDelivery[]>(STORAGE_DELIVERY_BAIRROS, BAIRROS_INICIAIS_LOCAIS),
  };
}

export async function salvarBairroDelivery(
  bairro: Omit<BairroDelivery, 'id'> & { id?: string }
): Promise<{ success: boolean; error?: string }> {
  const { client, isRemote, error: authErr } = await getAuthenticatedSupabase();

  if (isRemote) {
    if (!client) return { success: false, error: authErr };
    const payload = {
      nome_bairro: bairro.nome_bairro.trim(),
      taxa_entrega: Number(bairro.taxa_entrega || 0),
      tempo_estimado: bairro.tempo_estimado.trim() || '30 a 45 min',
      ativo: bairro.ativo,
      updated_at: new Date().toISOString(),
    };

    const res = bairro.id
      ? await client.from('bairros_delivery').update(payload).eq('id', bairro.id)
      : await client.from('bairros_delivery').insert(payload);

    if (res.error) {
      if (res.error.code === '23505') {
        return { success: false, error: 'Já existe um bairro cadastrado com este nome.' };
      }
      return { success: false, error: res.error.message };
    }
    return { success: true };
  }

  const locais = getLocalItem<BairroDelivery[]>(STORAGE_DELIVERY_BAIRROS, BAIRROS_INICIAIS_LOCAIS);
  const id = bairro.id || newId('bairro');
  const idx = locais.findIndex((b) => b.id === id);
  if (idx >= 0) {
    locais[idx] = {
      ...locais[idx],
      nome_bairro: bairro.nome_bairro.trim(),
      taxa_entrega: Number(bairro.taxa_entrega || 0),
      tempo_estimado: bairro.tempo_estimado.trim() || '30 a 45 min',
      ativo: bairro.ativo,
    };
  } else {
    locais.push({
      id,
      nome_bairro: bairro.nome_bairro.trim(),
      taxa_entrega: Number(bairro.taxa_entrega || 0),
      tempo_estimado: bairro.tempo_estimado.trim() || '30 a 45 min',
      ativo: bairro.ativo,
      excecoes_rua: [],
    });
  }
  saveLocalItem(STORAGE_DELIVERY_BAIRROS, locais);
  return { success: true };
}

export async function excluirBairroDelivery(
  bairroId: string
): Promise<{ success: boolean; error?: string }> {
  const { client, isRemote, error: authErr } = await getAuthenticatedSupabase();

  if (isRemote) {
    if (!client) return { success: false, error: authErr };
    const { error } = await client.from('bairros_delivery').delete().eq('id', bairroId);
    if (error) return { success: false, error: error.message };
    return { success: true };
  }

  const locais = getLocalItem<BairroDelivery[]>(STORAGE_DELIVERY_BAIRROS, BAIRROS_INICIAIS_LOCAIS);
  saveLocalItem(
    STORAGE_DELIVERY_BAIRROS,
    locais.filter((b) => b.id !== bairroId)
  );
  return { success: true };
}

export async function salvarExcecaoRuaDelivery(
  excecao: Omit<ExcecaoRuaDelivery, 'id'> & { id?: string }
): Promise<{ success: boolean; error?: string }> {
  const { client, isRemote, error: authErr } = await getAuthenticatedSupabase();

  if (isRemote) {
    if (!client) return { success: false, error: authErr };
    const payload = {
      bairro_id: excecao.bairro_id,
      nome_rua: excecao.nome_rua.trim(),
      taxa_entrega: Number(excecao.taxa_entrega || 0),
      ativo: excecao.ativo,
      observacao: excecao.observacao?.trim() || null,
      updated_at: new Date().toISOString(),
    };

    const res = excecao.id
      ? await client.from('excecoes_rua_delivery').update(payload).eq('id', excecao.id)
      : await client.from('excecoes_rua_delivery').insert(payload);

    if (res.error) return { success: false, error: res.error.message };
    return { success: true };
  }

  const locais = getLocalItem<BairroDelivery[]>(STORAGE_DELIVERY_BAIRROS, BAIRROS_INICIAIS_LOCAIS);
  const bIdx = locais.findIndex((b) => b.id === excecao.bairro_id);
  if (bIdx < 0) return { success: false, error: 'Bairro não encontrado.' };

  const lista = locais[bIdx].excecoes_rua || [];
  const id = excecao.id || newId('exc');
  const eIdx = lista.findIndex((e) => e.id === id);
  const novo: ExcecaoRuaDelivery = {
    id,
    bairro_id: excecao.bairro_id,
    nome_rua: excecao.nome_rua.trim(),
    taxa_entrega: Number(excecao.taxa_entrega || 0),
    ativo: excecao.ativo,
    observacao: excecao.observacao?.trim(),
  };

  if (eIdx >= 0) lista[eIdx] = novo;
  else lista.push(novo);
  locais[bIdx].excecoes_rua = lista;
  saveLocalItem(STORAGE_DELIVERY_BAIRROS, locais);
  return { success: true };
}

export async function excluirExcecaoRuaDelivery(
  bairroId: string,
  excecaoId: string
): Promise<{ success: boolean; error?: string }> {
  const { client, isRemote, error: authErr } = await getAuthenticatedSupabase();

  if (isRemote) {
    if (!client) return { success: false, error: authErr };
    const { error } = await client.from('excecoes_rua_delivery').delete().eq('id', excecaoId);
    if (error) return { success: false, error: error.message };
    return { success: true };
  }

  const locais = getLocalItem<BairroDelivery[]>(STORAGE_DELIVERY_BAIRROS, BAIRROS_INICIAIS_LOCAIS);
  const bIdx = locais.findIndex((b) => b.id === bairroId);
  if (bIdx >= 0) {
    locais[bIdx].excecoes_rua = (locais[bIdx].excecoes_rua || []).filter((e) => e.id !== excecaoId);
    saveLocalItem(STORAGE_DELIVERY_BAIRROS, locais);
  }
  return { success: true };
}

export async function getPedidosDelivery(): Promise<{
  pedidos: PedidoDelivery[];
  error?: string;
}> {
  const { client, isRemote, error: authErr } = await getAuthenticatedSupabase();

  if (isRemote) {
    if (!client) return { pedidos: [], error: authErr };
    const { data, error } = await client
      .from('pedidos_delivery')
      .select(
        `
        *,
        itens:itens_pedido_delivery (*)
      `
      )
      .order('created_at', { ascending: false })
      .limit(150);

    if (error) return { pedidos: [], error: error.message };

    const pedidos: PedidoDelivery[] = (data || []).map((p: any) => ({
      ...p,
      numero_pedido: Number(p.numero_pedido),
      taxa_entrega: Number(p.taxa_entrega || 0),
      subtotal_produtos: Number(p.subtotal_produtos || 0),
      total_pedido: Number(p.total_pedido || 0),
      troco_para: p.troco_para !== null && p.troco_para !== undefined ? Number(p.troco_para) : null,
      itens: (p.itens || []).map((it: any) => ({
        ...it,
        quantidade: Number(it.quantidade),
        preco_unitario: Number(it.preco_unitario),
        subtotal: Number(it.subtotal),
      })),
    }));

    return { pedidos };
  }

  return { pedidos: getLocalItem<PedidoDelivery[]>(STORAGE_DELIVERY_PEDIDOS, []) };
}

export async function atualizarStatusPedidoDelivery(
  pedidoId: string,
  status: StatusPedidoDelivery,
  motivoCancelamento?: string
): Promise<{ success: boolean; error?: string }> {
  const { client, isRemote, error: authErr } = await getAuthenticatedSupabase();

  if (isRemote) {
    if (!client) return { success: false, error: authErr };
    const payload: Record<string, any> = {
      status,
      updated_at: new Date().toISOString(),
    };
    if (status === 'CANCELADO' && motivoCancelamento) {
      payload.motivo_cancelamento = motivoCancelamento;
    }

    const { error } = await client.from('pedidos_delivery').update(payload).eq('id', pedidoId);
    if (error) return { success: false, error: error.message };
    return { success: true };
  }

  const locais = getLocalItem<PedidoDelivery[]>(STORAGE_DELIVERY_PEDIDOS, []);
  const idx = locais.findIndex((p) => p.id === pedidoId);
  if (idx < 0) return { success: false, error: 'Pedido não encontrado.' };

  locais[idx] = {
    ...locais[idx],
    status,
    motivo_cancelamento:
      status === 'CANCELADO' ? motivoCancelamento : locais[idx].motivo_cancelamento,
    updated_at: new Date().toISOString(),
  };
  saveLocalItem(STORAGE_DELIVERY_PEDIDOS, locais);
  return { success: true };
}

export async function concluirPedidoDelivery(
  pedido: PedidoDelivery,
  operadorNome: string
): Promise<{ success: boolean; error?: string }> {
  const { client, isRemote, error: authErr } = await getAuthenticatedSupabase();

  if (isRemote) {
    if (!client) return { success: false, error: authErr };
    const { error } = await client.rpc('concluir_pedido_delivery_transacional', {
      p_pedido_id: pedido.id,
      p_operador_nome: operadorNome,
    });
    if (error) return { success: false, error: error.message };
    return { success: true };
  }

  // Modo Local: revalida estoque, cria venda, baixa estoque + lotes FEFO e lança entrada no fluxo de caixa
  const produtosLocais = getLocalItem<any[]>(STORAGE_PRODUTOS, []);
  for (const item of pedido.itens) {
    const prod = produtosLocais.find((p) => p.id === item.produto_id);
    if (!prod) {
      return { success: false, error: `Produto "${item.nome_produto}" não encontrado.` };
    }
    if (Number(prod.estoque_atual) < Number(item.quantidade)) {
      return {
        success: false,
        error: `Estoque insuficiente para concluir o pedido: "${item.nome_produto}" (disponível: ${prod.estoque_atual}, solicitado: ${item.quantidade}).`,
      };
    }
  }

  for (const item of pedido.itens) {
    const pIdx = produtosLocais.findIndex((p) => p.id === item.produto_id);
    if (pIdx >= 0) {
      produtosLocais[pIdx].estoque_atual = Number(
        (produtosLocais[pIdx].estoque_atual - item.quantidade).toFixed(3)
      );
    }
  }
  saveLocalItem(STORAGE_PRODUTOS, produtosLocais);

  // Baixa FEFO local
  const lotes = getLocalItem<LoteProduto[]>(STORAGE_LOTES, []).sort((a, b) =>
    a.data_validade.localeCompare(b.data_validade)
  );
  for (const item of pedido.itens) {
    let restante = item.quantidade;
    for (const lote of lotes) {
      if (lote.produto_id === item.produto_id && lote.quantidade_atual > 0 && restante > 0) {
        const deduzir = Math.min(lote.quantidade_atual, restante);
        lote.quantidade_atual = Number((lote.quantidade_atual - deduzir).toFixed(3));
        restante = Number((restante - deduzir).toFixed(3));
      }
    }
  }
  saveLocalItem(STORAGE_LOTES, lotes);

  const vendas = getLocalItem<Venda[]>(STORAGE_VENDAS, []);
  const nextNum = vendas.reduce((m, v) => Math.max(m, v.numero_venda), 0) + 1;
  const vendaId = newId('venda');
  const valorRecebido =
    pedido.forma_pagamento === 'DINHEIRO' &&
    pedido.troco_para &&
    pedido.troco_para >= pedido.total_pedido
      ? pedido.troco_para
      : pedido.total_pedido;
  const troco = Math.max(0, Number((valorRecebido - pedido.total_pedido).toFixed(2)));

  const novaVenda: Venda = {
    id: vendaId,
    numero_venda: nextNum,
    data_venda: new Date().toISOString(),
    total_bruto: pedido.total_pedido,
    desconto: 0,
    total_liquido: pedido.total_pedido,
    status: 'CONCLUIDA',
    operador_nome: operadorNome,
    observacoes: `Pedido Delivery #${pedido.numero_pedido} - ${pedido.cliente_nome}`,
    itens: pedido.itens.map((it) => ({
      produto_id: it.produto_id,
      codigo_barras: '',
      nome_produto: it.nome_produto,
      quantidade: it.quantidade,
      preco_unitario: it.preco_unitario,
      subtotal: it.subtotal,
    })),
    pagamentos: [
      {
        forma_pagamento: pedido.forma_pagamento,
        valor_pago: valorRecebido,
        troco,
      },
    ],
  };

  vendas.unshift(novaVenda);
  saveLocalItem(STORAGE_VENDAS, vendas);

  await registrarMovimentacaoCaixaLocal({
    tipo: 'ENTRADA',
    origem: 'VENDA_PDV',
    descricao: `Delivery Pedido #${pedido.numero_pedido} (${pedido.cliente_nome})`,
    forma_pagamento: pedido.forma_pagamento,
    valor: pedido.total_pedido,
    venda_id: vendaId,
    operador_nome: operadorNome,
  });

  const pedidos = getLocalItem<PedidoDelivery[]>(STORAGE_DELIVERY_PEDIDOS, []);
  const idx = pedidos.findIndex((p) => p.id === pedido.id);
  if (idx >= 0) {
    pedidos[idx].status = 'CONCLUIDO';
    pedidos[idx].venda_id = vendaId;
    pedidos[idx].updated_at = new Date().toISOString();
    saveLocalItem(STORAGE_DELIVERY_PEDIDOS, pedidos);
  }

  return { success: true };
}
