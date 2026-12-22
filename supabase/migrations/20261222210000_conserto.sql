-- Conserto separado do pedido de grau: mesma numeração, mesmo caixa, só três etapas (Aguardando, Pronto e Entregue).
-- Nenhuma OS é apagada. Pode rodar mais de uma vez sem problema.

-- ------------------------------------------------------------------ 1. tipo da OS
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ordens_servico' and column_name = 'tipo') then return; end if;
  alter table public.ordens_servico add column tipo text not null default 'grau';
  -- as que já existem: vira conserto só a OS em que todo serviço é conserto e não há receita
  update public.ordens_servico o set tipo = 'conserto',
    status = case when status in ('laboratorio', 'montagem') then 'aguardando' else status end
  where exists (select 1 from public.os_itens i where i.os_id = o.id)
    and not exists (select 1 from public.os_itens i where i.os_id = o.id and i.descricao !~* 'consert')
    and not exists (select 1 from public.receitas_graus r where r.os_id = o.id);
  update public.os_itens i set etapa = null from public.ordens_servico o
  where o.id = i.os_id and o.tipo = 'conserto' and i.etapa in ('laboratorio', 'montagem');
end $$;
alter table public.ordens_servico drop constraint if exists ordens_servico_tipo_check, drop constraint if exists conserto_tres_etapas;
alter table public.ordens_servico
  add constraint ordens_servico_tipo_check check (tipo in ('grau', 'conserto')),
  add constraint conserto_tres_etapas check (tipo <> 'conserto' or status not in ('laboratorio', 'montagem'));

create or replace view public.v_ordens with (security_invoker = true) as
select r.id, r.numero_os, r.cliente_id, r.status, nullif(r.nome_na_os, '') as nome_na_os, r.data_abertura as aberta_em,
       r.previsao_entrega, r.entregue_em, r.valor_total, nullif(r.observacoes, '') as observacoes, r.created_at,
       r.cliente_nome, r.cliente_telefone as telefone, r.total_pago,
       case when r.status = 'cancelada' then 0 else r.saldo_restante end as saldo_restante, r.atrasada,
       replace(r.itens_resumo, ' · ', ', ') as resumo, o.tipo
from public.os_resumo r join public.ordens_servico o on o.id = r.id;

-- ------------------------------------------------------------------ 2. abrir e editar
create or replace function public.abrir_os(p jsonb) returns uuid
language plpgsql set search_path = ''
as $$
declare
  cli uuid := nullif(p ->> 'cliente_id', '')::uuid;
  num integer := nullif(p ->> 'numero_os', '')::integer;
  nr text := btrim(coalesce(p ->> 'nome_receita', ''));
  nc text := btrim(coalesce(p ->> 'nome_contato', ''));
  tel text := app_private.normalizar_telefone(p ->> 'telefone');
  novo boolean := coalesce((p ->> 'criar_novo')::boolean, false);
  v_os uuid;
begin
  perform app_private.exigir_equipe();
  perform pg_advisory_xact_lock(hashtext('numero_os'));
  if nullif(p ->> 'previsao_entrega', '') is null then raise exception 'Informe a previsão de entrega.'; end if;
  if (p ->> 'valor_total') is null then raise exception 'Informe o valor total.'; end if;
  if tel is not null and tel !~ '^[1-9][0-9]{9,10}$' then raise exception 'Telefone precisa do DDD e ter 10 ou 11 números.'; end if;

  if cli is null and not novo then cli := public.buscar_cliente(tel, nr, nc); end if;
  if cli is null then
    if nr = '' and nc = '' then raise exception 'Informe o nome do cliente.'; end if;
    insert into public.clientes (nome_receita, nome_contato, telefone) values (nr, nc, tel) returning id into cli;
  else -- completa o que falta no cadastro, sem apagar o que ja existe
    update public.clientes set nome_receita = coalesce(nullif(btrim(nome_receita), ''), nr),
      nome_contato = coalesce(nullif(btrim(nome_contato), ''), nc), telefone = coalesce(telefone, tel)
    where id = cli and deleted_at is null;
    if not found then raise exception 'Cliente não encontrado.'; end if;
  end if;

  num := coalesce(num, public.proximo_numero_os());
  if num <= 0 then raise exception 'O número da OS precisa ser maior que zero.'; end if;
  if exists (select 1 from public.ordens_servico where numero_os = num) then raise exception 'Já existe uma OS com o número %.', num; end if;
  insert into public.ordens_servico (numero_os, cliente_id, nome_na_os, previsao_entrega, valor_total, observacoes, tipo)
  values (num, cli, nc, (p ->> 'previsao_entrega')::date, (p ->> 'valor_total')::numeric, btrim(coalesce(p ->> 'observacoes', '')),
          coalesce(nullif(p ->> 'tipo', ''), 'grau'))
  returning id into v_os;
  perform app_private.gravar_itens(v_os, p -> 'itens');
  if jsonb_typeof(p -> 'receita') = 'object' then perform public.registrar_receita(cli, v_os, p -> 'receita'); end if;
  if coalesce((p #>> '{sinal,valor}')::numeric, 0) > 0 then
    perform public.registrar_pagamento(v_os, (p #>> '{sinal,valor}')::numeric, (p #>> '{sinal,forma}')::public.forma_pagamento, null, 'Sinal');
  end if;
  return v_os;
end $$;

-- OS que vira conserto e estava no laboratório ou na montagem volta para Aguardando.
create or replace function public.editar_os(p_os uuid, p jsonb) returns void
language plpgsql set search_path = ''
as $$
declare num integer := (p ->> 'numero_os')::integer; v_total numeric := (p ->> 'valor_total')::numeric; v_pago numeric;
  v_tipo text; v_status public.os_status; v_menor public.os_status;
begin
  perform app_private.exigir_equipe();
  select coalesce(nullif(p ->> 'tipo', ''), tipo) into v_tipo from public.ordens_servico where id = p_os and deleted_at is null for update;
  if not found then raise exception 'OS não encontrada.'; end if;
  if exists (select 1 from public.ordens_servico where numero_os = num and id <> p_os) then raise exception 'Já existe uma OS com o número %.', num; end if;
  select coalesce(sum(valor), 0) into v_pago from public.pagamentos where os_id = p_os;
  if v_total > 0 and v_total < v_pago then raise exception 'O valor total não pode ser menor que o já recebido.'; end if;
  update public.ordens_servico set numero_os = num, nome_na_os = btrim(coalesce(p ->> 'nome_na_os', '')),
    data_abertura = (p ->> 'aberta_em')::date, previsao_entrega = nullif(p ->> 'previsao_entrega', '')::date,
    valor_total = v_total, observacoes = btrim(coalesce(p ->> 'observacoes', '')), tipo = v_tipo,
    status = case when v_tipo = 'conserto' and status in ('laboratorio', 'montagem') then 'aguardando' else status end
  where id = p_os;
  delete from public.os_itens where os_id = p_os;
  perform app_private.gravar_itens(p_os, p -> 'itens');
  if v_tipo = 'conserto' then update public.os_itens set etapa = null where os_id = p_os and etapa in ('laboratorio', 'montagem'); end if;
  -- tirou o servico mais atrasado: a OS passa para a etapa do que ficou
  select status into v_status from public.ordens_servico where id = p_os;
  if v_status < 'entregue' then
    select min(greatest(coalesce(etapa, v_status), v_status)) into v_menor from public.os_itens where os_id = p_os;
    if v_menor > v_status then perform public.mudar_status_os(p_os, v_menor); end if;
  end if;
end $$;

-- ------------------------------------------------------------------ 3. etapas
create or replace function public.mudar_etapa(p_os uuid, p_status public.os_status, p_receber public.forma_pagamento default null, p_liberar boolean default false)
returns void language plpgsql set search_path = ''
as $$
declare
  fluxo public.os_status[] := array['aguardando', 'laboratorio', 'montagem', 'pronto', 'entregue'];
  atual public.os_status; v_tipo text; v_saldo numeric;
begin
  perform app_private.exigir_equipe();
  select status, tipo into atual, v_tipo from public.ordens_servico where id = p_os and deleted_at is null for update;
  if not found then raise exception 'OS não encontrada.'; end if;
  if atual = p_status then return; end if;
  if v_tipo = 'conserto' then
    fluxo := array['aguardando', 'pronto', 'entregue'];
    if p_status in ('laboratorio', 'montagem') then raise exception 'Conserto só tem Aguardando, Pronto e Entregue.'; end if;
  end if;
  if p_status = 'cancelada' then
    if atual = 'entregue' then raise exception 'Desfaça a entrega antes de cancelar esta OS.'; end if;
  elsif atual = 'cancelada' then
    if p_status <> 'aguardando' then raise exception 'Uma OS reaberta volta para Aguardando.'; end if;
  elsif array_position(fluxo, p_status) > array_position(fluxo, atual) + 1 then raise exception 'A OS avança uma etapa por vez.';
  end if;

  if atual = 'entregue' then
    perform public.desfazer_entrega(p_os, p_status);
  elsif p_status = 'entregue' then
    select saldo_restante into v_saldo from public.v_ordens where id = p_os;
    if v_saldo > 0 and p_receber is null and not p_liberar then raise exception 'Esta OS ainda tem saldo em aberto.'; end if;
    if v_saldo > 0 and p_receber is null then
      update public.ordens_servico set status = 'entregue', entregue_em = now() where id = p_os;
    else
      perform public.entregar_os(p_os, p_receber);
    end if;
  else
    perform public.mudar_status_os(p_os, p_status);
  end if;
end $$;

create or replace function public.mudar_etapa_servico(p_item uuid, p_etapa public.os_status) returns public.os_status
language plpgsql security invoker set search_path = ''
as $$
declare v_os uuid; v_status public.os_status; v_menor public.os_status; v_outros jsonb;
begin
  perform app_private.exigir_equipe();
  if p_etapa >= 'entregue' then raise exception 'A entrega é da OS inteira.'; end if;
  select os_id into v_os from public.os_itens where id = p_item;
  select status into v_status from public.ordens_servico where id = v_os and deleted_at is null for update;
  if not found then raise exception 'Serviço não encontrado.'; end if;
  if p_etapa in ('laboratorio', 'montagem') and exists (select 1 from public.ordens_servico where id = v_os and tipo = 'conserto') then
    raise exception 'Conserto só tem Aguardando, Pronto e Entregue.';
  end if;
  if v_status >= 'entregue' then raise exception 'Esta OS já foi encerrada.'; end if;
  select coalesce(jsonb_object_agg(id, greatest(coalesce(etapa, v_status), v_status)), '{}'),
         least(p_etapa, min(greatest(coalesce(etapa, v_status), v_status)))
    into v_outros, v_menor from public.os_itens where os_id = v_os and id <> p_item;
  if v_menor <> v_status then perform public.mudar_status_os(v_os, v_menor); end if;
  update public.os_itens set etapa = nullif(case when id = p_item then p_etapa else (v_outros ->> id::text)::public.os_status end, v_menor)
  where os_id = v_os;
  return v_menor;
end $$;

-- ------------------------------------------------------------------ 4. backup
-- A importação passa a trazer o tipo; backup antigo, sem ele, entra como grau.
create or replace function public.importar_dados(p jsonb) returns jsonb
language plpgsql set search_path = ''
as $$
declare r jsonb := '{}'; n int; v_vazio constant text := '';
begin
  if not app_private.eh_dono() then raise exception 'Só o dono pode importar dados.' using errcode = '42501'; end if;
  if p ->> 'versao' is distinct from '1' or jsonb_typeof(p -> 'ordens_servico') is distinct from 'array' then
    raise exception 'Este arquivo não é um backup do sistema.';
  end if;
  perform pg_advisory_xact_lock(hashtext('numero_os'));

  insert into public.clientes (id, nome_receita, nome_contato, telefone, endereco, bairro, cidade, observacoes, origem, legado_id, mesclado_em_id, deleted_at, created_at)
  select x.id, coalesce(x.nome_receita, v_vazio), coalesce(x.nome_contato, v_vazio), x.telefone,
         coalesce(x.endereco, v_vazio), coalesce(x.bairro, v_vazio), coalesce(x.cidade, v_vazio), coalesce(x.observacoes, v_vazio),
         coalesce(x.origem, 'importado'), x.legado_id, x.mesclado_em_id, x.deleted_at, coalesce(x.created_at, now())
  from jsonb_populate_recordset(null::public.clientes, p -> 'clientes') x on conflict do nothing;
  get diagnostics n = row_count; r := r || jsonb_build_object('clientes', n);

  -- de/para dos clientes que ja existiam com outro id
  set local client_min_messages = warning;
  drop table if exists pg_temp.de_cliente; drop table if exists pg_temp.os_nova;
  create temp table de_cliente on commit drop as
    select x.id as de, coalesce((select c.id from public.clientes c where c.id = x.id),
                                (select c.id from public.clientes c where c.legado_id = x.legado_id)) as para
    from jsonb_populate_recordset(null::public.clientes, p -> 'clientes') x;
  -- cadastro que foi mesclado depois: segue para onde ele foi
  update pg_temp.de_cliente d set para = c.mesclado_em_id from public.clientes c where c.id = d.para and c.mesclado_em_id is not null
    and not exists (select 1 from jsonb_populate_recordset(null::public.clientes, p -> 'clientes') x where x.id = d.de and x.mesclado_em_id is not null);

  create temp table os_nova (id uuid primary key) on commit drop;
  with ins as (
    insert into public.ordens_servico (id, numero_os, cliente_id, nome_na_os, status, data_abertura, previsao_entrega, entregue_em,
      valor_total, forma_prevista, parcelas, observacoes, origem, legado_id, deleted_at, created_at, tipo)
    select x.id, x.numero_os, d.para, coalesce(x.nome_na_os, v_vazio), x.status, x.data_abertura, x.previsao_entrega, x.entregue_em,
      coalesce(x.valor_total, 0), x.forma_prevista, x.parcelas, coalesce(x.observacoes, v_vazio), coalesce(x.origem, 'importado'),
      x.legado_id, x.deleted_at, coalesce(x.created_at, now()), coalesce(x.tipo, 'grau')
    from jsonb_populate_recordset(null::public.ordens_servico, p -> 'ordens_servico') x
    join pg_temp.de_cliente d on d.de = x.cliente_id
    on conflict do nothing returning id)
  insert into pg_temp.os_nova select id from ins;
  get diagnostics n = row_count;
  r := r || jsonb_build_object('ordens_servico', n, 'ordens_ignoradas', jsonb_array_length(p -> 'ordens_servico') - n);

  insert into public.os_itens (id, os_id, tipo, descricao, quantidade, valor, etapa, ordem)
  select x.id, x.os_id, coalesce(x.tipo, 'servico'), coalesce(x.descricao, v_vazio), coalesce(x.quantidade, 1::smallint), coalesce(x.valor, 0), x.etapa, coalesce(x.ordem, 0::smallint)
  from jsonb_populate_recordset(null::public.os_itens, p -> 'os_itens') x join pg_temp.os_nova o on o.id = x.os_id on conflict do nothing;

  insert into public.receitas_graus (id, cliente_id, os_id, data_receita, od_esf, od_cil, od_eixo, od_adicao, od_dnp, od_altura,
    oe_esf, oe_cil, oe_eixo, oe_adicao, oe_dnp, oe_altura, perto_od, perto_oe, od_prisma, oe_prisma, medico, observacoes, dados_originais, legado_id, created_at)
  select x.id, d.para, x.os_id, x.data_receita, x.od_esf, x.od_cil, x.od_eixo, x.od_adicao, x.od_dnp, x.od_altura,
    x.oe_esf, x.oe_cil, x.oe_eixo, x.oe_adicao, x.oe_dnp, x.oe_altura, coalesce(x.perto_od, v_vazio), coalesce(x.perto_oe, v_vazio),
    coalesce(x.od_prisma, v_vazio), coalesce(x.oe_prisma, v_vazio), coalesce(x.medico, v_vazio), coalesce(x.observacoes, v_vazio), x.dados_originais, x.legado_id, coalesce(x.created_at, now())
  from jsonb_populate_recordset(null::public.receitas_graus, p -> 'receitas_graus') x
  join pg_temp.de_cliente d on d.de = x.cliente_id
  where x.os_id is null or exists (select 1 from pg_temp.os_nova o where o.id = x.os_id) on conflict do nothing;
  get diagnostics n = row_count; r := r || jsonb_build_object('receitas_graus', n);

  insert into public.pagamentos (id, os_id, cliente_id, valor, forma_pagamento, parcelas, pago_em, observacoes, automatico, legado_id, created_at)
  select x.id, x.os_id, d.para, x.valor, x.forma_pagamento, x.parcelas, x.pago_em, coalesce(x.observacoes, v_vazio), coalesce(x.automatico, false), x.legado_id, coalesce(x.created_at, now())
  from jsonb_populate_recordset(null::public.pagamentos, p -> 'pagamentos') x
  join pg_temp.os_nova o on o.id = x.os_id join pg_temp.de_cliente d on d.de = x.cliente_id on conflict do nothing;
  get diagnostics n = row_count; r := r || jsonb_build_object('pagamentos', n);

  insert into public.os_anexos (id, os_id, storage_path, tipo_anexo, created_at)
  select x.id, x.os_id, x.storage_path, coalesce(x.tipo_anexo, 'pedido'), coalesce(x.created_at, now())
  from jsonb_populate_recordset(null::public.os_anexos, p -> 'os_anexos') x join pg_temp.os_nova o on o.id = x.os_id on conflict do nothing;
  return r;
end $$;
