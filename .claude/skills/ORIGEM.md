# Origem das skills copiadas

Cada pasta traz o LICENSE do repositório de origem. Copiadas em 22/12/2026, sem rodar scripts de instalação.

| Pastas | Repositório | Commit | Licença |
| --- | --- | --- | --- |
| supabase, supabase-postgres-best-practices | supabase/agent-skills | c9be0e9 | MIT |
| supabase-authkit | a-barzanti/SupabaseAuthKit | 6031c0a | MIT |
| int-evolution-api | evolution-foundation/evo-nexus | 7f5dd76 | Apache 2.0 com condições EvoNexus (aviso de uso se o EvoNexus fizer parte do sistema) |
| whatsteam-* | whatsteamhq/whatsapp-claude-skills | 9e012d3 | MIT |
| brainstorming, writing-plans, executing-plans, test-driven-development, systematic-debugging, verification-before-completion, subagent-driven-development, dispatching-parallel-agents, requesting-code-review, receiving-code-review, using-git-worktrees, finishing-a-development-branch, using-superpowers, writing-skills, diagnosing-superpowers | obra/superpowers | 522986d | MIT |
| nextjs, tailwind-v4-shadcn, tailwind-patterns, tanstack-table, tanstack-query, zustand-state-management, react-hook-form-zod | evolv3ai/claude-skills-archive | 1eef777 | MIT |
| animate, animate-expo, animation-performance, animation-vocabulary, apple-design, ask-emil, ask-sonner, break-ui, choreograph, emil-design-eng, find-animation-opportunities, fix-layout-shift, gestures, improve-animations, interrupt-ui, learn-taste, mobile-native, pick-ui-library, prototype, remove-animations, review-animations, ui-research, write-swift | emilkowalski/skills | 82d613b | MIT |
| deploy-to-vercel, vercel-cli-with-tokens, vercel-composition-patterns, vercel-optimize, vercel-react-best-practices, vercel-react-native-skills, vercel-react-view-transitions, web-design-guidelines, writing-guidelines | vercel-labs/agent-skills | 18e8440 | MIT (declarada no README; o repositório não traz arquivo LICENSE) |
| `../commands/web-interface-guidelines.md` (comando; mesmo texto que a skill web-design-guidelines usa) | vercel-labs/web-interface-guidelines | 434b7f9 | MIT |
| design-taste-frontend, taste-copywriting | Leonxlnx/taste-skill | bada7b7 | MIT; fontes OFL e fotos com licença própria |
| scrolltide-ai-studio | scrolltide/ai-studio-skill (0xGoldTooth/ai-studio-skill leva ao mesmo commit) | c8f31ea | MIT; as páginas prontas são © Scrolltide |
| anti-ui-slop, image-to-ui, ui-design, ui-radar, uizze-ui | uizze/uizze (uizze.com) | 6954048 | MIT e Apache 2.0 |
| thinkui | Dionisselami/thinkui (thinkui.xyz) | b94cbdf | MIT (declarada no SKILL.md) |
| thinkui-anti-slop | Dionisselami/thinkui-anti-slop (thinkui.xyz) | ec3b48d | MIT |
| otica-regras-negocio | escrita pelo Jhon | — | — |

Observação: as skills `nextjs`, `tailwind-*` e outras foram escritas para versões anteriores. Neste projeto vale o que está em `node_modules/next/dist/docs/` (Next.js 16.5) e na skill `otica-regras-negocio`.

Ficaram de fora, porque este repositório é público: as nove páginas prontas do Scrolltide (a licença proíbe redistribuir) e a biblioteca de fotos do Taste Skill (66 MB). `bash .claude/skills/baixar-extras.sh` baixa as duas só para uso local; um aviso curto foi acrescentado no `library/INDEX.md` e no `SKILL.md` delas.

`design-taste-frontend` traz um gancho de parada (`scripts/gate.mjs`): ele só age quando existe `.taste-skill/build.json` e não acessa a internet.

As bibliotecas online do Uizze e do ThinkUI pedem conta e chave. A chave nunca vai para este repositório.

As skills de visual são ajuda, não regra: valem primeiro o `CLAUDE.md` e a `otica-regras-negocio` (visual limpo, verde como marca, magenta só para alerta).
