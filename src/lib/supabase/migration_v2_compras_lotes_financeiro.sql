-- ==============================================================================
-- MERCADINHO PARANAGUÁ - MIGRAÇÃO ETAPA 2 (COMPRAS/NF-e, LOTES/VALIDADE E FINANCEIRO)
-- Execute este script no SQL Editor do projeto Supabase já existente.
-- Mantém todas as proteções RLS (authenticated), search_path e permissões seguras.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ------------------------------------------------------------------------------
-- 1. Tabela: fornecedores
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fornecedores (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    razao_social VARCHAR(200) NOT NULL,
    nome_fantasia VARCHAR(200) NOT NULL,
    cnpj VARCHAR(30) NOT NULL UNIQUE,
    inscricao_estadual VARCHAR(40),
    telefone VARCHAR(40),
    email VARCHAR(150),
    endereco VARCHAR(255),
    observacoes TEXT,
    ativo BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fornecedores_cnpj ON public.fornecedores(cnpj);
CREATE INDEX IF NOT EXISTS idx_fornecedores_nome ON public.fornecedores(nome_fantasia);

-- ------------------------------------------------------------------------------
-- 2. Tabela: compras (Notas Fiscais de Entrada / NF-e XML)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.compras (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    numero_nota VARCHAR(50) NOT NULL,
    serie_nota VARCHAR(20) DEFAULT '1',
    chave_nfe VARCHAR(60) UNIQUE,
    fornecedor_id UUID REFERENCES public.fornecedores(id) ON DELETE SET NULL,
    fornecedor_nome VARCHAR(200) NOT NULL,
    fornecedor_cnpj VARCHAR(30),
    data_emissao DATE NOT NULL DEFAULT CURRENT_DATE,
    data_entrada TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    valor_produtos NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (valor_produtos >= 0),
    valor_frete NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (valor_frete >= 0),
    valor_desconto NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (valor_desconto >= 0),
    valor_total NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (valor_total >= 0),
    status VARCHAR(20) NOT NULL DEFAULT 'CONCLUIDA' CHECK (status IN ('CONCLUIDA', 'CANCELADA')),
    operador_id UUID DEFAULT auth.uid(),
    operador_nome VARCHAR(100) NOT NULL DEFAULT 'Operador',
    observacoes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_compras_data ON public.compras(data_entrada DESC);
CREATE INDEX IF NOT EXISTS idx_compras_fornecedor ON public.compras(fornecedor_id);
CREATE INDEX IF NOT EXISTS idx_compras_chave_nfe ON public.compras(chave_nfe);

-- ------------------------------------------------------------------------------
-- 3. Tabela: itens_compra
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.itens_compra (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    compra_id UUID NOT NULL REFERENCES public.compras(id) ON DELETE CASCADE,
    produto_id UUID NOT NULL REFERENCES public.produtos(id) ON DELETE RESTRICT,
    codigo_fornecedor VARCHAR(60),
    codigo_barras VARCHAR(50) NOT NULL,
    nome_produto VARCHAR(255) NOT NULL,
    ncm VARCHAR(20),
    unidade VARCHAR(10) NOT NULL DEFAULT 'UN',
    quantidade NUMERIC(10,3) NOT NULL CHECK (quantidade > 0),
    preco_unitario NUMERIC(10,4) NOT NULL CHECK (preco_unitario >= 0),
    subtotal NUMERIC(12,2) NOT NULL CHECK (subtotal >= 0),
    numero_lote VARCHAR(60),
    data_validade DATE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_itens_compra_compra_id ON public.itens_compra(compra_id);
CREATE INDEX IF NOT EXISTS idx_itens_compra_produto_id ON public.itens_compra(produto_id);

-- ------------------------------------------------------------------------------
-- 4. Tabela: lotes_produtos (Controle de Lotes e Validade por Fornecedor)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lotes_produtos (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    produto_id UUID NOT NULL REFERENCES public.produtos(id) ON DELETE CASCADE,
    fornecedor_id UUID REFERENCES public.fornecedores(id) ON DELETE SET NULL,
    compra_id UUID REFERENCES public.compras(id) ON DELETE SET NULL,
    numero_lote VARCHAR(60) NOT NULL,
    data_fabricacao DATE,
    data_validade DATE NOT NULL,
    quantidade_inicial NUMERIC(10,3) NOT NULL CHECK (quantidade_inicial >= 0),
    quantidade_atual NUMERIC(10,3) NOT NULL CHECK (quantidade_atual >= 0),
    preco_custo_lote NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (preco_custo_lote >= 0),
    observacoes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lotes_produto_id ON public.lotes_produtos(produto_id);
CREATE INDEX IF NOT EXISTS idx_lotes_fornecedor_id ON public.lotes_produtos(fornecedor_id);
CREATE INDEX IF NOT EXISTS idx_lotes_validade ON public.lotes_produtos(data_validade ASC);

-- ------------------------------------------------------------------------------
-- 5. Tabela: contas_financeiras (Contas a Pagar e Contas a Receber)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.contas_financeiras (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tipo VARCHAR(15) NOT NULL CHECK (tipo IN ('PAGAR', 'RECEBER')),
    descricao VARCHAR(255) NOT NULL,
    categoria VARCHAR(80) NOT NULL DEFAULT 'Operacional',
    pessoa_nome VARCHAR(200) NOT NULL,
    fornecedor_id UUID REFERENCES public.fornecedores(id) ON DELETE SET NULL,
    venda_id UUID REFERENCES public.vendas(id) ON DELETE SET NULL,
    compra_id UUID REFERENCES public.compras(id) ON DELETE SET NULL,
    numero_documento VARCHAR(60),
    data_emissao DATE NOT NULL DEFAULT CURRENT_DATE,
    data_vencimento DATE NOT NULL,
    data_pagamento DATE,
    valor_original NUMERIC(12,2) NOT NULL CHECK (valor_original >= 0),
    valor_pago NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (valor_pago >= 0),
    forma_pagamento VARCHAR(30) CHECK (forma_pagamento IN ('DINHEIRO', 'PIX', 'DEBITO', 'CREDITO', 'BOLETO', 'TRANSFERENCIA')),
    status VARCHAR(20) NOT NULL DEFAULT 'PENDENTE' CHECK (status IN ('PENDENTE', 'PAGO', 'ATRASADO', 'CANCELADO')),
    observacoes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_contas_tipo ON public.contas_financeiras(tipo);
CREATE INDEX IF NOT EXISTS idx_contas_status ON public.contas_financeiras(status);
CREATE INDEX IF NOT EXISTS idx_contas_vencimento ON public.contas_financeiras(data_vencimento ASC);

-- ------------------------------------------------------------------------------
-- 6. Tabela: movimentacoes_caixa (Fluxo de Caixa Completo)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.movimentacoes_caixa (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tipo VARCHAR(15) NOT NULL CHECK (tipo IN ('ENTRADA', 'SAIDA')),
    origem VARCHAR(30) NOT NULL CHECK (origem IN ('VENDA_PDV', 'CONTA_PAGAR', 'CONTA_RECEBER', 'COMPRA', 'SANGRIA', 'SUPRIMENTO', 'OUTROS')),
    descricao VARCHAR(255) NOT NULL,
    forma_pagamento VARCHAR(30) NOT NULL DEFAULT 'DINHEIRO' CHECK (forma_pagamento IN ('DINHEIRO', 'PIX', 'DEBITO', 'CREDITO', 'BOLETO', 'TRANSFERENCIA')),
    valor NUMERIC(12,2) NOT NULL CHECK (valor >= 0),
    data_movimentacao TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    conta_id UUID REFERENCES public.contas_financeiras(id) ON DELETE SET NULL,
    venda_id UUID REFERENCES public.vendas(id) ON DELETE SET NULL,
    compra_id UUID REFERENCES public.compras(id) ON DELETE SET NULL,
    operador_id UUID DEFAULT auth.uid(),
    operador_nome VARCHAR(100) NOT NULL DEFAULT 'Caixa 01',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mov_caixa_data ON public.movimentacoes_caixa(data_movimentacao DESC);
CREATE INDEX IF NOT EXISTS idx_mov_caixa_tipo ON public.movimentacoes_caixa(tipo);
CREATE INDEX IF NOT EXISTS idx_mov_caixa_origem ON public.movimentacoes_caixa(origem);

-- ------------------------------------------------------------------------------
-- 7. FUNÇÃO TRANSACIONAL: registrar_compra_transacional
-- Registra NF-e/Compra, atualiza estoque/custo, gera lotes e conta a pagar
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.registrar_compra_transacional(
    p_compra JSONB,
    p_itens JSONB,
    p_conta JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_compra_id UUID;
    v_fornecedor_id UUID;
    v_item JSONB;
    v_produto_id UUID;
    v_qtd NUMERIC(10,3);
    v_preco_unit NUMERIC(10,4);
    v_subtotal NUMERIC(12,2);
    v_estoque_atual NUMERIC(10,3);
    v_novo_estoque NUMERIC(10,3);
    v_lote VARCHAR(60);
    v_validade DATE;
    v_forma_pgto VARCHAR(30);
    v_conta_id UUID;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Acesso negado: autenticação obrigatória para registrar compras.';
    END IF;

    -- Verificar chave NF-e duplicada
    IF COALESCE(p_compra->>'chave_nfe', '') <> '' THEN
        IF EXISTS (SELECT 1 FROM public.compras WHERE chave_nfe = p_compra->>'chave_nfe' AND status = 'CONCLUIDA') THEN
            RAISE EXCEPTION 'Esta NF-e (chave %) já foi importada anteriormente.', p_compra->>'chave_nfe';
        END IF;
    END IF;

    v_fornecedor_id := NULLIF(p_compra->>'fornecedor_id', '')::UUID;

    -- Inserir compra
    INSERT INTO public.compras (
        numero_nota,
        serie_nota,
        chave_nfe,
        fornecedor_id,
        fornecedor_nome,
        fornecedor_cnpj,
        data_emissao,
        data_entrada,
        valor_produtos,
        valor_frete,
        valor_desconto,
        valor_total,
        status,
        operador_id,
        operador_nome,
        observacoes
    ) VALUES (
        p_compra->>'numero_nota',
        COALESCE(NULLIF(p_compra->>'serie_nota', ''), '1'),
        NULLIF(p_compra->>'chave_nfe', ''),
        v_fornecedor_id,
        p_compra->>'fornecedor_nome',
        p_compra->>'fornecedor_cnpj',
        COALESCE(NULLIF(p_compra->>'data_emissao', '')::DATE, CURRENT_DATE),
        NOW(),
        COALESCE((p_compra->>'valor_produtos')::NUMERIC, 0.00),
        COALESCE((p_compra->>'valor_frete')::NUMERIC, 0.00),
        COALESCE((p_compra->>'valor_desconto')::NUMERIC, 0.00),
        (p_compra->>'valor_total')::NUMERIC,
        'CONCLUIDA',
        auth.uid(),
        COALESCE(p_compra->>'operador_nome', 'Operador'),
        p_compra->>'observacoes'
    )
    RETURNING id INTO v_compra_id;

    -- Processar itens
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_itens)
    LOOP
        v_produto_id := (v_item->>'produto_id')::UUID;
        v_qtd := (v_item->>'quantidade')::NUMERIC;
        v_preco_unit := (v_item->>'preco_unitario')::NUMERIC;
        v_subtotal := (v_item->>'subtotal')::NUMERIC;
        v_lote := NULLIF(TRIM(COALESCE(v_item->>'numero_lote', '')), '');
        v_validade := NULLIF(TRIM(COALESCE(v_item->>'data_validade', '')), '')::DATE;

        SELECT estoque_atual INTO v_estoque_atual
        FROM public.produtos
        WHERE id = v_produto_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Produto com ID % não encontrado.', v_produto_id;
        END IF;

        v_novo_estoque := v_estoque_atual + v_qtd;

        -- Atualizar estoque e preço de custo do produto
        UPDATE public.produtos
        SET estoque_atual = v_novo_estoque,
            preco_custo = CASE WHEN v_preco_unit > 0 THEN ROUND(v_preco_unit, 2) ELSE preco_custo END,
            preco_venda = CASE
                WHEN NULLIF(v_item->>'novo_preco_venda', '')::NUMERIC > 0
                THEN ROUND((v_item->>'novo_preco_venda')::NUMERIC, 2)
                ELSE preco_venda
            END,
            updated_at = NOW()
        WHERE id = v_produto_id;

        -- Inserir item da compra
        INSERT INTO public.itens_compra (
            compra_id, produto_id, codigo_fornecedor, codigo_barras, nome_produto,
            ncm, unidade, quantidade, preco_unitario, subtotal, numero_lote, data_validade
        ) VALUES (
            v_compra_id,
            v_produto_id,
            v_item->>'codigo_fornecedor',
            v_item->>'codigo_barras',
            v_item->>'nome_produto',
            v_item->>'ncm',
            COALESCE(v_item->>'unidade', 'UN'),
            v_qtd,
            v_preco_unit,
            v_subtotal,
            v_lote,
            v_validade
        );

        -- Registrar movimentação de estoque
        INSERT INTO public.movimentacoes_estoque (
            produto_id, tipo, quantidade, estoque_anterior, estoque_posterior, motivo
        ) VALUES (
            v_produto_id,
            'ENTRADA',
            v_qtd,
            v_estoque_atual,
            v_novo_estoque,
            'Compra NF ' || (p_compra->>'numero_nota') || ' - ' || (p_compra->>'fornecedor_nome')
        );

        -- Criar lote se informada validade ou lote
        IF v_validade IS NOT NULL THEN
            INSERT INTO public.lotes_produtos (
                produto_id, fornecedor_id, compra_id, numero_lote,
                data_validade, quantidade_inicial, quantidade_atual, preco_custo_lote
            ) VALUES (
                v_produto_id,
                v_fornecedor_id,
                v_compra_id,
                COALESCE(v_lote, 'NF-' || (p_compra->>'numero_nota')),
                v_validade,
                v_qtd,
                v_qtd,
                ROUND(v_preco_unit, 2)
            );
        END IF;
    END LOOP;

    -- Gerar Conta a Pagar ou Saída imediata se solicitado
    IF p_conta IS NOT NULL AND (p_conta->>'gerar_conta')::BOOLEAN = true THEN
        v_forma_pgto := COALESCE(NULLIF(p_conta->>'forma_pagamento', ''), 'BOLETO');
        IF COALESCE((p_conta->>'ja_pago')::BOOLEAN, false) = true THEN
            INSERT INTO public.contas_financeiras (
                tipo, descricao, categoria, pessoa_nome, fornecedor_id, compra_id,
                numero_documento, data_emissao, data_vencimento, data_pagamento,
                valor_original, valor_pago, forma_pagamento, status
            ) VALUES (
                'PAGAR',
                'Compra NF ' || (p_compra->>'numero_nota') || ' - ' || (p_compra->>'fornecedor_nome'),
                'Compra de Mercadorias',
                p_compra->>'fornecedor_nome',
                v_fornecedor_id,
                v_compra_id,
                p_compra->>'numero_nota',
                COALESCE(NULLIF(p_compra->>'data_emissao', '')::DATE, CURRENT_DATE),
                COALESCE(NULLIF(p_conta->>'data_vencimento', '')::DATE, CURRENT_DATE),
                CURRENT_DATE,
                (p_compra->>'valor_total')::NUMERIC,
                (p_compra->>'valor_total')::NUMERIC,
                v_forma_pgto,
                'PAGO'
            ) RETURNING id INTO v_conta_id;

            INSERT INTO public.movimentacoes_caixa (
                tipo, origem, descricao, forma_pagamento, valor,
                data_movimentacao, conta_id, compra_id, operador_id, operador_nome
            ) VALUES (
                'SAIDA',
                'COMPRA',
                'Pgto NF ' || (p_compra->>'numero_nota') || ' - ' || (p_compra->>'fornecedor_nome'),
                v_forma_pgto,
                (p_compra->>'valor_total')::NUMERIC,
                NOW(),
                v_conta_id,
                v_compra_id,
                auth.uid(),
                COALESCE(p_compra->>'operador_nome', 'Operador')
            );
        ELSE
            INSERT INTO public.contas_financeiras (
                tipo, descricao, categoria, pessoa_nome, fornecedor_id, compra_id,
                numero_documento, data_emissao, data_vencimento,
                valor_original, valor_pago, forma_pagamento, status
            ) VALUES (
                'PAGAR',
                'Compra NF ' || (p_compra->>'numero_nota') || ' - ' || (p_compra->>'fornecedor_nome'),
                'Compra de Mercadorias',
                p_compra->>'fornecedor_nome',
                v_fornecedor_id,
                v_compra_id,
                p_compra->>'numero_nota',
                COALESCE(NULLIF(p_compra->>'data_emissao', '')::DATE, CURRENT_DATE),
                COALESCE(NULLIF(p_conta->>'data_vencimento', '')::DATE, CURRENT_DATE + INTERVAL '30 days'),
                (p_compra->>'valor_total')::NUMERIC,
                0.00,
                v_forma_pgto,
                'PENDENTE'
            );
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'compra_id', v_compra_id
    );
END;
$$;

-- ------------------------------------------------------------------------------
-- 8. FUNÇÃO TRANSACIONAL: baixar_conta_financeira_transacional
-- Quita conta a pagar/receber e lança automaticamente no fluxo de caixa
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.baixar_conta_financeira_transacional(
    p_conta_id UUID,
    p_valor_pago NUMERIC,
    p_forma_pagamento VARCHAR,
    p_data_pagamento DATE DEFAULT CURRENT_DATE,
    p_operador_nome VARCHAR DEFAULT 'Operador'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_conta RECORD;
    v_tipo_caixa VARCHAR(15);
    v_origem_caixa VARCHAR(30);
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Acesso negado: autenticação obrigatória.';
    END IF;

    SELECT * INTO v_conta FROM public.contas_financeiras WHERE id = p_conta_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Conta financeira não encontrada.';
    END IF;
    IF v_conta.status = 'PAGO' THEN
        RAISE EXCEPTION 'Esta conta já foi baixada.';
    END IF;
    IF v_conta.status = 'CANCELADO' THEN
        RAISE EXCEPTION 'Esta conta está cancelada.';
    END IF;

    UPDATE public.contas_financeiras
    SET status = 'PAGO',
        valor_pago = p_valor_pago,
        forma_pagamento = p_forma_pagamento,
        data_pagamento = p_data_pagamento,
        updated_at = NOW()
    WHERE id = p_conta_id;

    IF v_conta.tipo = 'RECEBER' THEN
        v_tipo_caixa := 'ENTRADA';
        v_origem_caixa := 'CONTA_RECEBER';
    ELSE
        v_tipo_caixa := 'SAIDA';
        v_origem_caixa := 'CONTA_PAGAR';
    END IF;

    INSERT INTO public.movimentacoes_caixa (
        tipo, origem, descricao, forma_pagamento, valor,
        data_movimentacao, conta_id, compra_id, venda_id, operador_id, operador_nome
    ) VALUES (
        v_tipo_caixa,
        v_origem_caixa,
        v_conta.descricao || ' (' || v_conta.pessoa_nome || ')',
        p_forma_pagamento,
        p_valor_pago,
        NOW(),
        p_conta_id,
        v_conta.compra_id,
        v_conta.venda_id,
        auth.uid(),
        COALESCE(p_operador_nome, 'Operador')
    );

    RETURN jsonb_build_object('success', true, 'conta_id', p_conta_id);
END;
$$;

-- ------------------------------------------------------------------------------
-- 9. ATUALIZAR finalizar_venda_transacional e cancelar_venda_transacional
-- Para também baixar lotes (FEFO) e alimentar movimentacoes_caixa automaticamente
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.finalizar_venda_transacional(
    p_venda JSONB,
    p_itens JSONB,
    p_pagamentos JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_venda_id UUID;
    v_numero_venda BIGINT;
    v_item JSONB;
    v_pagamento JSONB;
    v_produto_id UUID;
    v_qtd NUMERIC(10,3);
    v_qtd_restante NUMERIC(10,3);
    v_lote RECORD;
    v_deduzir NUMERIC(10,3);
    v_preco NUMERIC(10,2);
    v_subtotal NUMERIC(10,2);
    v_cod_barras VARCHAR(50);
    v_nome_prod VARCHAR(255);
    v_estoque_atual NUMERIC(10,3);
    v_novo_estoque NUMERIC(10,3);
    v_forma_pgto VARCHAR(30);
    v_total_liquido NUMERIC(10,2);
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Acesso negado: autenticação obrigatória para registrar vendas.';
    END IF;

    v_total_liquido := (p_venda->>'total_liquido')::NUMERIC;

    INSERT INTO public.vendas (
        total_bruto, desconto, total_liquido, status, operador_id, operador_nome, observacoes, data_venda
    ) VALUES (
        (p_venda->>'total_bruto')::NUMERIC,
        COALESCE((p_venda->>'desconto')::NUMERIC, 0.00),
        v_total_liquido,
        'CONCLUIDA',
        auth.uid(),
        COALESCE(p_venda->>'operador_nome', 'Caixa 01'),
        p_venda->>'observacoes',
        NOW()
    )
    RETURNING id, numero_venda INTO v_venda_id, v_numero_venda;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_itens)
    LOOP
        v_produto_id := (v_item->>'produto_id')::UUID;
        v_qtd := (v_item->>'quantidade')::NUMERIC;
        v_preco := (v_item->>'preco_unitario')::NUMERIC;
        v_subtotal := (v_item->>'subtotal')::NUMERIC;
        v_cod_barras := v_item->>'codigo_barras';
        v_nome_prod := v_item->>'nome_produto';

        SELECT estoque_atual INTO v_estoque_atual
        FROM public.produtos
        WHERE id = v_produto_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Produto com ID % não foi encontrado.', v_produto_id;
        END IF;

        v_novo_estoque := v_estoque_atual - v_qtd;

        UPDATE public.produtos
        SET estoque_atual = v_novo_estoque, updated_at = NOW()
        WHERE id = v_produto_id;

        -- Baixa automática de lotes pela ordem FEFO (vencimento mais próximo primeiro)
        v_qtd_restante := v_qtd;
        FOR v_lote IN
            SELECT id, quantidade_atual
            FROM public.lotes_produtos
            WHERE produto_id = v_produto_id AND quantidade_atual > 0
            ORDER BY data_validade ASC, created_at ASC
            FOR UPDATE
        LOOP
            EXIT WHEN v_qtd_restante <= 0;
            v_deduzir := LEAST(v_lote.quantidade_atual, v_qtd_restante);
            UPDATE public.lotes_produtos
            SET quantidade_atual = quantidade_atual - v_deduzir, updated_at = NOW()
            WHERE id = v_lote.id;
            v_qtd_restante := v_qtd_restante - v_deduzir;
        END LOOP;

        INSERT INTO public.itens_venda (
            venda_id, produto_id, codigo_barras, nome_produto, quantidade, preco_unitario, subtotal
        ) VALUES (
            v_venda_id, v_produto_id, v_cod_barras, v_nome_prod, v_qtd, v_preco, v_subtotal
        );

        INSERT INTO public.movimentacoes_estoque (
            produto_id, tipo, quantidade, estoque_anterior, estoque_posterior, motivo, venda_id
        ) VALUES (
            v_produto_id, 'SAIDA_VENDA', v_qtd, v_estoque_atual, v_novo_estoque, 'Venda #' || v_numero_venda, v_venda_id
        );
    END LOOP;

    v_forma_pgto := 'DINHEIRO';
    FOR v_pagamento IN SELECT * FROM jsonb_array_elements(p_pagamentos)
    LOOP
        v_forma_pgto := v_pagamento->>'forma_pagamento';
        INSERT INTO public.pagamentos_venda (
            venda_id, forma_pagamento, valor_pago, troco
        ) VALUES (
            v_venda_id,
            v_forma_pgto,
            (v_pagamento->>'valor_pago')::NUMERIC,
            COALESCE((v_pagamento->>'troco')::NUMERIC, 0.00)
        );
    END LOOP;

    -- Registrar entrada automática no Fluxo de Caixa
    INSERT INTO public.movimentacoes_caixa (
        tipo, origem, descricao, forma_pagamento, valor, data_movimentacao,
        venda_id, operador_id, operador_nome
    ) VALUES (
        'ENTRADA',
        'VENDA_PDV',
        'Venda PDV #' || v_numero_venda,
        v_forma_pgto,
        v_total_liquido,
        NOW(),
        v_venda_id,
        auth.uid(),
        COALESCE(p_venda->>'operador_nome', 'Caixa 01')
    );

    RETURN jsonb_build_object(
        'success', true,
        'venda_id', v_venda_id,
        'numero_venda', v_numero_venda,
        'total_liquido', v_total_liquido
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.cancelar_venda_transacional(
    p_venda_id UUID,
    p_motivo TEXT DEFAULT 'Cancelamento solicitado pelo operador'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_venda RECORD;
    v_item RECORD;
    v_estoque_atual NUMERIC(10,3);
    v_novo_estoque NUMERIC(10,3);
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Acesso negado: autenticação obrigatória para cancelar vendas.';
    END IF;

    SELECT * INTO v_venda FROM public.vendas WHERE id = p_venda_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Venda não encontrada.'; END IF;
    IF v_venda.status = 'CANCELADA' THEN RAISE EXCEPTION 'Esta venda já está cancelada.'; END IF;

    UPDATE public.vendas
    SET status = 'CANCELADA',
        observacoes = COALESCE(observacoes, '') || ' [CANCELADA: ' || p_motivo || ']'
    WHERE id = p_venda_id;

    FOR v_item IN SELECT * FROM public.itens_venda WHERE venda_id = p_venda_id
    LOOP
        SELECT estoque_atual INTO v_estoque_atual FROM public.produtos WHERE id = v_item.produto_id FOR UPDATE;
        IF FOUND THEN
            v_novo_estoque := v_estoque_atual + v_item.quantidade;
            UPDATE public.produtos SET estoque_atual = v_novo_estoque, updated_at = NOW() WHERE id = v_item.produto_id;
            INSERT INTO public.movimentacoes_estoque (
                produto_id, tipo, quantidade, estoque_anterior, estoque_posterior, motivo, venda_id
            ) VALUES (
                v_item.produto_id, 'ENTRADA', v_item.quantidade, v_estoque_atual, v_novo_estoque, 'Estorno Venda #' || v_venda.numero_venda || ': ' || p_motivo, p_venda_id
            );
        END IF;
    END LOOP;

    -- Estorno no Fluxo de Caixa
    INSERT INTO public.movimentacoes_caixa (
        tipo, origem, descricao, forma_pagamento, valor, data_movimentacao,
        venda_id, operador_id, operador_nome
    ) VALUES (
        'SAIDA',
        'VENDA_PDV',
        'Estorno Venda PDV #' || v_venda.numero_venda,
        'DINHEIRO',
        v_venda.total_liquido,
        NOW(),
        p_venda_id,
        auth.uid(),
        COALESCE(v_venda.operador_nome, 'Operador')
    );

    RETURN jsonb_build_object('success', true, 'venda_id', p_venda_id, 'status', 'CANCELADA');
END;
$$;

-- ------------------------------------------------------------------------------
-- 10. PERMISSÕES E RLS (RESTRITAS A AUTHENTICATED)
-- ------------------------------------------------------------------------------
REVOKE ALL ON public.fornecedores FROM PUBLIC, anon;
REVOKE ALL ON public.compras FROM PUBLIC, anon;
REVOKE ALL ON public.itens_compra FROM PUBLIC, anon;
REVOKE ALL ON public.lotes_produtos FROM PUBLIC, anon;
REVOKE ALL ON public.contas_financeiras FROM PUBLIC, anon;
REVOKE ALL ON public.movimentacoes_caixa FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.fornecedores TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.compras TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.itens_compra TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lotes_produtos TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contas_financeiras TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.movimentacoes_caixa TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

REVOKE ALL ON FUNCTION public.registrar_compra_transacional(JSONB, JSONB, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.baixar_conta_financeira_transacional(UUID, NUMERIC, VARCHAR, DATE, VARCHAR) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.finalizar_venda_transacional(JSONB, JSONB, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancelar_venda_transacional(UUID, TEXT) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.registrar_compra_transacional(JSONB, JSONB, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.baixar_conta_financeira_transacional(UUID, NUMERIC, VARCHAR, DATE, VARCHAR) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finalizar_venda_transacional(JSONB, JSONB, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancelar_venda_transacional(UUID, TEXT) TO authenticated;

ALTER TABLE public.fornecedores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.compras ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.itens_compra ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lotes_produtos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contas_financeiras ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.movimentacoes_caixa ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated access to fornecedores" ON public.fornecedores;
CREATE POLICY "Authenticated access to fornecedores"
    ON public.fornecedores FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated access to compras" ON public.compras;
CREATE POLICY "Authenticated access to compras"
    ON public.compras FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated access to itens_compra" ON public.itens_compra;
CREATE POLICY "Authenticated access to itens_compra"
    ON public.itens_compra FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated access to lotes_produtos" ON public.lotes_produtos;
CREATE POLICY "Authenticated access to lotes_produtos"
    ON public.lotes_produtos FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated access to contas_financeiras" ON public.contas_financeiras;
CREATE POLICY "Authenticated access to contas_financeiras"
    ON public.contas_financeiras FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated access to movimentacoes_caixa" ON public.movimentacoes_caixa;
CREATE POLICY "Authenticated access to movimentacoes_caixa"
    ON public.movimentacoes_caixa FOR ALL TO authenticated USING (true) WITH CHECK (true);
