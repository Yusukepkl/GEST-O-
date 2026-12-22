-- Operações sem duplicar e painel ao vivo.
-- Só acrescenta. Não apaga nem altera nenhum dado de cliente, OS, receita ou pagamento.
-- Pode rodar mais de uma vez sem problema.

-- ------------------------------------------------------------------ 1. limpeza de segurança
-- Permissão temporária que ficou da importação das fotos antigas: deixava alguém sem login
-- enviar arquivo para seis caminhos fixos. As seis fotos já estão no lugar.
drop policy if exists temp_import_legado on storage.objects;

-- A lista de donos já não tem permissão para ninguém. O RLS é uma segunda tranca.
alter table app_private.donos enable row level security;

-- ------------------------------------------------------------------ 2. nada em dobro
-- Se a internet do celular cair no meio, a tela repete o pedido com a mesma chave
-- e o banco devolve o resultado da primeira vez, em vez de criar outra OS ou outro pagamento.
create table if not exists app_private.operacoes (
  chave uuid primary key,
  tipo text not null check (tipo in ('abrir_os', 'registrar_pagamento')),
  resultado uuid not null,
  usuario_id uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);

alter table app_private.operacoes enable row level security;
revoke all on app_private.operacoes from public, anon, authenticated;
grant select, insert on app_private.operacoes to authenticated;

drop policy if exists operacoes_ver on app_private.operacoes;
create policy operacoes_ver on app_private.operacoes for select to authenticated
  using (usuario_id = (select auth.uid()) and (select app_private.eh_equipe()));

drop policy if exists operacoes_criar on app_private.operacoes;
create policy operacoes_criar on app_private.operacoes for insert to authenticated
  with check (usuario_id = (select auth.uid()) and (select app_private.eh_equipe()));

create or replace function public.abrir_os_unica(p_chave uuid, p jsonb) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare v_resultado uuid;
begin
  perform app_private.exigir_equipe();
  if p_chave is null then raise exception 'Falta a chave da operação.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_chave::text, 0));
  select resultado into v_resultado from app_private.operacoes where chave = p_chave and tipo = 'abrir_os';
  if found then return v_resultado; end if;
  v_resultado := public.abrir_os(p);
  insert into app_private.operacoes (chave, tipo, resultado) values (p_chave, 'abrir_os', v_resultado);
  return v_resultado;
end $$;

create or replace function public.registrar_pagamento_unico(
  p_chave uuid, p_os uuid, p_valor numeric, p_forma public.forma_pagamento,
  p_parcelas integer default null, p_detalhe text default null, p_data date default null) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare v_resultado uuid;
begin
  perform app_private.exigir_equipe();
  if p_chave is null then raise exception 'Falta a chave da operação.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_chave::text, 0));
  select resultado into v_resultado from app_private.operacoes where chave = p_chave and tipo = 'registrar_pagamento';
  if found then return v_resultado; end if;
  v_resultado := public.registrar_pagamento(p_os, p_valor, p_forma, p_parcelas, p_detalhe, p_data);
  insert into app_private.operacoes (chave, tipo, resultado) values (p_chave, 'registrar_pagamento', v_resultado);
  return v_resultado;
end $$;

revoke execute on function
  public.abrir_os_unica(uuid, jsonb),
  public.registrar_pagamento_unico(uuid, uuid, numeric, public.forma_pagamento, integer, text, date)
  from public, anon;
grant execute on function
  public.abrir_os_unica(uuid, jsonb),
  public.registrar_pagamento_unico(uuid, uuid, numeric, public.forma_pagamento, integer, text, date)
  to authenticated;

-- ------------------------------------------------------------------ 3. painel ao vivo
-- Mudou a etapa ou entrou um pagamento no computador, o iPhone atualiza sozinho (e o contrário).
-- O Realtime respeita o RLS: só recebe quem está liberado na equipe.
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array array['ordens_servico', 'pagamentos'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

