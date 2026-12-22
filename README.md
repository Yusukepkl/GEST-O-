# Gestão da Ótica

Ordens de serviço, clientes, receitas, caixa e WhatsApp da ótica. Feito para o iPhone e para o computador, com Next.js e Supabase.

## O que tem

- **Oficina:** as OS por etapa (aguardando, laboratório, montagem, pronto), atrasadas em destaque e busca.
- **OS:** número sequencial, serviços, receita, fotos, pagamentos parciais e histórico de etapas.
- **Clientes:** último grau no topo, total gasto, saldo em aberto e mesclagem de cadastros repetidos.
- **Caixa:** recebido no mês por forma de pagamento e quem ainda deve.
- **WhatsApp:** mensagem pronta e editável. O aviso automático pela Evolution API é opcional.
- **Backup:** arquivo único com tudo, inclusive fotos.

Este repositório é público e não guarda dados de clientes. Eles ficam no Supabase, protegidos por login.

## Publicar no Vercel

1. Importe este repositório no Vercel. O endereço e a chave pública do Supabase já estão no `.env`.
2. No Supabase, em Authentication, URL Configuration, coloque o endereço do site em **Site URL**. Sem isso, o link de confirmação de e-mail abre o lugar errado.
3. Abra o site, crie sua conta e confirme o e-mail. Novas pessoas criam a conta e esperam sua liberação em Ajustes.

## Trazer os dados da página antiga

Em Ajustes, toque em **Importar arquivo** e escolha o backup. Também serve o backup baixado na página antiga. Importar de novo não duplica: o que já existe fica como está.

## Usar outro projeto Supabase

Aplique `supabase/migrations/` em ordem, troque os dois valores do `.env` e publique a função `aviso-pronto`. A primeira conta criada vira administradora; para reservar esse lugar, grave antes o e-mail do dono em `privado.donos`.

## Aviso automático (opcional)

Precisa de um servidor da [Evolution API](https://github.com/EvolutionAPI/evolution-api) com o número conectado. Cadastre em Edge Functions, Secrets: `EVOLUTION_API_URL`, `EVOLUTION_API_KEY` e `EVOLUTION_INSTANCE`. Depois ligue a opção em Ajustes. Cada OS recebe o aviso uma única vez.

## Desenvolver

`npm install`, `npm run dev`. Testes: `npm test` e `bash supabase/tests/rodar.sh`.
