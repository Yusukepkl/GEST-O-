"use client";
import { useEffect, useState } from "react";
import { listarAvisos, obterConfig, registrarAviso, ultimoAviso } from "@/lib/dados";
import { linkWhatsApp, montarMensagem } from "@/lib/whatsapp";
import { dataHora, telefone } from "@/lib/formato";
import type { Aviso, Config, Evento, Ordem } from "@/lib/tipos";
import { Janela, erroTexto, recado } from "./ui";

const TIPOS: [Evento, string][] = [["confirmacao", "Confirmação da OS"], ["pronto", "Óculos prontos"], ["cobranca", "Lembrete de saldo"]];

/** Mensagem pronta e editavel; quem envia e a pessoa, no WhatsApp dela. */
export function JanelaZap({ o, inicial, fechar }: { o: Ordem; inicial?: Evento; fechar: () => void }) {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [tipo, setTipo] = useState<Evento>(inicial ?? (o.status === "pronto" ? "pronto" : o.status === "entregue" && o.saldo_restante > 0 ? "cobranca" : "confirmacao"));
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const antes = ultimoAviso(avisos, tipo);
  const [editado, setEditado] = useState<{ tipo: Evento; texto: string } | null>(null);
  useEffect(() => { obterConfig().then(setCfg, (e) => recado(erroTexto(e))); }, []);
  useEffect(() => { listarAvisos(o.id).then(setAvisos, () => {}); }, [o.id]);
  const texto = editado?.tipo === tipo ? editado.texto : cfg ? montarMensagem(cfg[`msg_${tipo}`], {
    nome: o.cliente_nome, loja: cfg.nome_loja, os: o.numero_os, servico: o.resumo, previsao: o.previsao_entrega, saldo: o.saldo_restante,
  }) : "";
  if (!o.telefone) return null;
  return <Janela titulo={`WhatsApp para ${o.cliente_nome}`} fechar={fechar}>
    <div className="grid gap-4">
      <label className="campo"><span>Mensagem</span>
        <select className="entrada" value={tipo} onChange={(e) => setTipo(e.target.value as Evento)}>
          {TIPOS.filter(([t]) => t !== "cobranca" || o.saldo_restante > 0).map(([t, r]) => <option key={t} value={t}>{r}</option>)}
        </select></label>
      {antes && <p className="rounded-xl bg-claro px-3.5 py-2.5 font-semibold text-marca">{antes.modo === "automatico" ? "Aviso automático" : "Conversa aberta com esta mensagem"} em {dataHora(antes.enviado_em)}.</p>}
      <textarea className="entrada min-h-40" aria-label="Texto da mensagem" value={texto} onChange={(e) => setEditado({ tipo, texto: e.target.value })} />
      <a className="botao botao-forte" target="_blank" rel="noopener noreferrer" href={linkWhatsApp(o.telefone, texto)}
        onClick={() => { registrarAviso(o, tipo).catch(() => {}); fechar(); }}>Abrir conversa com {telefone(o.telefone)}</a>
    </div>
  </Janela>;
}
