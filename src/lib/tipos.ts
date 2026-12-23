export type Status = "aguardando" | "laboratorio" | "montagem" | "pronto" | "entregue" | "cancelada";
/** Conserto tem numeracao e caixa junto com as outras OS, mas so tres etapas. */
export type TipoOS = "grau" | "conserto";
export type Forma = "pix" | "dinheiro" | "credito" | "debito" | "outro";
export type TipoItem = "lente" | "armacao" | "servico" | "outro";
export type Evento = "confirmacao" | "pronto" | "cobranca";

export interface Ordem {
  id: string; numero_os: number; tipo: TipoOS; cliente_id: string; status: Status; nome_na_os: string | null;
  aberta_em: string; previsao_entrega: string | null; entregue_em: string | null;
  valor_total: number; observacoes: string | null; created_at: string;
  cliente_nome: string; telefone: string | null;
  total_pago: number; saldo_restante: number; atrasada: boolean; resumo: string;
}
export interface Item { id?: string; tipo: TipoItem; descricao: string; valor: number; etapa?: Status | null }
export interface Grau {
  id?: string; cliente_id?: string; os_id?: string | null; data_receita: string | null; medico: string | null;
  od_esf: number | null; od_cil: number | null; od_eixo: number | null; od_adicao: number | null;
  od_dnp: number | null; od_altura: number | null; od_prisma: string | null; od_perto: string | null;
  oe_esf: number | null; oe_cil: number | null; oe_eixo: number | null; oe_adicao: number | null;
  oe_dnp: number | null; oe_altura: number | null; oe_prisma: string | null; oe_perto: string | null;
  observacoes: string | null; created_at?: string;
}
export interface Pagamento {
  id: string; os_id: string; cliente_id: string; valor: number; forma_pagamento: Forma;
  parcelas: number | null; detalhe: string | null; pago_em: string; created_at: string;
}
/** Conserto rapido, pago na hora: sem OS e sem ficha de cliente. */
export interface Avulso { id: string; nome: string; descricao: string; valor: number; forma_pagamento: Forma; feito_em: string }
/** O que entrou no caixa, venha de uma OS ou de um servico avulso. */
export interface Recebimento {
  id: string; nome: string; valor: number; forma_pagamento: Forma; parcelas: number | null; detalhe: string | null; pago_em: string; quando: string;
  os: { id: string; numero: number } | null;
}
export interface Anexo { id: string; os_id: string; storage_path: string; tipo_anexo: "pedido" | "receita" | "outro"; url?: string }
export interface EventoOS { id: string; de: Status | null; para: Status; created_at: string }
/** "aberto" quer dizer que a conversa foi aberta; quem envia e a pessoa. */
export interface Aviso {
  id: string; evento: "confirmacao_os" | "oculos_pronto" | "cobranca" | "outro"; modo: "manual" | "automatico";
  status_envio: "aberto" | "pendente" | "enviado" | "erro"; enviado_em: string;
}
export interface Cliente {
  id: string; nome: string; nome_receita: string | null; nome_contato: string | null; telefone: string | null;
  cpf: string | null; observacoes: string | null;
  qtd_os: number; total_gasto: number; gasto_consertos: number; saldo_aberto: number; ultima_os: string | null; ultimo_grau: Grau | null;
}
export interface Perfil { user_id: string; nome: string; email: string; papel: "dono" | "atendente"; ativo: boolean; empresa_id: string }
export interface Cadastro { nome_contato: string; observacoes: string }
/** CPF escrito numa OS ou nas observacoes e que ainda nao esta na ficha. Com ficha_id, outra ficha ja tem este CPF. */
export interface CpfAnotado { cliente_id: string; cliente_nome: string; cpf: string; numero_os: number | null; ficha_id: string | null; ficha_nome: string | null }
/** Quem entrou, de qual otica e em que situacao. */
export interface Acesso extends Perfil {
  admin: boolean; empresa_nome: string; empresa_ativa: boolean; aguardando: boolean; whatsapp_liberado: boolean; contato_nome: string; contato_telefone: string | null;
}
export interface Empresa {
  id: string; nome: string; responsavel: string; telefone: string | null; email: string | null;
  ativa: boolean; suspensa_em: string | null; principal: boolean; created_at: string; tem_conta: boolean; convite_vence_em: string | null;
}
export interface MensalidadePaga { id: string; competencia: string; valor: number; forma: Forma; pago_em: string }
/** Sem valor, a otica nao e cobrada. "competencia" e "vence_em" sao do mes em aberto mais antigo. */
export interface Mensalidade {
  empresa_id: string; valor: number | null; dia: number | null; competencia: string | null; vence_em: string | null;
  vencidas: number; abertas_no_mes: number; suspensa: boolean; pagas: MensalidadePaga[];
}
export interface Contato { contato_nome: string; contato_telefone: string | null }
export interface Config {
  nome_loja: string; msg_confirmacao: string; msg_pronto: string; msg_cobranca: string; whatsapp_automatico: boolean;
  logo_path?: string | null; contato_loja?: string;
}
/** Como a otica aparece no sistema e no comprovante. O logo vem pronto para mostrar. */
export interface Marca { nome: string; contato: string; logo: string | null }

export const FLUXO: Status[] = ["aguardando", "laboratorio", "montagem", "pronto", "entregue"];
export const fluxoDe = (t: TipoOS): Status[] => (t === "conserto" ? ["aguardando", "pronto", "entregue"] : FLUXO);
export const ETAPA: Record<Status, string> = {
  aguardando: "Aguardando", laboratorio: "Laboratório", montagem: "Montagem",
  pronto: "Pronto", entregue: "Entregue", cancelada: "Cancelada",
};
export const FORMA: Record<Forma, string> = {
  pix: "Pix", dinheiro: "Dinheiro", credito: "Crédito", debito: "Débito", outro: "Outro",
};
/** Etapa de um servico: a da OS, a nao ser que ele esteja adiante. */
export const etapaDo = (i: Item, os: Status): Status => (i.etapa && FLUXO.includes(os) && FLUXO.indexOf(i.etapa) > FLUXO.indexOf(os) ? i.etapa : os);
