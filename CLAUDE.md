# Gestão da Ótica

Leia `.claude/skills/otica-regras-negocio/SKILL.md` antes de mexer em tabelas, telas ou automações. Responda em português.

- **Este repositório é público.** Nunca grave aqui dados de clientes, fotos, backups ou chaves secretas. Os dados ficam só no Supabase.
- Next.js (App Router) em `src/`, banco em `supabase/migrations/`. Mudança no banco é sempre uma migração nova; todas as que estão na pasta já foram aplicadas no projeto `stodlbyoyrianfciwfsf`.
- O site está em https://gest-o-kappa.vercel.app: merge na `main` publica sozinho. As variáveis ficam na Vercel; no computador, em `.env.local`.
- As migrações foram aplicadas pelo conector do Supabase, com outros números de versão. Não rode `supabase db push`: ele tentaria aplicar tudo de novo. Use o conector, uma migração nova por vez.
- Toda leitura e gravação passa por `src/lib/dados.ts`. Operação crítica é função SQL (RPC).
- Funções internas ficam no esquema `app_private`. Tabela nova precisa de RLS e de `grant`.
- Várias óticas no mesmo banco: toda tabela de dados tem `empresa_id`, com RLS por `app_private.minha_empresa()` e chave estrangeira composta `(id, empresa_id)`. Tabela nova segue o mesmo e ganha teste em `supabase/tests/regras.sql`.
- As telas leem `v_ordens` e `v_clientes`; mudança de etapa é só por `mudar_etapa` (a OS) ou `mudar_etapa_servico` (um serviço; a OS acompanha o mais atrasado). `os_itens.etapa` só vale quando está adiante da OS.
- Conta de ótica só nasce com convite (`criar_convite`, código de uso único conferido no gatilho de `auth.users`) e só entra depois de autorizada (`empresas.ativa`; sem `suspensa_em`, está esperando). O código vai depois do `#` no link e o banco guarda só o sha256.
- Mensalidade das óticas: `app_private.assinaturas` (valor e dia) e `app_private.mensalidades` (uma linha por mês pago ou dispensado; mês sem linha está em aberto). Só o dono do sistema, só pelas RPCs. Atraso nunca suspende sozinho; mês sem acesso não é cobrado.
- `ordens_servico.tipo` separa `grau` de `conserto`. Conserto só tem `aguardando`, `pronto` e `entregue` (o banco recusa as outras); nas telas, a sequência vem de `fluxoDe(tipo)`. OS com lente e conserto juntos é de grau.
- Atualização ao vivo: `useDados(buscar, chave, true)` busca de novo quando `ordens_servico`, `pagamentos` ou `servicos_avulsos` mudam (`aoMudar`, um canal só). Outra tabela só entra com migração na publicação `supabase_realtime`.
- `/oculos#codigo` é a única página sem login: o cliente vê só Confeccionando ou Pronto para retirada. `acompanhar_oculos` é a única função aberta a `anon` e devolve uma palavra; não acrescente nome, número, grau, valor nem ótica. Entregue, cancelada e código errado respondem igual (vazio).
- Marca da ótica: nome, logo e contato ficam em `configuracoes`; o logo, no bucket privado `marcas`, em `{empresa_id}/`. O comprovante (`src/lib/comprovante.ts`) é montado no aparelho e nunca é enviado; não leva receita nem anotações internas.
- `src/lib/legado.ts` converte o backup da página antiga. Os ids são fixos: não mude `idFixo`.
- Regra da loja: OS entregue conta como paga. A entrega oferece receber o saldo; liberar com saldo é a exceção.
- Cópia de segurança: a função `copia` lê sozinha toda tabela de `public` e `app_private`; `copia/google-drive.gs` guarda no Drive do dono e `copia/restaurar.mjs` devolve. Tabela nova precisa de chave primária. Mudou o formato, mude nos dois lados e rode `supabase/tests/copia.mjs`.
- Visual moderno e limpo (`globals.css`): verde é a marca, magenta só para alerta. O dono não quer imitação do talão de papel.
- Peça só o necessário no balcão. Endereço do cliente não é pedido nem mostrado (o dono mandou retirar); as colunas continuam no banco com o que já havia. O que não é essencial fica atrás do botão Mais dados do cliente.
- CPF é o critério principal de cliente: um por ficha ativa em cada ótica (`clientes_cpf_unico`), conferido no gatilho. `buscar_cliente` olha CPF, depois telefone, depois nome; CPF diferente nunca é a mesma pessoa. Nenhuma ficha se junta sozinha: `cpfs_anotados` só mostra o CPF escrito em OS, e a pessoa toca em salvar ou juntar.
- Serviço avulso (`servicos_avulsos`): conserto pago na hora, sem OS e sem ficha. Entra no caixa por `recebimentosEntre`, que soma pagamentos de OS e avulsos.

Verificar: `npm run lint`, `npm run tipos`, `npm test`, `npm run build` e `bash supabase/tests/rodar.sh` (precisa de Postgres 16+).
