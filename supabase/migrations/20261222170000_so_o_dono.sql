-- Só o dono usa o sistema: enquanto houver e-mail reservado em app_private.donos,
-- o cadastro de qualquer outro e-mail é recusado. Para liberar alguém no futuro, uma nova migração.
create function app_private.recusar_estranho() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from app_private.donos)
    and not exists (select 1 from app_private.donos where lower(email) = lower(new.email)) then
    raise exception 'Este sistema é só do dono da ótica.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function app_private.recusar_estranho() from public, anon, authenticated;

-- "of email" cobre também a troca de e-mail de uma conta que já existe.
create trigger so_o_dono before insert or update of email on auth.users
  for each row execute function app_private.recusar_estranho();

-- Ninguém tem permissão nesta tabela; o RLS sem regra é a segunda tranca.
alter table app_private.donos enable row level security;
