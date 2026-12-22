// Usado pela tela (link do WhatsApp) e pela Edge Function (envio automatico).
export interface DadosMensagem {
  nome: string; loja: string; os: number; servico: string; previsao: string | null; saldo: number;
}
const reais = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\u00a0/g, " ");

export function montarMensagem(modelo: string, d: DadosMensagem): string {
  const primeiro = d.nome.trim().split(/\s+/)[0];
  const campos: Record<string, string> = {
    nome: primeiro && d.nome !== "Sem nome" ? primeiro : "tudo bem",
    loja: d.loja,
    os: String(d.os),
    servico: d.servico || "serviço combinado",
    previsao: d.previsao ? d.previsao.slice(0, 10).split("-").reverse().join("/") : "a combinar",
    saldo: d.saldo > 0 ? ` Falta acertar ${reais(d.saldo)} na retirada.` : "",
    valor_saldo: reais(d.saldo),
  };
  return modelo.replace(/\{(\w+)\}/g, (tudo, k: string) => campos[k] ?? tudo).trim();
}
