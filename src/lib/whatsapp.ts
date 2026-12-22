import { data, moeda, normalizarTelefone } from './formato';
import type { OSResumo } from './tipos';

export type EventoWhats = 'confirmacao_os' | 'oculos_pronto' | 'cobranca' | 'outro';

export const LOJA = process.env.NEXT_PUBLIC_NOME_LOJA || 'Oficina dos Óculos';

const primeiroNome = (nome: string) => (nome || '').trim().split(/\s+/)[0] || '';

export function mensagemPadrao(evento: EventoWhats, os: Pick<OSResumo, 'numero_os' | 'cliente_nome' | 'itens_resumo' | 'previsao_entrega' | 'saldo_restante'>) {
  const nome = primeiroNome(os.cliente_nome);
  const saudacao = nome && nome !== 'Sem' ? `Olá, ${nome}!` : 'Olá!';
  switch (evento) {
    case 'confirmacao_os':
      return [
        `${saudacao} Aqui é da ${LOJA}.`,
        `Seu pedido foi registrado: OS ${os.numero_os}${os.itens_resumo ? ` (${os.itens_resumo})` : ''}.`,
        os.previsao_entrega ? `Previsão de entrega: ${data(os.previsao_entrega)}.` : '',
        'Qualquer dúvida, é só chamar.',
      ].filter(Boolean).join('\n');
    case 'oculos_pronto':
      return [
        `${saudacao} Seus óculos da OS ${os.numero_os} estão prontos para retirada na ${LOJA}.`,
        Number(os.saldo_restante) > 0 ? `Fica um saldo de ${moeda(os.saldo_restante)} para acertar na retirada.` : '',
        'Esperamos você!',
      ].filter(Boolean).join('\n');
    case 'cobranca':
      return [
        `${saudacao} Tudo bem? Aqui é da ${LOJA}.`,
        `Passando para lembrar do saldo de ${moeda(os.saldo_restante)} da OS ${os.numero_os}.`,
        'Se já acertou, pode desconsiderar. Obrigado!',
      ].join('\n');
    default:
      return `${saudacao} Aqui é da ${LOJA}.`;
  }
}

export function linkWhats(telefone: string | null | undefined, texto: string) {
  const d = normalizarTelefone(telefone);
  const destino = d.length >= 10 ? `55${d}` : '';
  return `https://wa.me/${destino}?text=${encodeURIComponent(texto)}`;
}
