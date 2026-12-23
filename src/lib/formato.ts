import type { Grau, TipoItem } from "./tipos";

export const dinheiro = (n: number | null | undefined) =>
  (Number(n) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** "1.250,50" ou "1250.5" -> 1250.5; vazio ou invalido -> null */
export function lerValor(t: string): number | null {
  let s = t.replace(/[^\d,.]/g, "");
  if (!/\d/.test(s)) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}
export const escreverValor = (n: number | null | undefined) => (n ? n.toFixed(2).replace(".", ",") : "");

/** Hoje no fuso da loja, em AAAA-MM-DD */
export const hoje = (d = new Date()) => d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

export function data(ymd: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}
export const dataCurta = (ymd: string | null | undefined) => data(ymd).slice(0, 5);
export const dataHora = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  }) : "";

export const digitos = (t: string | null | undefined) => (t ?? "").replace(/\D/g, "");
export function normalizarTelefone(t: string | null | undefined): string {
  const d = digitos(t).replace(/^0+/, "");
  return (d.length === 12 || d.length === 13) && d.startsWith("55") ? d.slice(2) : d;
}
export const telefoneValido = (t: string) => /^[1-9]\d{9,10}$/.test(normalizarTelefone(t));
export function telefone(t: string | null | undefined): string {
  const d = digitos(t);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return t ?? "";
}

/** Confere os dois digitos finais, para nao guardar CPF digitado errado. */
export function cpfValido(t: string | null | undefined): boolean {
  const d = digitos(t);
  if (d.length !== 11 || /^(.)\1+$/.test(d)) return false;
  const digito = (n: number) => (([...d.slice(0, n)].reduce((s, x, i) => s + Number(x) * (n + 1 - i), 0) * 10) % 11) % 10;
  return digito(9) === Number(d[9]) && digito(10) === Number(d[10]);
}
/** Pontos e traco entram enquanto a pessoa digita. */
export const cpf = (t: string | null | undefined) =>
  digitos(t).slice(0, 11).replace(/^(\d{3})(\d)/, "$1.$2").replace(/^(\d{3}\.\d{3})(\d)/, "$1.$2").replace(/^(\d{3}\.\d{3}\.\d{3})(\d)/, "$1-$2");

export const normalizar = (t: string | null | undefined) =>
  (t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();


/** -1.25 -> "-1,25"; 0 -> "Plano" quando esferico */
export function grau(n: number | null | undefined, plano = false): string {
  if (n === null || n === undefined) return "";
  if (n === 0) return plano ? "Plano" : "0,00";
  return (n > 0 ? "+" : "-") + Math.abs(n).toFixed(2).replace(".", ",");
}
export function lerGrau(t: string): number | null {
  const s = t.trim().replace(",", ".").replace("−", "-");
  if (/^pl/i.test(s)) return 0;
  if (!/^[+-]?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

function olho(g: Grau, o: "od" | "oe"): string {
  const cil = g[`${o}_cil`], eixo = g[`${o}_eixo`];
  return [grau(g[`${o}_esf`], true), cil ? grau(cil) : "", eixo !== null && eixo !== undefined ? `${eixo}°` : ""]
    .filter(Boolean).join(" ");
}
export function resumoGrau(g: Grau | null | undefined): string {
  if (!g) return "";
  const od = olho(g, "od"), oe = olho(g, "oe"), p: string[] = [];
  if (od) p.push(`OD ${od}`);
  if (oe) p.push(`OE ${oe}`);
  if (g.od_adicao || g.oe_adicao) p.push(`Ad ${grau(g.od_adicao ?? g.oe_adicao)}`);
  if (!od && !oe && (g.od_perto || g.oe_perto)) p.push(`Perto OD ${g.od_perto || "sem anotação"}, OE ${g.oe_perto || "sem anotação"}`);
  return p.join("  ");
}

/** O tipo do item sai da propria descricao: uma pergunta a menos no balcao. */
export function adivinharTipo(descricao: string): TipoItem {
  if (/limp/i.test(descricao)) return "servico"; // limpar lentes nao e lente nova
  if (/lente|multi|vis[aã]o|foto|blue|bifocal/i.test(descricao)) return "lente";
  return /arma[cç]/i.test(descricao) ? "armacao" : "servico";
}
export const somarDias = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const FERIADOS = ["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"];
/** Prazo sugerido; a loja fecha nos feriados, entao passa para o dia seguinte. */
export function prazoEm(dias: number, de = hoje()): string {
  let d = somarDias(de, dias);
  while (FERIADOS.includes(d.slice(5))) d = somarDias(d, 1);
  return d;
}
