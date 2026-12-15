-- ==============================================================================
-- MERCADINHO PARANAGUÁ - MIGRAÇÃO ETAPA 3 (PDV + DELIVERY / LOJA ONLINE)
-- Execute este script no SQL Editor do projeto Supabase já existente.
-- Mantém RLS restrita a authenticated nas tabelas internas e expõe apenas
-- funções RPC seguras (SECURITY DEFINER) para a vitrine pública sem login.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ------------------------------------------------------------------------------
-- 1. Tabela: configuracoes_delivery
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.configuracoes_delivery (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    loja_aberta BOOLEAN NOT NULL DEFAULT true,
    aceita_retirada BOOLEAN NOT NULL DEFAULT true,
    pedido_minimo NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (pedido_minimo >= 0),
    tempo_retirada VARCHAR(60) NOT NULL DEFAULT '15 a 25 min',
    whatsapp_loja VARCHAR(40) NOT NULL DEFAULT '',
    mensagem_boas_vindas VARCHAR(255) NOT NULL DEFAULT 'Faça seu pedido online e receba em casa ou retire no mercadinho!',
    chave_pix VARCHAR(150) DEFAULT '',
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 2. Tabela: bairros_delivery (Bairros atendidos + trava para não cadastrados)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bairros_delivery (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    nome_bairro VARCHAR(150) NOT NULL UNIQUE,
    taxa_entrega NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (taxa_entrega >= 0),
    tempo_estimado VARCHAR(60) NOT NULL DEFAULT '30 a 45 min',
    ativo BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bairros_delivery_ativo ON public.bairros_delivery(ativo);

-- ------------------------------------------------------------------------------
-- 3. Tabela: excecoes_rua_delivery (Exceção de taxa por rua dentro do bairro)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.excecoes_rua_delivery (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    bairro_id UUID NOT NULL REFERENCES public.bairros_delivery(id) ON DELETE CASCADE,
    nome_rua VARCHAR(200) NOT NULL,
    taxa_entrega NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (taxa_entrega >= 0),
    ativo BOOLEAN NOT NULL DEFAULT true,
    observacao VARCHAR(200),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_excecoes_rua_bairro ON public.excecoes_rua_delivery(bairro_id);

-- ------------------------------------------------------------------------------
-- 4. Tabela: pedidos_delivery & itens_pedido_delivery
-- ------------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.seq_numero_pedido_delivery START 1001;

CREATE TABLE IF NOT EXISTS public.pedidos_delivery (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    numero_pedido BIGINT NOT NULL DEFAULT nextval('public.seq_numero_pedido_delivery') UNIQUE,
    codigo_acompanhamento VARCHAR(32) NOT NULL,
    tipo_entrega VARCHAR(20) NOT NULL CHECK (tipo_entrega IN ('ENTREGA', 'RETIRADA')),
    status VARCHAR(30) NOT NULL DEFAULT 'NOVO' CHECK (status IN ('NOVO', 'EM_SEPARACAO', 'SAIU_ENTREGA', 'PRONTO_RETIRADA', 'CONCLUIDO', 'CANCELADO')),
    cliente_nome VARCHAR(160) NOT NULL,
    cliente_telefone VARCHAR(40) NOT NULL,
    bairro_id UUID REFERENCES public.bairros_delivery(id) ON DELETE SET NULL,
    bairro_nome VARCHAR(150),
    endereco_rua VARCHAR(200),
    endereco_numero VARCHAR(40),
    endereco_complemento VARCHAR(120),
    ponto_referencia VARCHAR(200),
    taxa_entrega NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (taxa_entrega >= 0),
    regra_taxa_aplicada VARCHAR(200),
    subtotal_produtos NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (subtotal_produtos >= 0),
    total_pedido NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (total_pedido >= 0),
    forma_pagamento VARCHAR(30) NOT NULL CHECK (forma_pagamento IN ('DINHEIRO', 'PIX', 'DEBITO', 'CREDITO')),
    troco_para NUMERIC(10,2),
    observacoes TEXT,
    motivo_cancelamento TEXT,
    venda_id UUID REFERENCES public.vendas(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pedidos_delivery_status ON public.pedidos_delivery(status);
CREATE INDEX IF NOT EXISTS idx_pedidos_delivery_created ON public.pedidos_delivery(created_at DESC);

CREATE TABLE IF NOT EXISTS public.itens_pedido_delivery (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    pedido_id UUID NOT NULL REFERENCES public.pedidos_delivery(id) ON DELETE CASCADE,
    produto_id UUID NOT NULL REFERENCES public.produtos(id) ON DELETE RESTRICT,
    nome_produto VARCHAR(255) NOT NULL,
    unidade VARCHAR(15) NOT NULL DEFAULT 'UN',
    quantidade NUMERIC(10,3) NOT NULL CHECK (quantidade > 0),
    preco_unitario NUMERIC(10,2) NOT NULL CHECK (preco_unitario >= 0),
    subtotal NUMERIC(12,2) NOT NULL CHECK (subtotal >= 0),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_itens_pedido_delivery_pedido ON public.itens_pedido_delivery(pedido_id);

-- ------------------------------------------------------------------------------
-- 5. Função auxiliar de normalização de texto para matching de ruas
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.normalizar_texto_delivery(p_texto TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
    SELECT TRIM(
        REGEXP_REPLACE(
            TRANSLATE(
                LOWER(COALESCE(p_texto, '')),
                'áàâãäéèêëíìîïóòôõöúùûüçñ',
                'aaaaaeeeeiiiiooooouuuucn'
            ),
            '\s+',
            ' ',
            'g'
        )
    );
$$;

-- ------------------------------------------------------------------------------
-- 6. RPC PÚBLICA: obter_catalogo_loja_publico
-- Retorna APENAS dados públicos seguros da vitrine (sem custo, fornecedor ou dados privados)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.obter_catalogo_loja_publico()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_loja JSONB;
    v_cfg JSONB;
    v_bairros JSONB;
    v_produtos JSONB;
BEGIN
    SELECT jsonb_build_object(
        'nome_fantasia', COALESCE(nome_fantasia, 'Mercadinho Paranaguá'),
        'telefone', COALESCE(telefone, ''),
        'endereco', COALESCE(endereco, ''),
        'cidade_uf', COALESCE(cidade_uf, '')
    )
    INTO v_loja
    FROM public.configuracoes_loja
    LIMIT 1;

    IF v_loja IS NULL THEN
        v_loja := jsonb_build_object(
            'nome_fantasia', 'Mercadinho Paranaguá',
            'telefone', '',
            'endereco', '',
            'cidade_uf', ''
        );
    END IF;

    SELECT jsonb_build_object(
        'loja_aberta', loja_aberta,
        'aceita_retirada', aceita_retirada,
        'pedido_minimo', pedido_minimo,
        'tempo_retirada', tempo_retirada,
        'whatsapp_loja', whatsapp_loja,
        'mensagem_boas_vindas', mensagem_boas_vindas,
        'chave_pix', COALESCE(chave_pix, '')
    )
    INTO v_cfg
    FROM public.configuracoes_delivery
    LIMIT 1;

    IF v_cfg IS NULL THEN
        v_cfg := jsonb_build_object(
            'loja_aberta', true,
            'aceita_retirada', true,
            'pedido_minimo', 0,
            'tempo_retirada', '15 a 25 min',
            'whatsapp_loja', '',
            'mensagem_boas_vindas', 'Faça seu pedido online e receba em casa ou retire no mercadinho!',
            'chave_pix', ''
        );
    END IF;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', b.id,
                'nome_bairro', b.nome_bairro,
                'taxa_entrega', b.taxa_entrega,
                'tempo_estimado', b.tempo_estimado,
                'ativo', b.ativo,
                'excecoes_rua', COALESCE((
                    SELECT jsonb_agg(
                        jsonb_build_object(
                            'id', er.id,
                            'bairro_id', er.bairro_id,
                            'nome_rua', er.nome_rua,
                            'taxa_entrega', er.taxa_entrega,
                            'ativo', er.ativo,
                            'observacao', COALESCE(er.observacao, '')
                        ) ORDER BY er.nome_rua ASC
                    )
                    FROM public.excecoes_rua_delivery er
                    WHERE er.bairro_id = b.id AND er.ativo = true
                ), '[]'::jsonb)
            ) ORDER BY b.nome_bairro ASC
        ),
        '[]'::jsonb
    )
    INTO v_bairros
    FROM public.bairros_delivery b
    WHERE b.ativo = true;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', p.id,
                'nome', p.nome,
                'categoria', p.categoria,
                'preco_venda', p.preco_venda,
                'unidade', p.unidade,
                'estoque_disponivel', GREATEST(p.estoque_atual, 0)
            ) ORDER BY p.categoria ASC, p.nome ASC
        ),
        '[]'::jsonb
    )
    INTO v_produtos
    FROM public.produtos p
    WHERE p.ativo = true AND p.estoque_atual > 0;

    RETURN jsonb_build_object(
        'loja', v_loja,
        'config', v_cfg,
        'bairros', v_bairros,
        'produtos', v_produtos
    );
END;
$$;

-- ------------------------------------------------------------------------------
-- 7. RPC PÚBLICA: criar_pedido_delivery_publico
-- Valida loja aberta, bairro atendido, exceção por rua, preços reais e estoque no servidor
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.criar_pedido_delivery_publico(
    p_pedido JSONB,
    p_itens JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_cfg RECORD;
    v_tipo_entrega VARCHAR(20);
    v_bairro RECORD;
    v_excecao RECORD;
    v_taxa_entrega NUMERIC(10,2) := 0.00;
    v_regra_taxa VARCHAR(200) := 'Retirada na loja';
    v_bairro_id UUID;
    v_bairro_nome VARCHAR(150) := NULL;
    v_rua_norm TEXT;
    v_item JSONB;
    v_prod RECORD;
    v_qtd NUMERIC(10,3);
    v_item_subtotal NUMERIC(12,2);
    v_subtotal_produtos NUMERIC(12,2) := 0.00;
    v_total_pedido NUMERIC(12,2);
    v_pedido_id UUID;
    v_numero_pedido BIGINT;
    v_codigo VARCHAR(20);
    v_forma_pgto VARCHAR(30);
    v_cliente_nome VARCHAR(160);
    v_cliente_tel VARCHAR(40);
BEGIN
    IF p_itens IS NULL OR jsonb_array_length(p_itens) = 0 THEN
        RAISE EXCEPTION 'Seu carrinho está vazio.';
    END IF;

    v_cliente_nome := TRIM(COALESCE(p_pedido->>'cliente_nome', ''));
    v_cliente_tel := TRIM(COALESCE(p_pedido->>'cliente_telefone', ''));
    IF LENGTH(v_cliente_nome) < 2 OR LENGTH(v_cliente_tel) < 8 THEN
        RAISE EXCEPTION 'Informe seu nome e telefone/WhatsApp válido para contato.';
    END IF;

    SELECT * INTO v_cfg FROM public.configuracoes_delivery LIMIT 1;
    IF FOUND AND v_cfg.loja_aberta = false THEN
        RAISE EXCEPTION 'A loja online está fechada no momento.';
    END IF;

    v_tipo_entrega := COALESCE(p_pedido->>'tipo_entrega', 'ENTREGA');
    IF v_tipo_entrega NOT IN ('ENTREGA', 'RETIRADA') THEN
        RAISE EXCEPTION 'Tipo de entrega inválido.';
    END IF;

    IF v_tipo_entrega = 'RETIRADA' AND FOUND AND v_cfg.aceita_retirada = false THEN
        RAISE EXCEPTION 'Retirada na loja está temporariamente desativada.';
    END IF;

    IF v_tipo_entrega = 'ENTREGA' THEN
        v_bairro_id := NULLIF(TRIM(COALESCE(p_pedido->>'bairro_id', '')), '')::UUID;
        IF v_bairro_id IS NULL THEN
            RAISE EXCEPTION 'Selecione um bairro atendido para entrega.';
        END IF;

        SELECT * INTO v_bairro
        FROM public.bairros_delivery
        WHERE id = v_bairro_id AND ativo = true;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Infelizmente ainda não realizamos entregas para este bairro.';
        END IF;

        IF LENGTH(TRIM(COALESCE(p_pedido->>'endereco_rua', ''))) < 3
           OR LENGTH(TRIM(COALESCE(p_pedido->>'endereco_numero', ''))) < 1 THEN
            RAISE EXCEPTION 'Informe a rua e o número para entrega.';
        END IF;

        v_bairro_nome := v_bairro.nome_bairro;
        v_taxa_entrega := v_bairro.taxa_entrega;
        v_regra_taxa := 'Taxa padrão do bairro ' || v_bairro.nome_bairro;

        -- Verificar exceção de taxa por rua dentro do bairro
        v_rua_norm := public.normalizar_texto_delivery(p_pedido->>'endereco_rua');
        SELECT * INTO v_excecao
        FROM public.excecoes_rua_delivery er
        WHERE er.bairro_id = v_bairro.id
          AND er.ativo = true
          AND (
              v_rua_norm = public.normalizar_texto_delivery(er.nome_rua)
              OR v_rua_norm LIKE '%' || public.normalizar_texto_delivery(er.nome_rua) || '%'
              OR public.normalizar_texto_delivery(er.nome_rua) LIKE '%' || v_rua_norm || '%'
          )
        ORDER BY LENGTH(er.nome_rua) DESC
        LIMIT 1;

        IF FOUND THEN
            v_taxa_entrega := v_excecao.taxa_entrega;
            v_regra_taxa := 'Exceção de rua: ' || v_excecao.nome_rua;
        END IF;
    END IF;

    v_forma_pgto := COALESCE(p_pedido->>'forma_pagamento', 'PIX');
    IF v_forma_pgto NOT IN ('DINHEIRO', 'PIX', 'DEBITO', 'CREDITO') THEN
        RAISE EXCEPTION 'Forma de pagamento inválida.';
    END IF;

    -- Calcular subtotal oficial a partir dos preços reais no banco
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_itens)
    LOOP
        v_qtd := (v_item->>'quantidade')::NUMERIC;
        IF v_qtd <= 0 THEN
            RAISE EXCEPTION 'Quantidade inválida no carrinho.';
        END IF;

        SELECT id, nome, unidade, preco_venda, estoque_atual, ativo
        INTO v_prod
        FROM public.produtos
        WHERE id = (v_item->>'produto_id')::UUID;

        IF NOT FOUND OR v_prod.ativo = false THEN
            RAISE EXCEPTION 'Um dos produtos selecionados não está mais disponível.';
        END IF;

        IF v_prod.estoque_atual < v_qtd THEN
            RAISE EXCEPTION 'Estoque insuficiente para "%" (disponível: %).', v_prod.nome, v_prod.estoque_atual;
        END IF;

        v_item_subtotal := ROUND(v_prod.preco_venda * v_qtd, 2);
        v_subtotal_produtos := v_subtotal_produtos + v_item_subtotal;
    END LOOP;

    IF v_cfg IS NOT NULL AND v_cfg.pedido_minimo > 0 AND v_subtotal_produtos < v_cfg.pedido_minimo THEN
        RAISE EXCEPTION 'O valor mínimo em produtos para pedidos online é R$ %.', REPLACE(TO_CHAR(v_cfg.pedido_minimo, 'FM999990.00'), '.', ',');
    END IF;

    v_total_pedido := v_subtotal_produtos + v_taxa_entrega;
    v_codigo := 'MP-' || UPPER(SUBSTR(REPLACE(uuid_generate_v4()::TEXT, '-', ''), 1, 16));

    INSERT INTO public.pedidos_delivery (
        codigo_acompanhamento,
        tipo_entrega,
        status,
        cliente_nome,
        cliente_telefone,
        bairro_id,
        bairro_nome,
        endereco_rua,
        endereco_numero,
        endereco_complemento,
        ponto_referencia,
        taxa_entrega,
        regra_taxa_aplicada,
        subtotal_produtos,
        total_pedido,
        forma_pagamento,
        troco_para,
        observacoes
    ) VALUES (
        v_codigo,
        v_tipo_entrega,
        'NOVO',
        v_cliente_nome,
        v_cliente_tel,
        v_bairro_id,
        v_bairro_nome,
        NULLIF(TRIM(COALESCE(p_pedido->>'endereco_rua', '')), ''),
        NULLIF(TRIM(COALESCE(p_pedido->>'endereco_numero', '')), ''),
        NULLIF(TRIM(COALESCE(p_pedido->>'endereco_complemento', '')), ''),
        NULLIF(TRIM(COALESCE(p_pedido->>'ponto_referencia', '')), ''),
        v_taxa_entrega,
        v_regra_taxa,
        v_subtotal_produtos,
        v_total_pedido,
        v_forma_pgto,
        NULLIF(TRIM(COALESCE(p_pedido->>'troco_para', '')), '')::NUMERIC,
        NULLIF(TRIM(COALESCE(p_pedido->>'observacoes', '')), '')
    )
    RETURNING id, numero_pedido INTO v_pedido_id, v_numero_pedido;

    -- Inserir os itens com preços oficiais
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_itens)
    LOOP
        v_qtd := (v_item->>'quantidade')::NUMERIC;
        SELECT id, nome, unidade, preco_venda
        INTO v_prod
        FROM public.produtos
        WHERE id = (v_item->>'produto_id')::UUID;

        v_item_subtotal := ROUND(v_prod.preco_venda * v_qtd, 2);

        INSERT INTO public.itens_pedido_delivery (
            pedido_id, produto_id, nome_produto, unidade, quantidade, preco_unitario, subtotal
        ) VALUES (
            v_pedido_id, v_prod.id, v_prod.nome, v_prod.unidade, v_qtd, v_prod.preco_venda, v_item_subtotal
        );
    END LOOP;

    RETURN jsonb_build_object(
        'success', true,
        'pedido_id', v_pedido_id,
        'numero_pedido', v_numero_pedido,
        'codigo_acompanhamento', v_codigo,
        'taxa_entrega', v_taxa_entrega,
        'regra_taxa_aplicada', v_regra_taxa,
        'subtotal_produtos', v_subtotal_produtos,
        'total_pedido', v_total_pedido,
        'status', 'NOVO'
    );
END;
$$;

-- ------------------------------------------------------------------------------
-- 8. RPC PÚBLICA: consultar_pedido_delivery_publico
-- Permite que o cliente acompanhe apenas o próprio pedido usando número + código
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.consultar_pedido_delivery_publico(
    p_numero_pedido BIGINT,
    p_codigo_acompanhamento TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_pedido RECORD;
    v_itens JSONB;
BEGIN
    SELECT * INTO v_pedido
    FROM public.pedidos_delivery
    WHERE numero_pedido = p_numero_pedido
      AND UPPER(TRIM(codigo_acompanhamento)) = UPPER(TRIM(COALESCE(p_codigo_acompanhamento, '')));

    IF NOT FOUND THEN
        RETURN jsonb_build_object('found', false);
    END IF;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'nome_produto', nome_produto,
                'unidade', unidade,
                'quantidade', quantidade,
                'preco_unitario', preco_unitario,
                'subtotal', subtotal
            )
        ),
        '[]'::jsonb
    )
    INTO v_itens
    FROM public.itens_pedido_delivery
    WHERE pedido_id = v_pedido.id;

    RETURN jsonb_build_object(
        'found', true,
        'numero_pedido', v_pedido.numero_pedido,
        'codigo_acompanhamento', v_pedido.codigo_acompanhamento,
        'status', v_pedido.status,
        'tipo_entrega', v_pedido.tipo_entrega,
        'bairro_nome', v_pedido.bairro_nome,
        'taxa_entrega', v_pedido.taxa_entrega,
        'subtotal_produtos', v_pedido.subtotal_produtos,
        'total_pedido', v_pedido.total_pedido,
        'forma_pagamento', v_pedido.forma_pagamento,
        'motivo_cancelamento', v_pedido.motivo_cancelamento,
        'created_at', v_pedido.created_at,
        'updated_at', v_pedido.updated_at,
        'itens', v_itens
    );
END;
$$;

-- ------------------------------------------------------------------------------
-- 9. RPC AUTENTICADA: concluir_pedido_delivery_transacional
-- Converte pedido Delivery em Venda oficial, baixa estoque + lotes FEFO e lança no Caixa
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.concluir_pedido_delivery_transacional(
    p_pedido_id UUID,
    p_operador_nome VARCHAR DEFAULT 'Operador'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_pedido RECORD;
    v_item RECORD;
    v_venda_id UUID;
    v_numero_venda BIGINT;
    v_estoque_atual NUMERIC(10,3);
    v_novo_estoque NUMERIC(10,3);
    v_qtd_restante NUMERIC(10,3);
    v_lote RECORD;
    v_deduzir NUMERIC(10,3);
    v_troco NUMERIC(10,2) := 0.00;
    v_valor_recebido NUMERIC(12,2);
    v_cod_barras VARCHAR(50);
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Acesso negado: autenticação obrigatória.';
    END IF;

    SELECT * INTO v_pedido FROM public.pedidos_delivery WHERE id = p_pedido_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pedido não encontrado.';
    END IF;
    IF v_pedido.status = 'CONCLUIDO' THEN
        RAISE EXCEPTION 'Este pedido já foi concluído e baixado no caixa.';
    END IF;
    IF v_pedido.status = 'CANCELADO' THEN
        RAISE EXCEPTION 'Não é possível concluir um pedido cancelado.';
    END IF;

    -- Calcular valor recebido / troco caso seja dinheiro
    IF v_pedido.forma_pagamento = 'DINHEIRO' AND v_pedido.troco_para IS NOT NULL AND v_pedido.troco_para >= v_pedido.total_pedido THEN
        v_valor_recebido := v_pedido.troco_para;
        v_troco := v_pedido.troco_para - v_pedido.total_pedido;
    ELSE
        v_valor_recebido := v_pedido.total_pedido;
        v_troco := 0.00;
    END IF;

    -- Criar venda oficial
    INSERT INTO public.vendas (
        total_bruto, desconto, total_liquido, status, operador_id, operador_nome, observacoes, data_venda
    ) VALUES (
        v_pedido.total_pedido,
        0.00,
        v_pedido.total_pedido,
        'CONCLUIDA',
        auth.uid(),
        COALESCE(p_operador_nome, 'Delivery'),
        'Pedido Delivery #' || v_pedido.numero_pedido || ' - ' || v_pedido.cliente_nome || ' (' || v_pedido.tipo_entrega || CASE WHEN v_pedido.taxa_entrega > 0 THEN ' | Taxa Entrega: R$ ' || REPLACE(TO_CHAR(v_pedido.taxa_entrega, 'FM999990.00'), '.', ',') ELSE '' END || ')',
        NOW()
    )
    RETURNING id, numero_venda INTO v_venda_id, v_numero_venda;

    -- Baixar estoque e lotes (FEFO) de cada item do pedido
    FOR v_item IN SELECT * FROM public.itens_pedido_delivery WHERE pedido_id = p_pedido_id
    LOOP
        SELECT estoque_atual, codigo_barras INTO v_estoque_atual, v_cod_barras
        FROM public.produtos
        WHERE id = v_item.produto_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Produto % não encontrado.', v_item.nome_produto;
        END IF;

        IF v_estoque_atual < v_item.quantidade THEN
            RAISE EXCEPTION 'Estoque insuficiente para concluir o pedido: "%" (disponível: %, solicitado: %).', v_item.nome_produto, v_estoque_atual, v_item.quantidade;
        END IF;

        v_novo_estoque := v_estoque_atual - v_item.quantidade;

        UPDATE public.produtos
        SET estoque_atual = v_novo_estoque, updated_at = NOW()
        WHERE id = v_item.produto_id;

        -- Baixa FEFO em lotes_produtos
        v_qtd_restante := v_item.quantidade;
        FOR v_lote IN
            SELECT id, quantidade_atual
            FROM public.lotes_produtos
            WHERE produto_id = v_item.produto_id AND quantidade_atual > 0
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
            v_venda_id, v_item.produto_id, COALESCE(v_cod_barras, ''), v_item.nome_produto, v_item.quantidade, v_item.preco_unitario, v_item.subtotal
        );

        INSERT INTO public.movimentacoes_estoque (
            produto_id, tipo, quantidade, estoque_anterior, estoque_posterior, motivo, venda_id
        ) VALUES (
            v_item.produto_id, 'SAIDA_VENDA', v_item.quantidade, v_estoque_atual, v_novo_estoque, 'Delivery Pedido #' || v_pedido.numero_pedido, v_venda_id
        );
    END LOOP;

    -- Pagamento
    INSERT INTO public.pagamentos_venda (
        venda_id, forma_pagamento, valor_pago, troco
    ) VALUES (
        v_venda_id, v_pedido.forma_pagamento, v_valor_recebido, v_troco
    );

    -- Lançar entrada automática no Fluxo de Caixa
    INSERT INTO public.movimentacoes_caixa (
        tipo, origem, descricao, forma_pagamento, valor, data_movimentacao,
        venda_id, operador_id, operador_nome
    ) VALUES (
        'ENTRADA',
        'VENDA_PDV',
        'Delivery Pedido #' || v_pedido.numero_pedido || ' (' || v_pedido.cliente_nome || ')',
        v_pedido.forma_pagamento,
        v_pedido.total_pedido,
        NOW(),
        v_venda_id,
        auth.uid(),
        COALESCE(p_operador_nome, 'Delivery')
    );

    -- Atualizar status do pedido
    UPDATE public.pedidos_delivery
    SET status = 'CONCLUIDO',
        venda_id = v_venda_id,
        updated_at = NOW()
    WHERE id = p_pedido_id;

    RETURN jsonb_build_object(
        'success', true,
        'pedido_id', p_pedido_id,
        'venda_id', v_venda_id,
        'numero_venda', v_numero_venda
    );
END;
$$;

-- ------------------------------------------------------------------------------
-- 10. PERMISSÕES E RLS (Tabelas restritas a authenticated; RPCs públicas controladas)
-- ------------------------------------------------------------------------------
REVOKE ALL ON public.configuracoes_delivery FROM PUBLIC, anon;
REVOKE ALL ON public.bairros_delivery FROM PUBLIC, anon;
REVOKE ALL ON public.excecoes_rua_delivery FROM PUBLIC, anon;
REVOKE ALL ON public.pedidos_delivery FROM PUBLIC, anon;
REVOKE ALL ON public.itens_pedido_delivery FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.configuracoes_delivery TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bairros_delivery TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.excecoes_rua_delivery TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pedidos_delivery TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.itens_pedido_delivery TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.seq_numero_pedido_delivery TO authenticated;

-- Funções públicas da Loja Online (acesso sem login apenas via RPC validada)
REVOKE ALL ON FUNCTION public.obter_catalogo_loja_publico() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.criar_pedido_delivery_publico(JSONB, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.consultar_pedido_delivery_publico(BIGINT, TEXT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.obter_catalogo_loja_publico() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.criar_pedido_delivery_publico(JSONB, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consultar_pedido_delivery_publico(BIGINT, TEXT) TO anon, authenticated;

-- Função restrita a operadores autenticados
REVOKE ALL ON FUNCTION public.concluir_pedido_delivery_transacional(UUID, VARCHAR) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.concluir_pedido_delivery_transacional(UUID, VARCHAR) TO authenticated;

ALTER TABLE public.configuracoes_delivery ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bairros_delivery ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.excecoes_rua_delivery ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pedidos_delivery ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.itens_pedido_delivery ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated access to configuracoes_delivery" ON public.configuracoes_delivery;
CREATE POLICY "Authenticated access to configuracoes_delivery"
    ON public.configuracoes_delivery FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated access to bairros_delivery" ON public.bairros_delivery;
CREATE POLICY "Authenticated access to bairros_delivery"
    ON public.bairros_delivery FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated access to excecoes_rua_delivery" ON public.excecoes_rua_delivery;
CREATE POLICY "Authenticated access to excecoes_rua_delivery"
    ON public.excecoes_rua_delivery FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated access to pedidos_delivery" ON public.pedidos_delivery;
CREATE POLICY "Authenticated access to pedidos_delivery"
    ON public.pedidos_delivery FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated access to itens_pedido_delivery" ON public.itens_pedido_delivery;
CREATE POLICY "Authenticated access to itens_pedido_delivery"
    ON public.itens_pedido_delivery FOR ALL TO authenticated USING (true) WITH CHECK (true);
