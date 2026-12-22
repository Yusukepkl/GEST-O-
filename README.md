# Gestão da Ótica

Sistema da Oficina dos Óculos: ordens de serviço, clientes, receitas (graus), financeiro e WhatsApp.
Feito para usar no iPhone (dá para "Adicionar à Tela de Início") e no computador.

Next.js 16 + TypeScript + Tailwind v4 + Supabase (Postgres com RLS, Auth e Storage).

## Como colocar no ar

1. **Supabase**: crie um projeto em supabase.com. Em *Authentication > Sign In / Providers*, deixe e-mail e senha ligados.
   Depois que você e a equipe criarem as contas, desligue *Allow new users to sign up*.
2. **Banco**: rode as migrações de `supabase/migrations/` (pelo `supabase db push` ou colando cada arquivo, em ordem, no SQL Editor).
3. **Variáveis**: copie `.env.example` para `.env.local` e preencha URL e chave publicável.
4. **Rodar**: `npm install` e `npm run dev`. Abra http://localhost:3000 e crie a primeira conta: ela vira a conta do dono.
5. **Publicar**: na Vercel, importe o repositório e cadastre as mesmas variáveis (sem a `SUPABASE_SECRET_KEY`).

## Trazer os dados da página antiga
Os dados (31 OS, 32 clientes, 6 fotos) foram exportados para fora do repositório, porque têm nomes, telefones e graus.
Com a pasta do export em mãos:

```bash
npm run legado:converter -- /caminho/do/export      # gera legado-normalizado.json e relatorio-conversao.md
npm run legado:importar -- /caminho/do/export --simular
npm run legado:importar -- /caminho/do/export       # grava no Supabase (precisa SUPABASE_SECRET_KEY no .env.local)
```

Rodar a importação de novo não duplica nada.

## Comandos
| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor local |
| `npm run build` | Build de produção |
| `npm run lint` / `npm run typecheck` | Verificações |
| `npm run test:db` | Testa migrações, RLS e RPCs num Postgres em memória |

## Skills do Claude Code
Instaladas em `.claude/skills/` (lista e links em `docs/claude-skills.txt`). A skill do projeto é
`otica-regras-negocio`. Mais detalhes em `docs/arquitetura.md` e `CLAUDE.md`.

### Aviso de terceiros
A skill `int-evolution-api` vem do EvoNexus (Apache 2.0 com condições próprias; ver o LICENSE na pasta da skill).
