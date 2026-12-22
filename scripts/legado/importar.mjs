#!/usr/bin/env node
// Importa no Supabase os dados convertidos pelo converter.mjs (e envia as fotos ao Storage).
// Pode rodar de novo sem duplicar: usa os mesmos ids (upsert).
//
// Uso:
//   1) node scripts/legado/converter.mjs <pasta-do-export>
//   2) confira <pasta-do-export>/relatorio-conversao.md
//   3) npm run legado:importar -- <pasta-do-export>
//      (lê NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SECRET_KEY do .env.local)
//
// Opção --simular: mostra o que faria, sem gravar nada.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';

const args = process.argv.slice(2);
const simular = args.includes('--simular');
const pasta = args.find((a) => !a.startsWith('--'));
if (!pasta) {
  console.error('Uso: npm run legado:importar -- <pasta-do-export> [--simular]');
  process.exit(1);
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const chave = process.env.SUPABASE_SECRET_KEY;
if (!simular && (!url || !chave)) {
  console.error('Faltam NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SECRET_KEY no .env.local');
  process.exit(1);
}

const dados = JSON.parse(readFileSync(join(pasta, 'legado-normalizado.json'), 'utf8'));
const limpar = (linhas) => linhas.map((l) => Object.fromEntries(Object.entries(l).filter(([k]) => !k.startsWith('_'))));

const ordem = ['clientes', 'ordens_servico', 'os_itens', 'receitas_graus', 'pagamentos'];
for (const t of ordem) console.log(`${t}: ${dados[t].length}`);
console.log(`fotos: ${dados.os_anexos.length}`);
if (simular) {
  console.log('\nSimulação: nada foi gravado.');
  process.exit(0);
}

const sb = createClient(url, chave, { auth: { persistSession: false } });

for (const t of ordem) {
  const linhas = limpar(dados[t]);
  for (let i = 0; i < linhas.length; i += 200) {
    const { error } = await sb.from(t).upsert(linhas.slice(i, i + 200), { onConflict: 'id' });
    if (error) {
      console.error(`Erro em ${t}:`, error.message);
      process.exit(1);
    }
  }
  console.log(`ok ${t}`);
}

for (const a of dados.os_anexos) {
  const arquivo = readFileSync(join(pasta, a._arquivo_local));
  const up = await sb.storage.from('anexos').upload(a.storage_path, arquivo, { contentType: 'image/jpeg', upsert: true });
  if (up.error) {
    console.error(`Erro ao enviar ${a._arquivo_local}:`, up.error.message);
    process.exit(1);
  }
  const { error } = await sb.from('os_anexos').upsert(limpar([a]), { onConflict: 'id' });
  if (error) {
    console.error('Erro em os_anexos:', error.message);
    process.exit(1);
  }
}
console.log('ok fotos');

const { data: seq, error: e2 } = await sb.rpc('sincronizar_numero_os');
if (e2) console.error('Aviso: não ajustei a numeração:', e2.message);
else console.log(`Numeração ajustada; próxima OS depois da ${seq}.`);
console.log('\nImportação concluída.');
