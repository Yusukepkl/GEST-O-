'use client';

import { useState } from 'react';
import { supabaseNavegador } from '@/lib/supabase/client';
import { linkWhats, type EventoWhats } from '@/lib/whatsapp';
import { telefone as fmtTel } from '@/lib/formato';
import { Aviso, Botao, Dialogo, inputCls } from './ui';

/** Nível 1: abre o WhatsApp com texto pronto e editável, e registra no log. */
export function WhatsDialogo({ aberto, onFechar, titulo, textoInicial, tel, osId, clienteId, evento }: {
  aberto: boolean; onFechar: () => void; titulo: string; textoInicial: string;
  tel: string | null; osId?: string; clienteId?: string; evento: EventoWhats;
}) {
  const [texto, setTexto] = useState(textoInicial);
  const [ultimo, setUltimo] = useState(textoInicial);
  if (textoInicial !== ultimo) { setUltimo(textoInicial); setTexto(textoInicial); }

  async function abrir() {
    window.open(linkWhats(tel, texto), '_blank');
    await supabaseNavegador().from('whatsapp_logs').insert({
      os_id: osId ?? null, cliente_id: clienteId ?? null, telefone: tel, evento, modo: 'manual', status_envio: 'aberto',
    });
    onFechar();
  }

  return (
    <Dialogo aberto={aberto} titulo={titulo} onFechar={onFechar}>
      <div className="space-y-3">
        {tel ? <p className="text-sm text-zinc-600">Para {fmtTel(tel)}</p> : <Aviso tipo="alerta">Cliente sem telefone: o WhatsApp vai abrir para você escolher o contato.</Aviso>}
        <textarea className={inputCls} rows={7} value={texto} onChange={(e) => setTexto(e.target.value)} />
        <Botao tipo="whats" className="w-full" onClick={abrir}>Abrir no WhatsApp</Botao>
      </div>
    </Dialogo>
  );
}
