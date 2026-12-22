-- Junta as duas versoes do sistema: mantem o esquema e os dados que ja estavam no ar
-- e acrescenta o que as telas novas usam. Nada e apagado.

-- "hoje" do banco passa a ser o dia da loja, nao o de Londres
do $$ begin execute format('alter database %I set timezone to %L', current_database(), 'America/Sao_Paulo'); end $$;

-- ---------------------------------------------------------------- dono reservado
-- Com e-mails nesta lista, so eles entram como dono. Vazia, vale a primeira conta criada.
create table app_private.donos (email text primary key);
revoke all on app_private.donos from public, anon, authenticated;

create or replace function app_private.novo_usuario() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_dono boolean;
begin
  perform pg_advisory_xact_lock(hashtext('equipe_novo_usuario'));
  if exists (select 1 from app_private.donos) then
    v_dono := exists (select 1 from app_private.donos where lower(email) = lower(new.email));
  else
    v_dono := not exists (select 1 from public.equipe where papel = 'dono' and ativo);
  end if;
  insert into public.equipe (user_id, nome, email, papel, ativo)
  values (new.id, coalesce(split_part(new.email, '@', 1), ''), new.email,
          case when v_dono then 'dono'::public.papel_equipe else 'atendente'::public.papel_equipe end, v_dono)
  on conflict (user_id) do nothing;
  return new;
end $$;

-- ---------------------------------------------------------------- colunas e tabelas novas
alter table public.receitas_graus add column od_prisma text not null default '', add column oe_prisma text not null default '';

create table public.configuracoes (
  id smallint primary key default 1 check (id = 1),
  nome_loja text not null default 'Oficina dos Óculos Prechet',
  msg_confirmacao text not null default 'Olá, {nome}! Aqui é da {loja}. Abrimos sua OS {os}: {servico}. Previsão de entrega: {previsao}.',
  msg_pronto text not null default 'Olá, {nome}! Aqui é da {loja}. Seus óculos (OS {os}) já estão prontos para retirada.{saldo}',
  msg_cobranca text not null default 'Olá, {nome}! Aqui é da {loja}. Passando para lembrar do valor em aberto da OS {os}: {valor_saldo}. Qualquer dúvida, é só chamar.',
  whatsapp_automatico boolean not null default false
);
insert into public.configuracoes default values;

create table public.os_eventos (
  id uuid primary key default gen_random_uuid(),
  os_id uuid not null references public.ordens_servico (id),
  de public.os_status,
  para public.os_status not null,
  usuario_id uuid,
  created_at timestamptz not null default now()
);
create index os_eventos_os_idx on public.os_eventos (os_id, created_at);

create function app_private.registrar_etapa() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.os_eventos (os_id, para, usuario_id) values (new.id, new.status, auth.uid());
  elsif new.status is distinct from old.status then
    insert into public.os_eventos (os_id, de, para, usuario_id) values (new.id, old.status, new.status, auth.uid());
  end if;
  return null;
end $$;
create trigger registrar_etapa after insert or update of status on public.ordens_servico
for each row execute function app_private.registrar_etapa();

-- um aviso automatico com erro pode ser tentado de novo; pendente ou enviado, nunca
drop index public.whatsapp_auto_unico;
create unique index whatsapp_auto_unico on public.whatsapp_logs (os_id, evento)
  where modo = 'automatico' and status_envio <> 'erro';

-- ---------------------------------------------------------------- consultas das telas
create view public.v_ordens with (security_invoker = true) as
select id, numero_os, cliente_id, status, nullif(nome_na_os, '') as nome_na_os, data_abertura as aberta_em,
       previsao_entrega, entregue_em, valor_total, nullif(observacoes, '') as observacoes, created_at,
       cliente_nome, cliente_telefone as telefone, total_pago,
       case when status = 'cancelada' then 0 else saldo_restante end as saldo_restante, atrasada,
       replace(itens_resumo, ' · ', ', ') as resumo
from public.os_resumo;

create view public.v_clientes with (security_invoker = true) as
select c.id, c.nome, nullif(c.nome_receita, '') as nome_receita, nullif(c.nome_contato, '') as nome_contato, c.telefone,
       nullif(c.observacoes, '') as observacoes, c.qtd_os, c.total_gasto, c.saldo_devedor as saldo_aberto, c.ultima_os_em as ultima_os,
       (select to_jsonb(r) - 'dados_originais' from public.receitas_graus r
         where r.cliente_id = c.id
           and (num_nonnulls(r.od_esf, r.od_cil, r.od_adicao, r.oe_esf, r.oe_cil, r.oe_adicao) > 0 or r.perto_od <> '' or r.perto_oe <> '')
         order by r.data_receita desc nulls last, r.created_at desc limit 1) as ultimo_grau
from public.clientes_resumo c;

-- ---------------------------------------------------------------- operacoes
create function app_private.exigir_equipe() returns void
language plpgsql stable set search_path = ''
as $$
begin
  if not app_private.eh_equipe() then raise exception 'Sua conta ainda não foi liberada.' using errcode = '42501'; end if;
end $$;

create function app_private.normalizar_nome(t text) returns text
language sql immutable set search_path = ''
as $$
  select btrim(regexp_replace(translate(lower(coalesce(t, '')), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'), '\s+', ' ', 'g'))
$$;

-- Por telefone; sem telefone igual, por nome, desde que os telefones nao se contradigam.
create function public.buscar_cliente(p_telefone text, p_nome_receita text, p_nome_contato text) returns uuid
language sql stable set search_path = ''
as $$
  with e as (
    select app_private.normalizar_telefone(p_telefone) as tel,
           nullif(app_private.normalizar_nome(p_nome_receita), '') as nr,
           nullif(app_private.normalizar_nome(p_nome_contato), '') as nc)
  select c.id from public.clientes c, e
  where c.deleted_at is null
    and (c.telefone = e.tel
      or ((c.telefone is null or e.tel is null)
          and (app_private.normalizar_nome(c.nome_receita) in (e.nr, e.nc) or app_private.normalizar_nome(c.nome_contato) in (e.nr, e.nc))))
  order by (c.telefone = e.tel) desc nulls last, c.created_at limit 1
$$;

create function app_private.gravar_itens(p_os uuid, p_itens jsonb) returns void
language sql set search_path = ''
as $$
  insert into public.os_itens (os_id, tipo, descricao, valor, ordem)
  select p_os, coalesce(nullif(i ->> 'tipo', ''), 'servico'), btrim(i ->> 'descricao'), coalesce((i ->> 'valor')::numeric, 0), (n - 1)::smallint
  from jsonb_array_elements(coalesce(p_itens, '[]')) with ordinality as x (i, n)
  where btrim(coalesce(i ->> 'descricao', '')) <> ''
$$;

create function public.registrar_receita(p_cliente uuid, p_os uuid, p jsonb) returns uuid
language plpgsql set search_path = ''
as $$
declare novo uuid;
begin
  perform app_private.exigir_equipe();
  if p_os is not null then select cliente_id into p_cliente from public.ordens_servico where id = p_os; end if;
  insert into public.receitas_graus (cliente_id, os_id, data_receita, od_esf, od_cil, od_eixo, od_adicao, od_dnp, od_altura,
    oe_esf, oe_cil, oe_eixo, oe_adicao, oe_dnp, oe_altura, perto_od, perto_oe, od_prisma, oe_prisma, medico, observacoes)
  select p_cliente, p_os, r.data_receita, r.od_esf, r.od_cil, r.od_eixo, r.od_adicao, r.od_dnp, r.od_altura,
    r.oe_esf, r.oe_cil, r.oe_eixo, r.oe_adicao, r.oe_dnp, r.oe_altura, coalesce(r.perto_od, ''), coalesce(r.perto_oe, ''),
    coalesce(r.od_prisma, ''), coalesce(r.oe_prisma, ''), coalesce(r.medico, ''), coalesce(r.observacoes, '')
  from jsonb_populate_record(null::public.receitas_graus, p) r
  returning id into novo;
  return novo;
end $$;

create function public.registrar_pagamento(p_os uuid, p_valor numeric, p_forma public.forma_pagamento,
  p_parcelas integer default null, p_detalhe text default null, p_data date default null) returns uuid
language plpgsql set search_path = ''
as $$
declare o record; v_saldo numeric; novo uuid;
begin
  perform app_private.exigir_equipe();
  select * into o from public.ordens_servico where id = p_os and deleted_at is null for update;
  if not found then raise exception 'OS não encontrada.'; end if;
  if o.status = 'cancelada' then raise exception 'Esta OS está cancelada.'; end if;
  if coalesce(p_valor, 0) <= 0 then raise exception 'Informe um valor maior que zero.'; end if;
  select saldo_restante into v_saldo from public.v_ordens where id = p_os;
  if p_valor > v_saldo then raise exception 'O valor passa do saldo da OS. Confira o valor total antes de registrar.'; end if;
  insert into public.pagamentos (os_id, cliente_id, valor, forma_pagamento, parcelas, observacoes, pago_em)
  values (p_os, o.cliente_id, p_valor, p_forma, p_parcelas, coalesce(btrim(p_detalhe), ''),
          case when p_data is null or p_data = (now() at time zone 'America/Sao_Paulo')::date then now()
               else (p_data + time '12:00') at time zone 'America/Sao_Paulo' end)
  returning id into novo;
  return novo;
end $$;

create function public.abrir_os(p jsonb) returns uuid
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
  insert into public.ordens_servico (numero_os, cliente_id, nome_na_os, previsao_entrega, valor_total, observacoes)
  values (num, cli, nc, (p ->> 'previsao_entrega')::date, (p ->> 'valor_total')::numeric, btrim(coalesce(p ->> 'observacoes', '')))
  returning id into v_os;
  perform app_private.gravar_itens(v_os, p -> 'itens');
  if jsonb_typeof(p -> 'receita') = 'object' then perform public.registrar_receita(cli, v_os, p -> 'receita'); end if;
  if coalesce((p #>> '{sinal,valor}')::numeric, 0) > 0 then
    perform public.registrar_pagamento(v_os, (p #>> '{sinal,valor}')::numeric, (p #>> '{sinal,forma}')::public.forma_pagamento, null, 'Sinal');
  end if;
  return v_os;
end $$;

create function public.editar_os(p_os uuid, p jsonb) returns void
language plpgsql set search_path = ''
as $$
declare num integer := (p ->> 'numero_os')::integer; v_total numeric := (p ->> 'valor_total')::numeric; v_pago numeric;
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
end $$;

-- Avanca uma etapa por vez; voltar corrige engano. Entregar com saldo exige receber ou liberar.
create function public.mudar_etapa(p_os uuid, p_status public.os_status, p_receber public.forma_pagamento default null, p_liberar boolean default false)
returns void language plpgsql set search_path = ''
as $$
declare
  fluxo constant public.os_status[] := array['aguardando', 'laboratorio', 'montagem', 'pronto', 'entregue'];
  atual public.os_status; v_saldo numeric;
begin
  perform app_private.exigir_equipe();
  select status into atual from public.ordens_servico where id = p_os and deleted_at is null for update;
  if not found then raise exception 'OS não encontrada.'; end if;
  if atual = p_status then return; end if;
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

-- Desfazer entrega apaga o pagamento automatico da propria entrega; atendente tambem precisa poder.
create or replace function public.desfazer_entrega(p_os_id uuid, p_status public.os_status default 'pronto') returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  if p_status in ('entregue', 'cancelada') then raise exception 'Escolha uma etapa de andamento.'; end if;
  delete from public.pagamentos where os_id = p_os_id and automatico
    and exists (select 1 from public.ordens_servico where id = p_os_id and status = 'entregue');
  update public.ordens_servico set status = p_status, entregue_em = null where id = p_os_id and status = 'entregue';
end $$;

create function public.trocar_cliente(p_os uuid, p_cliente uuid) returns void
language plpgsql set search_path = ''
as $$
begin
  perform app_private.exigir_equipe();
  perform 1 from public.clientes where id = p_cliente and deleted_at is null for share;
  if not found then raise exception 'Cliente não encontrado.'; end if;
  update public.ordens_servico set cliente_id = p_cliente where id = p_os;
  update public.receitas_graus set cliente_id = p_cliente where os_id = p_os;
  update public.pagamentos set cliente_id = p_cliente where os_id = p_os;
  update public.whatsapp_logs set cliente_id = p_cliente where os_id = p_os;
end $$;

-- Mescla pela funcao que ja existia e anota no destino o que nao coube nele.
create function public.juntar_clientes(p_origem uuid, p_destino uuid) returns void
language plpgsql set search_path = ''
as $$
declare o public.clientes; d public.clientes; nota text;
begin
  perform app_private.exigir_equipe();
  select * into o from public.clientes where id = p_origem;
  select * into d from public.clientes where id = p_destino;
  perform public.mesclar_clientes(p_origem, p_destino);
  nota := concat_ws(E'\n', case when o.telefone <> d.telefone then 'Outro telefone: ' || o.telefone end,
    case when app_private.normalizar_nome(o.nome) not in (app_private.normalizar_nome(d.nome), app_private.normalizar_nome(d.nome_contato), 'sem nome')
      then 'Também cadastrado como: ' || o.nome end);
  if nota <> '' then
    update public.clientes set observacoes = btrim(observacoes || E'\n' || nota, E'\n') where id = p_destino;
  end if;
end $$;

-- Reserva o aviso antes de chamar a Evolution API. Sem retorno = nao enviar.
create function public.reservar_aviso_pronto(p_os uuid) returns uuid
language plpgsql set search_path = ''
as $$
declare o record; novo uuid;
begin
  perform app_private.exigir_equipe();
  if not (select whatsapp_automatico from public.configuracoes) then return null; end if;
  select * into o from public.v_ordens where id = p_os;
  if not found or o.status <> 'pronto' or o.telefone is null then return null; end if;
  insert into public.whatsapp_logs (os_id, cliente_id, telefone, evento, modo, status_envio)
  values (p_os, o.cliente_id, o.telefone, 'oculos_pronto', 'automatico', 'pendente')
  on conflict do nothing returning id into novo;
  return novo;
end $$;

-- ---------------------------------------------------------------- backup
create or replace function public.exportar_backup() returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
begin
  if not app_private.eh_dono() then raise exception 'Só o dono pode baixar o backup.' using errcode = '42501'; end if;
  return jsonb_build_object('gerado_em', now(), 'versao', 1,
    'configuracoes',  (select to_jsonb(t) from public.configuracoes t),
    'clientes',       coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.clientes t), '[]'),
    'ordens_servico', coalesce((select jsonb_agg(to_jsonb(t) order by t.numero_os) from public.ordens_servico t), '[]'),
    'os_itens',       coalesce((select jsonb_agg(to_jsonb(t)) from public.os_itens t), '[]'),
    'receitas_graus', coalesce((select jsonb_agg(to_jsonb(t)) from public.receitas_graus t), '[]'),
    'pagamentos',     coalesce((select jsonb_agg(to_jsonb(t) order by t.pago_em) from public.pagamentos t), '[]'),
    'os_anexos',      coalesce((select jsonb_agg(to_jsonb(t)) from public.os_anexos t), '[]'),
    'os_eventos',     coalesce((select jsonb_agg(to_jsonb(t)) from public.os_eventos t), '[]'),
    'whatsapp_logs',  coalesce((select jsonb_agg(to_jsonb(t)) from public.whatsapp_logs t), '[]'));
end $$;

-- Pode rodar de novo com o mesmo arquivo. Reconhece o registro pelo id ou pelo id da pagina antiga (legado_id);
-- OS que ja existe fica como esta, com itens, receitas e pagamentos.
create function public.importar_dados(p jsonb) returns jsonb
language plpgsql set search_path = ''
as $$
declare r jsonb := '{}'; n int; v_vazio constant text := '';
begin
  if not app_private.eh_dono() then raise exception 'Só o dono pode importar dados.' using errcode = '42501'; end if;
  if p ->> 'versao' is distinct from '1' or jsonb_typeof(p -> 'ordens_servico') is distinct from 'array' then
    raise exception 'Este arquivo não é um backup do sistema.';
  end if;
  perform pg_advisory_xact_lock(hashtext('numero_os'));

  insert into public.clientes (id, nome_receita, nome_contato, telefone, observacoes, origem, legado_id, mesclado_em_id, deleted_at, created_at)
  select x.id, coalesce(x.nome_receita, v_vazio), coalesce(x.nome_contato, v_vazio), x.telefone, coalesce(x.observacoes, v_vazio),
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

-- ---------------------------------------------------------------- permissoes
-- O Supabase libera tudo para quem esta logado; sem isto, uma conta podia se promover a dona.
revoke all on public.equipe from anon, authenticated;
grant select, update (nome) on public.equipe to authenticated;

revoke all on public.configuracoes, public.os_eventos, public.v_ordens, public.v_clientes from anon, authenticated;
grant select on public.configuracoes, public.os_eventos, public.v_ordens, public.v_clientes to authenticated;
grant update on public.configuracoes to authenticated;
alter table public.configuracoes enable row level security;
alter table public.os_eventos enable row level security;
create policy configuracoes_ver on public.configuracoes for select to authenticated using ((select app_private.eh_equipe()));
create policy configuracoes_editar on public.configuracoes for update to authenticated
  using ((select app_private.eh_dono())) with check ((select app_private.eh_dono()));
create policy os_eventos_ver on public.os_eventos for select to authenticated using ((select app_private.eh_equipe()));

-- quem edita a OS precisa poder trocar os itens; desfazer entrega remove so o pagamento automatico
drop policy os_itens_apagar on public.os_itens;
create policy os_itens_apagar on public.os_itens for delete to authenticated using ((select app_private.eh_equipe()));
drop policy pagamentos_apagar on public.pagamentos;
create policy pagamentos_apagar on public.pagamentos for delete to authenticated
  using ((select app_private.eh_dono()) or (automatico and (select app_private.eh_equipe())));

revoke execute on all functions in schema app_private from public, anon;
grant execute on function app_private.exigir_equipe(), app_private.normalizar_nome(text), app_private.gravar_itens(uuid, jsonb) to authenticated;
revoke execute on function app_private.novo_usuario(), app_private.registrar_etapa() from authenticated;
revoke execute on function public.buscar_cliente(text, text, text), public.registrar_receita(uuid, uuid, jsonb),
  public.registrar_pagamento(uuid, numeric, public.forma_pagamento, integer, text, date), public.abrir_os(jsonb), public.editar_os(uuid, jsonb),
  public.mudar_etapa(uuid, public.os_status, public.forma_pagamento, boolean), public.trocar_cliente(uuid, uuid), public.juntar_clientes(uuid, uuid),
  public.reservar_aviso_pronto(uuid), public.importar_dados(jsonb) from public, anon;
grant execute on function public.buscar_cliente(text, text, text), public.registrar_receita(uuid, uuid, jsonb),
  public.registrar_pagamento(uuid, numeric, public.forma_pagamento, integer, text, date), public.abrir_os(jsonb), public.editar_os(uuid, jsonb),
  public.mudar_etapa(uuid, public.os_status, public.forma_pagamento, boolean), public.trocar_cliente(uuid, uuid), public.juntar_clientes(uuid, uuid),
  public.reservar_aviso_pronto(uuid), public.importar_dados(jsonb) to authenticated;
