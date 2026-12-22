"use client";
import { useEffect, useState } from "react";
import { montarComprovante } from "@/lib/comprovante";
import { obterMarca, type FichaOS } from "@/lib/dados";
import { dinheiro } from "@/lib/formato";
import type { Marca } from "@/lib/tipos";
import { Logo } from "./marca";
import { Espera, Janela, erroTexto, recado } from "./ui";

type Pronto = { marca: Marca; arquivo: File; url: string };

/** O PDF fica pronto ao abrir a janela: o iPhone so deixa compartilhar logo depois do toque. */
export function JanelaComprovante({ ficha, fechar }: { ficha: FichaOS; fechar: () => void }) {
  const { ordem: o, itens, pagamentos } = ficha;
  const [p, setP] = useState<Pronto | null>(null);
  const [erro, setErro] = useState("");
  const [vez, setVez] = useState(0);
  useEffect(() => {
    let vale = true, url = "";
    (async () => {
      try {
        const marca = await obterMarca();
        const arquivo = new File([await montarComprovante({ marca, ordem: o, itens, pagamentos })], `Comprovante OS ${o.numero_os}.pdf`, { type: "application/pdf" });
        if (!vale) return;
        url = URL.createObjectURL(arquivo);
        setP({ marca, arquivo, url }); setErro("");
      } catch (e) { if (vale) setErro(erroTexto(e)); }
    })();
    return () => { vale = false; if (url) setTimeout(() => URL.revokeObjectURL(url), 60000); };
  }, [o, itens, pagamentos, vez]);

  const celular = p !== null && window.matchMedia("(pointer: coarse)").matches && !!navigator.canShare?.({ files: [p.arquivo] });
  const mandar = async () => {
    try { await navigator.share({ files: [p!.arquivo] }); }
    catch (e) { if ((e as Error).name !== "AbortError") recado("Não consegui abrir o compartilhamento. Use Baixar PDF."); }
  };
  const imprimir = () => {
    const f = document.createElement("iframe");
    f.style.cssText = "position:fixed;width:0;height:0;border:0";
    f.onload = () => { try { f.contentWindow!.focus(); f.contentWindow!.print(); } catch { window.open(p!.url, "_blank"); } };
    f.src = p!.url;
    document.body.append(f);
    setTimeout(() => f.remove(), 10 * 60000);
  };

  return <Janela titulo="Comprovante da OS" fechar={fechar}>{!p ? <Espera erro={erro} tentar={() => setVez(vez + 1)} /> : <div className="grid gap-4">
    <div className="entra rounded-2xl border border-linha p-4">
      <div className="flex items-center gap-3 border-b border-linha pb-3">{p.marca.logo && <Logo src={p.marca.logo} className="h-12 max-w-28" />}
        <span className="min-w-0"><strong className="block leading-tight [overflow-wrap:anywhere]">{p.marca.nome}</strong><span className="line-clamp-2 text-[15px] text-tinta-2">{p.marca.contato}</span></span></div>
      <p className="mt-3 flex justify-between gap-3"><span className="min-w-0 truncate">{o.cliente_nome}</span><strong className="shrink-0">OS {o.numero_os}</strong></p>
      <dl className="mt-2 grid gap-1 tabular-nums">{([["Valor total", o.valor_total], ["Valor pago", o.total_pago]] as const).map(([r, v]) => <div key={r} className="flex justify-between"><dt className="text-tinta-2">{r}</dt><dd>{dinheiro(v)}</dd></div>)}
        <div className={`flex justify-between text-[20px] font-bold ${o.saldo_restante > 0 ? "text-alerta" : "text-marca"}`}><dt>{o.saldo_restante > 0 ? "Falta pagar" : o.valor_total > 0 ? "Tudo pago" : "Valor a combinar"}</dt>{o.saldo_restante > 0 && <dd>{dinheiro(o.saldo_restante)}</dd>}</div></dl>
    </div>
    {celular ? <>
      <button className="botao botao-forte min-h-14 text-[19px]" onClick={() => void mandar()}>Mandar ou imprimir</button>
      <p className="text-center text-tinta-2">Na lista que abrir, escolha WhatsApp ou Imprimir.</p>
    </> : <button className="botao botao-forte min-h-14 text-[19px]" onClick={imprimir}>Imprimir</button>}
    <a className={celular ? "elo justify-self-center" : "botao"} href={p.url} download={p.arquivo.name}>Baixar PDF</a>
    {!celular && o.telefone && <p className="text-center text-tinta-2">Para mandar no WhatsApp, baixe e arraste o PDF para a conversa.</p>}
  </div>}</Janela>;
}
