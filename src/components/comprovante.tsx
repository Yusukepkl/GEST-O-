"use client";
import { useEffect, useState } from "react";
import { buscarLetras, montarComprovante } from "@/lib/comprovante";
import { obterMarca, type FichaOS } from "@/lib/dados";
import { dinheiro } from "@/lib/formato";
import type { Marca } from "@/lib/tipos";
import { Logo, useMarca } from "./marca";
import { Janela, erroTexto, recado } from "./ui";

type Pronto = { marca: Marca; arquivo: File; url: string };

/** O PDF fica pronto ao abrir a janela: o iPhone so deixa compartilhar logo depois do toque. */
export function JanelaComprovante({ ficha, fechar }: { ficha: FichaOS; fechar: () => void }) {
  const { ordem: o, itens, pagamentos } = ficha;
  const { marca: conhecida } = useMarca();
  const [p, setP] = useState<Pronto | null>(null);
  const [erro, setErro] = useState("");
  const [vez, setVez] = useState(0);
  useEffect(() => {
    let vale = true, url = "";
    (async () => {
      try {
        const [marca, letras] = await Promise.all([obterMarca(), buscarLetras()]);
        const arquivo = new File([await montarComprovante({ marca, ordem: o, itens, pagamentos }, new Date(), letras)], `Comprovante OS ${o.numero_os}.pdf`, { type: "application/pdf" });
        if (!vale) return;
        url = URL.createObjectURL(arquivo);
        setP({ marca, arquivo, url }); setErro("");
      } catch (e) { if (vale) setErro(erroTexto(e)); }
    })();
    return () => { vale = false; if (url) setTimeout(() => URL.revokeObjectURL(url), 60000); };
  }, [o, itens, pagamentos, vez]);

  // a folha abre ja no tamanho final; so os botoes esperam o PDF
  const marca = p?.marca ?? conhecida;
  const [celular] = useState(() => window.matchMedia("(pointer: coarse)").matches && !!navigator.canShare?.({ files: [new File([""], "a.pdf", { type: "application/pdf" })] }));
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

  return <Janela titulo="Comprovante da OS" fechar={fechar}><div className="grid gap-4">
    <div className="rounded-2xl border border-linha p-4">
      <div className="border-b border-linha pb-3">
        <div className="flex min-h-14 items-center gap-3">{marca?.logo && <Logo src={marca.logo} className="h-12 max-w-28" />}<strong className="min-w-0 text-[19px] leading-tight [overflow-wrap:anywhere]">{marca?.nome}</strong></div>
        {marca?.contato && <p className="mt-1.5 text-[15px] whitespace-pre-line text-tinta-2 [overflow-wrap:anywhere]">{marca.contato}</p>}</div>
      <p className="mt-3 flex justify-between gap-3"><span className="min-w-0 [overflow-wrap:anywhere]">{o.cliente_nome}</span><strong className="shrink-0">OS {o.numero_os}</strong></p>
      <dl className="mt-2 grid gap-1 tabular-nums">{o.valor_total > 0 && ([["Valor total", o.valor_total], ["Valor pago", o.total_pago]] as const).map(([r, v]) => <div key={r} className="flex justify-between gap-3"><dt className="text-tinta-2">{r}</dt><dd>{dinheiro(v)}</dd></div>)}
        <div className={`mt-1 flex flex-wrap items-baseline justify-between gap-x-3 font-bold ${o.saldo_restante > 0 ? "text-alerta" : o.valor_total > 0 ? "text-marca" : ""}`}><dt className="text-[20px]">{o.saldo_restante > 0 ? "Falta pagar" : o.valor_total > 0 ? "Tudo pago" : "Valor a combinar"}</dt>{o.saldo_restante > 0 && <dd className="text-[26px] leading-tight tracking-tight">{dinheiro(o.saldo_restante)}</dd>}</div></dl>
    </div>
    {erro ? <div role="alert" className="text-center"><p className="font-semibold text-alerta">Não deu para montar o PDF. {erro}</p><button className="botao mt-3" onClick={() => { setErro(""); setVez(vez + 1); }}>Tentar de novo</button></div> : <>
      <button className="botao botao-forte min-h-14 text-[19px]" disabled={!p} onClick={celular ? () => void mandar() : imprimir}>{celular ? "Mandar ou imprimir" : "Imprimir"}</button>
      {celular && <p className="text-center text-tinta-2 text-balance">Na lista que abrir, escolha WhatsApp ou Imprimir.</p>}
      <a className={`${celular ? "elo justify-self-center" : "botao"} ${p ? "" : "pointer-events-none opacity-45"}`} aria-disabled={!p} href={p?.url} download={p?.arquivo.name}>Baixar PDF</a>
      {!celular && o.telefone && <p className="text-center text-tinta-2 text-balance">Para mandar no WhatsApp, baixe o PDF e arraste para a conversa.</p>}</>}
  </div></Janela>;
}
