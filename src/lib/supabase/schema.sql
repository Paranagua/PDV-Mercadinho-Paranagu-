-- ==============================================================================
-- MERCADINHO PARANAGUÁ - ESQUEMA DE BANCO DE DADOS POSTGRESQL (SUPABASE)
-- Sistema de Gestão Comercial e Frente de Caixa (PDV)
-- Versão Endurecida: RLS restrita a usuários autenticados e funções protegidas
-- ==============================================================================

-- 1. Habilitar extensão para geração de UUID
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ------------------------------------------------------------------------------
-- 2. Tabela: configuracoes_loja
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.configuracoes_loja (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    nome_fantasia VARCHAR(150) NOT NULL DEFAULT 'Mercadinho Paranaguá',
    razao_social VARCHAR(150) DEFAULT 'Mercadinho Paranaguá Comércio de Alimentos LTDA',
    cnpj VARCHAR(30) DEFAULT '12.345.678/0001-90',
    telefone VARCHAR(30) DEFAULT '(41) 3422-0000',
    endereco VARCHAR(255) DEFAULT 'Rua Paranaguá, 1200 - Centro',
    cidade_uf VARCHAR(100) DEFAULT 'Paranaguá - PR',
    mensagem_cupom VARCHAR(255) DEFAULT 'Obrigado pela preferência! Volte sempre ao Mercadinho Paranaguá.',
    som_bip_ativo BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO public.configuracoes_loja (nome_fantasia, razao_social, cnpj, telefone, endereco, cidade_uf, mensagem_cupom)
SELECT 'Mercadinho Paranaguá', 'Mercadinho Paranaguá Comércio de Alimentos LTDA', '12.345.678/0001-90', '(41) 3422-0000', 'Rua Paranaguá, 1200 - Centro', 'Paranaguá - PR', 'Obrigado pela preferência! Volte sempre ao Mercadinho Paranaguá.'
WHERE NOT EXISTS (SELECT 1 FROM public.configuracoes_loja LIMIT 1);

-- ------------------------------------------------------------------------------
-- 3. Tabela: produtos
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.produtos (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    codigo_interno VARCHAR(50) NOT NULL UNIQUE,
    codigo_barras VARCHAR(50) NOT NULL UNIQUE,
    nome VARCHAR(255) NOT NULL,
    categoria VARCHAR(100) NOT NULL DEFAULT 'Geral',
    preco_custo NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (preco_custo >= 0),
    preco_venda NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (preco_venda >= 0),
    estoque_atual NUMERIC(10,3) NOT NULL DEFAULT 0.000,
    estoque_minimo NUMERIC(10,3) NOT NULL DEFAULT 5.000 CHECK (estoque_minimo >= 0),
    unidade VARCHAR(10) NOT NULL DEFAULT 'UN',
    ativo BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_produtos_codigo_barras ON public.produtos(codigo_barras);
CREATE INDEX IF NOT EXISTS idx_produtos_codigo_interno ON public.produtos(codigo_interno);
CREATE INDEX IF NOT EXISTS idx_produtos_nome ON public.produtos(nome);
CREATE INDEX IF NOT EXISTS idx_produtos_categoria ON public.produtos(categoria);

-- ------------------------------------------------------------------------------
-- 4. Tabela: vendas
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vendas (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    numero_venda BIGSERIAL UNIQUE,
    data_venda TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    total_bruto NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (total_bruto >= 0),
    desconto NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (desconto >= 0),
    total_liquido NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (total_liquido >= 0),
    status VARCHAR(20) NOT NULL DEFAULT 'CONCLUIDA' CHECK (status IN ('CONCLUIDA', 'CANCELADA')),
    operador_id UUID DEFAULT auth.uid(),
    operador_nome VARCHAR(100) NOT NULL DEFAULT 'Caixa 01',
    observacoes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vendas_data ON public.vendas(data_venda DESC);
CREATE INDEX IF NOT EXISTS idx_vendas_status ON public.vendas(status);
CREATE INDEX IF NOT EXISTS idx_vendas_numero ON public.vendas(numero_venda);
CREATE INDEX IF NOT EXISTS idx_vendas_operador_id ON public.vendas(operador_id);

-- ------------------------------------------------------------------------------
-- 5. Tabela: itens_venda
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.itens_venda (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    venda_id UUID NOT NULL REFERENCES public.vendas(id) ON DELETE CASCADE,
    produto_id UUID NOT NULL REFERENCES public.produtos(id) ON DELETE RESTRICT,
    codigo_barras VARCHAR(50) NOT NULL,
    nome_produto VARCHAR(255) NOT NULL,
    quantidade NUMERIC(10,3) NOT NULL CHECK (quantidade > 0),
    preco_unitario NUMERIC(10,2) NOT NULL CHECK (preco_unitario >= 0),
    subtotal NUMERIC(10,2) NOT NULL CHECK (subtotal >= 0),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_itens_venda_venda_id ON public.itens_venda(venda_id);
CREATE INDEX IF NOT EXISTS idx_itens_venda_produto_id ON public.itens_venda(produto_id);

-- ------------------------------------------------------------------------------
-- 6. Tabela: pagamentos_venda
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pagamentos_venda (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    venda_id UUID NOT NULL REFERENCES public.vendas(id) ON DELETE CASCADE,
    forma_pagamento VARCHAR(30) NOT NULL CHECK (forma_pagamento IN ('DINHEIRO', 'PIX', 'DEBITO', 'CREDITO')),
    valor_pago NUMERIC(10,2) NOT NULL CHECK (valor_pago >= 0),
    troco NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (troco >= 0),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pagamentos_venda_venda_id ON public.pagamentos_venda(venda_id);
CREATE INDEX IF NOT EXISTS idx_pagamentos_forma ON public.pagamentos_venda(forma_pagamento);

-- ------------------------------------------------------------------------------
-- 7. Tabela: movimentacoes_estoque
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.movimentacoes_estoque (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    produto_id UUID NOT NULL REFERENCES public.produtos(id) ON DELETE CASCADE,
    tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('ENTRADA', 'SAIDA_VENDA', 'AJUSTE', 'PERDA')),
    quantidade NUMERIC(10,3) NOT NULL,
    estoque_anterior NUMERIC(10,3) NOT NULL,
    estoque_posterior NUMERIC(10,3) NOT NULL,
    motivo VARCHAR(255),
    venda_id UUID REFERENCES public.vendas(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mov_estoque_produto_id ON public.movimentacoes_estoque(produto_id);
CREATE INDEX IF NOT EXISTS idx_mov_estoque_data ON public.movimentacoes_estoque(created_at DESC);

-- ------------------------------------------------------------------------------
-- 8. FUNÇÃO TRANSACIONAL SEGURA: finalizar_venda_transacional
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
    v_preco NUMERIC(10,2);
    v_subtotal NUMERIC(10,2);
    v_cod_barras VARCHAR(50);
    v_nome_prod VARCHAR(255);
    v_estoque_atual NUMERIC(10,3);
    v_novo_estoque NUMERIC(10,3);
    v_resultado JSONB;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Acesso negado: autenticação obrigatória para registrar vendas.';
    END IF;

    INSERT INTO public.vendas (
        total_bruto,
        desconto,
        total_liquido,
        status,
        operador_id,
        operador_nome,
        observacoes,
        data_venda
    ) VALUES (
        (p_venda->>'total_bruto')::NUMERIC,
        COALESCE((p_venda->>'desconto')::NUMERIC, 0.00),
        (p_venda->>'total_liquido')::NUMERIC,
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
        SET estoque_atual = v_novo_estoque,
            updated_at = NOW()
        WHERE id = v_produto_id;

        INSERT INTO public.itens_venda (
            venda_id,
            produto_id,
            codigo_barras,
            nome_produto,
            quantidade,
            preco_unitario,
            subtotal
        ) VALUES (
            v_venda_id,
            v_produto_id,
            v_cod_barras,
            v_nome_prod,
            v_qtd,
            v_preco,
            v_subtotal
        );

        INSERT INTO public.movimentacoes_estoque (
            produto_id,
            tipo,
            quantidade,
            estoque_anterior,
            estoque_posterior,
            motivo,
            venda_id
        ) VALUES (
            v_produto_id,
            'SAIDA_VENDA',
            v_qtd,
            v_estoque_atual,
            v_novo_estoque,
            'Venda #' || v_numero_venda,
            v_venda_id
        );
    END LOOP;

    FOR v_pagamento IN SELECT * FROM jsonb_array_elements(p_pagamentos)
    LOOP
        INSERT INTO public.pagamentos_venda (
            venda_id,
            forma_pagamento,
            valor_pago,
            troco
        ) VALUES (
            v_venda_id,
            v_pagamento->>'forma_pagamento',
            (v_pagamento->>'valor_pago')::NUMERIC,
            COALESCE((v_pagamento->>'troco')::NUMERIC, 0.00)
        );
    END LOOP;

    v_resultado := jsonb_build_object(
        'success', true,
        'venda_id', v_venda_id,
        'numero_venda', v_numero_venda,
        'total_liquido', (p_venda->>'total_liquido')::NUMERIC
    );

    RETURN v_resultado;
END;
$$;

-- ------------------------------------------------------------------------------
-- 9. FUNÇÃO PARA CANCELAMENTO COM ESTORNO DE ESTOQUE
-- ------------------------------------------------------------------------------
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

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Venda não encontrada.';
    END IF;

    IF v_venda.status = 'CANCELADA' THEN
        RAISE EXCEPTION 'Esta venda já está cancelada.';
    END IF;

    UPDATE public.vendas
    SET status = 'CANCELADA',
        observacoes = COALESCE(observacoes, '') || ' [CANCELADA: ' || p_motivo || ']'
    WHERE id = p_venda_id;

    FOR v_item IN SELECT * FROM public.itens_venda WHERE venda_id = p_venda_id
    LOOP
        SELECT estoque_atual INTO v_estoque_atual
        FROM public.produtos
        WHERE id = v_item.produto_id
        FOR UPDATE;

        IF FOUND THEN
            v_novo_estoque := v_estoque_atual + v_item.quantidade;

            UPDATE public.produtos
            SET estoque_atual = v_novo_estoque,
                updated_at = NOW()
            WHERE id = v_item.produto_id;

            INSERT INTO public.movimentacoes_estoque (
                produto_id,
                tipo,
                quantidade,
                estoque_anterior,
                estoque_posterior,
                motivo,
                venda_id
            ) VALUES (
                v_item.produto_id,
                'ENTRADA',
                v_item.quantidade,
                v_estoque_atual,
                v_novo_estoque,
                'Estorno Venda #' || v_venda.numero_venda || ': ' || p_motivo,
                p_venda_id
            );
        END IF;
    END LOOP;

    RETURN jsonb_build_object('success', true, 'venda_id', p_venda_id, 'status', 'CANCELADA');
END;
$$;

-- ------------------------------------------------------------------------------
-- 10. PERMISSÕES E ROW LEVEL SECURITY (RLS) RESTRITAS A AUTHENTICATED
-- ------------------------------------------------------------------------------
REVOKE ALL ON public.configuracoes_loja FROM PUBLIC, anon;
REVOKE ALL ON public.produtos FROM PUBLIC, anon;
REVOKE ALL ON public.vendas FROM PUBLIC, anon;
REVOKE ALL ON public.itens_venda FROM PUBLIC, anon;
REVOKE ALL ON public.pagamentos_venda FROM PUBLIC, anon;
REVOKE ALL ON public.movimentacoes_estoque FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.configuracoes_loja TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.produtos TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vendas TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.itens_venda TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pagamentos_venda TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.movimentacoes_estoque TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

REVOKE ALL ON FUNCTION public.finalizar_venda_transacional(JSONB, JSONB, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancelar_venda_transacional(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finalizar_venda_transacional(JSONB, JSONB, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancelar_venda_transacional(UUID, TEXT) TO authenticated;

ALTER TABLE public.configuracoes_loja ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.produtos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.itens_venda ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pagamentos_venda ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.movimentacoes_estoque ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permitir leitura pública/autenticada nas configurações" ON public.configuracoes_loja;
DROP POLICY IF EXISTS "Permitir alteração nas configurações" ON public.configuracoes_loja;
DROP POLICY IF EXISTS "Authenticated access to configuracoes_loja" ON public.configuracoes_loja;
CREATE POLICY "Authenticated access to configuracoes_loja"
    ON public.configuracoes_loja FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir leitura nos produtos" ON public.produtos;
DROP POLICY IF EXISTS "Permitir inserção e edição de produtos" ON public.produtos;
DROP POLICY IF EXISTS "Authenticated access to produtos" ON public.produtos;
CREATE POLICY "Authenticated access to produtos"
    ON public.produtos FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir leitura nas vendas" ON public.vendas;
DROP POLICY IF EXISTS "Permitir gravação de vendas" ON public.vendas;
DROP POLICY IF EXISTS "Authenticated access to vendas" ON public.vendas;
CREATE POLICY "Authenticated access to vendas"
    ON public.vendas FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir leitura nos itens de venda" ON public.itens_venda;
DROP POLICY IF EXISTS "Permitir gravação de itens de venda" ON public.itens_venda;
DROP POLICY IF EXISTS "Authenticated access to itens_venda" ON public.itens_venda;
CREATE POLICY "Authenticated access to itens_venda"
    ON public.itens_venda FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir leitura nos pagamentos" ON public.pagamentos_venda;
DROP POLICY IF EXISTS "Permitir gravação de pagamentos" ON public.pagamentos_venda;
DROP POLICY IF EXISTS "Authenticated access to pagamentos_venda" ON public.pagamentos_venda;
CREATE POLICY "Authenticated access to pagamentos_venda"
    ON public.pagamentos_venda FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir leitura nas movimentações" ON public.movimentacoes_estoque;
DROP POLICY IF EXISTS "Permitir gravação de movimentações" ON public.movimentacoes_estoque;
DROP POLICY IF EXISTS "Authenticated access to movimentacoes_estoque" ON public.movimentacoes_estoque;
CREATE POLICY "Authenticated access to movimentacoes_estoque"
    ON public.movimentacoes_estoque FOR ALL TO authenticated USING (true) WITH CHECK (true);
