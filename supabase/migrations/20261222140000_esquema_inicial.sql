-- Ótica — esquema inicial
-- Segue .claude/skills/otica-regras-negocio/SKILL.md
-- Regra do Jhon (22/12/2026): toda OS entregue fica automaticamente paga.

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------
create type public.os_status as enum (
  'aguardando', 'laboratorio', 'montagem', 'pronto', 'entregue', 'cancelada'
);

create type public.forma_pagamento as enum ('pix', 'dinheiro', 'credito', 'debito', 'outro');

create type public.papel_equipe as enum ('dono', 'atendente');

create schema if not exists app_private;
revoke all on schema app_private from public;

-- ---------------------------------------------------------------------------
-- Funções utilitárias
-- ---------------------------------------------------------------------------

-- Só dígitos; tira o 55 do Brasil quando vier junto. Resultado: 10 ou 11 dígitos (com DDD).
create or replace function app_private.normalizar_telefone(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when d = '' then null
    when length(d) in (12, 13) and left(d, 2) = '55' then substr(d, 3)
    else d
  end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) s;
$$;

-- Grau no formato usado na ótica: +1,25 / -0,50 / Pl (plano).
create or replace function app_private.fmt_grau(v numeric)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when v is null then null
    when v = 0 then 'Pl'
    else replace(to_char(v, 'FMSG990.00'), '.', ',')
  end;
$$;

create or replace function app_private.tocar_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Equipe (RBAC simples de uma loja: dono e atendente)
-- Papéis ficam numa tabela, nunca em user_metadata.
-- ---------------------------------------------------------------------------
create table public.equipe (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nome text not null default '',
  email text,
  papel public.papel_equipe not null default 'atendente',
  ativo boolean not null default false,
  created_at timestamptz not null default now()
);

comment on table public.equipe is
  'Quem pode usar o sistema. O primeiro usuário criado vira dono ativo; os seguintes ficam inativos até o dono liberar.';

create or replace function app_private.eh_equipe()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.equipe e
    where e.user_id = (select auth.uid()) and e.ativo
  );
$$;

create or replace function app_private.eh_dono()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.equipe e
    where e.user_id = (select auth.uid()) and e.ativo and e.papel = 'dono'
  );
$$;

-- Cria a linha da equipe quando alguém se cadastra no Auth.
create or replace function app_private.novo_usuario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_primeiro boolean;
begin
  perform pg_advisory_xact_lock(hashtext('equipe_novo_usuario'));
  select not exists (select 1 from public.equipe where papel = 'dono' and ativo) into v_primeiro;
  insert into public.equipe (user_id, nome, email, papel, ativo)
  values (
    new.id,
    coalesce(split_part(new.email, '@', 1), ''),
    new.email,
    case when v_primeiro then 'dono'::public.papel_equipe else 'atendente'::public.papel_equipe end,
    v_primeiro
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app_private.novo_usuario();

-- ---------------------------------------------------------------------------
-- Clientes
-- ---------------------------------------------------------------------------
create table public.clientes (
  id uuid primary key default gen_random_uuid(),
  nome_receita text not null default '',
  nome_contato text not null default '',
  nome text generated always as (
    coalesce(nullif(btrim(nome_receita), ''), nullif(btrim(nome_contato), ''), 'Sem nome')
  ) stored,
  telefone text,
  endereco text not null default '',
  bairro text not null default '',
  cidade text not null default '',
  observacoes text not null default '',
  origem text not null default 'sistema',
  legado_id text unique,
  mesclado_em_id uuid references public.clientes (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint clientes_telefone_formato check (telefone is null or telefone ~ '^[0-9]{10,11}$')
);

comment on column public.clientes.nome is
  'Nome principal: o nome da receita tem prioridade sobre o nome de contato.';

create index clientes_telefone_idx on public.clientes (telefone) where deleted_at is null;
create index clientes_nome_idx on public.clientes (lower(nome)) where deleted_at is null;

create or replace function app_private.clientes_normalizar()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.telefone := app_private.normalizar_telefone(new.telefone);
  return new;
end;
$$;

create trigger clientes_normalizar
  before insert or update of telefone on public.clientes
  for each row execute function app_private.clientes_normalizar();

create trigger clientes_updated_at
  before update on public.clientes
  for each row execute function app_private.tocar_updated_at();

-- ---------------------------------------------------------------------------
-- Ordens de serviço
-- ---------------------------------------------------------------------------
create sequence public.os_numero_seq start with 1;

create table public.ordens_servico (
  id uuid primary key default gen_random_uuid(),
  numero_os integer not null default nextval('public.os_numero_seq') unique,
  cliente_id uuid not null references public.clientes (id),
  nome_na_os text not null default '',
  status public.os_status not null default 'aguardando',
  data_abertura date not null default current_date,
  previsao_entrega date,
  entregue_em timestamptz,
  valor_total numeric(10, 2) not null default 0 check (valor_total >= 0),
  forma_prevista public.forma_pagamento,
  parcelas smallint check (parcelas is null or parcelas between 1 and 24),
  observacoes text not null default '',
  origem text not null default 'sistema',
  legado_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint os_entregue_tem_data check (status <> 'entregue' or entregue_em is not null)
);

alter sequence public.os_numero_seq owned by public.ordens_servico.numero_os;

comment on column public.ordens_servico.numero_os is
  'Sequencial automático; pode ser editado para casar com o talão físico (TSO).';
comment on column public.ordens_servico.previsao_entrega is
  'Obrigatória nas OS novas (validado na tela). Pode faltar nas OS trazidas do sistema anterior.';

create index os_status_idx on public.ordens_servico (status) where deleted_at is null;
create index os_cliente_idx on public.ordens_servico (cliente_id);

create trigger os_updated_at
  before update on public.ordens_servico
  for each row execute function app_private.tocar_updated_at();

create table public.os_itens (
  id uuid primary key default gen_random_uuid(),
  os_id uuid not null references public.ordens_servico (id) on delete cascade,
  tipo text not null default 'servico'
    check (tipo in ('lente', 'armacao', 'conserto', 'servico', 'outro')),
  descricao text not null default '',
  quantidade smallint not null default 1 check (quantidade > 0),
  valor numeric(10, 2) not null default 0 check (valor >= 0),
  etapa public.os_status,
  ordem smallint not null default 0,
  created_at timestamptz not null default now()
);

comment on column public.os_itens.etapa is
  'Etapa de um item quando os itens da mesma OS andam em ritmos diferentes (ex.: 3 pares). A etapa oficial é ordens_servico.status.';

create index os_itens_os_idx on public.os_itens (os_id);

-- ---------------------------------------------------------------------------
-- Receitas / graus (histórico: cada receita é um registro novo)
-- ---------------------------------------------------------------------------
create table public.receitas_graus (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes (id),
  os_id uuid references public.ordens_servico (id),
  data_receita date,
  od_esf numeric(5, 2) check (od_esf between -30 and 30),
  od_cil numeric(5, 2) check (od_cil between -15 and 15),
  od_eixo smallint check (od_eixo between 0 and 180),
  od_adicao numeric(4, 2) check (od_adicao between 0 and 5),
  od_dnp numeric(4, 1),
  od_altura numeric(4, 1),
  oe_esf numeric(5, 2) check (oe_esf between -30 and 30),
  oe_cil numeric(5, 2) check (oe_cil between -15 and 15),
  oe_eixo smallint check (oe_eixo between 0 and 180),
  oe_adicao numeric(4, 2) check (oe_adicao between 0 and 5),
  oe_dnp numeric(4, 1),
  oe_altura numeric(4, 1),
  perto_od text not null default '',
  perto_oe text not null default '',
  medico text not null default '',
  observacoes text not null default '',
  dados_originais jsonb,
  legado_id text unique,
  created_at timestamptz not null default now()
);

create index receitas_cliente_idx on public.receitas_graus (cliente_id, data_receita desc nulls last, created_at desc);

-- Receita não se edita por cima: só correções nas primeiras 24 h.
create or replace function app_private.receitas_protege_historico()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.created_at < now() - interval '24 hours'
     and (new.od_esf, new.od_cil, new.od_eixo, new.od_adicao, new.oe_esf, new.oe_cil, new.oe_eixo, new.oe_adicao)
         is distinct from
         (old.od_esf, old.od_cil, old.od_eixo, old.od_adicao, old.oe_esf, old.oe_cil, old.oe_eixo, old.oe_adicao)
  then
    raise exception 'Receitas antigas não podem ter o grau alterado. Cadastre uma receita nova.';
  end if;
  return new;
end;
$$;

create trigger receitas_protege_historico
  before update on public.receitas_graus
  for each row execute function app_private.receitas_protege_historico();

-- ---------------------------------------------------------------------------
-- Pagamentos
-- ---------------------------------------------------------------------------
create table public.pagamentos (
  id uuid primary key default gen_random_uuid(),
  os_id uuid not null references public.ordens_servico (id),
  cliente_id uuid not null references public.clientes (id),
  valor numeric(10, 2) not null check (valor > 0),
  forma_pagamento public.forma_pagamento not null default 'outro',
  parcelas smallint check (parcelas is null or parcelas between 1 and 24),
  pago_em timestamptz not null default now(),
  observacoes text not null default '',
  automatico boolean not null default false,
  legado_id text unique,
  created_at timestamptz not null default now()
);

comment on column public.pagamentos.automatico is
  'true quando o saldo foi quitado automaticamente na entrega (regra: entregue = pago).';

create index pagamentos_os_idx on public.pagamentos (os_id);
create index pagamentos_cliente_idx on public.pagamentos (cliente_id);
create index pagamentos_data_idx on public.pagamentos (pago_em);

-- O cliente do pagamento é sempre o cliente da OS.
create or replace function app_private.pagamentos_cliente_da_os()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select o.cliente_id into new.cliente_id from public.ordens_servico o where o.id = new.os_id;
  return new;
end;
$$;

create trigger pagamentos_cliente_da_os
  before insert or update of os_id on public.pagamentos
  for each row execute function app_private.pagamentos_cliente_da_os();

-- ---------------------------------------------------------------------------
-- Anexos (fotos ficam no Storage; aqui só o caminho)
-- ---------------------------------------------------------------------------
create table public.os_anexos (
  id uuid primary key default gen_random_uuid(),
  os_id uuid not null references public.ordens_servico (id) on delete cascade,
  storage_path text not null unique,
  tipo_anexo text not null default 'pedido'
    check (tipo_anexo in ('pedido', 'receita', 'comprovante', 'outro')),
  created_at timestamptz not null default now()
);

create index os_anexos_os_idx on public.os_anexos (os_id);

-- ---------------------------------------------------------------------------
-- WhatsApp
-- ---------------------------------------------------------------------------
create table public.whatsapp_logs (
  id uuid primary key default gen_random_uuid(),
  os_id uuid references public.ordens_servico (id),
  cliente_id uuid references public.clientes (id),
  telefone text,
  evento text not null check (evento in ('confirmacao_os', 'oculos_pronto', 'cobranca', 'outro')),
  modo text not null default 'manual' check (modo in ('manual', 'automatico')),
  status_envio text not null default 'aberto'
    check (status_envio in ('aberto', 'pendente', 'enviado', 'erro')),
  detalhe text not null default '',
  enviado_em timestamptz not null default now()
);

-- Nunca dois envios automáticos do mesmo evento para a mesma OS.
create unique index whatsapp_auto_unico on public.whatsapp_logs (os_id, evento) where modo = 'automatico';

-- ---------------------------------------------------------------------------
-- Visões (security_invoker: respeitam o RLS de quem consulta)
-- ---------------------------------------------------------------------------
create view public.os_resumo with (security_invoker = true) as
select
  o.*,
  c.nome as cliente_nome,
  c.telefone as cliente_telefone,
  coalesce(p.total_pago, 0)::numeric(10, 2) as total_pago,
  greatest(o.valor_total - coalesce(p.total_pago, 0), 0)::numeric(10, 2) as saldo_restante,
  (o.previsao_entrega is not null and o.previsao_entrega < current_date
    and o.status not in ('entregue', 'cancelada')) as atrasada,
  coalesce(i.resumo, '') as itens_resumo
from public.ordens_servico o
join public.clientes c on c.id = o.cliente_id
left join lateral (
  select sum(pg.valor) as total_pago from public.pagamentos pg where pg.os_id = o.id
) p on true
left join lateral (
  select string_agg(
    case when it.quantidade > 1 then it.quantidade || 'x ' else '' end || it.descricao,
    ' · ' order by it.ordem, it.created_at
  ) as resumo
  from public.os_itens it where it.os_id = o.id
) i on true
where o.deleted_at is null;

create view public.clientes_resumo with (security_invoker = true) as
select
  c.*,
  coalesce(f.total_gasto, 0)::numeric(10, 2) as total_gasto,
  coalesce(s.saldo_devedor, 0)::numeric(10, 2) as saldo_devedor,
  coalesce(s.qtd_os, 0) as qtd_os,
  s.ultima_os_em,
  r.ultimo_grau,
  r.ultimo_grau_data
from public.clientes c
left join lateral (
  select sum(pg.valor) as total_gasto from public.pagamentos pg where pg.cliente_id = c.id
) f on true
left join lateral (
  select
    sum(greatest(o.valor_total - coalesce((select sum(pg.valor) from public.pagamentos pg where pg.os_id = o.id), 0), 0))
      filter (where o.status <> 'cancelada') as saldo_devedor,
    count(*) as qtd_os,
    max(o.data_abertura) as ultima_os_em
  from public.ordens_servico o
  where o.cliente_id = c.id and o.deleted_at is null
) s on true
left join lateral (
  select
    concat_ws(' | ',
      'OD ' || concat_ws(' ', app_private.fmt_grau(rg.od_esf), app_private.fmt_grau(rg.od_cil),
        case when rg.od_eixo is not null then rg.od_eixo || '°' end),
      'OE ' || concat_ws(' ', app_private.fmt_grau(rg.oe_esf), app_private.fmt_grau(rg.oe_cil),
        case when rg.oe_eixo is not null then rg.oe_eixo || '°' end),
      case when coalesce(rg.od_adicao, rg.oe_adicao) is not null
        then 'Ad ' || app_private.fmt_grau(coalesce(rg.od_adicao, rg.oe_adicao)) end
    ) as ultimo_grau,
    rg.data_receita as ultimo_grau_data
  from public.receitas_graus rg
  where rg.cliente_id = c.id
  order by rg.data_receita desc nulls last, rg.created_at desc
  limit 1
) r on true
where c.deleted_at is null;

-- ---------------------------------------------------------------------------
-- Operações críticas (RPC, em transação)
-- ---------------------------------------------------------------------------

-- Muda a etapa. Para entregar, use entregar_os (que quita o saldo).
create or replace function public.mudar_status_os(p_os_id uuid, p_status public.os_status)
returns public.ordens_servico
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_os public.ordens_servico;
begin
  if p_status = 'entregue' then
    raise exception 'Use entregar_os para marcar como entregue.';
  end if;
  update public.ordens_servico
     set status = p_status,
         entregue_em = null
   where id = p_os_id and deleted_at is null
  returning * into v_os;
  if v_os.id is null then
    raise exception 'OS não encontrada.';
  end if;
  return v_os;
end;
$$;

-- Entrega a OS e registra o saldo restante como pago (regra do Jhon: entregue = pago).
create or replace function public.entregar_os(
  p_os_id uuid,
  p_forma public.forma_pagamento default null,
  p_entregue_em timestamptz default now()
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_os public.ordens_servico;
  v_pago numeric(10, 2);
  v_saldo numeric(10, 2);
begin
  select * into v_os from public.ordens_servico
   where id = p_os_id and deleted_at is null
   for update;
  if v_os.id is null then
    raise exception 'OS não encontrada.';
  end if;
  if v_os.status = 'cancelada' then
    raise exception 'OS cancelada não pode ser entregue.';
  end if;

  select coalesce(sum(valor), 0) into v_pago from public.pagamentos where os_id = p_os_id;
  v_saldo := greatest(v_os.valor_total - v_pago, 0);

  if v_saldo > 0 then
    insert into public.pagamentos (os_id, cliente_id, valor, forma_pagamento, parcelas, pago_em, observacoes, automatico)
    values (p_os_id, v_os.cliente_id, v_saldo,
            coalesce(p_forma, v_os.forma_prevista, 'outro'),
            v_os.parcelas, coalesce(p_entregue_em, now()),
            'Saldo quitado na entrega', true);
  end if;

  update public.ordens_servico
     set status = 'entregue', entregue_em = coalesce(p_entregue_em, now())
   where id = p_os_id;

  return jsonb_build_object('os_id', p_os_id, 'saldo_quitado', v_saldo);
end;
$$;

-- Desfaz uma entrega feita por engano (remove só o pagamento automático).
create or replace function public.desfazer_entrega(p_os_id uuid, p_status public.os_status default 'pronto')
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_status in ('entregue', 'cancelada') then
    raise exception 'Escolha uma etapa de andamento.';
  end if;
  delete from public.pagamentos where os_id = p_os_id and automatico;
  update public.ordens_servico set status = p_status, entregue_em = null
   where id = p_os_id and status = 'entregue';
end;
$$;

-- Mescla dois cadastros: tudo do cliente origem passa para o destino.
create or replace function public.mesclar_clientes(p_origem uuid, p_destino uuid)
returns public.clientes
language plpgsql
security invoker
set search_path = ''
as $$
declare
  o public.clientes;
  d public.clientes;
begin
  if p_origem = p_destino then
    raise exception 'Escolha dois cadastros diferentes.';
  end if;
  select * into o from public.clientes where id = p_origem and deleted_at is null for update;
  select * into d from public.clientes where id = p_destino and deleted_at is null for update;
  if o.id is null or d.id is null then
    raise exception 'Cliente não encontrado.';
  end if;

  update public.ordens_servico set cliente_id = d.id where cliente_id = o.id;
  update public.receitas_graus set cliente_id = d.id where cliente_id = o.id;
  update public.pagamentos     set cliente_id = d.id where cliente_id = o.id;
  update public.whatsapp_logs  set cliente_id = d.id where cliente_id = o.id;

  update public.clientes set
    nome_receita = case when btrim(d.nome_receita) = '' then o.nome_receita else d.nome_receita end,
    nome_contato = case when btrim(d.nome_contato) = '' then o.nome_contato else d.nome_contato end,
    telefone     = coalesce(d.telefone, o.telefone),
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

  update public.clientes
     set deleted_at = now(), mesclado_em_id = d.id
   where id = o.id;

  return d;
end;
$$;

-- Backup completo em JSON.
create or replace function public.exportar_backup()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'gerado_em', now(),
    'versao', 1,
    'clientes',       coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.clientes t), '[]'::jsonb),
    'ordens_servico', coalesce((select jsonb_agg(to_jsonb(t) order by t.numero_os) from public.ordens_servico t), '[]'::jsonb),
    'os_itens',       coalesce((select jsonb_agg(to_jsonb(t)) from public.os_itens t), '[]'::jsonb),
    'receitas_graus', coalesce((select jsonb_agg(to_jsonb(t)) from public.receitas_graus t), '[]'::jsonb),
    'pagamentos',     coalesce((select jsonb_agg(to_jsonb(t) order by t.pago_em) from public.pagamentos t), '[]'::jsonb),
    'os_anexos',      coalesce((select jsonb_agg(to_jsonb(t)) from public.os_anexos t), '[]'::jsonb),
    'whatsapp_logs',  coalesce((select jsonb_agg(to_jsonb(t)) from public.whatsapp_logs t), '[]'::jsonb)
  );
$$;

-- Ajusta a sequência depois de importar ou editar números manualmente.
create or replace function public.sincronizar_numero_os()
returns integer
language sql
security definer
set search_path = ''
as $$
  select setval('public.os_numero_seq', greatest(coalesce((select max(numero_os) from public.ordens_servico), 0), 1));
$$;

-- Próximo número sugerido (sem consumir a sequência).
create or replace function public.proximo_numero_os()
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(max(numero_os), 0) + 1 from public.ordens_servico;
$$;

-- Dono muda papel/ativo de alguém da equipe (sem deixar a loja sem dono).
create or replace function public.definir_membro(p_user_id uuid, p_papel public.papel_equipe, p_ativo boolean)
returns public.equipe
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.equipe;
begin
  if not app_private.eh_dono() then
    raise exception 'Só o dono pode mudar a equipe.';
  end if;
  perform pg_advisory_xact_lock(hashtext('equipe_novo_usuario'));
  update public.equipe set papel = p_papel, ativo = p_ativo where user_id = p_user_id returning * into v;
  if v.user_id is null then
    raise exception 'Pessoa não encontrada.';
  end if;
  if not exists (select 1 from public.equipe where papel = 'dono' and ativo) then
    raise exception 'A loja precisa de pelo menos um dono ativo.';
  end if;
  return v;
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.equipe enable row level security;
alter table public.clientes enable row level security;
alter table public.ordens_servico enable row level security;
alter table public.os_itens enable row level security;
alter table public.receitas_graus enable row level security;
alter table public.pagamentos enable row level security;
alter table public.os_anexos enable row level security;
alter table public.whatsapp_logs enable row level security;

create policy equipe_ver on public.equipe for select to authenticated
  using (user_id = (select auth.uid()) or (select app_private.eh_dono()));
create policy equipe_editar_nome on public.equipe for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Tabelas da operação: qualquer pessoa ativa da equipe lê e escreve; apagar de verdade só o dono.
do $$
declare
  t text;
begin
  foreach t in array array['clientes', 'ordens_servico', 'os_itens', 'receitas_graus', 'pagamentos', 'os_anexos', 'whatsapp_logs']
  loop
    execute format('create policy %1$s_ver on public.%1$s for select to authenticated using ((select app_private.eh_equipe()))', t);
    execute format('create policy %1$s_criar on public.%1$s for insert to authenticated with check ((select app_private.eh_equipe()))', t);
    execute format('create policy %1$s_editar on public.%1$s for update to authenticated using ((select app_private.eh_equipe())) with check ((select app_private.eh_equipe()))', t);
  end loop;
  foreach t in array array['os_itens', 'receitas_graus', 'pagamentos', 'os_anexos', 'whatsapp_logs']
  loop
    execute format('create policy %1$s_apagar on public.%1$s for delete to authenticated using ((select app_private.eh_dono()))', t);
  end loop;
end;
$$;
-- clientes e ordens_servico não têm política de DELETE: usam deleted_at (soft delete).

-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------
grant usage on schema app_private to authenticated;
grant execute on all functions in schema app_private to authenticated;
revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon, public;

grant select, insert, update, delete on
  public.clientes, public.ordens_servico, public.os_itens, public.receitas_graus,
  public.pagamentos, public.os_anexos, public.whatsapp_logs
  to authenticated;
grant select, update (nome) on public.equipe to authenticated;
grant select on public.os_resumo, public.clientes_resumo to authenticated;
grant usage on sequence public.os_numero_seq to authenticated;

grant execute on function
  public.mudar_status_os(uuid, public.os_status),
  public.entregar_os(uuid, public.forma_pagamento, timestamptz),
  public.desfazer_entrega(uuid, public.os_status),
  public.mesclar_clientes(uuid, uuid),
  public.exportar_backup(),
  public.proximo_numero_os(),
  public.definir_membro(uuid, public.papel_equipe, boolean)
  to authenticated;
-- sincronizar_numero_os fica só para o service role (importação).
revoke execute on function public.sincronizar_numero_os() from authenticated;
grant execute on function public.sincronizar_numero_os() to service_role;
