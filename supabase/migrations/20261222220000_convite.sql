-- Entrada por convite: o dono do sistema manda um link, a pessoa cadastra e-mail e senha, e só entra depois de autorizada.
-- O link vale 7 dias e uma vez só. Esqueceu a senha? Um convite novo apaga só o login antigo; os dados ficam guardados.
-- Com o convite, a confirmação por e-mail do Supabase pode ficar desligada: sem o código ninguém cria a conta.
-- Nada muda para a ótica principal nem para as OS. Pode rodar mais de uma vez sem problema.

-- ------------------------------------------------------------------ 1. convites
create table if not exists app_private.convites (
  empresa_id uuid primary key references public.empresas (id),
  codigo text not null, -- só o resumo (sha256); o código em si fica apenas no link
  vence_em timestamptz not null
);
alter table app_private.convites enable row level security;
revoke all on app_private.convites from public, anon, authenticated;

-- o e-mail agora quem informa é a própria ótica
alter table public.empresas drop constraint if exists empresas_tem_email;

create or replace function app_private.resumo_convite(p_codigo text) returns text
language sql immutable set search_path = ''
as $$ select encode(sha256(convert_to(p_codigo, 'UTF8')), 'hex') $$;

create or replace function app_private.conferir_empresa() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.nome := btrim(new.nome);
  new.responsavel := btrim(new.responsavel);
  new.email := lower(btrim(new.email));
  new.telefone := app_private.normalizar_telefone(new.telefone);
  if tg_op = 'INSERT' and not new.principal then new.ativa := false; end if; -- só entra depois de autorizada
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
    -- sem login a ótica não foi suspensa: ela volta a esperar convite e autorização
    new.suspensa_em := case when not new.ativa and exists (select 1 from public.equipe where empresa_id = new.id) then now() end;
  end if;
  return new;
end $$;

create or replace function app_private.criar_convite(p_empresa uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare e public.empresas; v_codigo text := replace(gen_random_uuid()::text, '-', '');
begin
  if not app_private.eh_admin() then raise exception 'Só o dono do sistema cria convites.' using errcode = '42501'; end if;
  select * into e from public.empresas where id = p_empresa for update;
  if e.id is null then raise exception 'Ótica não encontrada.'; end if;
  if e.principal then raise exception 'A sua própria ótica não precisa de convite.'; end if;
  -- o login antigo sai e a ótica volta a esperar autorização
  delete from auth.users u using public.equipe q where q.user_id = u.id and q.empresa_id = e.id;
  update public.empresas set ativa = false where id = e.id and ativa;
  update public.empresas set suspensa_em = null where id = e.id and suspensa_em is not null;
  insert into app_private.convites (empresa_id, codigo, vence_em)
  values (e.id, app_private.resumo_convite(v_codigo), now() + interval '7 days')
  on conflict (empresa_id) do update set codigo = excluded.codigo, vence_em = excluded.vence_em;
  return v_codigo;
end $$;
create or replace function public.criar_convite(p_empresa uuid) returns text
language sql security invoker set search_path = ''
as $$ select app_private.criar_convite(p_empresa) $$;

create or replace function app_private.cancelar_convite(p_empresa uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not app_private.eh_admin() then raise exception 'Só o dono do sistema cancela convites.' using errcode = '42501'; end if;
  delete from app_private.convites where empresa_id = p_empresa;
end $$;
create or replace function public.cancelar_convite(p_empresa uuid) returns void
language sql security invoker set search_path = ''
as $$ select app_private.cancelar_convite(p_empresa) $$;

-- ------------------------------------------------------------------ 2. quem pode criar conta
-- O código do convite diz de qual ótica é a conta; o e-mail fica gravado no cadastro dela.
create or replace function app_private.recusar_estranho() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_empresa uuid;
begin
  if not exists (select 1 from app_private.donos) then return new; end if; -- instalação nova
  if tg_op = 'UPDATE' then
    if lower(new.email) is distinct from lower(old.email) then raise exception 'O e-mail de entrada não muda por aqui.' using errcode = '42501'; end if;
    return new;
  end if;
  if exists (select 1 from app_private.donos where lower(email) = lower(new.email)) then return new; end if;
  delete from app_private.convites where vence_em > now() and codigo = app_private.resumo_convite(new.raw_user_meta_data ->> 'convite')
  returning empresa_id into v_empresa;
  if v_empresa is null then raise exception 'Este convite não vale mais. Peça outro ao dono do sistema.' using errcode = '42501'; end if;
  update public.empresas set email = new.email where id = v_empresa;
  new.raw_user_meta_data := new.raw_user_meta_data - 'convite';
  return new;
end $$;

-- ------------------------------------------------------------------ 3. painel e tela de espera
drop function if exists public.listar_empresas();
drop function if exists app_private.listar_empresas();
create function app_private.listar_empresas()
returns table (id uuid, nome text, responsavel text, telefone text, email text, ativa boolean, suspensa_em timestamptz,
               principal boolean, created_at timestamptz, tem_conta boolean, convite_vence_em timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app_private.eh_admin() then raise exception 'Só o dono do sistema abre este painel.' using errcode = '42501'; end if;
  return query select m.id, m.nome, m.responsavel, m.telefone, m.email, m.ativa, m.suspensa_em, m.principal, m.created_at,
    exists (select 1 from public.equipe e where e.empresa_id = m.id),
    (select c.vence_em from app_private.convites c where c.empresa_id = m.id and c.vence_em > now())
  from public.empresas m order by m.principal desc, lower(m.nome);
end $$;
create function public.listar_empresas()
returns table (id uuid, nome text, responsavel text, telefone text, email text, ativa boolean, suspensa_em timestamptz,
               principal boolean, created_at timestamptz, tem_conta boolean, convite_vence_em timestamptz)
language sql stable security invoker set search_path = ''
as $$ select * from app_private.listar_empresas() $$;

create or replace function public.meu_acesso() returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select to_jsonb(e) || jsonb_build_object('admin', app_private.eh_admin(), 'empresa_nome', m.nome, 'empresa_ativa', m.ativa,
    'aguardando', not m.ativa and m.suspensa_em is null,
    'whatsapp_liberado', m.whatsapp_liberado, 'contato_nome', p.contato_nome, 'contato_telefone', p.contato_telefone)
  from public.equipe e join public.empresas m on m.id = e.empresa_id cross join public.plataforma p
  where e.user_id = (select auth.uid())
$$;

-- ------------------------------------------------------------------ 4. permissões
revoke all on function app_private.resumo_convite(text), app_private.criar_convite(uuid), app_private.cancelar_convite(uuid), app_private.recusar_estranho(),
  app_private.conferir_empresa(), app_private.listar_empresas(), public.criar_convite(uuid), public.cancelar_convite(uuid), public.listar_empresas()
  from public, anon, authenticated;
grant execute on function app_private.criar_convite(uuid), app_private.cancelar_convite(uuid), app_private.listar_empresas(),
  public.criar_convite(uuid), public.cancelar_convite(uuid), public.listar_empresas() to authenticated;
