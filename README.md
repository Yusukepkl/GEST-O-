# Gestão da Ótica

Ordens de serviço, clientes, receitas, caixa e WhatsApp da ótica. Feito para o iPhone e para o computador, com Next.js e Supabase.

## O que tem

- **Oficina:** as OS por etapa, com botão para avançar e desfazer, busca e a lista completa com filtros.
- **Consertos:** aba própria, com Aguardando, Pronto e Entregue. Avisa quando um conserto passa de 3 dias em Aguardando. Usa a mesma numeração e o mesmo caixa das outras OS. O serviço avulso, como limpar lentes, é pago na hora e entra no caixa sem OS e sem ficha.
- **OS:** número sequencial, etapa de cada serviço, receita, fotos, pagamentos parciais e histórico de etapas.
- **Comprovante em PDF:** sai com o logo e o nome da ótica, o valor pago e o saldo, para imprimir ou mandar no WhatsApp. É montado no próprio aparelho e não fica em nenhum endereço da internet.
- **Marca da ótica:** em Ajustes, cada dono escolhe o logo, o nome e o contato da própria loja.
- **Clientes:** último grau no topo, total gasto, gasto em consertos, saldo em aberto e junção de cadastros repetidos pelo CPF.
- **Caixa:** fechamento por dia, semana, mês e ano, por forma de pagamento (Pix, cartão e dinheiro), com o mês aberto dia a dia e planilha CSV. Quem ainda deve recebe o lembrete dali mesmo.
- **WhatsApp:** mensagem pronta e editável, oferecida quando o óculos fica pronto, com o registro do último aviso. O aviso automático pela Evolution API é opcional.
- **Ao vivo:** mudou a etapa ou entrou um pagamento em um aparelho, os outros atualizam sozinhos.
- **Backup:** arquivo único com tudo, inclusive fotos.
- **Óticas:** cada ótica tem o próprio login e só vê os próprios dados. O dono do sistema cadastra cada uma, manda o convite pelo WhatsApp, autoriza e retira o acesso.

Este repositório é público e não guarda dados de clientes. Eles ficam no Supabase, protegidos por login.

## Publicar no Vercel

1. Importe este repositório no Vercel e cadastre as duas variáveis de `.env.example`, em Settings, Environment Variables. Sem elas o site não sobe.
2. No Supabase, em Authentication, URL Configuration, coloque o endereço do site em **Site URL** e o mesmo endereço seguido de `/**` em **Redirect URLs**. Sem isso, os links de confirmação e de senha nova abrem o lugar errado.
3. Aplique as migrações. Só depois, em Authentication, Sign In / Providers, Email, desligue **Confirm email**. A conta de uma ótica só nasce com o código do convite, então a confirmação por e-mail não faz falta.
4. Numa instalação nova, crie a sua conta em `/entrar#criar` antes de qualquer outra e com **Confirm email** ainda ligado.
5. Para cadastrar outra ótica, abra Óticas, toque em Nova ótica e mande o convite pelo WhatsApp. A pessoa toca no link, cadastra e-mail e senha, e entra depois que você tocar em **Autorizar acesso**. Se ela esquecer a senha, use **Esqueceu a senha** na mesma tela. O "Esqueci a senha" da entrada depende de um servidor de e-mail próprio, em Authentication, Emails, SMTP Settings.
6. Em Óticas, grave seu nome e WhatsApp: é o contato que aparece para quem está com o acesso suspenso.

## Trazer os dados da página antiga

Em Ajustes, toque em **Importar arquivo** e escolha o backup. Também serve o backup baixado na página antiga. Importar de novo não duplica: o que já existe fica como está.

## Usar outro projeto Supabase

Aplique `supabase/migrations/` em ordem, troque as duas variáveis na Vercel e publique a função `aviso-pronto`. A primeira conta criada vira a do dono; para reservar esse lugar, grave antes o e-mail do dono em `app_private.donos`.

## Aviso automático (opcional)

Precisa de um servidor da [Evolution API](https://github.com/EvolutionAPI/evolution-api) com o número conectado. Cadastre em Edge Functions, Secrets: `EVOLUTION_API_URL`, `EVOLUTION_API_KEY` e `EVOLUTION_INSTANCE`. Depois ligue a opção em Ajustes. Cada OS recebe o aviso uma única vez.

## Cópia de segurança automática

Toda madrugada, um script na conta Google do dono busca os dados de todas as óticas e as fotos novas na função `copia` e guarda no Google Drive. Os arquivos já saem do Supabase trancados com senha (AES-256). Ficam 35 dias de cópias e a primeira de cada mês por um ano. Falha vira e-mail na hora, e toda segunda chega um resumo.

1. No app Senhas do iPhone, crie a senha da cópia. **Sem ela a cópia não abre, e ninguém consegue recuperar.**
2. Em [script.google.com](https://script.google.com), crie um projeto, cole `copia/google-drive.gs`, rode `comecar` e copie o token que aparece no registro.
3. No Supabase, em Edge Functions, Secrets, grave `COPIA_TOKEN` (o token) e `COPIA_SENHA` (a senha). A função `copia` é publicada com **Verify JWT** desligado, porque confere o token.
4. No script do Google, rode `copiar`. A pasta "Cópia de segurança da ótica" aparece no Drive.

Para voltar os dados, use `copia/restaurar.mjs`: ele abre a cópia com a senha e gera um SQL que repõe tudo ou uma ótica só. As instruções estão no começo do arquivo. Num projeto novo, aplique antes as migrações. A saída tem dados de clientes: nunca grave dentro deste repositório.

## Desenvolver

Copie `.env.example` para `.env.local` com os valores do seu projeto. Depois, `npm install` e `npm run dev`. Testes: `npm test`, `bash supabase/tests/rodar.sh` e, depois dele, `node supabase/tests/copia.mjs` (precisa do Deno).
