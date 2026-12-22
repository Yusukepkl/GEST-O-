-- Marca de cada ótica: o logo, o endereço e o telefone que saem no comprovante da OS.
-- Só acrescenta: nenhuma OS, cliente, pagamento ou ajuste existente muda. Pode rodar mais de uma vez sem problema.

alter table public.configuracoes
  add column if not exists logo_path text,
  add column if not exists contato_loja text not null default '';
alter table public.configuracoes drop constraint if exists configuracoes_logo_da_otica,
  add constraint configuracoes_logo_da_otica check (logo_path ~ ('^' || empresa_id::text || '/[0-9a-f-]{36}\.png$'));
alter table public.configuracoes drop constraint if exists configuracoes_contato_curto,
  add constraint configuracoes_contato_curto check (char_length(contato_loja) <= 200);
comment on column public.configuracoes.logo_path is 'Arquivo no bucket marcas: {empresa_id}/{arquivo}.png. A regra impede apontar para a pasta de outra ótica.';
comment on column public.configuracoes.contato_loja is 'Endereço e telefone da loja, como saem no comprovante. Opcional.';

-- bucket privado: cada ótica só enxerga a própria pasta, e só o dono dela troca o logo
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('marcas', 'marcas', false, 1048576, array['image/png'])
on conflict (id) do nothing;

drop policy if exists marcas_ver on storage.objects;
create policy marcas_ver on storage.objects for select to authenticated
  using (bucket_id = 'marcas' and split_part(name, '/', 1) = (select app_private.minha_empresa())::text);
drop policy if exists marcas_enviar on storage.objects;
create policy marcas_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'marcas' and split_part(name, '/', 1) = (select app_private.minha_empresa())::text and (select app_private.eh_dono()));
drop policy if exists marcas_apagar on storage.objects;
create policy marcas_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'marcas' and split_part(name, '/', 1) = (select app_private.minha_empresa())::text and (select app_private.eh_dono()));
