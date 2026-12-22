-- Cadastro completo do cliente e etapa de cada serviço dentro da mesma OS.
-- Só troca funções e acrescenta colunas a uma consulta. Nenhum dado é apagado ou alterado.
-- Pode rodar mais de uma vez sem problema.

-- ------------------------------------------------------------------ 1. endereço na ficha
create or replace view public.v_clientes with (security_invoker = true) as
select c.id, c.nome, nullif(c.nome_receita, '') as nome_receita, nullif(c.nome_contato, '') as nome_contato, c.telefone,
       nullif(c.observacoes, '') as observacoes, c.qtd_os, c.total_gasto, c.saldo_devedor as saldo_aberto, c.ultima_os_em as ultima_os,
       (select to_jsonb(r) - 'dados_originais' from public.receitas_graus r
         where r.cliente_id = c.id
           and (num_nonnulls(r.od_esf, r.od_cil, r.od_adicao, r.oe_esf, r.oe_cil, r.oe_adicao) > 0 or r.perto_od <> '' or r.perto_oe <> '')
         order by r.data_receita desc nulls last, r.created_at desc limit 1) as ultimo_grau,
       nullif(c.endereco, '') as endereco, nullif(c.bairro, '') as bairro, nullif(c.cidade, '') as cidade
from public.clientes_resumo c;

-- Além de não repetir a OS, grava o cadastro completo quando ele vier preenchido.
-- Campo em branco não apaga o que já estava no cadastro.
create or replace function public.abrir_os_unica(p_chave uuid, p jsonb) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare v_resultado uuid; k jsonb := p -> 'cadastro';
begin
  perform app_private.exigir_equipe();
  if p_chave is null then raise exception 'Falta a chave da operação.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_chave::text, 0));
  select resultado into v_resultado from app_private.operacoes where chave = p_chave and tipo = 'abrir_os';
  if found then return v_resultado; end if;
  v_resultado := public.abrir_os(p);
  if jsonb_typeof(k) = 'object' then
    update public.clientes set
      nome_contato = coalesce(nullif(btrim(k ->> 'nome_contato'), ''), nome_contato),
      endereco = coalesce(nullif(btrim(k ->> 'endereco'), ''), endereco),
      bairro = coalesce(nullif(btrim(k ->> 'bairro'), ''), bairro),
      cidade = coalesce(nullif(btrim(k ->> 'cidade'), ''), cidade),
      observacoes = coalesce(nullif(btrim(k ->> 'observacoes'), ''), observacoes)
    where id = (select cliente_id from public.ordens_servico where id = v_resultado);
  end if;
  insert into app_private.operacoes (chave, tipo, resultado) values (p_chave, 'abrir_os', v_resultado);
  return v_resultado;
end $$;

-- ------------------------------------------------------------------ 2. etapa de cada serviço
-- A etapa oficial é a da OS: sempre a do serviço mais atrasado. os_itens.etapa só vale quando
-- o serviço está adiante da OS; vazia ou menor, o serviço está na etapa da OS.
create or replace function app_private.gravar_itens(p_os uuid, p_itens jsonb) returns void
language sql set search_path = ''
as $$
  insert into public.os_itens (os_id, tipo, descricao, valor, ordem, etapa)
  select p_os, coalesce(nullif(i ->> 'tipo', ''), 'servico'), btrim(i ->> 'descricao'), coalesce((i ->> 'valor')::numeric, 0), (n - 1)::smallint,
         case when i ->> 'etapa' in ('laboratorio', 'montagem', 'pronto') then (i ->> 'etapa')::public.os_status end
  from jsonb_array_elements(coalesce(p_itens, '[]')) with ordinality as x (i, n)
  where btrim(coalesce(i ->> 'descricao', '')) <> ''
$$;

create or replace function public.editar_os(p_os uuid, p jsonb) returns void
language plpgsql set search_path = ''
as $$
declare num integer := (p ->> 'numero_os')::integer; v_total numeric := (p ->> 'valor_total')::numeric; v_pago numeric;
  v_status public.os_status; v_menor public.os_status;
begin
  perform app_private.exigir_equipe();
  perform 1 from public.ordens_servico where id = p_os and deleted_at is null for update;
  if not found then raise exception 'OS não encontrada.'; end if;
  if exists (select 1 from public.ordens_servico where numero_os = num and id <> p_os) then raise exception 'Já existe uma OS com o número %.', num; end if;
  select coalesce(sum(valor), 0) into v_pago from public.pagamentos where os_id = p_os;
  if v_total > 0 and v_total < v_pago then raise exception 'O valor total não pode ser menor que o já recebido.'; end if;
  update public.ordens_servico set numero_os = num, nome_na_os = btrim(coalesce(p ->> 'nome_na_os', '')),
    data_abertura = (p ->> 'aberta_em')::date, previsao_entrega = nullif(p ->> 'previsao_entrega', '')::date,
    valor_total = v_total, observacoes = btrim(coalesce(p ->> 'observacoes', ''))
  where id = p_os;
  delete from public.os_itens where os_id = p_os;
  perform app_private.gravar_itens(p_os, p -> 'itens');
  -- tirou o servico mais atrasado: a OS passa para a etapa do que ficou
  select status into v_status from public.ordens_servico where id = p_os;
  if v_status < 'entregue' then
    select min(greatest(coalesce(etapa, v_status), v_status)) into v_menor from public.os_itens where os_id = p_os;
    if v_menor > v_status then perform public.mudar_status_os(p_os, v_menor); end if;
  end if;
end $$;

-- OS que volta de etapa, é cancelada ou reaberta leva todos os serviços junto.
create or replace function app_private.recolher_itens() returns trigger
language plpgsql set search_path = ''
as $$
begin
  update public.os_itens set etapa = null where os_id = new.id and etapa is not null;
  return null;
end $$;
drop trigger if exists recolher_itens on public.ordens_servico;
create trigger recolher_itens after update of status on public.ordens_servico
for each row when (new.status < old.status or (new.status = 'cancelada' and old.status <> 'cancelada'))
execute function app_private.recolher_itens();

-- Muda a etapa de um serviço só e devolve a etapa em que a OS ficou.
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
  if v_status >= 'entregue' then raise exception 'Esta OS já foi encerrada.'; end if;
  select coalesce(jsonb_object_agg(id, greatest(coalesce(etapa, v_status), v_status)), '{}'),
         least(p_etapa, min(greatest(coalesce(etapa, v_status), v_status)))
    into v_outros, v_menor from public.os_itens where os_id = v_os and id <> p_item;
  if v_menor <> v_status then perform public.mudar_status_os(v_os, v_menor); end if;
  update public.os_itens set etapa = nullif(case when id = p_item then p_etapa else (v_outros ->> id::text)::public.os_status end, v_menor)
  where os_id = v_os;
  return v_menor;
end $$;

-- ------------------------------------------------------------------ 3. backup
-- A importação passa a trazer também endereço, bairro e cidade.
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
      valor_total, forma_prevista, parcelas, observacoes, origem, legado_id, deleted_at, created_at)
    select x.id, x.numero_os, d.para, coalesce(x.nome_na_os, v_vazio), x.status, x.data_abertura, x.previsao_entrega, x.entregue_em,
      coalesce(x.valor_total, 0), x.forma_prevista, x.parcelas, coalesce(x.observacoes, v_vazio), coalesce(x.origem, 'importado'),
      x.legado_id, x.deleted_at, coalesce(x.created_at, now())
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

-- ------------------------------------------------------------------ 4. permissões
revoke execute on function public.mudar_etapa_servico(uuid, public.os_status) from public, anon;
grant execute on function public.mudar_etapa_servico(uuid, public.os_status) to authenticated;
revoke execute on function app_private.recolher_itens() from public, anon, authenticated;
