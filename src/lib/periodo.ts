import { dataCurta, hoje, somarDias } from "./formato";
import type { Forma, Ordem } from "./tipos";

export type Modo = "dia" | "semana" | "mes" | "ano";
export const MODOS: [Modo, string][] = [["dia", "Dia"], ["semana", "Semana"], ["mes", "Mês"], ["ano", "Ano"]];
export const ANTERIOR: Record<Modo, string> = { dia: "Dia anterior", semana: "Semana anterior", mes: "Mês anterior", ano: "Ano anterior" };
/** Dias em AAAA-MM-DD; "ate" fica de fora. */
export interface Faixa { de: string; ate: string; nome: string }

const DIA = 864e5;
const tempo = (ymd: string) => Date.parse(`${ymd}T12:00:00Z`);
const escrever = (ymd: string, o: Intl.DateTimeFormatOptions) =>
  new Date(tempo(ymd)).toLocaleDateString("pt-BR", { ...o, timeZone: "UTC" }).replace(/\./g, "");
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const inicioDoMes = (ymd: string, n: number) => {
  const [a, m] = ymd.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 + n, 1, 12)).toISOString().slice(0, 10);
};
export const diasEntre = (de: string, ate: string) => Math.round((tempo(ate) - tempo(de)) / DIA);

/** Periodo n passos distante do atual: 0 e o de hoje, -1 o anterior. A semana comeca na segunda. */
export function faixa(modo: Modo, n: number, base = hoje()): Faixa {
  if (modo === "dia") {
    const de = somarDias(base, n);
    const nome = n === 0 ? "Hoje" : n === -1 ? "Ontem" : maiuscula(escrever(de, { weekday: "short", day: "numeric", month: "short", ...(de.slice(0, 4) !== base.slice(0, 4) && { year: "numeric" }) }));
    return { de, ate: somarDias(de, 1), nome };
  }
  if (modo === "semana") {
    const segunda = (new Date(tempo(base)).getUTCDay() + 6) % 7;
    const de = somarDias(base, n * 7 - segunda), fim = somarDias(de, 6);
    return { de, ate: somarDias(de, 7), nome: n === 0 ? "Esta semana" : `${dataCurta(de)} a ${dataCurta(fim)}` };
  }
  if (modo === "mes") {
    const de = inicioDoMes(base, n);
    return { de, ate: inicioDoMes(base, n + 1), nome: maiuscula(escrever(de, { month: "long", year: "numeric" }).replace(" de ", " ")) };
  }
  const ano = Number(base.slice(0, 4)) + n;
  return { de: `${ano}-01-01`, ate: `${ano + 1}-01-01`, nome: String(ano) };
}

export interface Coluna { modo: Modo; n: number; rotulo: string; nome: string; valor: number }
/** Barras do periodo: dias na semana e no mes, meses no ano. Tocar numa barra abre aquele dia ou mes. */
export function colunas(modo: Modo, n: number, pagos: { pago_em: string; valor: number }[], base = hoje()): Coluna[] {
  if (modo === "dia") return [];
  const { de, ate } = faixa(modo, n, base);
  const dentro: Modo = modo === "ano" ? "mes" : "dia";
  const primeiro = modo === "ano" ? n * 12 - (Number(base.slice(5, 7)) - 1) : diasEntre(base, de);
  return Array.from({ length: modo === "ano" ? 12 : diasEntre(de, ate) }, (_, i) => {
    const f = faixa(dentro, primeiro + i, base);
    return {
      modo: dentro, n: primeiro + i, nome: f.nome,
      rotulo: modo === "ano" ? escrever(f.de, { month: "short" }) : modo === "semana" ? escrever(f.de, { weekday: "short" }) : i === 0 || (i + 1) % 5 === 0 ? String(i + 1) : "",
      valor: somar(pagos.filter((p) => p.pago_em >= f.de && p.pago_em < f.ate)),
    };
  });
}
/** Soma em centavos, para nao acumular erro de arredondamento. */
export const somar = (l: { valor: number }[]) => l.reduce((s, p) => s + Math.round(p.valor * 100), 0) / 100;

export interface Fechamento { pix: number; cartao: number; credito: number; debito: number; dinheiro: number; outro: number; total: number }
/** Quanto entrou em cada forma. Cartao junta credito e debito. */
export function fechar(pagos: { forma_pagamento: Forma; valor: number }[]): Fechamento {
  const de = (...f: Forma[]) => somar(pagos.filter((p) => f.includes(p.forma_pagamento)));
  return { pix: de("pix"), cartao: de("credito", "debito"), credito: de("credito"), debito: de("debito"), dinheiro: de("dinheiro"), outro: de("outro"), total: somar(pagos) };
}

/** Conserto e servico rapido: passou destes dias em Aguardando, aparece o aviso. */
export const DIAS_CONSERTO = 3;
/** Dias desde a abertura, so quando o conserto passou do limite em Aguardando; senao, 0. */
export function diasParado(o: Pick<Ordem, "tipo" | "status" | "aberta_em">, base = hoje()): number {
  if (o.tipo !== "conserto" || o.status !== "aguardando") return 0;
  const dias = diasEntre(o.aberta_em.slice(0, 10), base);
  return dias > DIAS_CONSERTO ? dias : 0;
}
