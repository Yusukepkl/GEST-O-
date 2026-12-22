"use client";
import { useEffect, useState } from "react";
import { obterConfig, registrarAviso } from "@/lib/dados";
import { linkWhatsApp, montarMensagem } from "@/lib/whatsapp";
import { telefone } from "@/lib/formato";
import type { Config, Evento, Ordem } from "@/lib/tipos";
import { Janela, erroTexto, recado } from "./ui";

const TIPOS: [Evento, string][] = [["confirmacao", "Confirmação da OS"], ["pronto", "Óculos prontos"], ["cobranca", "Lembrete de saldo"]];

/** Mensagem pronta e editavel; quem envia e a pessoa, no WhatsApp dela. */
export function JanelaZap({ o, fechar }: { o: Ordem; fechar: () => void }) {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [tipo, setTipo] = useState<Evento>(o.status === "pronto" ? "pronto" : o.status === "entregue" && o.saldo_restante > 0 ? "cobranca" : "confirmacao");
  const [editado, setEditado] = useState<{ tipo: Evento; texto: string } | null>(null);
  useEffect(() => { obterConfig().then(setCfg, (e) => recado(erroTexto(e))); }, []);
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
      <textarea className="entrada min-h-40" aria-label="Texto da mensagem" value={texto} onChange={(e) => setEditado({ tipo, texto: e.target.value })} />
      <a className="botao botao-forte" target="_blank" rel="noopener noreferrer" href={linkWhatsApp(o.telefone, texto)}
        onClick={() => { registrarAviso(o, tipo).catch(() => {}); fechar(); }}>Abrir conversa com {telefone(o.telefone)}</a>
    </div>
  </Janela>;
}
