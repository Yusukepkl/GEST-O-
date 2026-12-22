-- Mensalidades das óticas: valor e dia de vencimento de cada uma, quem pagou e quem atrasou.
-- Só o dono do sistema vê e mexe. As tabelas ficam no esquema interno, sem permissão para ninguém: a única porta são as funções abaixo.
-- Nada aqui suspende uma ótica: retirar o acesso continua sendo um botão. Só acrescenta; nenhuma tabela, função ou dado que já existe muda.

-- ------------------------------------------------------------------ 1. tabelas
create table app_private.assinaturas (
  empresa_id uuid primary key references public.empresas (id),
  valor numeric(10,2) not null check (valor > 0),
  dia smallint not null check (dia between 1 and 31),
  inicio date not null check (extract(day from inicio) = 1), -- mês da primeira cobrança
  created_at timestamptz not null default now()
);
comment on column app_private.assinaturas.dia is 'Dia do vencimento. Em mês mais curto, vale o último dia.';

-- Uma linha por mês resolvido. Mês sem linha está em aberto, e o vencimento sai da assinatura.
create table app_private.mensalidades (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id),
  competencia date not null check (extract(day from competencia) = 1),
  valor numeric(10,2) check (valor > 0),
  forma public.forma_pagamento,
  pago_em date,
  dispensada boolean not null default false, -- mês em que a ótica ficou sem acesso: não é cobrado
  created_at timestamptz not null default now(),
  unique (empresa_id, competencia),
  constraint mensalidade_paga_ou_dispensada check (dispensada = (valor is null) and dispensada = (forma is null) and dispensada = (pago_em is null))
);
alter table app_private.assinaturas enable row level security;
alter table app_private.mensalidades enable row level security;
revoke all on app_private.assinaturas, app_private.mensalidades from public, anon, authenticated;

-- ------------------------------------------------------------------ 2. meses em aberto
create function app_private.dia_da_loja(p timestamptz) returns date
language sql immutable set search_path = ''
as $$ select (p at time zone 'America/Sao_Paulo')::date $$;

create function app_private.vencimento(p_mes date, p_dia integer) returns date
language sql immutable set search_path = ''
as $$ select p_mes + least(p_dia, extract(day from p_mes + interval '1 month' - interval '1 day')::integer) - 1 $$;

-- Do primeiro mês cobrado até o mês seguinte ao atual (ou ao último pago). Sem acesso, a conta para no dia da suspensão.
create function app_private.meses_em_aberto(p_empresa uuid) returns table (competencia date, vence_em date)
language sql stable security definer set search_path = ''
as $$
  select m.mes, v.dia
  from app_private.assinaturas a
  join public.empresas e on e.id = a.empresa_id
  cross join lateral (select greatest(a.inicio, (date_trunc('month', app_private.dia_da_loja(now())::timestamp) + interval '1 month')::date,
    (select (max(p.competencia) + interval '1 month')::date from app_private.mensalidades p where p.empresa_id = a.empresa_id)) as fim) f
  cross join lateral (select g::date as mes from generate_series(a.inicio::timestamp, f.fim::timestamp, interval '1 month') g) m
  cross join lateral (select app_private.vencimento(m.mes, a.dia) as dia) v
  where a.empresa_id = p_empresa
    and not exists (select 1 from app_private.mensalidades p where p.empresa_id = a.empresa_id and p.competencia = m.mes)
    and (e.suspensa_em is null or v.dia <= app_private.dia_da_loja(e.suspensa_em))
  order by m.mes
$$;

-- Voltou a ter acesso: os meses que venceram enquanto estava fora não viram dívida.
create function app_private.dispensar_meses_sem_acesso() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into app_private.mensalidades (empresa_id, competencia, dispensada)
  select new.id, m.competencia, true from app_private.meses_em_aberto(new.id) m
  where m.vence_em > app_private.dia_da_loja(old.suspensa_em) and m.vence_em < app_private.dia_da_loja(now())
  on conflict (empresa_id, competencia) do nothing;
  return null;
end $$;
create trigger dispensar_meses_sem_acesso after update on public.empresas
  for each row when (old.suspensa_em is not null and new.suspensa_em is null) execute function app_private.dispensar_meses_sem_acesso();

-- ------------------------------------------------------------------ 3. o que o painel usa
create function app_private.exigir_admin() returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app_private.eh_admin() then raise exception 'Só o dono do sistema cuida das mensalidades.' using errcode = '42501'; end if;
end $$;

create function app_private.listar_mensalidades()
returns table (empresa_id uuid, valor numeric, dia integer, competencia date, vence_em date, vencidas integer, abertas_no_mes integer, suspensa boolean, pagas jsonb)
language plpgsql stable security definer set search_path = ''
as $$
declare v_hoje date := app_private.dia_da_loja(now());
begin
  perform app_private.exigir_admin();
  return query
  select e.id, a.valor, a.dia::integer, ab.competencia, ab.vence_em, ab.vencidas, ab.no_mes, e.suspensa_em is not null,
    coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'competencia', p.competencia, 'valor', p.valor, 'forma', p.forma, 'pago_em', p.pago_em) order by p.competencia desc)
      from app_private.mensalidades p where p.empresa_id = e.id and not p.dispensada), '[]'::jsonb)
  from public.empresas e
  left join app_private.assinaturas a on a.empresa_id = e.id
  cross join lateral (select min(m.competencia) as competencia, min(m.vence_em) as vence_em, (count(*) filter (where m.vence_em < v_hoje))::integer as vencidas,
    (count(*) filter (where m.competencia <= v_hoje))::integer as no_mes from app_private.meses_em_aberto(e.id) m) ab
  where a.empresa_id is not null or exists (select 1 from app_private.mensalidades p where p.empresa_id = e.id and not p.dispensada);
end $$;

-- Valor vazio para de cobrar; os pagamentos já marcados ficam. O mês de início só vale na primeira vez.
create function app_private.definir_mensalidade(p_empresa uuid, p_valor numeric, p_dia integer, p_inicio date) returns void
language plpgsql security definer set search_path = ''
as $$
declare e public.empresas;
begin
  perform app_private.exigir_admin();
  select * into e from public.empresas where id = p_empresa for update;
  if e.id is null then raise exception 'Ótica não encontrada.'; end if;
  if e.principal then raise exception 'A sua própria ótica não paga mensalidade.'; end if;
  if p_valor is null then delete from app_private.assinaturas where empresa_id = e.id; return; end if;
  if p_valor <= 0 then raise exception 'Informe o valor da mensalidade.'; end if;
  if p_dia is null or p_dia not between 1 and 31 then raise exception 'O dia do vencimento vai de 1 a 31.'; end if;
  insert into app_private.assinaturas (empresa_id, valor, dia, inicio)
  values (e.id, p_valor, p_dia, date_trunc('month', coalesce(p_inicio, app_private.dia_da_loja(now()))::timestamp)::date)
  on conflict (empresa_id) do update set valor = excluded.valor, dia = excluded.dia;
end $$;

-- Recebe sempre o mês em aberto mais antigo. O mês vem da tela: tocar duas vezes não paga dois meses.
create function app_private.pagar_mensalidade(p_empresa uuid, p_competencia date, p_valor numeric, p_forma public.forma_pagamento, p_pago_em date) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_mes date; v_id uuid;
begin
  perform app_private.exigir_admin();
  perform 1 from public.empresas where id = p_empresa for update;
  if p_valor is null or p_valor <= 0 then raise exception 'Informe o valor recebido.'; end if;
  if p_forma is null then raise exception 'Escolha a forma de pagamento.'; end if;
  if p_pago_em is null or p_pago_em > app_private.dia_da_loja(now()) then raise exception 'A data do pagamento não pode ser no futuro.'; end if;
  if exists (select 1 from app_private.mensalidades where empresa_id = p_empresa and competencia = p_competencia) then
    raise exception 'Este mês já está marcado como pago.';
  end if;
  select min(competencia) into v_mes from app_private.meses_em_aberto(p_empresa);
  if v_mes is distinct from p_competencia then raise exception 'As mensalidades mudaram. Abra a tela de novo e confira.'; end if;
  insert into app_private.mensalidades (empresa_id, competencia, valor, forma, pago_em) values (p_empresa, p_competencia, p_valor, p_forma, p_pago_em)
  returning id into v_id;
  return v_id;
end $$;

create function app_private.desfazer_mensalidade(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform app_private.exigir_admin();
  delete from app_private.mensalidades where id = p_id and not dispensada;
  if not found then raise exception 'Este pagamento já foi desfeito.'; end if;
end $$;

create function public.listar_mensalidades()
returns table (empresa_id uuid, valor numeric, dia integer, competencia date, vence_em date, vencidas integer, abertas_no_mes integer, suspensa boolean, pagas jsonb)
language sql stable security invoker set search_path = '' as $$ select * from app_private.listar_mensalidades() $$;
create function public.definir_mensalidade(p_empresa uuid, p_valor numeric, p_dia integer, p_inicio date default null) returns void
language sql security invoker set search_path = '' as $$ select app_private.definir_mensalidade(p_empresa, p_valor, p_dia, p_inicio) $$;
create function public.pagar_mensalidade(p_empresa uuid, p_competencia date, p_valor numeric, p_forma public.forma_pagamento, p_pago_em date) returns uuid
language sql security invoker set search_path = '' as $$ select app_private.pagar_mensalidade(p_empresa, p_competencia, p_valor, p_forma, p_pago_em) $$;
create function public.desfazer_mensalidade(p_id uuid) returns void
language sql security invoker set search_path = '' as $$ select app_private.desfazer_mensalidade(p_id) $$;

-- ------------------------------------------------------------------ 4. permissões
revoke all on function app_private.dia_da_loja(timestamptz), app_private.vencimento(date, integer), app_private.meses_em_aberto(uuid),
  app_private.dispensar_meses_sem_acesso(), app_private.exigir_admin(), app_private.listar_mensalidades(),
  app_private.definir_mensalidade(uuid, numeric, integer, date), app_private.pagar_mensalidade(uuid, date, numeric, public.forma_pagamento, date), app_private.desfazer_mensalidade(uuid),
  public.listar_mensalidades(), public.definir_mensalidade(uuid, numeric, integer, date), public.pagar_mensalidade(uuid, date, numeric, public.forma_pagamento, date), public.desfazer_mensalidade(uuid)
  from public, anon, authenticated;
grant execute on function app_private.listar_mensalidades(), app_private.definir_mensalidade(uuid, numeric, integer, date),
  app_private.pagar_mensalidade(uuid, date, numeric, public.forma_pagamento, date), app_private.desfazer_mensalidade(uuid),
  public.listar_mensalidades(), public.definir_mensalidade(uuid, numeric, integer, date), public.pagar_mensalidade(uuid, date, numeric, public.forma_pagamento, date), public.desfazer_mensalidade(uuid)
  to authenticated;
