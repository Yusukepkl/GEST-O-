-- Página pública de acompanhamento: um código por OS, no link que a ótica manda pelo WhatsApp.
-- Só acrescenta: nenhuma tabela, OS ou cliente é alterado. Pode rodar mais de uma vez sem problema.

-- ------------------------------------------------------------------ 1. o código de cada OS
create table if not exists public.os_acompanhamentos (
  os_id uuid primary key,
  empresa_id uuid not null default app_private.minha_empresa() references public.empresas (id),
  -- 122 bits de sorteio em 22 letras e números: não dá para adivinhar nem para chegar na OS vizinha
  codigo text not null unique default translate(encode(uuid_send(gen_random_uuid()), 'base64'), '+/=', 'xy'),
  created_at timestamptz not null default now(),
  constraint os_acompanhamentos_os_id_fkey foreign key (os_id, empresa_id) references public.ordens_servico (id, empresa_id) on delete cascade
);
create index if not exists os_acompanhamentos_empresa_idx on public.os_acompanhamentos (empresa_id);
comment on table public.os_acompanhamentos is 'Código do link que o cliente abre para ver se o óculos está pronto. Nasce quando a ótica pede o link.';

alter table public.os_acompanhamentos enable row level security;
revoke all on public.os_acompanhamentos from anon, authenticated;
-- sem permissão de escrever o código: ele é sempre o sorteado pelo banco
grant select, insert (os_id) on public.os_acompanhamentos to authenticated;
drop policy if exists os_acompanhamentos_ver on public.os_acompanhamentos;
drop policy if exists os_acompanhamentos_criar on public.os_acompanhamentos;
create policy os_acompanhamentos_ver on public.os_acompanhamentos for select to authenticated
  using (empresa_id = (select app_private.minha_empresa()));
create policy os_acompanhamentos_criar on public.os_acompanhamentos for insert to authenticated
  with check (empresa_id = (select app_private.minha_empresa()));

-- ------------------------------------------------------------------ 2. a ótica pede o código (sempre o mesmo para a mesma OS)
create or replace function public.codigo_da_os(p_os uuid) returns text
language plpgsql set search_path = ''
as $$
declare v text;
begin
  perform app_private.exigir_equipe();
  if not exists (select 1 from public.ordens_servico where id = p_os and deleted_at is null) then raise exception 'OS não encontrada.'; end if;
  insert into public.os_acompanhamentos (os_id) values (p_os) on conflict do nothing;
  select codigo into v from public.os_acompanhamentos where os_id = p_os;
  return v;
end $$;

-- ------------------------------------------------------------------ 3. o cliente consulta, sem login
-- É a única função aberta a visitantes. Por isso devolve uma palavra só: nada de nome, número, grau, valor ou ótica.
-- Código errado, OS entregue, cancelada ou excluída respondem igual: vazio.
create or replace function public.acompanhar_oculos(p_codigo text) returns text
language sql stable security definer set search_path = ''
as $$
  select case when o.status = 'pronto' then 'pronto' else 'confeccionando' end
  from public.os_acompanhamentos a join public.ordens_servico o on o.id = a.os_id
  where a.codigo = p_codigo and o.deleted_at is null and o.status not in ('entregue', 'cancelada')
$$;

revoke all on function public.codigo_da_os(uuid), public.acompanhar_oculos(text) from public, anon, authenticated;
grant execute on function public.codigo_da_os(uuid) to authenticated;
grant execute on function public.acompanhar_oculos(text) to anon, authenticated;
