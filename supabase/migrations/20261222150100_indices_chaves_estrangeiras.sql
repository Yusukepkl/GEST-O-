-- Aviso de desempenho do Supabase (0001): chaves estrangeiras sem índice.
create index if not exists clientes_mesclado_em_idx on public.clientes (mesclado_em_id) where mesclado_em_id is not null;
create index if not exists receitas_os_idx on public.receitas_graus (os_id);
create index if not exists whatsapp_logs_cliente_idx on public.whatsapp_logs (cliente_id);
