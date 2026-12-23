-- CPF na ficha do cliente, junção de fichas pelo CPF e serviço avulso (sem OS e sem cadastro).
-- Só acrescenta. Nenhuma ficha é juntada, alterada ou apagada por este arquivo, e os endereços já gravados continuam no banco.
-- Rode uma vez só, antes de publicar o site novo. Se algo falhar no meio, desfaz tudo.

-- ------------------------------------------------------------------ 1. CPF
create function app_private.cpf_valido(p text) returns boolean
language sql immutable set search_path = ''
as $$
  select p ~ '^[0-9]{11}$' and p !~ '^(.)\1{10}$'
    and (select (sum(substr(p, i, 1)::int * (11 - i)) * 10 % 11 % 10)::int from generate_series(1, 9) i) = substr(p, 10, 1)::int
    and (select (sum(substr(p, i, 1)::int * (12 - i)) * 10 % 11 % 10)::int from generate_series(1, 10) i) = substr(p, 11, 1)::int
$$;

alter table public.clientes add column cpf text,
  add constraint clientes_cpf_formato check (cpf is null or cpf ~ '^[0-9]{11}$');
comment on column public.clientes.cpf is 'Só números. Não se repete entre as fichas ativas da mesma ótica: é o critério principal para juntar fichas.';
-- a mesma pessoa pode ser cliente de duas óticas; ficha arquivada guarda o CPF sem ocupar a vaga
create unique index clientes_cpf_unico on public.clientes (empresa_id, cpf) where cpf is not null and deleted_at is null;

create or replace function app_private.clientes_normalizar() returns trigger
language plpgsql set search_path = ''
as $$
declare v_outra text;
begin
  new.telefone := app_private.normalizar_telefone(new.telefone);
  new.cpf := nullif(regexp_replace(coalesce(new.cpf, ''), '\D', '', 'g'), '');
  if new.cpf is not null and not app_private.cpf_valido(new.cpf) then
    raise exception 'Este CPF não existe. Confira os números.';
  end if;
  if new.cpf is not null and new.deleted_at is null then
    select nome into v_outra from public.clientes
     where empresa_id = new.empresa_id and cpf = new.cpf and deleted_at is null and id <> new.id;
    if found then raise exception 'Este CPF já está na ficha de %.', v_outra; end if;
  end if;
  return new;
end $$;
drop trigger clientes_normalizar on public.clientes;
create trigger clientes_normalizar before insert or update of telefone, cpf, deleted_at on public.clientes
  for each row execute function app_private.clientes_normalizar();

-- ------------------------------------------------------------------ 2. ficha: CPF e quanto gastou em consertos
create or replace view public.v_clientes with (security_invoker = true) as
select c.id, c.nome, nullif(c.nome_receita, '') as nome_receita, nullif(c.nome_contato, '') as nome_contato, c.telefone,
       nullif(c.observacoes, '') as observacoes, c.qtd_os, c.total_gasto, c.saldo_devedor as saldo_aberto, c.ultima_os_em as ultima_os,
       (select to_jsonb(r) - 'dados_originais' from public.receitas_graus r
         where r.cliente_id = c.id
           and (num_nonnulls(r.od_esf, r.od_cil, r.od_adicao, r.oe_esf, r.oe_cil, r.oe_adicao) > 0 or r.perto_od <> '' or r.perto_oe <> '')
         order by r.data_receita desc nulls last, r.created_at desc limit 1) as ultimo_grau,
       nullif(c.endereco, '') as endereco, nullif(c.bairro, '') as bairro, nullif(c.cidade, '') as cidade,
       k.cpf,
       coalesce((select sum(g.valor) from public.pagamentos g join public.ordens_servico o on o.id = g.os_id
         where g.cliente_id = c.id and o.tipo = 'conserto'), 0)::numeric(10, 2) as gasto_consertos
from public.clientes_resumo c join public.clientes k on k.id = c.id;

-- ------------------------------------------------------------------ 3. achar a ficha: primeiro pelo CPF
-- Mesmo CPF é a mesma pessoa. CPF diferente nunca é, nem com telefone ou nome igual (telefone da família).
drop function public.buscar_cliente(text, text, text);
create function public.buscar_cliente(p_telefone text, p_nome_receita text, p_nome_contato text, p_cpf text default null) returns uuid
language sql stable set search_path = ''
as $$
  with e as (
    select app_private.normalizar_telefone(p_telefone) as tel,
           nullif(app_private.normalizar_nome(p_nome_receita), '') as nr,
           nullif(app_private.normalizar_nome(p_nome_contato), '') as nc,
           nullif(regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g'), '') as cpf)
  select c.id from public.clientes c, e
  where c.deleted_at is null
    and (c.cpf = e.cpf
      or ((c.cpf is null or e.cpf is null)
        and (c.telefone = e.tel
          or ((c.telefone is null or e.tel is null)
              and (app_private.normalizar_nome(c.nome_receita) in (e.nr, e.nc) or app_private.normalizar_nome(c.nome_contato) in (e.nr, e.nc))))))
  order by (c.cpf = e.cpf) desc nulls last, (c.telefone = e.tel) desc nulls last, c.created_at limit 1
$$;

create or replace function public.abrir_os(p jsonb) returns uuid
language plpgsql set search_path = ''
as $$
declare
  cli uuid := nullif(p ->> 'cliente_id', '')::uuid;
  num integer := nullif(p ->> 'numero_os', '')::integer;
  nr text := btrim(coalesce(p ->> 'nome_receita', ''));
  nc text := btrim(coalesce(p ->> 'nome_contato', ''));
  tel text := app_private.normalizar_telefone(p ->> 'telefone');
  v_cpf text := nullif(regexp_replace(coalesce(p ->> 'cpf', ''), '\D', '', 'g'), '');
  novo boolean := coalesce((p ->> 'criar_novo')::boolean, false);
  v_os uuid;
begin
  perform app_private.exigir_equipe();
  perform pg_advisory_xact_lock(hashtext('numero_os'));
  if nullif(p ->> 'previsao_entrega', '') is null then raise exception 'Informe a previsão de entrega.'; end if;
  if (p ->> 'valor_total') is null then raise exception 'Informe o valor total.'; end if;
  if tel is not null and tel !~ '^[1-9][0-9]{9,10}$' then raise exception 'Telefone precisa do DDD e ter 10 ou 11 números.'; end if;

  if cli is null and not novo then cli := public.buscar_cliente(tel, nr, nc, v_cpf); end if;
  if cli is null then
    if nr = '' and nc = '' then raise exception 'Informe o nome do cliente.'; end if;
    insert into public.clientes (nome_receita, nome_contato, telefone, cpf) values (nr, nc, tel, v_cpf) returning id into cli;
  else
    if exists (select 1 from public.clientes where id = cli and cpf <> v_cpf) then
      raise exception 'O CPF digitado é diferente do que está na ficha deste cliente.';
    end if;
    -- completa o que falta no cadastro, sem apagar o que ja existe
    update public.clientes set nome_receita = coalesce(nullif(btrim(nome_receita), ''), nr),
      nome_contato = coalesce(nullif(btrim(nome_contato), ''), nc), telefone = coalesce(telefone, tel), cpf = coalesce(cpf, v_cpf)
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

-- ------------------------------------------------------------------ 4. juntar fichas
-- Tudo da origem passa para o destino e a origem fica arquivada. CPFs diferentes são pessoas diferentes: não junta.
create or replace function public.mesclar_clientes(p_origem uuid, p_destino uuid) returns public.clientes
language plpgsql security invoker set search_path = ''
as $$
declare
  o public.clientes;
  d public.clientes;
begin
  if p_origem = p_destino then raise exception 'Escolha dois cadastros diferentes.'; end if;
  select * into o from public.clientes where id = p_origem and deleted_at is null for update;
  select * into d from public.clientes where id = p_destino and deleted_at is null for update;
  if o.id is null or d.id is null then raise exception 'Cliente não encontrado.'; end if;
  if o.cpf <> d.cpf then raise exception 'Os CPFs são diferentes: são duas pessoas. Confira antes de juntar.'; end if;

  update public.ordens_servico set cliente_id = d.id where cliente_id = o.id;
  update public.receitas_graus set cliente_id = d.id where cliente_id = o.id;
  update public.pagamentos     set cliente_id = d.id where cliente_id = o.id;
  update public.whatsapp_logs  set cliente_id = d.id where cliente_id = o.id;

  -- a origem sai primeiro, para o CPF dela poder passar ao destino
  update public.clientes set deleted_at = now(), mesclado_em_id = d.id where id = o.id;
  update public.clientes set
    nome_receita = case when btrim(d.nome_receita) = '' then o.nome_receita else d.nome_receita end,
    nome_contato = case when btrim(d.nome_contato) = '' then o.nome_contato else d.nome_contato end,
    telefone     = coalesce(d.telefone, o.telefone),
    cpf          = coalesce(d.cpf, o.cpf),
    endereco     = case when btrim(d.endereco) = '' then o.endereco else d.endereco end,
    bairro       = case when btrim(d.bairro) = '' then o.bairro else d.bairro end,
    cidade       = case when btrim(d.cidade) = '' then o.cidade else d.cidade end,
    observacoes  = case
                     when btrim(o.observacoes) = '' then d.observacoes
                     when btrim(d.observacoes) = '' then o.observacoes
                     else d.observacoes || E'\n' || o.observacoes
                   end
  where id = d.id
  returning * into d;
  return d;
end $$;

-- CPF escrito nas observações, no serviço ou no nome da OS e que ainda não está na ficha. Só mostra; quem decide é a pessoa.
-- Vale o número com pontos e traço, ou logo depois da palavra CPF: telefone tem 11 números também.
create function public.cpfs_anotados()
returns table (cliente_id uuid, cliente_nome text, cpf text, numero_os integer, ficha_id uuid, ficha_nome text)
language sql stable security invoker set search_path = ''
as $$
  with textos as (
    select c.id, null::integer as numero_os, c.observacoes as t from public.clientes c
    union all select o.cliente_id, o.numero_os, concat_ws(E'\n', o.nome_na_os, o.observacoes) from public.ordens_servico o where o.deleted_at is null
    union all select o.cliente_id, o.numero_os, i.descricao from public.os_itens i join public.ordens_servico o on o.id = i.os_id where o.deleted_at is null
  ), achados as (
    select x.id, x.numero_os, regexp_replace(coalesce(m[1], m[2]), '\D', '', 'g') as cpf
    from textos x cross join lateral regexp_matches(x.t,
      '(?<!\d)(\d{3}\.\d{3}\.\d{3}\s?-\s?\d{2})(?!\d)|cpf\D{0,6}(\d{3}[. ]?\d{3}[. ]?\d{3}[- ]?\d{2})(?!\d)', 'gi') m
  )
  select distinct on (c.id, a.cpf) c.id, c.nome, a.cpf, a.numero_os, f.id, f.nome
  from achados a
  join public.clientes c on c.id = a.id and c.deleted_at is null and c.cpf is null
  left join public.clientes f on f.empresa_id = c.empresa_id and f.cpf = a.cpf and f.deleted_at is null
  where app_private.cpf_valido(a.cpf)
  order by c.id, a.cpf, a.numero_os
$$;

-- ------------------------------------------------------------------ 5. serviço avulso
create table public.servicos_avulsos (
  id uuid primary key,
  empresa_id uuid not null default app_private.minha_empresa() references public.empresas (id),
  nome text not null check (btrim(nome) <> ''),
  descricao text not null check (btrim(descricao) <> ''),
  valor numeric(10, 2) not null check (valor > 0),
  forma_pagamento public.forma_pagamento not null,
  feito_em timestamptz not null default now(),
  created_at timestamptz not null default now()
);
comment on table public.servicos_avulsos is 'Conserto rápido pago na hora, sem OS e sem ficha de cliente: o que foi feito, o valor e o nome. Entra no caixa.';
create index servicos_avulsos_empresa_data_idx on public.servicos_avulsos (empresa_id, feito_em);

alter table public.servicos_avulsos enable row level security;
revoke all on public.servicos_avulsos from public, anon, authenticated;
grant select, insert, delete on public.servicos_avulsos to authenticated;
create policy servicos_avulsos_ver on public.servicos_avulsos for select to authenticated using (empresa_id = (select app_private.minha_empresa()));
create policy servicos_avulsos_criar on public.servicos_avulsos for insert to authenticated with check (empresa_id = (select app_private.minha_empresa()));
create policy servicos_avulsos_apagar on public.servicos_avulsos for delete to authenticated
  using (empresa_id = (select app_private.minha_empresa()) and (select app_private.eh_dono()));

-- A chave é o próprio id: repetir o pedido depois de uma queda de internet não cobra duas vezes.
create function public.registrar_avulso(p_chave uuid, p_nome text, p_descricao text, p_valor numeric, p_forma public.forma_pagamento) returns uuid
language plpgsql security invoker set search_path = ''
as $$
begin
  perform app_private.exigir_equipe();
  if p_chave is null then raise exception 'Falta a chave da operação.'; end if;
  if btrim(coalesce(p_descricao, '')) = '' then raise exception 'Informe o que foi feito.'; end if;
  if coalesce(p_valor, 0) <= 0 then raise exception 'Informe um valor maior que zero.'; end if;
  if btrim(coalesce(p_nome, '')) = '' then raise exception 'Informe o nome da pessoa.'; end if;
  insert into public.servicos_avulsos (id, nome, descricao, valor, forma_pagamento)
  values (p_chave, btrim(p_nome), btrim(p_descricao), p_valor, p_forma) on conflict (id) do nothing;
  return p_chave;
end $$;

alter publication supabase_realtime add table public.servicos_avulsos;

-- ------------------------------------------------------------------ 6. backup com CPF e avulsos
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
    'whatsapp_logs',  coalesce((select jsonb_agg(to_jsonb(t)) from public.whatsapp_logs t), '[]'),
    'servicos_avulsos', coalesce((select jsonb_agg(to_jsonb(t) order by t.feito_em) from public.servicos_avulsos t), '[]'));
end $$;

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

  insert into public.clientes (id, nome_receita, nome_contato, telefone, cpf, endereco, bairro, cidade, observacoes, origem, legado_id, mesclado_em_id, deleted_at, created_at)
  select x.id, coalesce(x.nome_receita, v_vazio), coalesce(x.nome_contato, v_vazio), x.telefone,
         -- CPF que já está em outra ficha não entra duas vezes: vai para as observações e a tela Clientes oferece juntar
         case when not c.repetido then x.cpf end,
         coalesce(x.endereco, v_vazio), coalesce(x.bairro, v_vazio), coalesce(x.cidade, v_vazio),
         case when c.repetido then concat_ws(E'\n', nullif(x.observacoes, v_vazio), 'CPF ' || x.cpf) else coalesce(x.observacoes, v_vazio) end,
         coalesce(x.origem, 'importado'), x.legado_id, x.mesclado_em_id, x.deleted_at, coalesce(x.created_at, now())
  from jsonb_populate_recordset(null::public.clientes, p -> 'clientes') x
  cross join lateral (select x.deleted_at is null and x.cpf is not null and exists (select 1 from public.clientes k
    where k.empresa_id = app_private.minha_empresa() and k.cpf = x.cpf and k.deleted_at is null) as repetido) c
  where not exists (select 1 from public.clientes k where k.id = x.id)
  on conflict do nothing;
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

  insert into public.servicos_avulsos (id, nome, descricao, valor, forma_pagamento, feito_em, created_at)
  select x.id, x.nome, x.descricao, x.valor, x.forma_pagamento, x.feito_em, coalesce(x.created_at, x.feito_em)
  from jsonb_populate_recordset(null::public.servicos_avulsos, coalesce(p -> 'servicos_avulsos', '[]')) x on conflict do nothing;
  get diagnostics n = row_count; r := r || jsonb_build_object('servicos_avulsos', n);
  return r;
end $$;

-- ------------------------------------------------------------------ 7. permissões
revoke execute on function app_private.cpf_valido(text), public.buscar_cliente(text, text, text, text), public.cpfs_anotados(),
  public.registrar_avulso(uuid, text, text, numeric, public.forma_pagamento) from public, anon;
grant execute on function app_private.cpf_valido(text), public.buscar_cliente(text, text, text, text), public.cpfs_anotados(),
  public.registrar_avulso(uuid, text, text, numeric, public.forma_pagamento) to authenticated;

