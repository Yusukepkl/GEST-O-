import type { FormaPagamento, StatusOS } from './tipos';

export const ETAPAS: StatusOS[] = ['aguardando', 'laboratorio', 'montagem', 'pronto', 'entregue'];

export const STATUS_ROTULO: Record<StatusOS, string> = {
  aguardando: 'Aguardando',
  laboratorio: 'Laboratório',
  montagem: 'Montagem',
  pronto: 'Pronto',
  entregue: 'Entregue',
  cancelada: 'Cancelada',
};

export const STATUS_COR: Record<StatusOS, string> = {
  aguardando: 'bg-amber-100 text-amber-900 ring-amber-300',
  laboratorio: 'bg-sky-100 text-sky-900 ring-sky-300',
  montagem: 'bg-violet-100 text-violet-900 ring-violet-300',
  pronto: 'bg-emerald-100 text-emerald-900 ring-emerald-300',
  entregue: 'bg-zinc-100 text-zinc-700 ring-zinc-300',
  cancelada: 'bg-rose-100 text-rose-800 ring-rose-300',
};

export const FORMAS: { valor: FormaPagamento; rotulo: string }[] = [
  { valor: 'pix', rotulo: 'Pix' },
  { valor: 'dinheiro', rotulo: 'Dinheiro' },
  { valor: 'credito', rotulo: 'Crédito' },
  { valor: 'debito', rotulo: 'Débito' },
  { valor: 'outro', rotulo: 'Outro' },
];
export const FORMA_ROTULO = Object.fromEntries(FORMAS.map((f) => [f.valor, f.rotulo])) as Record<FormaPagamento, string>;

const moedaFmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const moeda = (v: number | string | null | undefined) => moedaFmt.format(Number(v ?? 0));

/** "12,50" | "12.50" | "R$ 1.200,00" -> 1200 */
export function lerValor(texto: string): number {
  const t = texto.replace(/[^\d,.-]/g, '');
  if (!t) return 0;
  const normal = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  const n = Number(normal);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

export function data(iso: string | null | undefined) {
  if (!iso) return '—';
  const d = iso.length === 10 ? new Date(iso + 'T12:00:00') : new Date(iso);
  return d.toLocaleDateString('pt-BR');
}
export function dataHora(iso: string | null | undefined) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}
export const hojeISO = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export const somarDias = (iso: string, dias: number) => {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + dias);
  return d.toISOString().slice(0, 10);
};

/** Só dígitos, sem o 55. */
export function normalizarTelefone(t: string | null | undefined) {
  let d = String(t ?? '').replace(/\D/g, '');
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
  return d;
}
export function telefone(t: string | null | undefined) {
  const d = normalizarTelefone(t);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return t || '';
}

/** Grau no padrão da ótica: +1,25 / -0,50 / Pl */
export function grau(v: number | null | undefined) {
  if (v === null || v === undefined) return '';
  if (Number(v) === 0) return 'Pl';
  const n = Number(v);
  return (n > 0 ? '+' : '') + n.toFixed(2).replace('.', ',');
}
export function lerGrau(t: string): number | null {
  const s = t.trim().toLowerCase();
  if (!s) return null;
  if (s.startsWith('pl')) return 0;
  const n = Number(s.replace(',', '.').replace('+', ''));
  return Number.isFinite(n) ? n : null;
}

export function erroAmigavel(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? String(e);
  if (/duplicate key.*numero_os/i.test(msg)) return 'Já existe uma OS com esse número.';
  if (/clientes_telefone_formato/.test(msg)) return 'Telefone precisa ter DDD (10 ou 11 dígitos).';
  if (/row-level security|permission denied/i.test(msg)) return 'Seu acesso ainda não foi liberado pelo dono da loja.';
  return msg;
}
