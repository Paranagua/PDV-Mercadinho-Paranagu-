export type FormaPagamento = 'DINHEIRO' | 'PIX' | 'DEBITO' | 'CREDITO' | 'BOLETO' | 'TRANSFERENCIA';

export type StatusVenda = 'CONCLUIDA' | 'CANCELADA';

export type TipoMovimentacao = 'ENTRADA' | 'SAIDA_VENDA' | 'AJUSTE' | 'PERDA';

export type TipoContaFinanceira = 'PAGAR' | 'RECEBER';
export type StatusContaFinanceira = 'PENDENTE' | 'PAGO' | 'ATRASADO' | 'CANCELADO';

export type TipoMovimentacaoCaixa = 'ENTRADA' | 'SAIDA';
export type OrigemMovimentacaoCaixa =
  | 'VENDA_PDV'
  | 'CONTA_PAGAR'
  | 'CONTA_RECEBER'
  | 'COMPRA'
  | 'SANGRIA'
  | 'SUPRIMENTO'
  | 'OUTROS';

export interface Produto {
  id: string;
  codigo_interno: string;
  codigo_barras: string;
  nome: string;
  categoria: string;
  preco_custo: number;
  preco_venda: number;
  estoque_atual: number;
  estoque_minimo: number;
  unidade: string;
  ativo: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface Fornecedor {
  id: string;
  razao_social: string;
  nome_fantasia: string;
  cnpj: string;
  inscricao_estadual?: string;
  telefone?: string;
  email?: string;
  endereco?: string;
  observacoes?: string;
  ativo: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface LoteProduto {
  id: string;
  produto_id: string;
  nome_produto?: string;
  codigo_barras?: string;
  unidade?: string;
  fornecedor_id?: string | null;
  nome_fornecedor?: string;
  numero_lote: string;
  data_fabricacao?: string | null;
  data_validade: string;
  quantidade_inicial: number;
  quantidade_atual: number;
  preco_custo_lote: number;
  compra_id?: string | null;
  observacoes?: string;
  created_at?: string;
}

export interface ItemCompra {
  id?: string;
  compra_id?: string;
  produto_id: string;
  codigo_fornecedor?: string;
  codigo_barras: string;
  nome_produto: string;
  ncm?: string;
  unidade: string;
  quantidade: number;
  preco_unitario: number;
  subtotal: number;
  numero_lote?: string;
  data_validade?: string;
}

export interface Compra {
  id: string;
  numero_nota: string;
  serie_nota?: string;
  chave_nfe?: string;
  fornecedor_id?: string | null;
  fornecedor_nome: string;
  fornecedor_cnpj?: string;
  data_emissao: string;
  data_entrada: string;
  valor_produtos: number;
  valor_frete: number;
  valor_desconto: number;
  valor_total: number;
  status: 'CONCLUIDA' | 'CANCELADA';
  operador_id?: string;
  operador_nome: string;
  observacoes?: string;
  itens: ItemCompra[];
  created_at?: string;
}

export interface ContaFinanceira {
  id: string;
  tipo: TipoContaFinanceira;
  descricao: string;
  categoria: string;
  pessoa_nome: string;
  fornecedor_id?: string | null;
  venda_id?: string | null;
  compra_id?: string | null;
  numero_documento?: string;
  data_emissao: string;
  data_vencimento: string;
  data_pagamento?: string | null;
  valor_original: number;
  valor_pago: number;
  forma_pagamento?: FormaPagamento | null;
  status: StatusContaFinanceira;
  observacoes?: string;
  created_at?: string;
  updated_at?: string;
}

export interface MovimentacaoCaixa {
  id: string;
  tipo: TipoMovimentacaoCaixa;
  origem: OrigemMovimentacaoCaixa;
  descricao: string;
  forma_pagamento: FormaPagamento;
  valor: number;
  data_movimentacao: string;
  conta_id?: string | null;
  venda_id?: string | null;
  compra_id?: string | null;
  operador_id?: string;
  operador_nome: string;
  created_at?: string;
}

export interface ItemVenda {
  id?: string;
  venda_id?: string;
  produto_id: string;
  codigo_barras: string;
  nome_produto: string;
  quantidade: number;
  preco_unitario: number;
  subtotal: number;
}

export interface PagamentoVenda {
  id?: string;
  venda_id?: string;
  forma_pagamento: FormaPagamento;
  valor_pago: number;
  troco: number;
}

export interface Venda {
  id: string;
  numero_venda: number;
  data_venda: string;
  total_bruto: number;
  desconto: number;
  total_liquido: number;
  status: StatusVenda;
  operador_id?: string;
  operador_nome: string;
  observacoes?: string;
  itens: ItemVenda[];
  pagamentos: PagamentoVenda[];
  created_at?: string;
}

export interface MovimentacaoEstoque {
  id: string;
  produto_id: string;
  nome_produto?: string;
  tipo: TipoMovimentacao;
  quantidade: number;
  estoque_anterior: number;
  estoque_posterior: number;
  motivo?: string;
  venda_id?: string;
  created_at: string;
}

export interface ConfiguracaoLoja {
  id?: string;
  nome_fantasia: string;
  razao_social: string;
  cnpj: string;
  telefone: string;
  endereco: string;
  cidade_uf: string;
  mensagem_cupom: string;
  som_bip_ativo: boolean;
}

export interface SupabaseConfig {
  url: string;
  anonKey: string;
  isConfigured: boolean;
}

export interface ItemCarrinhoPDV {
  id: string;
  produto_id: string;
  codigo_barras: string;
  codigo_interno: string;
  nome_produto: string;
  preco_unitario: number;
  quantidade: number;
  subtotal: number;
  unidade: string;
}

export interface DashboardMetrics {
  totalVendasHoje: number;
  faturamentoHoje: number;
  ticketMedioHoje: number;
  itensVendidosHoje: number;
  produtosEstoqueBaixoCount: number;
  vendasPorFormaPagamento: {
    forma: FormaPagamento;
    total: number;
    quantidade: number;
  }[];
  produtosMaisVendidos: {
    produto_id: string;
    nome: string;
    quantidade: number;
    total_gerado: number;
  }[];
  ultimasVendas: Venda[];
}

// =============================================================================
// ETAPA 3: PDV + DELIVERY (LOJA ONLINE, BAIRROS, EXCEÇÕES DE RUA E PEDIDOS)
// =============================================================================
export type TipoEntregaDelivery = 'ENTREGA' | 'RETIRADA';

export type StatusPedidoDelivery =
  | 'NOVO'
  | 'EM_SEPARACAO'
  | 'SAIU_ENTREGA'
  | 'PRONTO_RETIRADA'
  | 'CONCLUIDO'
  | 'CANCELADO';

export interface ExcecaoRuaDelivery {
  id: string;
  bairro_id: string;
  nome_rua: string;
  taxa_entrega: number;
  ativo: boolean;
  observacao?: string;
  created_at?: string;
}

export interface BairroDelivery {
  id: string;
  nome_bairro: string;
  taxa_entrega: number;
  tempo_estimado: string;
  ativo: boolean;
  excecoes_rua?: ExcecaoRuaDelivery[];
  created_at?: string;
}

export interface ConfiguracaoDelivery {
  id?: string;
  loja_aberta: boolean;
  aceita_retirada: boolean;
  pedido_minimo: number;
  tempo_retirada: string;
  whatsapp_loja: string;
  mensagem_boas_vindas: string;
  chave_pix?: string;
}

export interface ProdutoLojaPublica {
  id: string;
  nome: string;
  categoria: string;
  preco_venda: number;
  unidade: string;
  estoque_disponivel: number;
}

export interface ItemPedidoDelivery {
  id?: string;
  pedido_id?: string;
  produto_id: string;
  nome_produto: string;
  unidade: string;
  quantidade: number;
  preco_unitario: number;
  subtotal: number;
}

export interface PedidoDelivery {
  id: string;
  numero_pedido: number;
  codigo_acompanhamento: string;
  tipo_entrega: TipoEntregaDelivery;
  status: StatusPedidoDelivery;
  cliente_nome: string;
  cliente_telefone: string;
  bairro_id?: string | null;
  bairro_nome?: string;
  endereco_rua?: string;
  endereco_numero?: string;
  endereco_complemento?: string;
  ponto_referencia?: string;
  taxa_entrega: number;
  regra_taxa_aplicada?: string;
  subtotal_produtos: number;
  total_pedido: number;
  forma_pagamento: FormaPagamento;
  troco_para?: number | null;
  observacoes?: string;
  motivo_cancelamento?: string;
  venda_id?: string | null;
  itens: ItemPedidoDelivery[];
  created_at: string;
  updated_at?: string;
}

