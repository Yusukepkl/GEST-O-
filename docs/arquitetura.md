# Arquitetura

## Telas (mobile-first)
| Rota | O que faz |
| --- | --- |
| `/` | Contadores por etapa, atrasadas, a receber, recebido hoje, prontas para retirar |
| `/os` | Consulta: busca por nº/nome/telefone, abas Em andamento / Prontas / Entregues / Todas, filtro por etapa |
| `/os/nova` | Abertura: nº sugerido (editável p/ talão), cliente com vinculação automática por telefone/nome, serviços, total, sinal, receita, fotos pela câmera |
| `/os/[id]` | Etapas, confirmar entrega (avisa saldo e quita), pagamentos, WhatsApp (confirmação, pronto, cobrança), fotos, receita, editar, cancelar |
| `/clientes` | Lista com último grau e saldo devedor |
| `/clientes/[id]` | Ficha: último grau no topo, total gasto, saldo em aberto, OS, histórico de receitas, pagamentos, mesclar duplicado, nova receita |
| `/financeiro` | Recebido por período e por forma, CSV, lista do que falta receber |
| `/ajustes` | Backup JSON completo, liberação da equipe (dono), sair |

## Banco
Tabelas da skill (`clientes`, `ordens_servico`, `os_itens`, `receitas_graus`, `pagamentos`, `os_anexos`, `whatsapp_logs`) com algumas colunas a mais:
- `clientes.nome` (gerada): nome da receita, senão nome de contato.
- `ordens_servico.nome_na_os`, `forma_prevista`, `parcelas`, `deleted_at`, status `cancelada`.
- `os_itens.etapa`: quando os itens da mesma OS andam em ritmos diferentes.
- `receitas_graus`: DNP/altura por olho, `perto_od/oe` (texto), `medico`, `dados_originais`.
- `pagamentos.automatico`: saldo quitado na entrega.
- `legado_id`: id da página antiga (importação idempotente).

Visões `os_resumo` (total pago, saldo, atrasada, itens) e `clientes_resumo` (total gasto, saldo devedor, último grau), ambas `security_invoker`.

## Acesso (adaptado do SupabaseAuthKit para uma loja só)
O SupabaseAuthKit é multi-organização. Aqui há uma loja, então ficou só a parte que importa:
papéis em tabela (`equipe`), primeira conta vira dono, demais ficam bloqueadas até o dono liberar,
mudança de papel só por RPC (`definir_membro`) com trava de "último dono". Sem `user_metadata` em autorização.

## WhatsApp
- Nível 1 (pronto): link `wa.me` com texto editável; cada abertura fica em `whatsapp_logs` (modo manual).
- Nível 2 (pronto para ligar): Edge Function `whatsapp-os-pronto` + Database Webhook. Grava o log antes de enviar;
  índice único `(os_id, evento)` para modo automático impede envio duplicado.
