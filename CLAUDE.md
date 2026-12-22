@AGENTS.md

# Projeto: gestão da ótica (Oficina dos Óculos)

- Regras de negócio: `.claude/skills/otica-regras-negocio/SKILL.md`. Ela vale sobre qualquer outra skill.
- Regra extra do dono (22/12/2026): toda OS entregue fica automaticamente paga. A entrega passa sempre pela RPC `entregar_os`, que lança o saldo como pagamento (`automatico = true`).
- Stack: Next.js 16.5 (App Router, `src/proxy.ts` no lugar de middleware), React 19, Tailwind v4, Supabase (`@supabase/ssr`).
- Banco: migrações em `supabase/migrations/`. Toda mudança de esquema vira migração nova; não editar migração já aplicada.
- Testes do banco: `npm run test:db` (PGlite em memória, sem Supabase). Rode antes de cada commit que mexa em SQL.
- Operações críticas são RPC em transação: `criar_os`, `entregar_os`, `desfazer_entrega`, `mudar_status_os`, `mesclar_clientes`, `exportar_backup`.
- Acesso: tabela `equipe` (papéis `dono` e `atendente`). Nunca usar `user_metadata` para autorização. RLS ligado em todas as tabelas.
- Fotos: bucket privado `anexos` no Storage; no banco só o caminho. Nunca Base64 no Postgres.
- Dados de clientes (exports, seeds, backups) ficam fora do git. Ver `.gitignore`.
- Skills instaladas: lista e origem em `docs/claude-skills.txt` e `.claude/skills/ORIGEM.md`.
