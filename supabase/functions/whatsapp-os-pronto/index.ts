// Fase 2 — aviso automático "óculos pronto" pela Evolution API.
// Chamado por um Database Webhook (Supabase > Database > Webhooks) em UPDATE de public.ordens_servico,
// com o cabeçalho x-webhook-secret igual ao segredo WEBHOOK_SECRET.
//
// Segredos (supabase secrets set ...):
//   WEBHOOK_SECRET, EVOLUTION_API_URL, EVOLUTION_API_KEY, EVOLUTION_INSTANCE, NOME_LOJA
//   AVISO_AUTOMATICO=ligado   (sem isso a função não envia nada)
//
// Nunca envia duas vezes o mesmo evento na mesma OS: o log é gravado ANTES do envio
// e o índice único whatsapp_auto_unico (os_id, evento) barra a repetição.

import { createClient } from 'npm:@supabase/supabase-js@2';

type Linha = { id: string; status: string };

Deno.serve(async (req) => {
  if (req.headers.get('x-webhook-secret') !== Deno.env.get('WEBHOOK_SECRET')) {
    return new Response('não autorizado', { status: 401 });
  }
  if (Deno.env.get('AVISO_AUTOMATICO') !== 'ligado') return Response.json({ ignorado: 'aviso automático desligado' });

  const corpo = await req.json() as { type: string; table: string; record: Linha; old_record: Linha | null };
  if (corpo.table !== 'ordens_servico' || corpo.type !== 'UPDATE') return Response.json({ ignorado: 'evento' });
  if (corpo.record.status !== 'pronto' || corpo.old_record?.status === 'pronto') return Response.json({ ignorado: 'não virou pronto' });

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  const { data: os, error: e1 } = await sb.from('os_resumo').select('id, numero_os, cliente_id, cliente_nome, cliente_telefone, saldo_restante').eq('id', corpo.record.id).single();
  if (e1 || !os) return Response.json({ erro: 'OS não encontrada' }, { status: 404 });

  // Reserva o envio. Se já existe, outro disparo já cuidou dele.
  const { data: log, error: e2 } = await sb.from('whatsapp_logs')
    .insert({ os_id: os.id, cliente_id: os.cliente_id, telefone: os.cliente_telefone, evento: 'oculos_pronto', modo: 'automatico', status_envio: 'pendente' })
    .select('id').single();
  if (e2) return Response.json({ ignorado: 'já enviado antes' });

  if (!os.cliente_telefone) {
    await sb.from('whatsapp_logs').update({ status_envio: 'erro', detalhe: 'cliente sem telefone' }).eq('id', log.id);
    return Response.json({ erro: 'sem telefone' });
  }

  const nome = String(os.cliente_nome ?? '').split(' ')[0];
  const loja = Deno.env.get('NOME_LOJA') ?? 'Oficina dos Óculos';
  const saldo = Number(os.saldo_restante);
  const texto = [
    `Olá${nome && nome !== 'Sem' ? `, ${nome}` : ''}! Seus óculos da OS ${os.numero_os} estão prontos para retirada na ${loja}.`,
    saldo > 0 ? `Fica um saldo de ${saldo.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} para acertar na retirada.` : '',
    'Esperamos você!',
  ].filter(Boolean).join('\n');

  const base = Deno.env.get('EVOLUTION_API_URL')!.replace(/\/$/, '');
  const r = await fetch(`${base}/message/sendText/${Deno.env.get('EVOLUTION_INSTANCE')}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: Deno.env.get('EVOLUTION_API_KEY')! },
    body: JSON.stringify({ number: `55${os.cliente_telefone}`, text: texto }),
  });
  const detalhe = (await r.text()).slice(0, 500);
  await sb.from('whatsapp_logs').update({ status_envio: r.ok ? 'enviado' : 'erro', detalhe, enviado_em: new Date().toISOString() }).eq('id', log.id);
  return Response.json({ enviado: r.ok });
});
