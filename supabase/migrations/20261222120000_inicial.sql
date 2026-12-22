-- Gestao da otica: tabelas, regras de negocio, seguranca (RLS) e armazenamento de fotos.
-- Regras completas em .claude/skills/otica-regras-negocio/SKILL.md

create schema if not exists privado;
revoke all on schema privado from public;
grant usage on schema privado to authenticated;

-- ---------------------------------------------------------------- utilidades

create function privado.hoje() returns date
language sql stable set search_path = ''
as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

-- minusculas, sem acento, espacos simples: usado para comparar nomes
create function privado.normalizar(t text) returns text
language sql immutable set search_path = ''
as $$
  select btrim(regexp_replace(
    translate(lower(coalesce(t, '')), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'),
    '\s+', ' ', 'g'))
$$;

-- so digitos, sem o 55 do Brasil e sem o zero da operadora
create function privado.normalizar_telefone(t text) returns text
language plpgsql immutable set search_path = ''
as $$
declare d text := regexp_replace(coalesce(t, ''), '\D', '', 'g');
begin
  d := ltrim(d, '0');
  if length(d) in (12, 13) and left(d, 2) = '55' then d := substr(d, 3); end if;
  return nullif(d, '');
end $$;

-- ---------------------------------------------------------------- equipe

create table public.perfis (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null default '',
  email text not null default '',
  papel text not null default 'operador' check (papel in ('admin', 'operador')),
  ativo boolean not null default false,
  created_at timestamptz not null default now()
);

create function privado.e_membro() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.perfis where id = (select auth.uid()) and ativo) $$;

create function privado.e_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.perfis where id = (select auth.uid()) and ativo and papel = 'admin') $$;

-- E-mails que ja entram como administrador. Com a lista vazia, vale a primeira conta criada.
create table privado.donos (email text primary key);

-- As demais contas esperam liberacao na tela Ajustes.
create function privado.novo_usuario() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare primeiro boolean;
begin
  perform pg_advisory_xact_lock(7301);
  if exists (select 1 from privado.donos) then
    primeiro := exists (select 1 from privado.donos where lower(email) = lower(new.email));
  else
    primeiro := not exists (select 1 from public.perfis);
  end if;
  insert into public.perfis (id, nome, email, papel, ativo)
  values (new.id, coalesce(split_part(new.email, '@', 1), ''), coalesce(new.email, ''),
          case when primeiro then 'admin' else 'operador' end, primeiro);
  return new;
end $$;

create trigger ao_criar_usuario after insert on auth.users
for each row execute function privado.novo_usuario();

-- Nunca deixar a otica sem nenhum administrador ativo.
create function privado.manter_admin() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(7301);
  if old.papel = 'admin' and old.ativo and not (new.papel = 'admin' and new.ativo)
     and not exists (select 1 from public.perfis where id <> old.id and papel = 'admin' and ativo) then
    raise exception 'A ótica precisa de pelo menos um administrador ativo.';
  end if;
  return new;
end $$;

create trigger manter_admin before update on public.perfis
for each row execute function privado.manter_admin();

-- ---------------------------------------------------------------- tabelas

create table public.clientes (
  id uuid primary key default gen_random_uuid(),
  nome_receita text,
  nome_contato text,
  nome text generated always as
    (coalesce(nullif(btrim(nome_receita), ''), nullif(btrim(nome_contato), ''), 'Sem nome')) stored,
  telefone text check (telefone ~ '^[1-9][0-9]{9,10}$'),
  endereco text,
  bairro text,
  cidade text,
  observacoes text,
  arquivado_em timestamptz,
  mesclado_em uuid references public.clientes (id),
  dados_origem jsonb,
  created_at timestamptz not null default now()
);
create index clientes_telefone on public.clientes (telefone) where telefone is not null;
create index clientes_nome_receita on public.clientes (privado.normalizar(nome_receita));
create index clientes_nome_contato on public.clientes (privado.normalizar(nome_contato));
create index clientes_mesclado on public.clientes (mesclado_em) where mesclado_em is not null;

create function privado.preparar_cliente() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.telefone := privado.normalizar_telefone(new.telefone);
  if new.telefone is not null and new.telefone !~ '^[1-9][0-9]{9,10}$' then
    raise exception 'Telefone precisa do DDD e ter 10 ou 11 números.';
  end if;
  return new;
end $$;
create trigger preparar_cliente before insert or update of telefone on public.clientes
for each row execute function privado.preparar_cliente();

create table public.ordens_servico (
  id uuid primary key default gen_random_uuid(),
  numero_os integer not null unique check (numero_os > 0),
  cliente_id uuid not null references public.clientes (id),
  status text not null default 'aguardando'
    check (status in ('aguardando', 'laboratorio', 'montagem', 'pronto', 'entregue', 'cancelada')),
  nome_na_os text,
  aberta_em date not null default privado.hoje(),
  previsao_entrega date, -- obrigatoria nas OS novas (abrir_os); vazia nas OS antigas que vieram sem data
  entregue_em timestamptz,
  valor_total numeric(10, 2) not null default 0 check (valor_total >= 0),
  observacoes text,
  dados_origem jsonb,
  created_at timestamptz not null default now(),
  check ((status = 'entregue') = (entregue_em is not null))
);
create index ordens_cliente on public.ordens_servico (cliente_id);
create index ordens_status on public.ordens_servico (status, previsao_entrega);

create table public.os_itens (
  id uuid primary key default gen_random_uuid(),
  os_id uuid not null references public.ordens_servico (id) on delete cascade,
  tipo text not null default 'servico' check (tipo in ('lente', 'armacao', 'servico', 'outro')),
  descricao text not null check (btrim(descricao) <> ''),
  valor numeric(10, 2) not null default 0 check (valor >= 0),
  posicao integer not null default 0
);
create index os_itens_os on public.os_itens (os_id);

create table public.receitas_graus (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes (id),
  os_id uuid references public.ordens_servico (id),
  data_receita date,
  medico text,
  od_esf numeric(5, 2) check (od_esf between -40 and 40),
  od_cil numeric(5, 2) check (od_cil between -20 and 20),
  od_eixo smallint check (od_eixo between 0 and 180),
  od_adicao numeric(4, 2) check (od_adicao between 0 and 10),
  od_dnp numeric(4, 1) check (od_dnp between 15 and 50),
  od_altura numeric(4, 1) check (od_altura between 5 and 50),
  od_prisma text,
  od_perto text,
  oe_esf numeric(5, 2) check (oe_esf between -40 and 40),
  oe_cil numeric(5, 2) check (oe_cil between -20 and 20),
  oe_eixo smallint check (oe_eixo between 0 and 180),
  oe_adicao numeric(4, 2) check (oe_adicao between 0 and 10),
  oe_dnp numeric(4, 1) check (oe_dnp between 15 and 50),
  oe_altura numeric(4, 1) check (oe_altura between 5 and 50),
  oe_prisma text,
  oe_perto text,
  observacoes text,
  created_at timestamptz not null default now()
);
create index receitas_cliente on public.receitas_graus (cliente_id, data_receita desc);
create index receitas_os on public.receitas_graus (os_id);

create table public.pagamentos (
  id uuid primary key default gen_random_uuid(),
  os_id uuid not null references public.ordens_servico (id),
  cliente_id uuid not null references public.clientes (id),
  valor numeric(10, 2) not null check (valor > 0),
  forma_pagamento text not null check (forma_pagamento in ('pix', 'dinheiro', 'credito', 'debito', 'outro')),
  parcelas smallint check (parcelas between 1 and 48),
  detalhe text,
  pago_em date default privado.hoje(), -- vazio so em pagamentos antigos sem data anotada
  created_at timestamptz not null default now()
);
create index pagamentos_os on public.pagamentos (os_id);
create index pagamentos_cliente on public.pagamentos (cliente_id);
create index pagamentos_data on public.pagamentos (pago_em);

create table public.os_anexos (
  id uuid primary key default gen_random_uuid(),
  os_id uuid not null references public.ordens_servico (id),
  storage_path text not null unique,
  tipo_anexo text not null default 'pedido' check (tipo_anexo in ('pedido', 'receita', 'outro')),
  created_at timestamptz not null default now()
);
create index os_anexos_os on public.os_anexos (os_id);

create table public.os_eventos (
  id uuid primary key default gen_random_uuid(),
  os_id uuid not null references public.ordens_servico (id),
  de text,
  para text not null,
  usuario_id uuid,
  created_at timestamptz not null default now()
);
create index os_eventos_os on public.os_eventos (os_id, created_at);

create table public.whatsapp_logs (
  id uuid primary key default gen_random_uuid(),
  os_id uuid references public.ordens_servico (id),
  cliente_id uuid references public.clientes (id),
  telefone text not null,
  evento text not null check (evento in ('confirmacao', 'pronto', 'cobranca')),
  canal text not null default 'manual' check (canal in ('manual', 'automatico')),
  -- aberto: a conversa foi aberta no aparelho; incerto: a API nao respondeu e a mensagem pode ter saido
  status_envio text not null check (status_envio in ('aberto', 'enviando', 'enviado', 'falhou', 'incerto')),
  erro text,
  enviado_em timestamptz not null default now()
);
create index whatsapp_logs_os on public.whatsapp_logs (os_id);
create index whatsapp_logs_cliente on public.whatsapp_logs (cliente_id);
-- trava: o mesmo aviso automatico nunca sai duas vezes para a mesma OS
create unique index whatsapp_uma_vez on public.whatsapp_logs (os_id, evento)
  where canal = 'automatico' and status_envio in ('enviando', 'enviado', 'incerto');

create table public.configuracoes (
  id smallint primary key default 1 check (id = 1),
  nome_loja text not null default 'Oficina dos Óculos Prechet',
  msg_confirmacao text not null default 'Olá, {nome}! Aqui é da {loja}. Abrimos sua OS {os}: {servico}. Previsão de entrega: {previsao}.',
  msg_pronto text not null default 'Olá, {nome}! Aqui é da {loja}. Seus óculos (OS {os}) já estão prontos para retirada.{saldo}',
  msg_cobranca text not null default 'Olá, {nome}! Aqui é da {loja}. Passando para lembrar do valor em aberto da OS {os}: {valor_saldo}. Qualquer dúvida, é só chamar.',
  whatsapp_automatico boolean not null default false
);
insert into public.configuracoes default values;

-- ---------------------------------------------------------------- rastreio de status

create function privado.registrar_status() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.os_eventos (os_id, de, para, usuario_id) values (new.id, null, new.status, auth.uid());
  elsif new.status is distinct from old.status then
    insert into public.os_eventos (os_id, de, para, usuario_id) values (new.id, old.status, new.status, auth.uid());
  end if;
  return null;
end $$;
create trigger registrar_status after insert or update of status on public.ordens_servico
for each row execute function privado.registrar_status();

-- ---------------------------------------------------------------- consultas prontas

create view public.v_ordens with (security_invoker = true) as
select o.id, o.numero_os, o.cliente_id, o.status, o.nome_na_os, o.aberta_em, o.previsao_entrega,
       o.entregue_em, o.valor_total, o.observacoes, o.created_at,
       c.nome as cliente_nome, c.telefone,
       p.total_pago,
       case when o.status = 'cancelada' then 0 else greatest(o.valor_total - p.total_pago, 0) end as saldo_restante,
       (o.status not in ('entregue', 'cancelada') and o.previsao_entrega < privado.hoje()) is true as atrasada,
       coalesce(i.resumo, '') as resumo
from public.ordens_servico o
join public.clientes c on c.id = o.cliente_id
cross join lateral (select coalesce(sum(valor), 0)::numeric(10, 2) as total_pago
                    from public.pagamentos where os_id = o.id) p
cross join lateral (select string_agg(descricao, ', ' order by posicao, id) as resumo
                    from public.os_itens where os_id = o.id) i;

create view public.v_clientes with (security_invoker = true) as
select c.id, c.nome, c.nome_receita, c.nome_contato, c.telefone, c.endereco, c.bairro, c.cidade,
       c.observacoes, c.created_at, t.qtd_os, t.total_gasto, t.saldo_aberto, t.ultima_os,
       (select to_jsonb(r) from public.receitas_graus r
         where r.cliente_id = c.id
           and num_nonnulls(r.od_esf, r.od_cil, r.od_adicao, r.oe_esf, r.oe_cil, r.oe_adicao, r.od_perto, r.oe_perto) > 0
         order by r.data_receita desc nulls last, r.created_at desc limit 1) as ultimo_grau
from public.clientes c
cross join lateral (
  select count(*)::int as qtd_os, coalesce(sum(o.valor_total), 0) as total_gasto,
         coalesce(sum(o.saldo_restante), 0) as saldo_aberto, max(o.aberta_em) as ultima_os
  from public.v_ordens o where o.cliente_id = c.id and o.status <> 'cancelada') t
where c.arquivado_em is null;

-- ---------------------------------------------------------------- operacoes (tudo em transacao)

create function privado.exigir_membro() returns void
language plpgsql stable set search_path = ''
as $$
begin
  if not privado.e_membro() then raise exception 'Sua conta ainda não foi liberada.' using errcode = '42501'; end if;
end $$;

-- Procura por telefone; sem telefone igual, por nome, desde que os telefones nao se contradigam.
create function public.buscar_cliente(p_telefone text, p_nome_receita text, p_nome_contato text)
returns uuid language sql stable set search_path = ''
as $$
  with e as (
    select privado.normalizar_telefone(p_telefone) as tel,
           nullif(privado.normalizar(p_nome_receita), '') as nr,
           nullif(privado.normalizar(p_nome_contato), '') as nc)
  select c.id from public.clientes c, e
  where c.arquivado_em is null
    and (c.telefone = e.tel
      or ((c.telefone is null or e.tel is null)
          and (privado.normalizar(c.nome_receita) in (e.nr, e.nc) or privado.normalizar(c.nome_contato) in (e.nr, e.nc))))
  order by (c.telefone = e.tel) desc nulls last,
           (privado.normalizar(c.nome_receita) in (e.nr, e.nc)) desc nulls last, c.created_at
  limit 1
$$;

create function public.proximo_numero() returns integer
language sql stable set search_path = ''
as $$ select coalesce(max(numero_os), 0) + 1 from public.ordens_servico $$;

create function privado.gravar_itens(p_os uuid, p_itens jsonb) returns void
language sql set search_path = ''
as $$
  insert into public.os_itens (os_id, tipo, descricao, valor, posicao)
  select p_os, coalesce(nullif(i ->> 'tipo', ''), 'servico'), btrim(i ->> 'descricao'),
         coalesce((i ->> 'valor')::numeric, 0), n::int
  from jsonb_array_elements(coalesce(p_itens, '[]')) with ordinality as x (i, n)
  where btrim(coalesce(i ->> 'descricao', '')) <> ''
$$;

create function public.registrar_receita(p_cliente uuid, p_os uuid, p jsonb) returns uuid
language plpgsql set search_path = ''
as $$
declare novo uuid;
begin
  perform privado.exigir_membro();
  if p_os is not null then
    select cliente_id into p_cliente from public.ordens_servico where id = p_os;
  end if;
  insert into public.receitas_graus (cliente_id, os_id, data_receita, medico,
    od_esf, od_cil, od_eixo, od_adicao, od_dnp, od_altura, od_prisma, od_perto,
    oe_esf, oe_cil, oe_eixo, oe_adicao, oe_dnp, oe_altura, oe_prisma, oe_perto, observacoes)
  select p_cliente, p_os, r.data_receita, r.medico,
    r.od_esf, r.od_cil, r.od_eixo, r.od_adicao, r.od_dnp, r.od_altura, r.od_prisma, r.od_perto,
    r.oe_esf, r.oe_cil, r.oe_eixo, r.oe_adicao, r.oe_dnp, r.oe_altura, r.oe_prisma, r.oe_perto, r.observacoes
  from jsonb_populate_record(null::public.receitas_graus, p) r
  returning id into novo;
  return novo;
end $$;

create function public.registrar_pagamento(p_os uuid, p_valor numeric, p_forma text,
  p_parcelas integer default null, p_detalhe text default null, p_data date default null) returns uuid
language plpgsql set search_path = ''
as $$
declare o record; saldo numeric; novo uuid;
begin
  perform privado.exigir_membro();
  select * into o from public.ordens_servico where id = p_os for update;
  if not found then raise exception 'OS não encontrada.'; end if;
  if o.status = 'cancelada' then raise exception 'Esta OS está cancelada.'; end if;
  if coalesce(p_valor, 0) <= 0 then raise exception 'Informe um valor maior que zero.'; end if;
  select saldo_restante into saldo from public.v_ordens where id = p_os;
  if p_valor > saldo then
    raise exception 'O valor passa do saldo da OS. Confira o valor total antes de registrar.';
  end if;
  insert into public.pagamentos (os_id, cliente_id, valor, forma_pagamento, parcelas, detalhe, pago_em)
  values (p_os, o.cliente_id, p_valor, p_forma, p_parcelas, nullif(btrim(p_detalhe), ''), coalesce(p_data, privado.hoje()))
  returning id into novo;
  return novo;
end $$;

create function public.abrir_os(p jsonb) returns uuid
language plpgsql set search_path = ''
as $$
declare
  cli uuid := nullif(p ->> 'cliente_id', '')::uuid;
  num integer := nullif(p ->> 'numero_os', '')::integer;
  nr text := nullif(btrim(p ->> 'nome_receita'), '');
  nc text := nullif(btrim(p ->> 'nome_contato'), '');
  tel text := privado.normalizar_telefone(p ->> 'telefone');
  os uuid;
begin
  perform privado.exigir_membro();
  perform pg_advisory_xact_lock(7302); -- numeracao e cadastro de cliente, um por vez
  if nullif(p ->> 'previsao_entrega', '') is null then raise exception 'Informe a previsão de entrega.'; end if;
  if (p ->> 'valor_total') is null then raise exception 'Informe o valor total.'; end if;

  if cli is null and not coalesce((p ->> 'criar_novo')::boolean, false) then
    cli := public.buscar_cliente(tel, nr, nc);
  end if;
  if cli is null then
    if nr is null and nc is null then raise exception 'Informe o nome do cliente.'; end if;
    insert into public.clientes (nome_receita, nome_contato, telefone) values (nr, nc, tel) returning id into cli;
  else -- completa o que falta no cadastro, sem apagar o que ja existe
    update public.clientes set nome_receita = coalesce(nullif(btrim(nome_receita), ''), nr),
      nome_contato = coalesce(nullif(btrim(nome_contato), ''), nc), telefone = coalesce(telefone, tel)
    where id = cli and arquivado_em is null;
    if not found then raise exception 'Cliente não encontrado.'; end if;
  end if;

  num := coalesce(num, public.proximo_numero());
  if exists (select 1 from public.ordens_servico where numero_os = num) then
    raise exception 'Já existe uma OS com o número %.', num;
  end if;
  insert into public.ordens_servico (numero_os, cliente_id, nome_na_os, aberta_em, previsao_entrega, valor_total, observacoes)
  values (num, cli, nc, coalesce(nullif(p ->> 'aberta_em', '')::date, privado.hoje()),
          (p ->> 'previsao_entrega')::date, (p ->> 'valor_total')::numeric, nullif(btrim(p ->> 'observacoes'), ''))
  returning id into os;
  perform privado.gravar_itens(os, p -> 'itens');
  if jsonb_typeof(p -> 'receita') = 'object' then perform public.registrar_receita(cli, os, p -> 'receita'); end if;
  if coalesce((p #>> '{sinal,valor}')::numeric, 0) > 0 then
    perform public.registrar_pagamento(os, (p #>> '{sinal,valor}')::numeric, p #>> '{sinal,forma}',
                                       nullif(p #>> '{sinal,parcelas}', '')::integer, 'Sinal');
  end if;
  return os;
end $$;

create function public.editar_os(p_os uuid, p jsonb) returns void
language plpgsql set search_path = ''
as $$
declare num integer := (p ->> 'numero_os')::integer; pago numeric;
begin
  perform privado.exigir_membro();
  perform 1 from public.ordens_servico where id = p_os for update;
  if not found then raise exception 'OS não encontrada.'; end if;
  if exists (select 1 from public.ordens_servico where numero_os = num and id <> p_os) then
    raise exception 'Já existe uma OS com o número %.', num;
  end if;
  select coalesce(sum(valor), 0) into pago from public.pagamentos where os_id = p_os;
  if (p ->> 'valor_total')::numeric < pago and (p ->> 'valor_total')::numeric > 0 then
    raise exception 'O valor total não pode ser menor que o já recebido.';
  end if;
  update public.ordens_servico set numero_os = num, nome_na_os = nullif(btrim(p ->> 'nome_na_os'), ''),
    aberta_em = (p ->> 'aberta_em')::date, previsao_entrega = nullif(p ->> 'previsao_entrega', '')::date,
    valor_total = (p ->> 'valor_total')::numeric, observacoes = nullif(btrim(p ->> 'observacoes'), '')
  where id = p_os;
  delete from public.os_itens where os_id = p_os;
  perform privado.gravar_itens(p_os, p -> 'itens');
end $$;

-- Fluxo: aguardando > laboratorio > montagem > pronto > entregue. Avanca uma etapa por vez;
-- voltar e permitido para corrigir engano. Entrega com saldo exige receber (p_receber) ou liberar (p_liberar).
create function public.mudar_status(p_os uuid, p_status text, p_receber text default null, p_liberar boolean default false)
returns void language plpgsql set search_path = ''
as $$
declare
  fluxo constant text[] := array['aguardando', 'laboratorio', 'montagem', 'pronto', 'entregue'];
  atual text; saldo numeric; de int; para int;
begin
  perform privado.exigir_membro();
  select status into atual from public.ordens_servico where id = p_os for update;
  if not found then raise exception 'OS não encontrada.'; end if;
  if atual = p_status then return; end if;
  de := array_position(fluxo, atual); para := array_position(fluxo, p_status);
  if p_status = 'cancelada' then
    if atual = 'entregue' then raise exception 'Desfaça a entrega antes de cancelar esta OS.'; end if;
  elsif para is null then raise exception 'Etapa desconhecida.';
  elsif atual = 'cancelada' then
    if p_status <> 'aguardando' then raise exception 'Uma OS reaberta volta para Aguardando.'; end if;
  elsif para > de + 1 then raise exception 'A OS avança uma etapa por vez.';
  end if;
  if p_status = 'entregue' then
    select saldo_restante into saldo from public.v_ordens where id = p_os;
    if saldo > 0 and p_receber is not null then
      perform public.registrar_pagamento(p_os, saldo, p_receber, null, 'Pago na entrega');
    elsif saldo > 0 and not p_liberar then
      raise exception 'Esta OS ainda tem saldo em aberto.';
    end if;
  end if;
  update public.ordens_servico set status = p_status,
    entregue_em = case when p_status = 'entregue' then now() end
  where id = p_os;
end $$;

create function public.trocar_cliente(p_os uuid, p_cliente uuid) returns void
language plpgsql set search_path = ''
as $$
begin
  perform privado.exigir_membro();
  perform 1 from public.clientes where id = p_cliente and arquivado_em is null for share;
  if not found then raise exception 'Cliente não encontrado.'; end if;
  update public.ordens_servico set cliente_id = p_cliente where id = p_os;
  update public.receitas_graus set cliente_id = p_cliente where os_id = p_os;
  update public.pagamentos set cliente_id = p_cliente where os_id = p_os;
  update public.whatsapp_logs set cliente_id = p_cliente where os_id = p_os;
end $$;

create function public.mesclar_clientes(p_origem uuid, p_destino uuid) returns void
language plpgsql set search_path = ''
as $$
declare o public.clientes; d public.clientes; nota text;
begin
  perform privado.exigir_membro();
  if p_origem = p_destino then raise exception 'Escolha dois cadastros diferentes.'; end if;
  perform 1 from public.clientes where id in (p_origem, p_destino) order by id for update;
  select * into o from public.clientes where id = p_origem and arquivado_em is null;
  if not found then raise exception 'O cadastro de origem não existe mais.'; end if;
  select * into d from public.clientes where id = p_destino and arquivado_em is null;
  if not found then raise exception 'O cadastro de destino não existe mais.'; end if;

  update public.ordens_servico set cliente_id = p_destino where cliente_id = p_origem;
  update public.receitas_graus set cliente_id = p_destino where cliente_id = p_origem;
  update public.pagamentos set cliente_id = p_destino where cliente_id = p_origem;
  update public.whatsapp_logs set cliente_id = p_destino where cliente_id = p_origem;

  -- o que nao couber no destino fica anotado, nada se perde
  nota := concat_ws(E'\n', nullif(btrim(d.observacoes), ''), nullif(btrim(o.observacoes), ''),
    case when o.telefone <> d.telefone then 'Outro telefone: ' || o.telefone end,
    case when privado.normalizar(o.nome) not in (privado.normalizar(d.nome), privado.normalizar(d.nome_contato), 'sem nome')
      then 'Também cadastrado como: ' || o.nome end);
  update public.clientes set
    nome_receita = coalesce(nullif(btrim(d.nome_receita), ''), o.nome_receita),
    nome_contato = coalesce(nullif(btrim(d.nome_contato), ''), o.nome_contato),
    telefone = coalesce(d.telefone, o.telefone), endereco = coalesce(nullif(btrim(d.endereco), ''), o.endereco),
    bairro = coalesce(nullif(btrim(d.bairro), ''), o.bairro), cidade = coalesce(nullif(btrim(d.cidade), ''), o.cidade),
    observacoes = nullif(nota, '')
  where id = p_destino;
  update public.clientes set arquivado_em = now(), mesclado_em = p_destino where id = p_origem;
end $$;

-- ---------------------------------------------------------------- WhatsApp automatico (fase 2)

-- Reserva o envio antes de chamar a Evolution API. Sem retorno = nao enviar.
create function public.reservar_aviso_pronto(p_os uuid) returns uuid
language plpgsql set search_path = ''
as $$
declare o record; novo uuid;
begin
  perform privado.exigir_membro();
  if not (select whatsapp_automatico from public.configuracoes) then return null; end if;
  select * into o from public.v_ordens where id = p_os;
  if not found or o.status <> 'pronto' or o.telefone is null then return null; end if;
  insert into public.whatsapp_logs (os_id, cliente_id, telefone, evento, canal, status_envio)
  values (p_os, o.cliente_id, o.telefone, 'pronto', 'automatico', 'enviando')
  on conflict do nothing returning id into novo;
  return novo;
end $$;

-- ---------------------------------------------------------------- backup

create function public.exportar_dados() returns jsonb
language plpgsql stable set search_path = ''
as $$
begin
  if not privado.e_admin() then raise exception 'Só o administrador pode baixar o backup.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'formato', 'otica-gestao/1', 'gerado_em', now(),
    'configuracoes', (select to_jsonb(x) from public.configuracoes x),
    'clientes', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at), '[]') from public.clientes x),
    'ordens_servico', (select coalesce(jsonb_agg(to_jsonb(x) order by x.numero_os), '[]') from public.ordens_servico x),
    'os_itens', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.os_itens x),
    'receitas_graus', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.receitas_graus x),
    'pagamentos', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.pagamentos x),
    'os_anexos', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.os_anexos x),
    'os_eventos', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.os_eventos x),
    'whatsapp_logs', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.whatsapp_logs x));
end $$;

-- Pode rodar de novo com o mesmo arquivo: o que ja existe fica como esta.
create function privado.importar(p jsonb) returns jsonb
language plpgsql set search_path = ''
as $$
declare r jsonb := '{}'; n int;
begin
  if p ->> 'formato' is distinct from 'otica-gestao/1' then raise exception 'Este arquivo não é um backup do sistema.'; end if;
  perform pg_advisory_xact_lock(7302);

  insert into public.clientes (id, nome_receita, nome_contato, telefone, endereco, bairro, cidade, observacoes,
                               arquivado_em, mesclado_em, dados_origem, created_at)
  select id, nome_receita, nome_contato, telefone, endereco, bairro, cidade, observacoes,
         arquivado_em, mesclado_em, dados_origem, coalesce(created_at, now())
  from jsonb_populate_recordset(null::public.clientes, p -> 'clientes') on conflict (id) do nothing;
  get diagnostics n = row_count; r := r || jsonb_build_object('clientes', n);

  insert into public.ordens_servico (id, numero_os, cliente_id, status, nome_na_os, aberta_em, previsao_entrega,
                                     entregue_em, valor_total, observacoes, dados_origem, created_at)
  select id, numero_os, cliente_id, status, nome_na_os, aberta_em, previsao_entrega,
         entregue_em, coalesce(valor_total, 0), observacoes, dados_origem, coalesce(created_at, now())
  from jsonb_populate_recordset(null::public.ordens_servico, p -> 'ordens_servico') on conflict do nothing;
  get diagnostics n = row_count;
  r := r || jsonb_build_object('ordens_servico', n, 'ordens_ignoradas', jsonb_array_length(p -> 'ordens_servico') - n);

  -- itens de OS que ja existia nao voltam: a OS pode ter sido editada depois
  insert into public.os_itens (id, os_id, tipo, descricao, valor, posicao)
  select x.id, x.os_id, x.tipo, x.descricao, coalesce(x.valor, 0), coalesce(x.posicao, 0)
  from jsonb_populate_recordset(null::public.os_itens, p -> 'os_itens') x
  join public.ordens_servico o on o.id = x.os_id
  where not exists (select 1 from public.os_itens i where i.os_id = x.os_id) on conflict (id) do nothing;
  get diagnostics n = row_count; r := r || jsonb_build_object('os_itens', n);

  insert into public.receitas_graus
  select x.* from jsonb_populate_recordset(null::public.receitas_graus, p -> 'receitas_graus') x
  where exists (select 1 from public.clientes c where c.id = x.cliente_id)
    and (x.os_id is null or exists (select 1 from public.ordens_servico o where o.id = x.os_id)) on conflict (id) do nothing;
  get diagnostics n = row_count; r := r || jsonb_build_object('receitas_graus', n);

  insert into public.pagamentos
  select x.* from jsonb_populate_recordset(null::public.pagamentos, p -> 'pagamentos') x
  join public.ordens_servico o on o.id = x.os_id on conflict (id) do nothing;
  get diagnostics n = row_count; r := r || jsonb_build_object('pagamentos', n);

  insert into public.os_anexos
  select x.* from jsonb_populate_recordset(null::public.os_anexos, p -> 'os_anexos') x
  join public.ordens_servico o on o.id = x.os_id on conflict do nothing;
  get diagnostics n = row_count; r := r || jsonb_build_object('os_anexos', n);

  insert into public.whatsapp_logs
  select x.* from jsonb_populate_recordset(null::public.whatsapp_logs, p -> 'whatsapp_logs') x
  where x.os_id is null or exists (select 1 from public.ordens_servico o where o.id = x.os_id) on conflict do nothing;
  return r;
end $$;

create function public.importar_dados(p jsonb) returns jsonb
language plpgsql set search_path = ''
as $$
begin
  if not privado.e_admin() then raise exception 'Só o administrador pode importar dados.' using errcode = '42501'; end if;
  return privado.importar(p);
end $$;

-- ---------------------------------------------------------------- permissoes e RLS

revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema privado from public, anon;
grant execute on all functions in schema public to authenticated;
grant execute on function privado.hoje(), privado.normalizar(text), privado.normalizar_telefone(text),
  privado.e_membro(), privado.e_admin(), privado.exigir_membro(), privado.gravar_itens(uuid, jsonb),
  privado.importar(jsonb) to authenticated;

grant select on public.v_ordens, public.v_clientes, public.perfis, public.configuracoes, public.clientes,
  public.ordens_servico, public.os_itens, public.receitas_graus, public.pagamentos, public.os_anexos,
  public.os_eventos, public.whatsapp_logs to authenticated;
grant update (nome, papel, ativo) on public.perfis to authenticated;
grant update on public.configuracoes to authenticated;
grant insert, update on public.clientes, public.ordens_servico, public.whatsapp_logs to authenticated;
grant insert, delete on public.receitas_graus, public.pagamentos, public.os_anexos to authenticated;
grant update (cliente_id) on public.receitas_graus, public.pagamentos to authenticated; -- grau nunca e reescrito
grant insert, delete on public.os_itens to authenticated;

alter table public.perfis enable row level security;
alter table public.configuracoes enable row level security;
alter table public.clientes enable row level security;
alter table public.ordens_servico enable row level security;
alter table public.os_itens enable row level security;
alter table public.receitas_graus enable row level security;
alter table public.pagamentos enable row level security;
alter table public.os_anexos enable row level security;
alter table public.os_eventos enable row level security;
alter table public.whatsapp_logs enable row level security;

create policy ver_perfil on public.perfis for select to authenticated
  using (id = (select auth.uid()) or (select privado.e_admin()));
create policy admin_edita_perfil on public.perfis for update to authenticated
  using ((select privado.e_admin())) with check ((select privado.e_admin()));
create policy membro_ve on public.configuracoes for select to authenticated using ((select privado.e_membro()));
create policy admin_edita on public.configuracoes for update to authenticated
  using ((select privado.e_admin())) with check ((select privado.e_admin()));

do $$
declare t text;
begin
  foreach t in array array['clientes', 'ordens_servico', 'os_itens', 'receitas_graus', 'pagamentos',
                           'os_anexos', 'os_eventos', 'whatsapp_logs'] loop
    execute format('create policy membro_ve on public.%I for select to authenticated using ((select privado.e_membro()))', t);
    if t <> 'os_eventos' then
      execute format('create policy membro_cria on public.%I for insert to authenticated with check ((select privado.e_membro()))', t);
      execute format('create policy membro_edita on public.%I for update to authenticated
                      using ((select privado.e_membro())) with check ((select privado.e_membro()))', t);
    end if;
  end loop;
end $$;
create policy membro_apaga on public.os_itens for delete to authenticated using ((select privado.e_membro()));
create policy membro_apaga on public.os_anexos for delete to authenticated using ((select privado.e_membro()));
create policy admin_apaga on public.receitas_graus for delete to authenticated using ((select privado.e_admin()));
create policy admin_apaga on public.pagamentos for delete to authenticated using ((select privado.e_admin()));

-- ---------------------------------------------------------------- fotos (bucket privado)

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('anexos', 'anexos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy anexos_ver on storage.objects for select to authenticated
  using (bucket_id = 'anexos' and (select privado.e_membro()));
create policy anexos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'anexos' and (select privado.e_membro()));
create policy anexos_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'anexos' and (select privado.e_membro()));
