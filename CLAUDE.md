# Gestão da Ótica

Leia `.claude/skills/otica-regras-negocio/SKILL.md` antes de mexer em tabelas, telas ou automações. Responda em português.

- **Este repositório é público.** Nunca grave aqui dados de clientes, fotos, backups ou chaves secretas. Os dados ficam só no Supabase.
- Next.js (App Router) em `src/`, banco em `supabase/migrations/`. Mudança no banco é sempre uma migração nova; todas as que estão na pasta já foram aplicadas no projeto `stodlbyoyrianfciwfsf`. A `20261222190000_varias_oticas.sql` é aplicada pelo dono no editor do painel: confira se a tabela `empresas` existe.
- As migrações foram aplicadas pelo conector do Supabase, com outros números de versão. Não rode `supabase db push`: ele tentaria aplicar tudo de novo. Use o conector, uma migração nova por vez.
- Toda leitura e gravação passa por `src/lib/dados.ts`. Operação crítica é função SQL (RPC).
- Funções internas ficam no esquema `app_private`. Tabela nova precisa de RLS e de `grant`.
- Várias óticas no mesmo banco: toda tabela de dados tem `empresa_id`, com RLS por `app_private.minha_empresa()` e chave estrangeira composta `(id, empresa_id)`. Tabela nova segue o mesmo e ganha teste em `supabase/tests/regras.sql`.
- As telas leem `v_ordens` e `v_clientes`; mudança de etapa é só por `mudar_etapa`.
- `src/lib/legado.ts` converte o backup da página antiga. Os ids são fixos: não mude `idFixo`.
- Regra da loja: OS entregue conta como paga. A entrega oferece receber o saldo; liberar com saldo é a exceção.
- Visual moderno e limpo (`globals.css`): verde é a marca, magenta só para alerta. O dono não quer imitação do talão de papel.
- Peça só o necessário no balcão. Nada de endereço, bairro ou cidade; o que for opcional fica atrás de um botão.

Verificar: `npm run lint`, `npm run tipos`, `npm test`, `npm run build` e `bash supabase/tests/rodar.sh` (precisa de Postgres 16+).
