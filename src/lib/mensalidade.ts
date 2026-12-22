import { data, dataCurta, dinheiro, hoje } from "./formato";
import { diasEntre } from "./periodo";
import type { Empresa, Mensalidade } from "./tipos";

/** Quantos dias antes do vencimento a otica aparece em "Vencem em breve". */
export const AVISAR_ANTES = 5;
export type SituacaoMensalidade = "atrasada" | "vence" | "em-dia" | "sem";

const dia = (ymd: string, base: string) => (ymd.slice(0, 4) === base.slice(0, 4) ? dataCurta(ymd) : data(ymd));
export function nomeMes(competencia: string, base = hoje()): string {
  const mes = new Date(`${competencia}T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long", timeZone: "UTC" });
  return competencia.slice(0, 4) === base.slice(0, 4) ? mes : `${mes} de ${competencia.slice(0, 4)}`;
}

export function situacaoMensalidade(m: Mensalidade | undefined, base = hoje()): SituacaoMensalidade {
  if (!m?.valor) return "sem";
  if (m.vencidas > 0) return "atrasada";
  return m.vence_em && diasEntre(base, m.vence_em) <= AVISAR_ANTES ? "vence" : "em-dia";
}
export function prazoMensalidade(m: Mensalidade, base = hoje()): string {
  if (!m.vence_em) return "Nada em aberto";
  const falta = diasEntre(base, m.vence_em);
  if (m.vencidas > 1) return `${m.vencidas} meses atrasados, desde ${dia(m.vence_em, base)}`;
  if (falta < 0) return `Venceu em ${dia(m.vence_em, base)}, há ${-falta} ${falta === -1 ? "dia" : "dias"}`;
  return falta === 0 ? "Vence hoje" : falta === 1 ? "Vence amanhã" : `Próximo vencimento em ${dia(m.vence_em, base)}`;
}

/** Quanto entrou neste mes, quanto passou do dia e quanto ainda vence ate o fim do mes. */
export function resumoMensalidades(lista: Mensalidade[], base = hoje()) {
  const centavos = { recebido: 0, atrasado: 0, aVencer: 0 };
  for (const m of lista) {
    const valor = Math.round((m.valor ?? 0) * 100);
    for (const p of m.pagas) if (p.pago_em.slice(0, 7) === base.slice(0, 7)) centavos.recebido += Math.round(p.valor * 100);
    centavos.atrasado += m.vencidas * valor;
    centavos.aVencer += Math.max(0, m.abertas_no_mes - m.vencidas) * valor;
  }
  return { recebido: centavos.recebido / 100, atrasado: centavos.atrasado / 100, aVencer: centavos.aVencer / 100 };
}

export function mensagemMensalidade(e: Pick<Empresa, "nome" | "responsavel">, m: Mensalidade, base = hoje()): string {
  const oi = `Olá${e.responsavel ? `, ${e.responsavel}` : ""}!`, fim = "Se já pagou, me mande o comprovante, por favor.";
  const para = m.suspensa ? "para eu liberar o acesso" : "para o acesso não ser suspenso";
  if (!m.vence_em || !m.competencia) return oi;
  if (m.vencidas > 1) return `${oi} A ${e.nome} está com ${m.vencidas} mensalidades do sistema em aberto desde ${dia(m.vence_em, base)}, no total de ${dinheiro(m.vencidas * (m.valor ?? 0))}. Pode acertar ${para}? ${fim}`;
  const mensalidade = `${oi} A mensalidade de ${nomeMes(m.competencia, base)} da ${e.nome}, de ${dinheiro(m.valor)},`;
  if (m.vencidas === 1) return `${mensalidade} venceu em ${dia(m.vence_em, base)}. Pode acertar ${para}? ${fim}`;
  return `${mensalidade} vence ${m.vence_em === base ? "hoje" : `em ${dia(m.vence_em, base)}`}. ${fim}`;
}
