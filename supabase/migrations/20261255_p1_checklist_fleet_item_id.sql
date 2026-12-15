-- P1: espelho checklist_items ligado pelo CODIGO do item (F6-05 residuo)
-- Antes: a conferencia atualizava o espelho da Sala de APH casando por NOME do item
-- (dois itens iguais podiam cruzar). Agora checklist_items ganha fleet_item_id:
-- backfill por id compartilhado (trigger sync_fleet_to_checklist ja criava a linha
-- espelho com id = fleet.id) e, para o restante, nome normalizado UNICO no mesmo
-- org+local. Trigger e RPC passam a gravar/atualizar por codigo; o caminho por
-- nome+local fica apenas como fallback para linhas ainda sem codigo.
-- Rollback: reaplicar o corpo da trigger de 20261233/20261126 e a funcao de
-- 20261254; a coluna fleet_item_id pode ficar (aditiva/nullable).

ALTER TABLE public.checklist_items
    ADD COLUMN IF NOT EXISTS fleet_item_id TEXT;

-- Backfill A: linhas criadas pela trigger ja compartilham o id com fleet.
UPDATE public.checklist_items ci
   SET fleet_item_id = ci.id
 WHERE ci.fleet_item_id IS NULL
   AND EXISTS (SELECT 1 FROM public.fleet f WHERE f.id = ci.id);

-- Backfill B: nome normalizado unico dentro do mesmo org + mesmo local.
UPDATE public.checklist_items ci
   SET fleet_item_id = f.id
  FROM public.fleet f
 WHERE ci.fleet_item_id IS NULL
   AND f.organization_id = ci.organization_id
   AND ci.viatura_id IS NOT NULL
   AND f.local_id::text = ci.viatura_id
   AND public.conferencia_normalizar_nome(f.name) = public.conferencia_normalizar_nome(ci.item_name)
   AND (SELECT count(*) FROM public.fleet f2
         WHERE f2.organization_id = ci.organization_id
           AND f2.local_id::text = ci.viatura_id
           AND public.conferencia_normalizar_nome(f2.name) = public.conferencia_normalizar_nome(ci.item_name)) = 1;

CREATE INDEX IF NOT EXISTS idx_checklist_items_fleet_item_id
    ON public.checklist_items (fleet_item_id) WHERE fleet_item_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.sync_fleet_to_checklist()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_local_id TEXT;
  v_descricao TEXT;
BEGIN
  -- Ignorar viaturas (type = 'Viatura')
  IF NEW.type = 'Viatura' THEN
    RETURN NEW;
  END IF;

  -- Determinar viatura_id (local de armazenamento do item)
  -- Prioridade: local_id direto > busca por nome do location
  IF NEW.local_id IS NOT NULL THEN
    v_local_id := NEW.local_id::text;
  ELSE
    SELECT le.id::text INTO v_local_id
    FROM public.locais_equipamento le
    WHERE LOWER(TRIM(le.nome)) = LOWER(TRIM(COALESCE(NEW.location, '')))
    LIMIT 1;
  END IF;

  -- Fallback: Reserva ou Central se não encontrou local
  IF v_local_id IS NULL THEN
    SELECT le.id::text INTO v_local_id
    FROM public.locais_equipamento le
    WHERE LOWER(le.nome) LIKE '%reserva%'
    LIMIT 1;
  END IF;

  IF v_local_id IS NULL THEN
    SELECT le.id::text INTO v_local_id
    FROM public.locais_equipamento le
    WHERE LOWER(le.nome) LIKE '%central%'
    LIMIT 1;
  END IF;

  -- Extrair descrição do campo JSONB details ou texto puro
  BEGIN
    IF NEW.details IS NOT NULL AND NEW.details::text LIKE '{%' THEN
      v_descricao := COALESCE(
        (NEW.details::jsonb->>'raw'),
        (NEW.details::jsonb->>'descricao'),
        ''
      );
    ELSE
      v_descricao := COALESCE(NEW.details::text, '');
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_descricao := '';
  END;

  -- UPSERT em checklist_items
  INSERT INTO public.checklist_items (
    id,
    fleet_item_id,
    item_name,
    category,
    description,
    is_active,
    sort_order,
    quantidade,
    viatura_id,
    compartimento_id,
    organization_id,
    created_at
  ) VALUES (
    NEW.id,
    NEW.id,
    NEW.name,
    COALESCE(NEW.type, 'Equipamento'),
    v_descricao,
    CASE WHEN NEW.status = 'active' OR NEW.status IS NULL THEN true ELSE false END,
    0,
    COALESCE(NEW.quantidade, 1),
    v_local_id,
    NEW.compartimento_id,
    NEW.organization_id,
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    fleet_item_id    = EXCLUDED.fleet_item_id,
    item_name        = EXCLUDED.item_name,
    category         = EXCLUDED.category,
    description      = EXCLUDED.description,
    is_active        = EXCLUDED.is_active,
    quantidade       = EXCLUDED.quantidade,
    viatura_id       = COALESCE(EXCLUDED.viatura_id, checklist_items.viatura_id),
    compartimento_id = COALESCE(EXCLUDED.compartimento_id, checklist_items.compartimento_id);

  RETURN NEW;
END;
$function$;

-- Trigger de sincronia fleet -> checklist: grava o codigo (e o org) na linha espelho.
CREATE OR REPLACE FUNCTION public.registrar_conferencia_atomica(p_dados jsonb)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $function$
DECLARE
    v_org       uuid := public.get_auth_user_organization_id_active();
    v_user      uuid := auth.uid();
    v_nome      text;
    v_item_id   text := nullif(trim(COALESCE(p_dados->>'item_id', '')), '');
    v_status    text := nullif(trim(COALESCE(p_dados->>'status', '')), '');
    v_hoje      date := CURRENT_DATE;
    v_agora     timestamptz := now();
    v_tipo_item text;
    v_equip     uuid := nullif(trim(COALESCE(p_dados->>'equipamento_id', '')), '')::uuid;
    v_mat       uuid := nullif(trim(COALESCE(p_dados->>'material_id', '')), '')::uuid;
    v_viatura   text := nullif(trim(COALESCE(p_dados->>'viatura_id', '')), '');
    v_qtd_falta int  := nullif(trim(COALESCE(p_dados->>'quantidade_falta', '')), '')::int;
    v_qtd       int;
    v_estoque_id text;
    v_local_aph uuid;
    v_local_res uuid;
    v_saldo     int;
    v_meta_txt  text;
    v_meta      jsonb;
    v_hist_old  jsonb;
    v_hist49    jsonb;
    v_qtd_debit int;
    v_novo      int;
    v_minimo    numeric;
    v_local_nome text;
    v_item_estoque_nome text;
    v_n_resolvidos int := 0;
BEGIN
    IF v_org IS NULL THEN
        RAISE EXCEPTION 'organization_inactive_or_missing';
    END IF;
    IF NOT (public.is_super_admin()
            OR public.is_manager_of_org(v_org)
            OR public.has_logistica_editor()
            OR public.has_operacional_editor()) THEN
        RAISE EXCEPTION 'insufficient_privilege';
    END IF;
    IF v_item_id IS NULL THEN
        RAISE EXCEPTION 'item_id_obrigatorio';
    END IF;
    IF v_status NOT IN ('ok', 'avariado', 'nao_encontrado') THEN
        RAISE EXCEPTION 'status_conferencia_invalido: %', v_status;
    END IF;

    SELECT COALESCE(nullif(split_part(email, '@', 1), ''), 'Militar') INTO v_nome
    FROM auth.users WHERE id = v_user;
    v_nome := COALESCE(v_nome, 'Militar');

    v_tipo_item := CASE
        WHEN v_equip IS NOT NULL THEN 'equipamento'
        WHEN v_mat IS NOT NULL THEN 'consumo'
        ELSE 'viatura'
    END;

    -- 1. Registro diario operacional (conferencia_itens)
    INSERT INTO public.conferencia_itens (
        organization_id, data_conferencia, equipamento_id, material_id, viatura_id, fleet_item_id,
        status, status_item, observacao, tipo_ocorrencia, sub_tipo_avaria, quantidade_falta,
        reposto_reserva, observacao_ocorrencia, conferido_por_id, conferido_por_nome, conferido_em
    ) VALUES (
        v_org, v_hoje, v_equip, v_mat, v_viatura, v_item_id,
        v_status,
        CASE WHEN v_status = 'ok' THEN 'ok' ELSE 'ocorrencia' END,
        nullif(p_dados->>'observacao', ''),
        nullif(p_dados->>'tipo_ocorrencia', ''),
        nullif(p_dados->>'sub_tipo_avaria', ''),
        v_qtd_falta,
        COALESCE((p_dados->>'reposto_reserva')::boolean, false),
        nullif(p_dados->>'observacao_ocorrencia', ''),
        v_user, v_nome, v_agora
    )
    ON CONFLICT (organization_id, data_conferencia, fleet_item_id) WHERE fleet_item_id IS NOT NULL
    DO UPDATE SET
        equipamento_id = EXCLUDED.equipamento_id,
        material_id = EXCLUDED.material_id,
        viatura_id = EXCLUDED.viatura_id,
        status = EXCLUDED.status,
        status_item = EXCLUDED.status_item,
        observacao = EXCLUDED.observacao,
        tipo_ocorrencia = EXCLUDED.tipo_ocorrencia,
        sub_tipo_avaria = EXCLUDED.sub_tipo_avaria,
        quantidade_falta = EXCLUDED.quantidade_falta,
        reposto_reserva = EXCLUDED.reposto_reserva,
        observacao_ocorrencia = EXCLUDED.observacao_ocorrencia,
        conferido_por_id = EXCLUDED.conferido_por_id,
        conferido_por_nome = EXCLUDED.conferido_por_nome,
        conferido_em = EXCLUDED.conferido_em;

    IF v_status = 'ok' THEN
        -- 2a. Regulariza pendencias anteriores e cancela baixa pendente
        UPDATE public.historico_conferencias_b4
           SET resolvido = true,
               resolvido_em = v_agora,
               resolvido_por = v_nome || ' (Conferência OK)'
         WHERE organization_id = v_org AND item_id = v_item_id AND resolvido = false;
        GET DIAGNOSTICS v_n_resolvidos = ROW_COUNT;

        UPDATE public.baixa_patrimonio
           SET status = 'rejeitado',
               processado_em = v_agora,
               processado_por_nome = v_nome,
               observacao_gestor = 'Solicitação cancelada automaticamente: Item verificado como OK na conferência por ' || v_nome || '.'
         WHERE organization_id = v_org AND item_id = v_item_id AND status = 'pendente_baixa';
    ELSE
        -- 2b. Historico B4 + fila de pendencias
        INSERT INTO public.historico_conferencias_b4 (
            organization_id, data_conferencia, tipo_item, item_id, item_nome, viatura_nome,
            compartimento_nome, local_nome, status_conferencia, observacao, conferido_por_nome,
            conferido_por_id, conferido_em, notificacao_enviada, resolvido, evidencia_foto_url
        ) VALUES (
            v_org, v_hoje, v_tipo_item, v_item_id,
            COALESCE(nullif(p_dados->>'item_nome', ''), 'Item'),
            nullif(p_dados->>'viatura_nome', ''),
            nullif(p_dados->>'compartimento_nome', ''),
            nullif(p_dados->>'local_nome', ''),
            v_status,
            nullif(p_dados->>'observacao', ''),
            v_nome,
            v_user::text,
            v_agora,
            false,
            false,
            nullif(p_dados->>'evidencia_foto_url', '')
        )
        ON CONFLICT (organization_id, data_conferencia, item_id)
        DO UPDATE SET
            tipo_item = EXCLUDED.tipo_item,
            item_nome = EXCLUDED.item_nome,
            viatura_nome = EXCLUDED.viatura_nome,
            compartimento_nome = EXCLUDED.compartimento_nome,
            local_nome = EXCLUDED.local_nome,
            status_conferencia = EXCLUDED.status_conferencia,
            observacao = EXCLUDED.observacao,
            conferido_por_nome = EXCLUDED.conferido_por_nome,
            conferido_por_id = EXCLUDED.conferido_por_id,
            conferido_em = EXCLUDED.conferido_em,
            notificacao_enviada = false,
            resolvido = false,
            resolvido_em = NULL,
            resolvido_por = NULL,
            evidencia_foto_url = EXCLUDED.evidencia_foto_url;

        -- 3. Baixa automatica no estoque da reserva (repoisicao)
        IF COALESCE((p_dados->>'reposto_reserva')::boolean, false) THEN
            SELECT id INTO v_local_aph FROM public.locais_equipamento
             WHERE organization_id = v_org AND ativo AND lower(nome) LIKE '%aph%'
             ORDER BY id LIMIT 1;
            SELECT id INTO v_local_res FROM public.locais_equipamento
             WHERE organization_id = v_org AND ativo AND lower(nome) LIKE '%reserva%'
             ORDER BY id LIMIT 1;

            SELECT id INTO v_estoque_id FROM public.fleet
             WHERE organization_id = v_org
               AND ((v_local_aph IS NULL AND v_local_res IS NULL) OR local_id IN (v_local_aph, v_local_res))
               AND id = v_item_id
             LIMIT 1;

            IF v_estoque_id IS NULL THEN
                SELECT count(*) INTO v_qtd FROM public.fleet
                 WHERE organization_id = v_org
                   AND ((v_local_aph IS NULL AND v_local_res IS NULL) OR local_id IN (v_local_aph, v_local_res))
                   AND public.conferencia_normalizar_nome(name) = public.conferencia_normalizar_nome(p_dados->>'item_nome');
                IF v_qtd = 0 THEN
                    RAISE EXCEPTION 'Material "%" não foi localizado no estoque da Sala de APH/Reserva para débito automático.', COALESCE(p_dados->>'item_nome', '');
                ELSIF v_qtd > 1 THEN
                    RAISE EXCEPTION 'Material "%" tem % cadastros iguais no estoque da reserva. Corrija a duplicidade para débito automático seguro.', COALESCE(p_dados->>'item_nome', ''), v_qtd;
                END IF;
                SELECT id INTO v_estoque_id FROM public.fleet
                 WHERE organization_id = v_org
                   AND ((v_local_aph IS NULL AND v_local_res IS NULL) OR local_id IN (v_local_aph, v_local_res))
                   AND public.conferencia_normalizar_nome(name) = public.conferencia_normalizar_nome(p_dados->>'item_nome')
                 LIMIT 1;
            END IF;

            SELECT quantidade, details, name, COALESCE(nullif(location, ''), 'Sala de APH')
              INTO v_saldo, v_meta_txt, v_item_estoque_nome, v_local_nome
              FROM public.fleet
             WHERE id = v_estoque_id AND organization_id = v_org
             FOR UPDATE;

            BEGIN
                IF v_meta_txt ~ '^\s*\{' THEN
                    v_meta := v_meta_txt::jsonb;
                ELSE
                    v_meta := jsonb_build_object('raw', COALESCE(v_meta_txt, ''));
                END IF;
            EXCEPTION WHEN OTHERS THEN
                v_meta := jsonb_build_object('raw', COALESCE(v_meta_txt, ''));
            END;

            v_qtd := CASE WHEN v_qtd_falta IS NULL OR v_qtd_falta <= 0 THEN 1 ELSE v_qtd_falta END;
            v_qtd_debit := LEAST(v_saldo, v_qtd);
            v_novo := GREATEST(0, v_saldo - v_qtd);

            v_hist_old := CASE WHEN jsonb_typeof(v_meta->'historico_movimentacoes') = 'array'
                               THEN v_meta->'historico_movimentacoes' ELSE '[]'::jsonb END;
            SELECT COALESCE(jsonb_agg(elem ORDER BY ord), '[]'::jsonb) INTO v_hist49
              FROM (SELECT elem, ord FROM jsonb_array_elements(v_hist_old) WITH ORDINALITY AS t(elem, ord)
                    ORDER BY ord LIMIT 49) s;

            v_meta := jsonb_set(v_meta, '{historico_movimentacoes}',
                jsonb_build_array(jsonb_build_object(
                    'data', to_char(v_agora AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                    'tipo', 'REPOSICAO_VIATURA',
                    'quantidade', v_qtd_debit,
                    'saldo_anterior', v_saldo,
                    'saldo_novo', v_novo,
                    'responsavel', v_nome,
                    'motivo', 'Reposição realizada durante conferência da viatura ' || COALESCE(nullif(p_dados->>'viatura_nome', ''), 'Viatura Operacional'),
                    'viatura_nome', COALESCE(nullif(p_dados->>'viatura_nome', ''), 'Viatura Operacional')
                )) || v_hist49);

            UPDATE public.fleet
               SET quantidade = v_novo,
                   details = v_meta::text,
                   updated_at = v_agora
             WHERE id = v_estoque_id AND quantidade = v_saldo;

            IF v_local_aph IS NOT NULL OR v_local_res IS NOT NULL THEN
                -- Espelho por CODIGO do item (fleet_item_id, 20261255); o caminho por
                -- nome+local fica so para linhas legadas ainda sem codigo.
                UPDATE public.checklist_items
                   SET quantidade = v_novo, updated_at = v_agora
                 WHERE organization_id = v_org
                   AND (fleet_item_id = v_estoque_id
                        OR (fleet_item_id IS NULL AND item_name = v_item_estoque_nome
                            AND viatura_id IN (v_local_aph::text, v_local_res::text)));
            END IF;

            v_minimo := COALESCE((v_meta->>'estoque_minimo')::numeric, 5);
            IF v_novo <= v_minimo THEN
                INSERT INTO public.pending_notices (organization_id, type, target_module, description, status)
                VALUES (
                    v_org, 'material', 'B4',
                    '🚨 ESTOQUE CRÍTICO: O material "' || v_item_estoque_nome || '" no local "' || v_local_nome
                        || '" atingiu ' || v_novo || ' un (mínimo de segurança: ' || v_minimo::int || ' un). Necessária reposição.',
                    'pendente'
                );
                INSERT INTO public.purchases (organization_id, item, quantity, unit_price, status, requester)
                VALUES (
                    v_org,
                    v_item_estoque_nome || ' (Reposição Estoque Crítico ' || v_local_nome || ')',
                    GREATEST(1, (v_minimo * 2 - v_novo)::int),
                    0,
                    'Pendente',
                    'Sistema Automático - Ponto de Pedido Estoque APH/B4'
                );
            END IF;
        END IF;

        -- 4. Sem conserto -> baixa de patrimonio
        IF nullif(p_dados->>'sub_tipo_avaria', '') = 'sem_conserto_baixar' THEN
            INSERT INTO public.baixa_patrimonio (
                organization_id, item_id, item_nome, tipo_item, viatura_nome, compartimento_nome,
                local_nome, motivo_baixa, status, cadastrado_por_nome
            ) VALUES (
                v_org, v_item_id,
                COALESCE(nullif(p_dados->>'item_nome', ''), 'Item Avariado Sem Conserto'),
                v_tipo_item,
                nullif(p_dados->>'viatura_nome', ''),
                nullif(p_dados->>'compartimento_nome', ''),
                nullif(p_dados->>'local_nome', ''),
                'Avaria sem conserto identificada na conferência diária de ' || v_hoje::text
                    || '. Obs: ' || COALESCE(nullif(p_dados->>'observacao', ''), 'Sem observação detalhada'),
                'pendente_baixa',
                v_nome
            );
        END IF;

        -- 5. Devera consertar / falta -> compras
        IF nullif(p_dados->>'sub_tipo_avaria', '') = 'devera_consertar'
           OR nullif(p_dados->>'tipo_ocorrencia', '') = 'falta'
           OR v_status = 'nao_encontrado' THEN
            INSERT INTO public.purchases (organization_id, item, quantity, unit_price, status, requester)
            VALUES (
                v_org,
                COALESCE(nullif(p_dados->>'item_nome', ''), 'Item em Ocorrência')
                    || CASE WHEN nullif(p_dados->>'viatura_nome', '') IS NOT NULL
                            THEN ' (' || (p_dados->>'viatura_nome')
                                 || COALESCE(' - ' || nullif(p_dados->>'compartimento_nome', ''), '') || ')'
                            ELSE '' END,
                CASE WHEN v_qtd_falta IS NULL OR v_qtd_falta <= 0 THEN 1 ELSE v_qtd_falta END,
                0,
                'Pendente',
                'Conferência Diária (' || v_nome || ') - '
                    || CASE WHEN nullif(p_dados->>'tipo_ocorrencia', '') = 'falta'
                            THEN 'Falta / Não encontrado'
                            ELSE 'Avaria / Necessita Conserto' END
            );
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'item_id', v_item_id,
        'data_conferencia', v_hoje,
        'status', v_status,
        'historico_resolvidos', v_n_resolvidos
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.registrar_conferencia_atomica(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_conferencia_atomica(jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';
