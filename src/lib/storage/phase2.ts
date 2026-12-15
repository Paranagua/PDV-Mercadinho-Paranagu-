import {
  Compra,
  ContaFinanceira,
  FormaPagamento,
  Fornecedor,
  ItemCompra,
  LoteProduto,
  MovimentacaoCaixa,
  OrigemMovimentacaoCaixa,
  StatusContaFinanceira,
  TipoContaFinanceira,
  TipoMovimentacaoCaixa,
} from '../../types';
import { getSupabase, isSupabaseConfigured } from '../supabase/client';
import { getProdutos, salvarProduto } from './index';

const STORAGE_FORNECEDORES = 'mercadinho_paranagua_fornecedores';
const STORAGE_COMPRAS = 'mercadinho_paranagua_compras';
const STORAGE_LOTES = 'mercadinho_paranagua_lotes';
const STORAGE_CONTAS = 'mercadinho_paranagua_contas';
const STORAGE_CAIXA = 'mercadinho_paranagua_caixa';

async function getAuthenticatedSupabase() {
  if (!isSupabaseConfigured()) return { client: null, isRemote: false, error: undefined };
  const client = getSupabase();
  if (!client) return { client: null, isRemote: false, error: undefined };

  const { data } = await client.auth.getSession();
  if (!data.session) {
    return {
      client: null,
      isRemote: true,
      error: 'Sessão não autenticada. Faça login para acessar os dados.',
    };
  }
  return { client, isRemote: true, error: undefined };
}

function getLocalList<T>(key: string): T[] {
  if (typeof window === 'undefined') return [];
  const raw = localStorage.getItem(key);
  if (!raw) return [];
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function saveLocalList<T>(key: string, items: T[]): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(key, JSON.stringify(items));
}

function newId(prefix: string): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
}

// =============================================================================
// 1. FORNECEDORES
// =============================================================================
export async function getFornecedores(): Promise<{
  fornecedores: Fornecedor[];
  error?: string;
}> {
  const { client, isRemote, error: authErr } = await getAuthenticatedSupabase();

  if (isRemote) {
    if (!client) return { fornecedores: [], error: authErr };
    const { data, error } = await client
      .from('fornecedores')
      .select('*')
      .order('nome_fantasia', { ascending: true });

    if (error) return { fornecedores: [], error: error.message };
    return { fornecedores: data || [] };
  }

  return { fornecedores: getLocalList<Fornecedor>(STORAGE_FORNECEDORES) };
}

export async function salvarFornecedor(
  fornecedor: Omit<Fornecedor, 'id'> & { id?: string }
): Promise<{ success: boolean; fornecedor?: Fornecedor; error?: string }> {
  const { client, isRemote, error: authErr } = await getAuthenticatedSupabase();
  const id = fornecedor.id || newId('forn');

  const completo: Fornecedor = {
    ...fornecedor,
    id,
    ativo: fornecedor.ativo !== false,
  };

  if (isRemote) {
    if (!client) return { success: false, error: authErr };
    const { data, error } = await client
      .from('fornecedores')
      .upsert({
        id: completo.id,
        razao_social: completo.razao_social,
        nome_fantasia: completo.nome_fantasia,
        cnpj: completo.cnpj,
        inscricao_estadual: completo.inscricao_estadual || null,
        telefone: completo.telefone || null,
        email: completo.email || null,
        endereco: completo.endereco || null,
        observacoes: completo.observacoes || null,
        ativo: completo.ativo,
        updated_at: new Date().toISOString(),
      })
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') {
        return { success: false, error: 'Já existe um fornecedor cadastrado com este CNPJ.' };
      }
      return { success: false, error: error.message };
    }
    return { success: true, fornecedor: data };
  }

  const locais = getLocalList<Fornecedor>(STORAGE_FORNECEDORES);
  const idx = locais.findIndex((f) => f.id === id);
  if (idx >= 0) locais[idx] = completo;
  else locais.push(completo);
  saveLocalList(STORAGE_FORNECEDORES, locais);
  return { success: true, fornecedor: completo };
}

export async function garantirFornecedorPorCnpj(dados: {
  cnpj: string;
  razao_social: string;
  nome_fantasia: string;
  inscricao_estadual?: string;
  telefone?: string;
  endereco?: string;
}): Promise<{ fornecedor?: Fornecedor; error?: string }> {
  const cnpjLimpo = dados.cnpj.trim();
  const { fornecedores } = await getFornecedores();
  const existente = fornecedores.find(
    (f) => f.cnpj.replace(/\D/g, '') === cnpjLimpo.replace(/\D/g, '') && cnpjLimpo.length > 0
  );
  if (existente) return { fornecedor: existente };

  const res = await salvarFornecedor({
    razao_social: dados.razao_social,
    nome_fantasia: dados.nome_fantasia || dados.razao_social,
    cnpj: cnpjLimpo || `SEM-CNPJ-${Date.now()}`,
    inscricao_estadual: dados.inscricao_estadual,
    telefone: dados.telefone,
    endereco: dados.endereco,
    ativo: true,
  });
  return { fornecedor: res.fornecedor, error: res.error };
}

// =============================================================================
// 2. LOTES E VALIDADE
// =============================================================================
export async function getLotesProdutos(): Promise<{
  lotes: LoteProduto[];
  error?: string;
}> {
  const { client, isRemote, error: authErr } = await getAuthenticatedSupabase();

  if (isRemote) {
    if (!client) return { lotes: [], error: authErr };
    const { data, error } = await client
      .from('lotes_produtos')
      .select(
        `
        *,
        produtos ( nome, codigo_barras, unidade ),
        fornecedores ( nome_fantasia )
      `
      )
      .order('data_validade', { ascending: true });

    if (error) return { lotes: [], error: error.message };

    const formatted: LoteProduto[] = (data || []).map((l: any) => ({
      id: l.id,
      produto_id: l.produto_id,
      nome_produto: l.produtos?.nome || 'Produto',
      codigo_barras: l.produtos?.codigo_barras || '',
      unidade: l.produtos?.unidade || 'UN',
      fornecedor_id: l.fornecedor_id,
      nome_fornecedor: l.fornecedores?.nome_fantasia || 'Fornecedor não vinculado',
      numero_lote: l.numero_lote,
      data_fabricacao: l.data_fabricacao,
      data_validade: l.data_validade,
      quantidade_inicial: Number(l.quantidade_inicial),
      quantidade_atual: Number(l.quantidade_atual),
      preco_custo_lote: Number(l.preco_custo_lote || 0),
      compra_id: l.compra_id,
      observacoes: l.observacoes,
      created_at: l.created_at,
    }));

    return { lotes: formatted };
  }

  const locais = getLocalList<LoteProduto>(STORAGE_LOTES);
  const { produtos } = await getProdutos();
  const { fornecedores } = await getFornecedores();

  const enriched = locais
    .map((l) => {
      const p = produtos.find((pr) => pr.id === l.produto_id);
      const f = fornecedores.find((fn) => fn.id === l.fornecedor_id);
      return {
        ...l,
        nome_produto: p?.nome || l.nome_produto || 'Produto',
        codigo_barras: p?.codigo_barras || l.codigo_barras || '',
        unidade: p?.unidade || l.unidade || 'UN',
        nome_fornecedor: f?.nome_fantasia || l.nome_fornecedor || 'Fornecedor não vinculado',
      };
    })
    .sort((a, b) => a.data_validade.localeCompare(b.data_validade));

  return { lotes: enriched };
}

export async function salvarLoteProduto(
  lote: Omit<LoteProduto, 'id'> & { id?: string }
): Promise<{ success: boolean; lote?: LoteProduto; error?: string }> {
  const { client, isRemote, error: authErr } = await getAuthenticatedSupabase();
  const id = lote.id || newId('lote');

  if (isRemote) {
    if (!client) return { success: false, error: authErr };
    const { data, error } = await client
      .from('lotes_produtos')
      .upsert({
        id,
        produto_id: lote.produto_id,
        fornecedor_id: lote.fornecedor_id || null,
        compra_id: lote.compra_id || null,
        numero_lote: lote.numero_lote.trim(),
        data_fabricacao: lote.data_fabricacao || null,
        data_validade: lote.data_validade,
        quantidade_inicial: Number(lote.quantidade_inicial),
        quantidade_atual: Number(lote.quantidade_atual),
        preco_custo_lote: Number(lote.preco_custo_lote || 0),
        observacoes: lote.observacoes || null,
        updated_at: new Date().toISOString(),
      })
      .select('*')
      .single();

    if (error) return { success: false, error: error.message };
    return { success: true, lote: data };
  }

  const locais = getLocalList<LoteProduto>(STORAGE_LOTES);
  const novo: LoteProduto = { ...lote, id };
  const idx = locais.findIndex((l) => l.id === id);
  if (idx >= 0) locais[idx] = novo;
  else locais.push(novo);
  saveLocalList(STORAGE_LOTES, locais);
  return { success: true, lote: novo };
}

export async function darBaixaPerdaLote(
  lote: LoteProduto,
  quantidadePerda: number,
  motivo: string
): Promise<{ success: boolean; error?: string }> {
  const { client, isRemote, error: authErr } = await getAuthenticatedSupabase();
  const qtd = Math.min(lote.quantidade_atual, Math.max(0, quantidadePerda));
  if (qtd <= 0) return { success: false, error: 'Quantidade para baixa inválida.' };

  const novoSaldoLote = Number((lote.quantidade_atual - qtd).toFixed(3));

  if (isRemote) {
    if (!client) return { success: false, error: authErr };

    const { error: loteErr } = await client
      .from('lotes_produtos')
      .update({
        quantidade_atual: novoSaldoLote,
        observacoes: motivo,
        updated_at: new Date().toISOString(),
      })
      .eq('id', lote.id);

    if (loteErr) return { success: false, error: loteErr.message };

    const { data: prod } = await client
      .from('produtos')
      .select('estoque_atual')
      .eq('id', lote.produto_id)
      .single();

    if (prod) {
      const estAnt = Number(prod.estoque_atual);
      const estNovo = Math.max(0, estAnt - qtd);
      await client
        .from('produtos')
        .update({ estoque_atual: estNovo, updated_at: new Date().toISOString() })
        .eq('id', lote.produto_id);
      await client.from('movimentacoes_estoque').insert({
        produto_id: lote.produto_id,
        tipo: 'PERDA',
        quantidade: qtd,
        estoque_anterior: estAnt,
        estoque_posterior: estNovo,
        motivo: `Baixa Lote ${lote.numero_lote}: ${motivo}`,
      });
    }

    return { success: true };
  }

  const locais = getLocalList<LoteProduto>(STORAGE_LOTES);
  const idx = locais.findIndex((l) => l.id === lote.id);
  if (idx >= 0) {
    locais[idx].quantidade_atual = novoSaldoLote;
    locais[idx].observacoes = motivo;
    saveLocalList(STORAGE_LOTES, locais);
  }

  const { produtos } = await getProdutos();
  const prod = produtos.find((p) => p.id === lote.produto_id);
  if (prod) {
    await salvarProduto({
      ...prod,
      estoque_atual: Math.max(0, prod.estoque_atual - qtd),
    });
  }

  return { success: true };
}

// =============================================================================
// 3. COMPRAS E IMPORTAÇÃO DE NF-e (XML)
// =============================================================================
export async function getCompras(): Promise<{ compras: Compra[]; error?: string }> {
  const { client, isRemote, error: authErr } = await getAuthenticatedSupabase();

  if (isRemote) {
    if (!client) return { compras: [], error: authErr };
    const { data, error } = await client
      .from('compras')
      .select(
        `
        *,
        itens:itens_compra (*)
      `
      )
      .order('data_entrada', { ascending: false });

    if (error) return { compras: [], error: error.message };

    const formatted: Compra[] = (data || []).map((c: any) => ({
      ...c,
      valor_produtos: Number(c.valor_produtos),
      valor_frete: Number(c.valor_frete),
      valor_desconto: Number(c.valor_desconto),
      valor_total: Number(c.valor_total),
      itens: (c.itens || []).map((it: any) => ({
        ...it,
        quantidade: Number(it.quantidade),
        preco_unitario: Number(it.preco_unitario),
        subtotal: Number(it.subtotal),
      })),
    }));

    return { compras: formatted };
  }

  return { compras: getLocalList<Compra>(STORAGE_COMPRAS) };
}

export interface RegistrarCompraPayload {
  numero_nota: string;
  serie_nota?: string;
  chave_nfe?: string;
  fornecedor_id?: string | null;
  fornecedor_nome: string;
  fornecedor_cnpj?: string;
  data_emissao: string;
  valor_produtos: number;
  valor_frete: number;
  valor_desconto: number;
  valor_total: number;
  operador_nome: string;
  observacoes?: string;
  itens: (ItemCompra & { novo_preco_venda?: number })[];
  gerar_conta_pagar: boolean;
  data_vencimento_conta?: string;
  forma_pagamento_conta?: FormaPagamento;
  ja_pago?: boolean;
}

export async function registrarCompra(
  payload: RegistrarCompraPayload
): Promise<{ success: boolean; compraId?: string; error?: string }> {
  const { client, isRemote, error: authErr } = await getAuthenticatedSupabase();

  if (isRemote) {
    if (!client) return { success: false, error: authErr };

    const { data, error } = await client.rpc('registrar_compra_transacional', {
      p_compra: {
        numero_nota: payload.numero_nota,
        serie_nota: payload.serie_nota || '1',
        chave_nfe: payload.chave_nfe || '',
        fornecedor_id: payload.fornecedor_id || '',
        fornecedor_nome: payload.fornecedor_nome,
        fornecedor_cnpj: payload.fornecedor_cnpj || '',
        data_emissao: payload.data_emissao,
        valor_produtos: payload.valor_produtos,
        valor_frete: payload.valor_frete,
        valor_desconto: payload.valor_desconto,
        valor_total: payload.valor_total,
        operador_nome: payload.operador_nome,
        observacoes: payload.observacoes || '',
      },
      p_itens: payload.itens.map((it) => ({
        produto_id: it.produto_id,
        codigo_fornecedor: it.codigo_fornecedor || '',
        codigo_barras: it.codigo_barras,
        nome_produto: it.nome_produto,
        ncm: it.ncm || '',
        unidade: it.unidade,
        quantidade: it.quantidade,
        preco_unitario: it.preco_unitario,
        subtotal: it.subtotal,
        numero_lote: it.numero_lote || '',
        data_validade: it.data_validade || '',
        novo_preco_venda: it.novo_preco_venda || 0,
      })),
      p_conta: payload.gerar_conta_pagar
        ? {
            gerar_conta: true,
            data_vencimento: payload.data_vencimento_conta || payload.data_emissao,
            forma_pagamento: payload.forma_pagamento_conta || 'BOLETO',
            ja_pago: Boolean(payload.ja_pago),
          }
        : null,
    });

    if (error) return { success: false, error: error.message };
    return { success: true, compraId: data?.compra_id };
  }

  // Fallback local
  const compras = getLocalList<Compra>(STORAGE_COMPRAS);
  if (
    payload.chave_nfe &&
    compras.some((c) => c.chave_nfe === payload.chave_nfe && c.status === 'CONCLUIDA')
  ) {
    return { success: false, error: 'Esta NF-e já foi importada anteriormente.' };
  }

  const compraId = newId('comp');
  const novaCompra: Compra = {
    id: compraId,
    numero_nota: payload.numero_nota,
    serie_nota: payload.serie_nota || '1',
    chave_nfe: payload.chave_nfe,
    fornecedor_id: payload.fornecedor_id,
    fornecedor_nome: payload.fornecedor_nome,
    fornecedor_cnpj: payload.fornecedor_cnpj,
    data_emissao: payload.data_emissao,
    data_entrada: new Date().toISOString(),
    valor_produtos: payload.valor_produtos,
    valor_frete: payload.valor_frete,
    valor_desconto: payload.valor_desconto,
    valor_total: payload.valor_total,
    status: 'CONCLUIDA',
    operador_nome: payload.operador_nome,
    observacoes: payload.observacoes,
    itens: payload.itens,
  };

  const { produtos } = await getProdutos();
  for (const item of payload.itens) {
    const prod = produtos.find((p) => p.id === item.produto_id);
    if (prod) {
      await salvarProduto({
        ...prod,
        estoque_atual: prod.estoque_atual + item.quantidade,
        preco_custo: item.preco_unitario > 0 ? Number(item.preco_unitario.toFixed(2)) : prod.preco_custo,
        preco_venda:
          item.novo_preco_venda && item.novo_preco_venda > 0
            ? Number(item.novo_preco_venda.toFixed(2))
            : prod.preco_venda,
      });
    }

    if (item.data_validade) {
      await salvarLoteProduto({
        produto_id: item.produto_id,
        fornecedor_id: payload.fornecedor_id || null,
        compra_id: compraId,
        numero_lote: item.numero_lote || `NF-${payload.numero_nota}`,
        data_validade: item.data_validade,
        quantidade_inicial: item.quantidade,
        quantidade_atual: item.quantidade,
        preco_custo_lote: Number(item.preco_unitario.toFixed(2)),
      });
    }
  }

  compras.unshift(novaCompra);
  saveLocalList(STORAGE_COMPRAS, compras);

  if (payload.gerar_conta_pagar) {
    const contaRes = await salvarContaFinanceira({
      tipo: 'PAGAR',
      descricao: `Compra NF ${payload.numero_nota} - ${payload.fornecedor_nome}`,
      categoria: 'Compra de Mercadorias',
      pessoa_nome: payload.fornecedor_nome,
      fornecedor_id: payload.fornecedor_id,
      compra_id: compraId,
      numero_documento: payload.numero_nota,
      data_emissao: payload.data_emissao,
      data_vencimento: payload.data_vencimento_conta || payload.data_emissao,
      data_pagamento: payload.ja_pago ? new Date().toISOString().slice(0, 10) : null,
      valor_original: payload.valor_total,
      valor_pago: payload.ja_pago ? payload.valor_total : 0,
      forma_pagamento: payload.forma_pagamento_conta || 'BOLETO',
      status: payload.ja_pago ? 'PAGO' : 'PENDENTE',
    });

    if (payload.ja_pago && contaRes.conta) {
      await registrarMovimentacaoCaixaLocal({
        tipo: 'SAIDA',
        origem: 'COMPRA',
        descricao: `Pgto NF ${payload.numero_nota} - ${payload.fornecedor_nome}`,
        forma_pagamento: payload.forma_pagamento_conta || 'BOLETO',
        valor: payload.valor_total,
        conta_id: contaRes.conta.id,
        compra_id: compraId,
        operador_nome: payload.operador_nome,
      });
    }
  }

  return { success: true, compraId };
}

// =============================================================================
// 4. CONTAS A PAGAR / RECEBER E FLUXO DE CAIXA
// =============================================================================
export async function getContasFinanceiras(): Promise<{
  contas: ContaFinanceira[];
  error?: string;
}> {
  const { client, isRemote, error: authErr } = await getAuthenticatedSupabase();
  const hoje = new Date().toISOString().slice(0, 10);

  const normalizeStatus = (c: ContaFinanceira): ContaFinanceira => {
    let status: StatusContaFinanceira = c.status;
    if (status === 'PENDENTE' && c.data_vencimento < hoje) {
      status = 'ATRASADO';
    }
    return {
      ...c,
      valor_original: Number(c.valor_original),
      valor_pago: Number(c.valor_pago || 0),
      status,
    };
  };

  if (isRemote) {
    if (!client) return { contas: [], error: authErr };
    const { data, error } = await client
      .from('contas_financeiras')
      .select('*')
      .order('data_vencimento', { ascending: true });

    if (error) return { contas: [], error: error.message };
    return { contas: (data || []).map(normalizeStatus) };
  }

  return { contas: getLocalList<ContaFinanceira>(STORAGE_CONTAS).map(normalizeStatus) };
}

export async function salvarContaFinanceira(
  conta: Omit<ContaFinanceira, 'id'> & { id?: string }
): Promise<{ success: boolean; conta?: ContaFinanceira; error?: string }> {
  const { client, isRemote, error: authErr } = await getAuthenticatedSupabase();
  const id = conta.id || newId('cta');

  const completa: ContaFinanceira = {
    ...conta,
    id,
    valor_original: Number(conta.valor_original),
    valor_pago: Number(conta.valor_pago || 0),
  };

  if (isRemote) {
    if (!client) return { success: false, error: authErr };
    const { data, error } = await client
      .from('contas_financeiras')
      .upsert({
        id: completa.id,
        tipo: completa.tipo,
        descricao: completa.descricao,
        categoria: completa.categoria,
        pessoa_nome: completa.pessoa_nome,
        fornecedor_id: completa.fornecedor_id || null,
        venda_id: completa.venda_id || null,
        compra_id: completa.compra_id || null,
        numero_documento: completa.numero_documento || null,
        data_emissao: completa.data_emissao,
        data_vencimento: completa.data_vencimento,
        data_pagamento: completa.data_pagamento || null,
        valor_original: completa.valor_original,
        valor_pago: completa.valor_pago,
        forma_pagamento: completa.forma_pagamento || null,
        status: completa.status,
        observacoes: completa.observacoes || null,
        updated_at: new Date().toISOString(),
      })
      .select('*')
      .single();

    if (error) return { success: false, error: error.message };
    return { success: true, conta: data };
  }

  const locais = getLocalList<ContaFinanceira>(STORAGE_CONTAS);
  const idx = locais.findIndex((c) => c.id === id);
  if (idx >= 0) locais[idx] = completa;
  else locais.unshift(completa);
  saveLocalList(STORAGE_CONTAS, locais);
  return { success: true, conta: completa };
}

export async function baixarContaFinanceira(params: {
  conta: ContaFinanceira;
  valor_pago: number;
  forma_pagamento: FormaPagamento;
  data_pagamento: string;
  operador_nome: string;
}): Promise<{ success: boolean; error?: string }> {
  const { client, isRemote, error: authErr } = await getAuthenticatedSupabase();

  if (isRemote) {
    if (!client) return { success: false, error: authErr };
    const { error } = await client.rpc('baixar_conta_financeira_transacional', {
      p_conta_id: params.conta.id,
      p_valor_pago: params.valor_pago,
      p_forma_pagamento: params.forma_pagamento,
      p_data_pagamento: params.data_pagamento,
      p_operador_nome: params.operador_nome,
    });
    if (error) return { success: false, error: error.message };
    return { success: true };
  }

  const locais = getLocalList<ContaFinanceira>(STORAGE_CONTAS);
  const idx = locais.findIndex((c) => c.id === params.conta.id);
  if (idx < 0) return { success: false, error: 'Conta não encontrada.' };

  locais[idx] = {
    ...locais[idx],
    status: 'PAGO',
    valor_pago: params.valor_pago,
    forma_pagamento: params.forma_pagamento,
    data_pagamento: params.data_pagamento,
  };
  saveLocalList(STORAGE_CONTAS, locais);

  await registrarMovimentacaoCaixaLocal({
    tipo: params.conta.tipo === 'RECEBER' ? 'ENTRADA' : 'SAIDA',
    origem: params.conta.tipo === 'RECEBER' ? 'CONTA_RECEBER' : 'CONTA_PAGAR',
    descricao: `${params.conta.descricao} (${params.conta.pessoa_nome})`,
    forma_pagamento: params.forma_pagamento,
    valor: params.valor_pago,
    conta_id: params.conta.id,
    compra_id: params.conta.compra_id,
    venda_id: params.conta.venda_id,
    operador_nome: params.operador_nome,
  });

  return { success: true };
}

export async function cancelarContaFinanceira(
  contaId: string
): Promise<{ success: boolean; error?: string }> {
  const { client, isRemote, error: authErr } = await getAuthenticatedSupabase();

  if (isRemote) {
    if (!client) return { success: false, error: authErr };
    const { error } = await client
      .from('contas_financeiras')
      .update({ status: 'CANCELADO', updated_at: new Date().toISOString() })
      .eq('id', contaId);
    if (error) return { success: false, error: error.message };
    return { success: true };
  }

  const locais = getLocalList<ContaFinanceira>(STORAGE_CONTAS);
  const idx = locais.findIndex((c) => c.id === contaId);
  if (idx >= 0) {
    locais[idx].status = 'CANCELADO';
    saveLocalList(STORAGE_CONTAS, locais);
  }
  return { success: true };
}

export async function getMovimentacoesCaixa(): Promise<{
  movimentacoes: MovimentacaoCaixa[];
  error?: string;
}> {
  const { client, isRemote, error: authErr } = await getAuthenticatedSupabase();

  if (isRemote) {
    if (!client) return { movimentacoes: [], error: authErr };
    const { data, error } = await client
      .from('movimentacoes_caixa')
      .select('*')
      .order('data_movimentacao', { ascending: false })
      .limit(200);

    if (error) return { movimentacoes: [], error: error.message };
    return {
      movimentacoes: (data || []).map((m: any) => ({
        ...m,
        valor: Number(m.valor),
      })),
    };
  }

  return { movimentacoes: getLocalList<MovimentacaoCaixa>(STORAGE_CAIXA) };
}

export async function registrarMovimentacaoCaixaLocal(params: {
  tipo: TipoMovimentacaoCaixa;
  origem: OrigemMovimentacaoCaixa;
  descricao: string;
  forma_pagamento: FormaPagamento;
  valor: number;
  conta_id?: string | null;
  venda_id?: string | null;
  compra_id?: string | null;
  operador_nome: string;
}): Promise<void> {
  const locais = getLocalList<MovimentacaoCaixa>(STORAGE_CAIXA);
  locais.unshift({
    id: newId('caixa'),
    tipo: params.tipo,
    origem: params.origem,
    descricao: params.descricao,
    forma_pagamento: params.forma_pagamento,
    valor: Number(params.valor),
    data_movimentacao: new Date().toISOString(),
    conta_id: params.conta_id || null,
    venda_id: params.venda_id || null,
    compra_id: params.compra_id || null,
    operador_nome: params.operador_nome,
  });
  saveLocalList(STORAGE_CAIXA, locais);
}

export async function lancarMovimentacaoCaixa(params: {
  tipo: TipoMovimentacaoCaixa;
  origem: OrigemMovimentacaoCaixa;
  descricao: string;
  forma_pagamento: FormaPagamento;
  valor: number;
  operador_nome: string;
}): Promise<{ success: boolean; error?: string }> {
  const { client, isRemote, error: authErr } = await getAuthenticatedSupabase();

  if (isRemote) {
    if (!client) return { success: false, error: authErr };
    const { error } = await client.from('movimentacoes_caixa').insert({
      tipo: params.tipo,
      origem: params.origem,
      descricao: params.descricao,
      forma_pagamento: params.forma_pagamento,
      valor: Number(params.valor),
      data_movimentacao: new Date().toISOString(),
      operador_nome: params.operador_nome,
    });
    if (error) return { success: false, error: error.message };
    return { success: true };
  }

  await registrarMovimentacaoCaixaLocal(params);
  return { success: true };
}
