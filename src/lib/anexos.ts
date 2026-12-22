'use client';

import { supabaseNavegador } from './supabase/client';
import type { Anexo } from './tipos';

/** Reduz a foto no próprio celular antes de enviar (fica rápida de abrir depois). */
async function reduzir(arquivo: File, lado = 1800, qualidade = 0.82): Promise<Blob> {
  if (!arquivo.type.startsWith('image/') || arquivo.type === 'image/heic') return arquivo;
  try {
    const bmp = await createImageBitmap(arquivo);
    const escala = Math.min(1, lado / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * escala);
    canvas.height = Math.round(bmp.height * escala);
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return await new Promise((ok) => canvas.toBlob((b) => ok(b ?? arquivo), 'image/jpeg', qualidade));
  } catch {
    return arquivo;
  }
}

/** Envia para o bucket privado "anexos" e grava só o caminho na tabela os_anexos. */
export async function enviarAnexo(osId: string, arquivo: File, tipo: Anexo['tipo_anexo'] = 'pedido') {
  const sb = supabaseNavegador();
  const blob = await reduzir(arquivo);
  const ext = blob.type === 'application/pdf' ? 'pdf' : 'jpg';
  const caminho = `os/${osId}/${crypto.randomUUID()}.${ext}`;
  const up = await sb.storage.from('anexos').upload(caminho, blob, { contentType: blob.type || 'image/jpeg', upsert: false });
  if (up.error) throw up.error;
  const ins = await sb.from('os_anexos').insert({ os_id: osId, storage_path: caminho, tipo_anexo: tipo });
  if (ins.error) throw ins.error;
}

export async function urlsAssinadas(caminhos: string[]) {
  if (!caminhos.length) return {} as Record<string, string>;
  const { data } = await supabaseNavegador().storage.from('anexos').createSignedUrls(caminhos, 60 * 60);
  return Object.fromEntries((data ?? []).filter((d) => d.signedUrl && d.path).map((d) => [d.path as string, d.signedUrl as string])) as Record<string, string>;
}
