---
name: otica-regras-negocio
description: Regras de negocio, modelagem de dados e fluxos operacionais do sistema de gestao de otica (clientes, ordens de servico, receitas/graus, financeiro e WhatsApp). Use sempre que criar, alterar ou revisar tabelas, telas, APIs, migracoes ou automacoes deste projeto.
---

# Otica - Regras de Negocio e Arquitetura

Sistema de gestao para otica focado em operacao agil (mobile-first para iPhone e desktop), rastreabilidade de Ordens de Servico (OS), historico clinico de receitas, controle financeiro e comunicacao via WhatsApp.

## Quando Usar

- Modelar ou alterar tabelas no banco de dados (Supabase/PostgreSQL).
- Implementar telas de abertura de OS, painel de status, ficha de cliente ou financeiro.
- Criar funcoes de mesclagem de clientes, upload de fotos de pedidos/receitas ou exportacao de backup.
- Configurar mensagens ou webhooks de integracao com WhatsApp (link direto ou Evolution API).

## Stack e Principios Tecnicos

- **Frontend:** Next.js / React + TypeScript + Tailwind CSS (interface mobile-first otimizada para uso rapido no celular).
- **Backend e Banco:** Supabase (PostgreSQL com Row-Level Security, Storage para fotos de pedidos/receitas e Edge Functions para webhooks).
- **Integridade:** Toda operacao critica (mesclagem de clientes, baixa de pagamento, mudanca de status) deve rodar em transacao SQL ou RPC no banco para evitar perda de dados.
- **Backup:** Manter funcao de exportacao completa em JSON para seguranca operacional.

## Pipeline de Ordens de Servico (OS)

Toda OS segue obrigatoriamente este fluxo de status:

1. `aguardando` - Pedido aberto, aguardando envio ou confirmacao.
2. `laboratorio` - Lentes enviadas/em producao no laboratorio.
3. `montagem` - Lentes recebidas, em montagem na armacao.
4. `pronto` - Oculos finalizado e disponivel para retirada.
5. `entregue` - Entregue ao cliente (registrar data/hora da entrega).

**Conserto** (`ordens_servico.tipo = 'conserto'`) é uma OS separada das de grau, com a mesma numeração, e segue só três status: `aguardando`, `pronto` e `entregue`.

### Regras da OS

- **Numeracao:** Sequencial automatica (ex.: OS 513), permitindo edicao manual controlada para compatibilidade com taloes/OS fisicas (TSO).
- **Campos obrigatorios:** Numero da OS, cliente vinculado, data de abertura, previsao de entrega, status atual e valor total.
- **Anexos:** Permitir anexar foto do pedido fisico e/ou da receita medica direto da camera do celular (armazenar no Supabase Storage e salvar apenas a URL/path na tabela).
- **Filtros do painel:** Exibir contadores por status e destacar visualmente OS atrasadas (previsao de entrega menor que a data atual e status diferente de `entregue`).

## Regras de Clientes e Deduplicacao

- **Vinculacao automatica:** Ao abrir uma OS, buscar clientes existentes por CPF (criterio principal), telefone normalizado (apenas digitos com DDD) ou nome antes de criar um novo registro.
- **Prioridade do nome da receita:** Quando houver divergencia entre o nome escrito na OS/atendimento e o nome oficial na receita medica, o **nome da receita tem prioridade** como nome principal do cadastro (manter apelido ou nome de contato em campo secundario, se necessario).
- **Mesclagem de duplicados:** Disponibilizar acao explicita para mesclar dois cadastros (Cliente Origem -> Cliente Destino). A operacao deve:
  1. Transferir todas as `ordens_servico`, `receitas_graus` e `pagamentos` do Cliente Origem para o Cliente Destino.
  2. Preservar o telefone e observacoes nao vazias sem sobrescrever dados validos do destino.
  3. Arquivar ou remover o Cliente Origem apenas apos a transferencia confirmada em transacao.

## Historico Clinico (Receitas e Graus)

- Armazenar cada receita vinculada ao `cliente_id` e opcionalmente a `os_id`, com data da receita.
- Campos padrao por olho (`OD` - Olho Direito e `OE` - Olho Esquerdo):
  - `esferico` (decimal, ex.: -1.25, +2.00)
  - `cilindrico` (decimal, ex.: -0.75)
  - `eixo` (inteiro de 0 a 180)
  - `adicao` (decimal, para multifocal/perto)
  - `dnp` e `altura` (opcionais)
- Na listagem e no topo da ficha do cliente, exibir um **resumo rapido do ultimo grau registrado** para consulta imediata no atendimento.

## Financeiro por OS

- Cada OS controla: `valor_total`, `total_pago` (soma dos pagamentos registrados) e `saldo_restante` (`valor_total - total_pago`).
- Permitir multiplos pagamentos parciais por OS (ex.: sinal na abertura + restante na retirada), registrando data, valor e `forma_pagamento` (`pix`, `dinheiro`, `credito`, `debito`, `outro`).
- Na ficha do cliente, calcular e exibir: **total gasto historico** e **saldo devedor em aberto**.
- Alertar (sem bloquear totalmente, caso o operador queira liberar) ao tentar marcar uma OS como `entregue` com `saldo_restante > 0`.

## Integracao com WhatsApp

Implementar em dois niveis progressivos:

### Nivel 1 - Disparo Manual Assistido (Obrigatorio no MVP)

- Botao de WhatsApp dentro da OS e da ficha do cliente que abre `https://wa.me/55{telefone}?text={mensagem}` com texto pre-preenchido e editavel.
- Templates padrao:
  - **Confirmacao de OS:** Numero da OS, resumo do servico e previsao de entrega.
  - **Oculos Pronto:** Aviso de retirada + lembrete de saldo restante (apenas se houver saldo > 0).
  - **Cobranca / Lembrete:** Mensagem cordial informando saldo em aberto.

### Nivel 2 - Automacao via Evolution API (Fase 2)

- Disparar mensagem automatica via Edge Function quando o status da OS mudar para `pronto`.
- Registrar log de envios (`whatsapp_logs`) com `os_id`, `telefone`, `tipo_mensagem`, `status_envio` e `enviado_em` para evitar envios duplicados.
- Nunca disparar mensagem automatica duas vezes para o mesmo evento na mesma OS.

## Modelo de Dados Base (PostgreSQL / Supabase)

Usar os seguintes nomes de tabelas como padrao:

- `clientes` (`id`, `nome_receita`, `nome_contato`, `telefone`, `cpf`, `observacoes`, `created_at`)
- `ordens_servico` (`id`, `numero_os`, `cliente_id`, `status`, `previsao_entrega`, `entregue_em`, `valor_total`, `observacoes`, `created_at`)
- `os_itens` (`id`, `os_id`, `tipo`, `descricao`, `valor`)
- `receitas_graus` (`id`, `cliente_id`, `os_id`, `data_receita`, `od_esf`, `od_cil`, `od_eixo`, `od_adicao`, `oe_esf`, `oe_cil`, `oe_eixo`, `oe_adicao`, `observacoes`)
- `pagamentos` (`id`, `os_id`, `cliente_id`, `valor`, `forma_pagamento`, `pago_em`)
- `os_anexos` (`id`, `os_id`, `storage_path`, `tipo_anexo`, `created_at`)
- `whatsapp_logs` (`id`, `os_id`, `cliente_id`, `evento`, `status_envio`, `enviado_em`)

## Cuidados e Armadilhas (Gotchas)

- **Nunca salve fotos em Base64 no PostgreSQL:** Use sempre o Supabase Storage para nao inflar o banco e travar a listagem no celular.
- **Normalize telefones antes de salvar e buscar:** Remova espacos, parenteses e hifens; padrao Brasil com DDD (10 ou 11 digitos).
- **Nao sobrescreva historico de grau:** Cada nova receita cria um novo registro em `receitas_graus`; nunca edite a receita antiga por cima da nova.
- **Evite deletar OS fisicamente:** Use status `cancelada` ou soft delete (`deleted_at`) para preservar a sequencia numerica e o historico financeiro.

## Skills que acompanham este projeto

Ver [skills-usadas.txt](skills-usadas.txt): links, o que foi instalado e o que ficou de fora.
