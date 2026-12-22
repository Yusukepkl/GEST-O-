import type { jsPDF } from "jspdf";
import { data, dataHora, dinheiro, telefone } from "./formato";
import { FORMA, type Item, type Marca, type Ordem, type Pagamento } from "./tipos";

export interface DadosComprovante { marca: Marca; ordem: Ordem; itens: Item[]; pagamentos: Pagamento[] }

const TINTA = "#10231e", CINZA = "#52655f", LINHA = "#d5dfdb", VERDE = "#0b5f4d", CLARO = "#f1f4f3", ALERTA = "#b3124f";
const L = 148, A = 210, M = 12, FIM = A - 20; // folha A5, em milimetros

/** A fonte padrao do PDF nao tem emoji nem simbolos raros: eles saem do texto em vez de virar rabisco. */
const limpo = (t: string) => t.normalize("NFC").replace(/[\u00a0\u202f\t]/g, " ").replace(/\u2212/g, "-").replace(/[^\n\x20-\x7e\u00a1-\u00ff–—‘’“”•…€]/g, "").trim();
const reais = (n: number) => limpo(dinheiro(n));

/** As letras do site, em arquivos pequenos. Sem elas (rede ruim), sai na fonte padrao do PDF. */
export interface Letras { normal: string; bold: string }
let letras: Promise<Letras | null> | null = null;
export const buscarLetras = () => (letras ??= Promise.all(["texto", "forte"].map(async (n) => {
  const r = await fetch(`/fontes/hanken-${n}.ttf`);
  if (!r.ok) throw new Error(String(r.status));
  let s = "";
  for (const b of new Uint8Array(await r.arrayBuffer())) s += String.fromCharCode(b);
  return btoa(s);
})).then(([normal, bold]) => ({ normal, bold }), () => { letras = null; return null; }));

/** A cor da folha e a do logo de cada otica: o resto fica neutro.
 * Comprovante da OS. Montado no proprio aparelho: o arquivo nunca vai para um endereco na internet. */
export async function montarComprovante(d: DadosComprovante, agora = new Date(), l: Letras | null = null): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "mm", format: "a5" });
  if (l) for (const peso of ["normal", "bold"] as const) { pdf.addFileToVFS(`${peso}.ttf`, l[peso]); pdf.addFont(`${peso}.ttf`, "Hanken", peso); }
  desenhar(pdf, d, agora, l ? "Hanken" : "helvetica");
  return pdf.output("blob");
}

function desenhar(pdf: jsPDF, { marca, ordem: o, itens, pagamentos }: DadosComprovante, agora: Date, familia: string) {
  const dir = L - M, larg = L - 2 * M, titulo = `${o.tipo === "conserto" ? "Conserto, OS" : "OS"} ${o.numero_os}`;
  let y = M;
  const fonte = (tam: number, forte = false, cor = TINTA) => { pdf.setFont(familia, forte ? "bold" : "normal"); pdf.setFontSize(tam); pdf.setTextColor(cor); };
  const quebrar = (t: string, l: number) => pdf.splitTextToSize(limpo(t), l) as string[];
  const cabe = (alt: number) => { if (y + alt > FIM) { pdf.addPage(); y = M + 4; } };
  const risco = () => { pdf.setDrawColor(LINHA); pdf.setLineWidth(0.25); pdf.line(M, y, dir, y); };
  /** Texto a esquerda, valor a direita, com quebra de linha e de folha. */
  const par = (esq: string, val: string, tam = 10.5, forte = false) => {
    fonte(tam, forte);
    const linhas = quebrar(esq, larg - (val ? pdf.getTextWidth(val) + 6 : 0)), passo = tam * 0.46;
    linhas.forEach((t, i) => { cabe(passo); fonte(tam, forte); pdf.text(t, M, y + passo * 0.75); if (!i && val) pdf.text(val, dir, y + passo * 0.75, { align: "right" }); y += passo; });
  };

  pdf.setProperties({ title: `Comprovante ${titulo}` });

  // marca da otica
  const topo = y;
  let x = M, altLogo = 0;
  if (marca.logo) {
    const p = pdf.getImageProperties(marca.logo), k = Math.min(42 / p.width, 20 / p.height);
    altLogo = p.height * k;
    pdf.addImage(marca.logo, "PNG", M, y, p.width * k, altLogo, undefined, "FAST");
    x += p.width * k + 5;
  }
  fonte(15, true);
  const nome = quebrar(marca.nome, dir - x);
  fonte(9);
  const contato = marca.contato.trim() ? quebrar(marca.contato, dir - x) : [];
  const altTexto = nome.length * 6.2 + contato.length * 4.2;
  y += Math.max(0, (altLogo - altTexto) / 2);
  fonte(15, true); nome.forEach((t) => { pdf.text(t, x, y + 4.8); y += 6.2; });
  fonte(9, false, CINZA); contato.forEach((t) => { pdf.text(t, x, y + 3.2); y += 4.2; });
  y = Math.max(y, topo + altLogo) + 6;
  risco(); y += 9;

  // a OS e o cliente
  fonte(20, true); pdf.text(titulo, M, y);
  fonte(9, false, CINZA); pdf.text("Comprovante", dir, y, { align: "right" });
  y += 5;
  par(o.cliente_nome, "", 12, true);
  if (o.telefone) { fonte(10, false, CINZA); pdf.text(telefone(o.telefone), M, y + 3.6); y += 5; }
  y += 8;
  const datas: [string, string][] = [["Aberta em", data(o.aberta_em)]];
  if (o.status === "entregue" && o.entregue_em) datas.push(["Entregue em", dataHora(o.entregue_em).slice(0, 10)]);
  else if (o.previsao_entrega) datas.push(["Previsão de entrega", data(o.previsao_entrega)]);
  datas.forEach(([r, v], i) => { fonte(9, false, CINZA); pdf.text(r, M + i * 45, y); fonte(11, true); pdf.text(v, M + i * 45, y + 5); });
  y += 13;

  const secao = (t: string) => { cabe(16); fonte(9, true, CINZA); pdf.text(t, M, y); y += 2.5; risco(); y += 3; };
  if (itens.length) {
    secao("Serviços");
    itens.forEach((i) => { cabe(7); par(i.descricao, i.valor > 0 ? reais(i.valor) : ""); y += 1.8; });
    y += 7;
  }
  if (pagamentos.length) {
    secao("Pagamentos recebidos");
    pagamentos.forEach((p) => { cabe(7); par(`${data(p.pago_em)}, ${FORMA[p.forma_pagamento].toLowerCase()}${(p.parcelas ?? 0) > 1 ? ` em ${p.parcelas}x` : ""}`, reais(p.valor)); y += 1.8; });
    y += 7;
  }

  // valores, sempre juntos na mesma folha
  if (o.valor_total > 0 || o.total_pago > 0) {
    cabe(34);
    pdf.setFillColor(CLARO); pdf.roundedRect(M, y, larg, 32, 3, 3, "F");
    const linha = (r: string, v: string, yy: number, tam: number, forte: boolean, cor = TINTA) => { fonte(tam, forte, cor); pdf.text(r, M + 5, yy); pdf.text(v, dir - 5, yy, { align: "right" }); };
    linha("Valor total", reais(o.valor_total), y + 8, 10.5, false);
    linha("Valor pago", reais(o.total_pago), y + 15, 10.5, false);
    if (o.saldo_restante > 0) linha("Falta pagar", reais(o.saldo_restante), y + 25.5, 15, true, ALERTA);
    else linha("Tudo pago", reais(0), y + 25.5, 15, true, VERDE);
    y += 34;
  } else par("Valor a combinar.", "", 11, true);

  const folhas = pdf.getNumberOfPages();
  for (let n = 1; n <= folhas; n++) {
    pdf.setPage(n); fonte(8, false, CINZA);
    pdf.text(`Emitido em ${dataHora(agora.toISOString()).replace(", ", " às ")}. Não é documento fiscal.`, M, A - 10);
    if (folhas > 1) pdf.text(`${titulo}, folha ${n} de ${folhas}`, dir, A - 10, { align: "right" });
  }
}
