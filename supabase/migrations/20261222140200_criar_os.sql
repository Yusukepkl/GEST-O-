-- Abertura de OS em uma transação: vincula/cria o cliente, grava itens, sinal e receita.
--
-- p_dados (jsonb):
-- {
--   "cliente_id": uuid | null,
--   "cliente": { "nome_receita": "", "nome_contato": "", "telefone": "" },   -- usado se cliente_id vier vazio
--   "numero_os": 514 | null,               -- vazio = maior número + 1
--   "data_abertura": "2026-12-22", "previsao_entrega": "2026-12-29",
--   "valor_total": 350, "forma_prevista": "credito", "parcelas": 3,
--   "nome_na_os": "", "observacoes": "",
--   "itens": [{ "tipo": "lente", "descricao": "Multifocal", "quantidade": 1, "valor": 350 }],
--   "sinal": { "valor": 100, "forma_pagamento": "pix", "parcelas": null } | null,
--   "receita": { "data_receita": "...", "od_esf": -1.25, ... } | null
-- }
create or replace function public.criar_os(p_dados jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_cliente uuid := nullif(p_dados ->> 'cliente_id', '')::uuid;
  v_cli jsonb := coalesce(p_dados -> 'cliente', '{}'::jsonb);
  v_tel text := app_private.normalizar_telefone(v_cli ->> 'telefone');
  v_nome_receita text := btrim(coalesce(v_cli ->> 'nome_receita', ''));
  v_nome_contato text := btrim(coalesce(v_cli ->> 'nome_contato', ''));
  v_os uuid;
  v_sinal numeric := coalesce((p_dados -> 'sinal' ->> 'valor')::numeric, 0);
begin
  if nullif(p_dados ->> 'previsao_entrega', '') is null then
    raise exception 'Informe a previsão de entrega.';
  end if;

  -- 1) cliente: o informado, ou o mesmo telefone, ou um novo
  if v_cliente is null and v_tel is not null then
    select id into v_cliente from public.clientes
     where telefone = v_tel and deleted_at is null
     order by created_at limit 1;
  end if;
  if v_cliente is null then
    if v_nome_receita = '' and v_nome_contato = '' then
      raise exception 'Informe o nome do cliente.';
    end if;
    insert into public.clientes (nome_receita, nome_contato, telefone)
    values (v_nome_receita, v_nome_contato, v_tel)
    returning id into v_cliente;
  else
    -- completa o cadastro sem apagar o que já existe (nome da receita tem prioridade)
    update public.clientes set
      nome_receita = case when v_nome_receita <> '' and btrim(nome_receita) = '' then v_nome_receita else nome_receita end,
      nome_contato = case when v_nome_contato <> '' and btrim(nome_contato) = '' then v_nome_contato else nome_contato end,
      telefone = coalesce(telefone, v_tel)
    where id = v_cliente;
  end if;

  -- 2) OS (sem número informado: maior número + 1, em fila para não repetir)
  perform pg_advisory_xact_lock(hashtext('numero_os'));
  insert into public.ordens_servico (
    numero_os, cliente_id, nome_na_os, data_abertura, previsao_entrega,
    valor_total, forma_prevista, parcelas, observacoes
  ) values (
    coalesce(nullif(p_dados ->> 'numero_os', '')::integer, (select coalesce(max(numero_os), 0) + 1 from public.ordens_servico)),
    v_cliente,
    coalesce(nullif(btrim(p_dados ->> 'nome_na_os'), ''), v_nome_contato, ''),
    coalesce(nullif(p_dados ->> 'data_abertura', '')::date, current_date),
    (p_dados ->> 'previsao_entrega')::date,
    coalesce((p_dados ->> 'valor_total')::numeric, 0),
    nullif(p_dados ->> 'forma_prevista', '')::public.forma_pagamento,
    nullif(p_dados ->> 'parcelas', '')::smallint,
    coalesce(p_dados ->> 'observacoes', '')
  ) returning id into v_os;

  -- 3) itens
  insert into public.os_itens (os_id, tipo, descricao, quantidade, valor, ordem)
  select v_os, coalesce(nullif(x.tipo, ''), 'servico'), btrim(x.descricao), coalesce(x.quantidade, 1), coalesce(x.valor, 0), (x.n - 1)::smallint
  from rows from (
    jsonb_to_recordset(coalesce(p_dados -> 'itens', '[]'::jsonb)) as (tipo text, descricao text, quantidade smallint, valor numeric)
  ) with ordinality as x(tipo, descricao, quantidade, valor, n)
  where btrim(coalesce(x.descricao, '')) <> '';

  -- 4) sinal
  if v_sinal > 0 then
    insert into public.pagamentos (os_id, cliente_id, valor, forma_pagamento, parcelas, observacoes)
    values (
      v_os, v_cliente, v_sinal,
      coalesce(nullif(p_dados -> 'sinal' ->> 'forma_pagamento', '')::public.forma_pagamento, 'outro'),
      nullif(p_dados -> 'sinal' ->> 'parcelas', '')::smallint,
      'Sinal na abertura'
    );
  end if;

  -- 5) receita (registro novo, nunca por cima de outra)
  if jsonb_typeof(p_dados -> 'receita') = 'object' then
    insert into public.receitas_graus (
      cliente_id, os_id, data_receita,
      od_esf, od_cil, od_eixo, od_adicao, od_dnp, od_altura,
      oe_esf, oe_cil, oe_eixo, oe_adicao, oe_dnp, oe_altura,
      perto_od, perto_oe, medico, observacoes
    )
    select v_cliente, v_os, r.data_receita,
      r.od_esf, r.od_cil, r.od_eixo, r.od_adicao, r.od_dnp, r.od_altura,
      r.oe_esf, r.oe_cil, r.oe_eixo, r.oe_adicao, r.oe_dnp, r.oe_altura,
      coalesce(r.perto_od, ''), coalesce(r.perto_oe, ''), coalesce(r.medico, ''), coalesce(r.observacoes, '')
    from jsonb_populate_record(null::public.receitas_graus, p_dados -> 'receita') r;
  end if;

  return v_os;
end;
$$;

grant execute on function public.criar_os(jsonb) to authenticated;
revoke execute on function public.criar_os(jsonb) from anon, public;
