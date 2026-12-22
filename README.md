# Gestão da Ótica

Ordens de serviço, clientes, receitas, caixa e WhatsApp da ótica. Feito para o iPhone e para o computador, com Next.js e Supabase.

## O que tem

- **Oficina:** as OS por etapa, com botão para avançar e desfazer, busca e a lista completa com filtros.
- **OS:** número sequencial, etapa de cada serviço, receita, fotos, pagamentos parciais e histórico de etapas.
- **Clientes:** último grau no topo, cadastro completo opcional, total gasto, saldo em aberto e junção de cadastros repetidos.
- **Caixa:** fechamento por dia, semana, mês e ano, por forma de pagamento, com planilha CSV. Quem ainda deve recebe o lembrete dali mesmo.
- **WhatsApp:** mensagem pronta e editável, oferecida quando o óculos fica pronto, com o registro do último aviso. O aviso automático pela Evolution API é opcional.
- **Ao vivo:** mudou a etapa ou entrou um pagamento em um aparelho, os outros atualizam sozinhos.
- **Backup:** arquivo único com tudo, inclusive fotos.
- **Óticas:** cada ótica tem o próprio login e só vê os próprios dados. O dono do sistema cadastra cada uma, suspende e libera o acesso.

Este repositório é público e não guarda dados de clientes. Eles ficam no Supabase, protegidos por login.

## Publicar no Vercel

1. Importe este repositório no Vercel e cadastre as duas variáveis de `.env.example`, em Settings, Environment Variables. Sem elas o site não sobe.
2. No Supabase, em Authentication, URL Configuration, coloque o endereço do site em **Site URL** e o mesmo endereço seguido de `/**` em **Redirect URLs**. Sem isso, os links de confirmação e de senha nova abrem o lugar errado.
3. Em Authentication, Sign In / Providers, Email, deixe **Confirm email** ligado. Sem isso, alguém poderia criar a conta usando o e-mail de outra pessoa.
4. Antes de cadastrar outras óticas, configure um servidor de e-mail próprio em Authentication, Emails, SMTP Settings. O envio padrão do Supabase é só para teste.
5. Abra o site, crie sua conta e confirme o e-mail. Só o e-mail reservado para o dono e os das óticas cadastradas conseguem criar conta.
6. Em Óticas, grave seu nome e WhatsApp: é o contato que aparece para quem está com o acesso suspenso.

## Trazer os dados da página antiga

Em Ajustes, toque em **Importar arquivo** e escolha o backup. Também serve o backup baixado na página antiga. Importar de novo não duplica: o que já existe fica como está.

## Usar outro projeto Supabase

Aplique `supabase/migrations/` em ordem, troque as duas variáveis na Vercel e publique a função `aviso-pronto`. A primeira conta criada vira a do dono; para reservar esse lugar, grave antes o e-mail do dono em `app_private.donos`.

## Aviso automático (opcional)

Precisa de um servidor da [Evolution API](https://github.com/EvolutionAPI/evolution-api) com o número conectado. Cadastre em Edge Functions, Secrets: `EVOLUTION_API_URL`, `EVOLUTION_API_KEY` e `EVOLUTION_INSTANCE`. Depois ligue a opção em Ajustes. Cada OS recebe o aviso uma única vez.

## Desenvolver

Copie `.env.example` para `.env.local` com os valores do seu projeto. Depois, `npm install` e `npm run dev`. Testes: `npm test` e `bash supabase/tests/rodar.sh`.
