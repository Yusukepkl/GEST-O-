"use client";
import { useEffect, useState } from "react";
import { linkDaOS, listarAvisos, obterConfig, registrarAviso, ultimoAviso } from "@/lib/dados";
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
  // so a confirmacao leva o link do acompanhamento; se ele falhar, a mensagem sai sem o link
  const andando = o.status !== "entregue" && o.status !== "cancelada";
  const [link, setLink] = useState<string | null>(null);
  useEffect(() => { if (andando) linkDaOS(o.id).then(setLink, () => setLink("")); }, [o.id, andando]);
  const falta = tipo === "confirmacao" && andando && link === null;
  const final = tipo === "confirmacao" && link ? `\n\nAcompanhe por aqui quando ficar pronto:\n${link}` : "";
  const texto = editado?.tipo === tipo ? editado.texto : cfg && !falta ? montarMensagem(cfg[`msg_${tipo}`], {
    nome: o.cliente_nome, loja: cfg.nome_loja, os: o.numero_os, servico: o.resumo, previsao: o.previsao_entrega, saldo: o.saldo_restante,
  }) + final : "";
  if (!o.telefone) return null;
  return <Janela titulo={`WhatsApp para ${o.cliente_nome}`} fechar={fechar}>
    <div className="grid gap-4">
      <label className="campo"><span>Mensagem</span>
        <select className="entrada" value={tipo} onChange={(e) => setTipo(e.target.value as Evento)}>
          {TIPOS.filter(([t]) => t !== "cobranca" || o.saldo_restante > 0).map(([t, r]) => <option key={t} value={t}>{r}</option>)}
        </select></label>
      {antes && <p className="rounded-xl bg-claro px-3.5 py-2.5 font-semibold text-marca">{antes.modo === "automatico" ? "Aviso automático" : "Conversa aberta com esta mensagem"} em {dataHora(antes.enviado_em)}.</p>}
      <textarea className="entrada min-h-56" aria-label="Texto da mensagem" value={texto} onChange={(e) => setEditado({ tipo, texto: e.target.value })} />
      <a className="botao botao-forte" target="_blank" rel="noopener noreferrer" href={linkWhatsApp(o.telefone, texto)}
        onClick={() => { registrarAviso(o, tipo).catch(() => {}); fechar(); }}>Abrir conversa com {telefone(o.telefone)}</a>
    </div>
  </Janela>;
}

/** O link que o cliente abre, sem login, para ver se o oculos esta pronto. */
export function JanelaLink({ o, fechar }: { o: Ordem; fechar: () => void }) {
  const [link, setLink] = useState("");
  const [erro, setErro] = useState("");
  useEffect(() => { linkDaOS(o.id).then(setLink, (e) => setErro(erroTexto(e))); }, [o.id]);
  const copiar = async () => { try { await navigator.clipboard.writeText(link); recado("Link copiado"); fechar(); } catch { recado("O navegador não deixou copiar."); } };
  const texto = `Acompanhe por aqui o andamento do seu óculos:\n${link}`;
  return <Janela titulo="Link para o cliente acompanhar" fechar={fechar}>
    <p>A página abre sem senha e mostra só <strong>Confeccionando</strong> ou <strong>Pronto para retirada</strong>. Muda sozinha quando você muda a etapa e se encerra na entrega.</p>
    {erro ? <p role="alert" className="mt-4 font-semibold text-alerta">{erro}</p> : <>
      <p className="mt-4 min-h-16 rounded-xl bg-claro px-3.5 py-2.5 text-[15px] [overflow-wrap:anywhere] text-marca">{link || "Gerando o link"}</p>
      {link && <div className="mt-4 grid grid-cols-2 gap-2">
        {o.telefone && <a className="botao botao-forte col-span-2" target="_blank" rel="noopener noreferrer" href={linkWhatsApp(o.telefone, texto)} onClick={fechar}>Mandar no WhatsApp</a>}
        <button className="botao" onClick={() => void copiar()}>Copiar link</button>
        <a className="botao" target="_blank" rel="noopener noreferrer" href={link}>Ver a página</a>
      </div>}</>}
  </Janela>;
}
