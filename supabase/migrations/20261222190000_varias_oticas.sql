-- Várias óticas no mesmo sistema, cada uma só com os próprios dados.
-- Tudo o que já existe passa a ser da ótica principal, a do dono do sistema.
-- Nenhum cliente, OS, receita, pagamento ou foto é apagado ou alterado.
-- Rode uma vez só. Se algo falhar no meio, o banco volta sozinho ao que era.

-- ------------------------------------------------------------------ 1. cópia de segurança
-- Fica fora da API, sem permissão para ninguém. Apague depois de conferir que está tudo certo:
--   drop schema copia_antes_das_oticas cascade;
create schema copia_antes_das_oticas;
revoke all on schema copia_antes_das_oticas from public;
do $$
declare t text;
begin
  foreach t in array array['equipe', 'configuracoes', 'clientes', 'ordens_servico', 'os_itens', 'receitas_graus',
                           'pagamentos', 'os_anexos', 'os_eventos', 'whatsapp_logs'] loop
    execute format('create table copia_antes_das_oticas.%1$I as table public.%1$I', t);
    execute format('alter table copia_antes_das_oticas.%I enable row level security', t);
  end loop;
end $$;

-- ------------------------------------------------------------------ 2. óticas
create table public.empresas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (btrim(nome) <> ''),
  responsavel text not null default '',
  telefone text check (telefone is null or telefone ~ '^[1-9][0-9]{9,10}$'),
  email text unique check (email = lower(btrim(email)) and email like '%_@_%'),
  ativa boolean not null default true,
  suspensa_em timestamptz,
  principal boolean not null default false,
  whatsapp_liberado boolean not null default false,
  created_at timestamptz not null default now(),
  constraint empresas_tem_email check (principal or email is not null)
);
create unique index empresas_uma_principal on public.empresas (principal) where principal;
comment on table public.empresas is 'Cada ótica que usa o sistema. Suspensa: os dados ficam guardados e ninguém dela acessa.';
comment on column public.empresas.principal is 'A ótica do dono do sistema. Não pode ser suspensa.';
comment on column public.empresas.whatsapp_liberado is 'O aviso automático sai de um número só, o da ótica principal. As outras usam o botão do WhatsApp.';

insert into public.empresas (id, nome, principal, whatsapp_liberado)
select '00000000-0000-4000-8000-000000000001', nome_loja, true, true from public.configuracoes;

-- contato do dono do sistema, mostrado a quem está com o acesso suspenso
create table public.plataforma (
  id smallint primary key default 1 check (id = 1),
  contato_nome text not null default '',
  contato_telefone text check (contato_telefone is null or contato_telefone ~ '^[1-9][0-9]{9,10}$')
);
insert into public.plataforma default values;

-- ------------------------------------------------------------------ 3. cada registro pertence a uma ótica
-- O valor padrão fixo marca as linhas atuais sem reescrever nenhuma e sem disparar gatilhos.
do $$
declare t text;
begin
  foreach t in array array['equipe', 'configuracoes', 'clientes', 'ordens_servico', 'os_itens', 'receitas_graus',
                           'pagamentos', 'os_anexos', 'os_eventos', 'whatsapp_logs'] loop
    execute format('alter table public.%I add column empresa_id uuid not null default ''00000000-0000-4000-8000-000000000001'' references public.empresas (id)', t);
  end loop;
end $$;

-- A ótica de quem está usando agora. Vazia para conta não liberada ou ótica suspensa: aí nada aparece.
create function app_private.minha_empresa() returns uuid
language sql stable security definer set search_path = ''
as $$
  select e.empresa_id from public.equipe e join public.empresas m on m.id = e.empresa_id
  where e.user_id = (select auth.uid()) and e.ativo and m.ativa
$$;

create or replace function app_private.eh_equipe() returns boolean
language sql stable security definer set search_path = ''
as $$ select app_private.minha_empresa() is not null $$;

create or replace function app_private.eh_dono() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.equipe e join public.empresas m on m.id = e.empresa_id
    where e.user_id = (select auth.uid()) and e.ativo and e.papel = 'dono' and m.ativa)
$$;

-- O dono do sistema: e-mail reservado em app_private.donos, com conta ativa.
create function app_private.eh_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.equipe e
    join auth.users u on u.id = e.user_id
    join app_private.donos d on lower(d.email) = lower(u.email)
    where e.user_id = (select auth.uid()) and e.ativo)
$$;

create or replace function app_private.exigir_equipe() returns void
language plpgsql stable set search_path = ''
as $$
begin
  if app_private.eh_equipe() then return; end if;
  if exists (select 1 from public.equipe e join public.empresas m on m.id = e.empresa_id
             where e.user_id = (select auth.uid()) and not m.ativa) then
    raise exception 'O acesso desta ótica está suspenso.' using errcode = '42501';
  end if;
  raise exception 'Sua conta ainda não foi liberada.' using errcode = '42501';
end $$;

-- Daqui em diante, o registro novo entra na ótica de quem o criou.
do $$
declare t text;
begin
  foreach t in array array['clientes', 'ordens_servico', 'os_itens', 'receitas_graus',
                           'pagamentos', 'os_anexos', 'os_eventos', 'whatsapp_logs'] loop
    execute format('alter table public.%I alter column empresa_id set default app_private.minha_empresa()', t);
  end loop;
end $$;
alter table public.equipe alter column empresa_id drop default;
alter table public.configuracoes alter column empresa_id drop default;

-- ajustes: um conjunto por ótica
alter table public.configuracoes drop column id, add primary key (empresa_id), alter column nome_loja drop default;

-- numeração e identificadores antigos: únicos dentro de cada ótica
alter table public.ordens_servico drop constraint ordens_servico_numero_os_key, drop constraint ordens_servico_legado_id_key,
  alter column numero_os drop default,
  add constraint ordens_servico_numero_os_key unique (empresa_id, numero_os),
  add constraint ordens_servico_legado_id_key unique (empresa_id, legado_id),
  add constraint ordens_servico_id_empresa_key unique (id, empresa_id);
alter table public.clientes drop constraint clientes_legado_id_key,
  add constraint clientes_legado_id_key unique (empresa_id, legado_id),
  add constraint clientes_id_empresa_key unique (id, empresa_id);
alter table public.receitas_graus drop constraint receitas_graus_legado_id_key,
  add constraint receitas_graus_legado_id_key unique (empresa_id, legado_id);
alter table public.pagamentos drop constraint pagamentos_legado_id_key,
  add constraint pagamentos_legado_id_key unique (empresa_id, legado_id);
-- o próximo número já vem de proximo_numero_os (maior + 1); a sequência única não serve para várias óticas
drop function public.sincronizar_numero_os();
drop sequence public.os_numero_seq;

-- ligações: uma OS, um pagamento ou uma receita nunca aponta para registro de outra ótica
alter table public.clientes drop constraint clientes_mesclado_em_id_fkey,
  add constraint clientes_mesclado_em_id_fkey foreign key (mesclado_em_id, empresa_id) references public.clientes (id, empresa_id);
alter table public.ordens_servico drop constraint ordens_servico_cliente_id_fkey,
  add constraint ordens_servico_cliente_id_fkey foreign key (cliente_id, empresa_id) references public.clientes (id, empresa_id);
alter table public.os_itens drop constraint os_itens_os_id_fkey,
  add constraint os_itens_os_id_fkey foreign key (os_id, empresa_id) references public.ordens_servico (id, empresa_id) on delete cascade;
alter table public.os_anexos drop constraint os_anexos_os_id_fkey,
  add constraint os_anexos_os_id_fkey foreign key (os_id, empresa_id) references public.ordens_servico (id, empresa_id) on delete cascade;
alter table public.os_eventos drop constraint os_eventos_os_id_fkey,
  add constraint os_eventos_os_id_fkey foreign key (os_id, empresa_id) references public.ordens_servico (id, empresa_id);
alter table public.receitas_graus drop constraint receitas_graus_cliente_id_fkey, drop constraint receitas_graus_os_id_fkey,
  add constraint receitas_graus_cliente_id_fkey foreign key (cliente_id, empresa_id) references public.clientes (id, empresa_id),
  add constraint receitas_graus_os_id_fkey foreign key (os_id, empresa_id) references public.ordens_servico (id, empresa_id);
alter table public.pagamentos drop constraint pagamentos_cliente_id_fkey, drop constraint pagamentos_os_id_fkey,
  add constraint pagamentos_cliente_id_fkey foreign key (cliente_id, empresa_id) references public.clientes (id, empresa_id),
  add constraint pagamentos_os_id_fkey foreign key (os_id, empresa_id) references public.ordens_servico (id, empresa_id);
alter table public.whatsapp_logs drop constraint whatsapp_logs_cliente_id_fkey, drop constraint whatsapp_logs_os_id_fkey,
  add constraint whatsapp_logs_cliente_id_fkey foreign key (cliente_id, empresa_id) references public.clientes (id, empresa_id),
  add constraint whatsapp_logs_os_id_fkey foreign key (os_id, empresa_id) references public.ordens_servico (id, empresa_id);

create index equipe_empresa_idx on public.equipe (empresa_id);
create index os_itens_empresa_idx on public.os_itens (empresa_id);
create index os_anexos_empresa_idx on public.os_anexos (empresa_id);
create index os_eventos_empresa_idx on public.os_eventos (empresa_id);
create index whatsapp_logs_empresa_idx on public.whatsapp_logs (empresa_id);
create index pagamentos_empresa_data_idx on public.pagamentos (empresa_id, pago_em);
drop index public.pagamentos_data_idx;

create or replace function app_private.registrar_etapa() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.os_eventos (os_id, para, usuario_id, empresa_id) values (new.id, new.status, auth.uid(), new.empresa_id);
  elsif new.status is distinct from old.status then
    insert into public.os_eventos (os_id, de, para, usuario_id, empresa_id) values (new.id, old.status, new.status, auth.uid(), new.empresa_id);
  end if;
  return null;
end $$;

-- ------------------------------------------------------------------ 4. contas
create or replace function app_private.recusar_estranho() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from app_private.donos)
    and not exists (select 1 from app_private.donos where lower(email) = lower(new.email))
    and not exists (select 1 from public.empresas where email = lower(new.email)) then
    raise exception 'Este e-mail não está cadastrado. Fale com o dono do sistema.' using errcode = '42501';
  end if;
  return new;
end $$;

-- E-mail do dono do sistema entra na ótica principal; e-mail de uma ótica cadastrada entra como dono dela.
-- Sem nenhum dono reservado (instalação nova), a primeira conta vira dona e as outras esperam liberação.
create or replace function app_private.novo_usuario() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_empresa uuid; v_dono boolean := true;
begin
  perform pg_advisory_xact_lock(hashtext('equipe_novo_usuario'));
  if not exists (select 1 from app_private.donos where lower(email) = lower(new.email)) then
    select id into v_empresa from public.empresas where email = lower(new.email);
    if v_empresa is null then
      v_dono := not exists (select 1 from app_private.donos) and not exists (select 1 from public.equipe where papel = 'dono' and ativo);
    end if;
  end if;
  if v_empresa is null then select id into v_empresa from public.empresas where principal; end if;
  insert into public.equipe (user_id, nome, email, papel, ativo, empresa_id)
  values (new.id, coalesce(split_part(new.email, '@', 1), ''), new.email,
          case when v_dono then 'dono'::public.papel_equipe else 'atendente'::public.papel_equipe end, v_dono, v_empresa)
  on conflict (user_id) do nothing;
  return new;
end $$;

create or replace function app_private.definir_membro(p_user_id uuid, p_papel public.papel_equipe, p_ativo boolean) returns public.equipe
language plpgsql security definer set search_path = ''
as $$
declare v public.equipe; v_empresa uuid := app_private.minha_empresa();
begin
  if not app_private.eh_dono() then raise exception 'Só o dono pode mudar a equipe.'; end if;
  perform pg_advisory_xact_lock(hashtext('equipe_novo_usuario'));
  update public.equipe set papel = p_papel, ativo = p_ativo where user_id = p_user_id and empresa_id = v_empresa returning * into v;
  if v.user_id is null then raise exception 'Pessoa não encontrada.'; end if;
  if not exists (select 1 from public.equipe where papel = 'dono' and ativo and empresa_id = v_empresa) then
    raise exception 'A loja precisa de pelo menos um dono ativo.';
  end if;
  return v;
end $$;

-- ------------------------------------------------------------------ 5. painel do dono do sistema
create function app_private.conferir_empresa() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.nome := btrim(new.nome);
  new.responsavel := btrim(new.responsavel);
  new.email := lower(btrim(new.email));
  new.telefone := app_private.normalizar_telefone(new.telefone);
  if tg_op = 'INSERT' or new.email is distinct from old.email then
    if tg_op = 'UPDATE' and exists (select 1 from public.equipe where empresa_id = new.id and not old.principal) then
      raise exception 'Esta ótica já criou a conta. O e-mail de entrada não pode mais mudar por aqui.';
    end if;
    if exists (select 1 from public.empresas where email = new.email and id <> new.id) then
      raise exception 'Já existe uma ótica com este e-mail.';
    end if;
    if exists (select 1 from auth.users where lower(email) = new.email)
      or exists (select 1 from app_private.donos where lower(email) = new.email) then
      raise exception 'Este e-mail já tem conta no sistema. Use outro.';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.ativa is distinct from old.ativa then
    if new.principal and not new.ativa then raise exception 'A sua própria ótica não pode ser suspensa.'; end if;
    new.suspensa_em := case when new.ativa then null else now() end;
  end if;
  return new;
end $$;
create trigger conferir_empresa before insert or update on public.empresas
  for each row execute function app_private.conferir_empresa();

create function app_private.ajustes_da_empresa() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.configuracoes (empresa_id, nome_loja) values (new.id, new.nome);
  return null;
end $$;
create trigger ajustes_da_empresa after insert on public.empresas
  for each row execute function app_private.ajustes_da_empresa();

-- Só cadastro e situação. Clientes, receitas e caixa das outras óticas não aparecem para o dono do sistema.
create function app_private.listar_empresas()
returns table (id uuid, nome text, responsavel text, telefone text, email text, ativa boolean, suspensa_em timestamptz,
               principal boolean, created_at timestamptz, tem_conta boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app_private.eh_admin() then raise exception 'Só o dono do sistema abre este painel.' using errcode = '42501'; end if;
  return query select m.id, m.nome, m.responsavel, m.telefone, m.email, m.ativa, m.suspensa_em, m.principal, m.created_at,
    exists (select 1 from public.equipe e where e.empresa_id = m.id)
  from public.empresas m order by m.principal desc, lower(m.nome);
end $$;
create function public.listar_empresas()
returns table (id uuid, nome text, responsavel text, telefone text, email text, ativa boolean, suspensa_em timestamptz,
               principal boolean, created_at timestamptz, tem_conta boolean)
language sql stable security invoker set search_path = ''
as $$ select * from app_private.listar_empresas() $$;

-- Quem sou eu, de qual ótica e em que situação. Responde também a quem está suspenso, para a tela explicar.
create function public.meu_acesso() returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select to_jsonb(e) || jsonb_build_object('admin', app_private.eh_admin(), 'empresa_nome', m.nome, 'empresa_ativa', m.ativa,
    'whatsapp_liberado', m.whatsapp_liberado, 'contato_nome', p.contato_nome, 'contato_telefone', p.contato_telefone)
  from public.equipe e join public.empresas m on m.id = e.empresa_id cross join public.plataforma p
  where e.user_id = (select auth.uid())
$$;

-- O aviso automático só sai para a ótica com número próprio configurado.
create or replace function public.reservar_aviso_pronto(p_os uuid) returns uuid
language plpgsql set search_path = ''
as $$
declare o record; novo uuid;
begin
  perform app_private.exigir_equipe();
  if not exists (select 1 from public.configuracoes c join public.empresas m on m.id = c.empresa_id
                 where c.empresa_id = app_private.minha_empresa() and c.whatsapp_automatico and m.whatsapp_liberado) then return null; end if;
  select * into o from public.v_ordens where id = p_os;
  if not found or o.status <> 'pronto' or o.telefone is null then return null; end if;
  insert into public.whatsapp_logs (os_id, cliente_id, telefone, evento, modo, status_envio)
  values (p_os, o.cliente_id, o.telefone, 'oculos_pronto', 'automatico', 'pendente')
  on conflict do nothing returning id into novo;
  return novo;
end $$;

-- ------------------------------------------------------------------ 6. regras de acesso (RLS)
do $$
declare
  t text;
  minha constant text := 'empresa_id = (select app_private.minha_empresa())';
begin
  foreach t in array array['clientes', 'ordens_servico', 'os_itens', 'receitas_graus', 'pagamentos', 'os_anexos', 'whatsapp_logs'] loop
    execute format('alter policy %1$s_ver on public.%1$s using (%2$s)', t, minha);
    execute format('alter policy %1$s_criar on public.%1$s with check (%2$s)', t, minha);
    execute format('alter policy %1$s_editar on public.%1$s using (%2$s) with check (%2$s)', t, minha);
  end loop;
  foreach t in array array['receitas_graus', 'os_anexos', 'whatsapp_logs'] loop
    execute format('alter policy %1$s_apagar on public.%1$s using (%2$s and (select app_private.eh_dono()))', t, minha);
  end loop;
  execute format('alter policy os_itens_apagar on public.os_itens using (%s)', minha);
  execute format('alter policy pagamentos_apagar on public.pagamentos using (%s and (automatico or (select app_private.eh_dono())))', minha);
  execute format('alter policy os_eventos_ver on public.os_eventos using (%s)', minha);
  execute format('alter policy configuracoes_ver on public.configuracoes using (%s)', minha);
  execute format('alter policy configuracoes_editar on public.configuracoes using (%1$s and (select app_private.eh_dono())) with check (%1$s and (select app_private.eh_dono()))', minha);
  execute format('alter policy equipe_ver on public.equipe using (user_id = (select auth.uid()) or (%s and (select app_private.eh_dono())))', minha);
end $$;

alter table public.empresas enable row level security;
alter table public.plataforma enable row level security;
revoke all on public.empresas, public.plataforma from anon, authenticated;
grant select, insert (nome, responsavel, telefone, email), update (nome, responsavel, telefone, email, ativa) on public.empresas to authenticated;
grant select, update (contato_nome, contato_telefone) on public.plataforma to authenticated;
create policy empresas_ver on public.empresas for select to authenticated
  using ((select app_private.eh_admin()) or id in (select e.empresa_id from public.equipe e where e.user_id = (select auth.uid())));
create policy empresas_criar on public.empresas for insert to authenticated with check ((select app_private.eh_admin()));
create policy empresas_editar on public.empresas for update to authenticated
  using ((select app_private.eh_admin())) with check ((select app_private.eh_admin()));
create policy plataforma_ver on public.plataforma for select to authenticated using (true);
create policy plataforma_editar on public.plataforma for update to authenticated
  using ((select app_private.eh_admin())) with check ((select app_private.eh_admin()));

-- fotos: o caminho é os/{os_id}/{arquivo}; vale a ótica dona da OS
create function app_private.os_da_foto(p_nome text) returns uuid
language sql immutable set search_path = ''
as $$
  select case when p_nome ~ '^os/[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}/[^/]+$' then split_part(p_nome, '/', 2)::uuid end
$$;
alter policy anexos_ver on storage.objects using (bucket_id = 'anexos'
  and exists (select 1 from public.ordens_servico o where o.id = app_private.os_da_foto(objects.name) and o.empresa_id = (select app_private.minha_empresa())));
alter policy anexos_enviar on storage.objects with check (bucket_id = 'anexos'
  and exists (select 1 from public.ordens_servico o where o.id = app_private.os_da_foto(objects.name) and o.empresa_id = (select app_private.minha_empresa())));
alter policy anexos_apagar on storage.objects using (bucket_id = 'anexos' and (select app_private.eh_dono())
  and exists (select 1 from public.ordens_servico o where o.id = app_private.os_da_foto(objects.name) and o.empresa_id = (select app_private.minha_empresa())));

-- ------------------------------------------------------------------ 7. permissões das funções novas
revoke all on function app_private.minha_empresa(), app_private.eh_admin(), app_private.os_da_foto(text), app_private.listar_empresas(),
  app_private.conferir_empresa(), app_private.ajustes_da_empresa(), public.listar_empresas(), public.meu_acesso() from public, anon, authenticated;
grant execute on function app_private.minha_empresa(), app_private.eh_admin(), app_private.os_da_foto(text), app_private.listar_empresas(),
  public.listar_empresas(), public.meu_acesso() to authenticated;

-- ------------------------------------------------------------------ 8. conferência: qualquer diferença desfaz tudo
do $$
declare t text; antes bigint; depois bigint;
begin
  foreach t in array array['equipe', 'configuracoes', 'clientes', 'ordens_servico', 'os_itens', 'receitas_graus',
                           'pagamentos', 'os_anexos', 'os_eventos', 'whatsapp_logs'] loop
    execute format('select count(*) from copia_antes_das_oticas.%I', t) into antes;
    execute format('select count(*) from public.%I where empresa_id = ''00000000-0000-4000-8000-000000000001''', t) into depois;
    if antes <> depois then raise exception 'A tabela % tinha % linhas e ficou com %. Nada foi mudado.', t, antes, depois; end if;
  end loop;
end $$;
