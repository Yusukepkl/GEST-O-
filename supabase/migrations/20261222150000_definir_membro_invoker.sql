-- Aviso do Supabase (0029): função SECURITY DEFINER exposta na API.
-- A lógica vai para app_private (fora da API) e a função pública passa a ser SECURITY INVOKER.
create or replace function app_private.definir_membro(p_user_id uuid, p_papel public.papel_equipe, p_ativo boolean)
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

revoke all on function app_private.definir_membro(uuid, public.papel_equipe, boolean) from public, anon;
grant execute on function app_private.definir_membro(uuid, public.papel_equipe, boolean) to authenticated;

create or replace function public.definir_membro(p_user_id uuid, p_papel public.papel_equipe, p_ativo boolean)
returns public.equipe
language sql
security invoker
set search_path = ''
as $$
  select app_private.definir_membro(p_user_id, p_papel, p_ativo);
$$;

revoke execute on function public.definir_membro(uuid, public.papel_equipe, boolean) from public, anon;
grant execute on function public.definir_membro(uuid, public.papel_equipe, boolean) to authenticated;
