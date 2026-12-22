export type StatusOS = 'aguardando' | 'laboratorio' | 'montagem' | 'pronto' | 'entregue' | 'cancelada';
export type FormaPagamento = 'pix' | 'dinheiro' | 'credito' | 'debito' | 'outro';

export interface Cliente {
  id: string;
  nome_receita: string;
  nome_contato: string;
  nome: string;
  telefone: string | null;
  endereco: string;
  bairro: string;
  cidade: string;
  observacoes: string;
  origem: string;
  created_at: string;
}

export interface ClienteResumo extends Cliente {
  total_gasto: number;
  saldo_devedor: number;
  qtd_os: number;
  ultima_os_em: string | null;
  ultimo_grau: string | null;
  ultimo_grau_data: string | null;
}

export interface OrdemServico {
  id: string;
  numero_os: number;
  cliente_id: string;
  nome_na_os: string;
  status: StatusOS;
  data_abertura: string;
  previsao_entrega: string | null;
  entregue_em: string | null;
  valor_total: number;
  forma_prevista: FormaPagamento | null;
  parcelas: number | null;
  observacoes: string;
  origem: string;
  created_at: string;
}

export interface OSResumo extends OrdemServico {
  cliente_nome: string;
  cliente_telefone: string | null;
  total_pago: number;
  saldo_restante: number;
  atrasada: boolean;
  itens_resumo: string;
}

export interface ItemOS {
  id: string;
  os_id: string;
  tipo: 'lente' | 'armacao' | 'conserto' | 'servico' | 'outro';
  descricao: string;
  quantidade: number;
  valor: number;
  etapa: StatusOS | null;
  ordem: number;
}

export interface Pagamento {
  id: string;
  os_id: string;
  cliente_id: string;
  valor: number;
  forma_pagamento: FormaPagamento;
  parcelas: number | null;
  pago_em: string;
  observacoes: string;
  automatico: boolean;
}

export interface Receita {
  id: string;
  cliente_id: string;
  os_id: string | null;
  data_receita: string | null;
  od_esf: number | null; od_cil: number | null; od_eixo: number | null; od_adicao: number | null;
  od_dnp: number | null; od_altura: number | null;
  oe_esf: number | null; oe_cil: number | null; oe_eixo: number | null; oe_adicao: number | null;
  oe_dnp: number | null; oe_altura: number | null;
  perto_od: string; perto_oe: string;
  medico: string;
  observacoes: string;
  created_at: string;
}

export interface Anexo {
  id: string;
  os_id: string;
  storage_path: string;
  tipo_anexo: 'pedido' | 'receita' | 'comprovante' | 'outro';
  created_at: string;
}

export interface MembroEquipe {
  user_id: string;
  nome: string;
  email: string | null;
  papel: 'dono' | 'atendente';
  ativo: boolean;
}
