-- Bucket privado para fotos de pedidos, receitas e comprovantes.
-- Caminho dos arquivos: os/{os_id}/{arquivo}.jpg
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('anexos', 'anexos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'])
on conflict (id) do nothing;

create policy anexos_ver on storage.objects for select to authenticated
  using (bucket_id = 'anexos' and (select app_private.eh_equipe()));

create policy anexos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'anexos' and (select app_private.eh_equipe()));

create policy anexos_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'anexos' and (select app_private.eh_dono()));
