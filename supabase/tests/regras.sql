\set ON_ERROR_STOP on
create function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$
begin if c is not true then raise exception 'FALHOU: %', m; end if; raise notice 'ok  %', m; end $$;
create function pg_temp.erra(cmd text, trecho text, m text) returns void language plpgsql as $$
begin
  begin execute cmd; exception when others then
    if sqlerrm ilike '%' || trecho || '%' then raise notice 'ok  %', m; return; end if;
    raise exception 'FALHOU: % (erro inesperado: %)', m, sqlerrm;
  end;
  raise exception 'FALHOU: % (nao deu erro)', m;
end $$;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'dono@teste'), ('00000000-0000-0000-0000-00000000000b', 'intruso@teste');
select pg_temp.ok((select papel = 'dono' and ativo from equipe where email = 'dono@teste'), 'primeira conta vira dono');
select pg_temp.ok((select papel = 'atendente' and not ativo from equipe where email = 'intruso@teste'), 'segunda conta espera liberacao');

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';

select abrir_os('{"numero_os":513,"nome_contato":"José da Silva","telefone":"(21) 98888-7777","previsao_entrega":"2030-01-10","valor_total":300,
 "itens":[{"tipo":"lente","descricao":"Multifocal","valor":300}],"receita":{"od_esf":-1.25,"od_cil":-0.75,"od_eixo":90,"data_receita":"2026-12-01"},"sinal":{"valor":100,"forma":"pix"}}') as os1 \gset
select pg_temp.ok((select saldo_restante = 200 and total_pago = 100 and resumo = 'Multifocal' from v_ordens where id = :'os1'), 'sinal abate do saldo');
select abrir_os('{"nome_receita":"Jose da Silva Souza","telefone":"+55 21 98888-7777","previsao_entrega":"2020-01-10","valor_total":0}') as os2 \gset
select pg_temp.ok((select numero_os = 514 and atrasada from v_ordens where id = :'os2'), 'numero sequencial e OS atrasada');
select pg_temp.ok((select count(*) = 1 and min(nome) = 'Jose da Silva Souza' and min(nome_contato) = 'José da Silva' from clientes), 'mesmo telefone liga ao mesmo cliente e o nome da receita tem prioridade');
select pg_temp.ok(buscar_cliente(null, null, 'JOSE  da silva') is not null, 'acha por nome sem acento');
select pg_temp.ok(buscar_cliente('21911112222', null, 'jose da silva') is null, 'nome igual com telefone diferente nao liga sozinho');
select pg_temp.erra($$select abrir_os('{"numero_os":513,"nome_contato":"X","previsao_entrega":"2030-01-01","valor_total":1}')$$, 'Já existe', 'numero repetido e recusado');
select pg_temp.erra($$select abrir_os('{"nome_contato":"X","valor_total":1}')$$, 'previsão', 'previsao obrigatoria');
select pg_temp.erra($$select abrir_os('{"nome_contato":"X","telefone":"98888777","previsao_entrega":"2030-01-01","valor_total":1}')$$, 'DDD', 'telefone sem DDD e recusado');

select pg_temp.erra(format('select mudar_etapa(%L, %L)', :'os1', 'pronto'), 'uma etapa', 'nao pula etapa');
select mudar_etapa(:'os1', 'laboratorio'), mudar_etapa(:'os1', 'montagem'), mudar_etapa(:'os1', 'pronto');
select pg_temp.erra(format('select mudar_etapa(%L, %L)', :'os1', 'entregue'), 'saldo', 'entrega com saldo avisa');
select pg_temp.erra(format('select registrar_pagamento(%L, 201, %L)', :'os1', 'pix'), 'passa do saldo', 'nao recebe mais que o saldo');
select mudar_etapa(:'os1', 'entregue', null, true);
select pg_temp.ok((select status = 'entregue' and saldo_restante = 200 and entregue_em is not null from v_ordens where id = :'os1'), 'operador pode liberar com saldo');
select mudar_etapa(:'os1', 'pronto');
select mudar_etapa(:'os1', 'entregue', 'dinheiro');
select pg_temp.ok((select saldo_restante = 0 from v_ordens where id = :'os1'), 'receber na entrega zera o saldo');
select pg_temp.erra(format('select mudar_etapa(%L, %L)', :'os1', 'cancelada'), 'Desfaça', 'entregue nao cancela direto');
select pg_temp.ok((select count(*) = 7 from os_eventos where os_id = :'os1'), 'historico de etapas registrado');

select abrir_os('{"nome_contato":"Zé Silva","telefone":"2133334444","previsao_entrega":"2030-01-01","valor_total":50}') as os3 \gset
select cliente_id as dup from ordens_servico where id = :'os3' \gset
select cliente_id as cli from ordens_servico where id = :'os1' \gset
select juntar_clientes(:'dup', :'cli');
select pg_temp.ok((select qtd_os = 3 and total_gasto = 300 and saldo_aberto = 50 and telefone = '21988887777' and observacoes like '%2133334444%Zé Silva%' from v_clientes where id = :'cli'), 'mesclagem leva tudo e guarda o telefone que sobrou');
select pg_temp.ok((select count(*) = 1 from v_clientes), 'cadastro de origem arquivado');
select pg_temp.ok((select ultimo_grau ->> 'od_esf' = '-1.25' from v_clientes), 'ultimo grau no topo da ficha');
reset role;
alter table receitas_graus disable trigger user; update receitas_graus set created_at = now() - interval '2 days'; alter table receitas_graus enable trigger user;
set role authenticated;
select pg_temp.erra('update receitas_graus set od_esf = 0', 'não podem ter o grau', 'grau antigo nao pode ser reescrito');
delete from ordens_servico;
select pg_temp.ok((select count(*) = 3 from ordens_servico), 'OS nunca e apagada');
select mudar_etapa(:'os3', 'cancelada');
select pg_temp.ok((select saldo_aberto = 0 from v_clientes) and proximo_numero_os() = 516, 'cancelada sai do saldo e mantem o numero');
select pg_temp.erra($$select definir_membro('00000000-0000-0000-0000-00000000000a', 'atendente', true)$$, 'pelo menos um dono', 'ultimo dono protegido');

select mudar_etapa(:'os1', 'pronto');
select pg_temp.ok(reservar_aviso_pronto(:'os1') is null, 'aviso automatico desligado nao reserva');
update configuracoes set whatsapp_automatico = true;
select pg_temp.ok(reservar_aviso_pronto(:'os1') is not null, 'aviso automatico reservado');
select pg_temp.ok(reservar_aviso_pronto(:'os1') is null, 'aviso automatico nunca repete');
update whatsapp_logs set status_envio = 'erro';
select pg_temp.ok(reservar_aviso_pronto(:'os1') is not null, 'aviso que falhou pode ser tentado de novo');

create temp table bk as select exportar_backup() as j;
select pg_temp.ok((select (r ->> 'clientes')::int + (r ->> 'ordens_servico')::int + (r ->> 'pagamentos')::int = 0 from (select importar_dados(j) r from bk) x), 'importar o proprio backup nao duplica');
reset role;
truncate clientes, ordens_servico, os_acompanhamentos, os_itens, receitas_graus, pagamentos, os_anexos, os_eventos, whatsapp_logs;
set role authenticated;
select pg_temp.ok((select r ->> 'clientes' = '2' and r ->> 'ordens_servico' = '3' and r ->> 'pagamentos' = '1' and r ->> 'receitas_graus' = '1' from (select importar_dados(j) r from bk) x), 'backup restaura num banco vazio');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.ok((select count(*) = 0 from clientes) and (select count(*) = 0 from v_ordens) and (select count(*) = 1 from equipe), 'conta nao liberada nao ve nada');
select pg_temp.erra($$select abrir_os('{"nome_contato":"X","previsao_entrega":"2030-01-01","valor_total":1}')$$, 'liberada', 'conta nao liberada nao cria OS');
select pg_temp.erra('select exportar_backup()', 'dono', 'so o dono baixa backup');
select pg_temp.erra($$insert into storage.objects (bucket_id, name) values ('anexos', 'os/00000000-0000-0000-0000-000000000001/x.jpg')$$, 'row-level security', 'conta nao liberada nao envia foto');
select pg_temp.erra($$update equipe set ativo = true$$, 'permission denied', 'conta nao libera a si mesma');
reset role;
insert into app_private.donos values ('dona@teste');
select pg_temp.erra($$insert into auth.users (email) values ('esperto@teste')$$, 'convite não vale', 'outro e-mail nao cria conta');
insert into auth.users (email) values ('Dona@teste');
select pg_temp.ok((select papel = 'dono' and ativo from equipe where email = 'Dona@teste'), 'lugar de dono reservado por e-mail');
select pg_temp.erra($$update auth.users set email = 'esperto@teste' where email = 'Dona@teste'$$, 'não muda', 'conta nao troca para outro e-mail');

-- ---------------------------------------------------------------- varias oticas
select id as dona from auth.users where email = 'Dona@teste' \gset
set role authenticated;
set request.jwt.claim.sub = :'dona';
select pg_temp.ok((meu_acesso() ->> 'admin')::boolean, 'dono do sistema reconhecido');
insert into empresas (nome, responsavel, telefone) values ('Ótica Dois', 'Bia', '(21) 97777-6666');
insert into empresas (nome) values ('Ótica Três');
select id as e2 from empresas where nome = 'Ótica Dois' \gset
select id as e3 from empresas where nome = 'Ótica Três' \gset
select pg_temp.ok((select count(*) = 3 and count(*) filter (where tem_conta) = 1 and count(*) filter (where ativa) = 1 and count(convite_vence_em) = 0 from listar_empresas()), 'otica nova nasce sem acesso');
select pg_temp.erra('update empresas set ativa = false where principal', 'própria', 'otica principal nao se suspende');
select pg_temp.erra('delete from empresas', 'permission denied', 'otica nunca e apagada');
select pg_temp.erra('update empresas set principal = true', 'permission denied', 'principal nao muda pela tela');
select criar_convite(:'e2') as velho \gset
select criar_convite(:'e2') as conv2 \gset
select criar_convite(:'e3') as conv3 \gset
select pg_temp.ok((select count(convite_vence_em) = 2 from listar_empresas()), 'painel mostra os convites abertos');
select cancelar_convite(:'e3');
select pg_temp.erra('select criar_convite(id) from empresas where principal', 'não precisa', 'otica principal nao recebe convite');
select pg_temp.erra('select * from app_private.convites', 'permission denied', 'nem o dono le os convites');
update plataforma set contato_nome = 'Suporte', contato_telefone = '21900000000';
reset role;
create function pg_temp.entrar(p_id text, p_email text, p_convite text) returns void language sql as
$$ insert into auth.users (id, email, raw_user_meta_data) values (p_id::uuid, p_email, jsonb_build_object('convite', p_convite)) $$;
select pg_temp.erra($$insert into auth.users (email) values ('bia@dois')$$, 'convite não vale', 'sem convite nao cria conta');
select pg_temp.erra(format('select pg_temp.entrar(gen_random_uuid()::text, %L, %L)', 'bia@dois', :'velho'), 'convite não vale', 'convite novo cancela o antigo');
select pg_temp.erra(format('select pg_temp.entrar(gen_random_uuid()::text, %L, %L)', 'caio@tres', :'conv3'), 'convite não vale', 'convite cancelado');
select pg_temp.entrar('00000000-0000-0000-0000-0000000000b1', 'BIA@dois', :'conv2');
select pg_temp.erra(format('select pg_temp.entrar(gen_random_uuid()::text, %L, %L)', 'outro@dois', :'conv2'), 'convite não vale', 'convite vale uma vez');
select pg_temp.ok(not exists (select 1 from auth.users where raw_user_meta_data ? 'convite') and (select email = 'bia@dois' from empresas where id = :'e2'), 'o e-mail da pessoa vai para o cadastro');
select pg_temp.erra($$update auth.users set email = 'dona@teste' where email = 'BIA@dois'$$, 'não muda', 'otica nao toma o e-mail do dono');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.ok((select (a ->> 'aguardando')::boolean and not (a ->> 'empresa_ativa')::boolean from meu_acesso() a) and (select count(*) = 0 from configuracoes) and (select count(*) = 0 from clientes), 'com conta e sem autorizacao nao ve nada');
select pg_temp.erra($$select abrir_os('{"nome_contato":"X","previsao_entrega":"2030-01-01","valor_total":1}')$$, 'suspenso', 'sem autorizacao nao cria OS');
update empresas set ativa = true;
select pg_temp.ok((select not ativa from empresas), 'otica nao se autoriza');
select pg_temp.erra(format('select criar_convite(%L)', :'e3'), 'Só o dono', 'otica nao cria convite');
select pg_temp.erra(format('select cancelar_convite(%L)', :'e3'), 'Só o dono', 'otica nao cancela convite');
set request.jwt.claim.sub = :'dona';
update empresas set ativa = true where id = :'e2';
select pg_temp.ok((select ativa and suspensa_em is null from empresas where id = :'e2'), 'dono autoriza');
-- esqueceu a senha: convite novo, login novo, mesma otica, nova autorizacao
select criar_convite(:'e2') as conv2 \gset
select criar_convite(:'e3') as conv3 \gset
select pg_temp.ok((select not tem_conta and not ativa and suspensa_em is null from listar_empresas() where id = :'e2'), 'convite novo tira o login antigo so daquela otica');
reset role;
select pg_temp.ok(not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-0000000000b1') and exists (select 1 from auth.users where id = :'dona'), 'so o login antigo sai');
update app_private.convites set vence_em = now() - interval '1 minute' where empresa_id = :'e2';
select pg_temp.erra(format('select pg_temp.entrar(gen_random_uuid()::text, %L, %L)', 'bia@dois', :'conv2'), 'convite não vale', 'convite vencido');
update app_private.convites set vence_em = now() + interval '1 day';
select pg_temp.erra(format('select pg_temp.entrar(gen_random_uuid()::text, %L, %L)', 'bia@dois', :'conv3'), 'Já existe', 'e-mail de uma otica nao entra em outra');
select pg_temp.entrar('00000000-0000-0000-0000-0000000000b2', 'bia@dois', :'conv2');
select pg_temp.entrar('00000000-0000-0000-0000-0000000000c3', 'caio@tres', :'conv3');
set role authenticated;
update empresas set ativa = true;
reset role;
insert into storage.objects (bucket_id, name) values ('anexos', 'os/' || :'os1' || '/a.jpg');

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
select pg_temp.ok((select a ->> 'papel' = 'dono' and (a ->> 'ativo')::boolean and a ->> 'empresa_nome' = 'Ótica Dois' and not (a ->> 'admin')::boolean from meu_acesso() a), 'otica cadastrada entra como dona dela');
select pg_temp.ok((select count(*) = 0 from clientes) and (select count(*) = 0 from ordens_servico) and (select count(*) = 0 from os_itens) and (select count(*) = 0 from receitas_graus)
  and (select count(*) = 0 from pagamentos) and (select count(*) = 0 from os_eventos) and (select count(*) = 0 from v_ordens) and (select count(*) = 0 from v_clientes)
  and (select count(*) = 0 from storage.objects), 'otica nova nao ve nada da outra');
select pg_temp.ok((select count(*) = 1 and min(nome_loja) = 'Ótica Dois' from configuracoes) and (select count(*) = 1 from equipe) and (select count(*) = 1 from empresas), 'ajustes, equipe e cadastro so da propria otica');
select pg_temp.ok(buscar_cliente('21988887777', null, null) is null, 'busca nao acha cliente de outra otica');
select abrir_os('{"numero_os":513,"nome_contato":"José da Silva","telefone":"21988887777","previsao_entrega":"2030-01-10","valor_total":80,"itens":[{"descricao":"Ajuste","valor":80}],"sinal":{"valor":30,"forma":"pix"}}') as osb \gset
select pg_temp.ok((select numero_os = 513 and saldo_restante = 50 from v_ordens) and proximo_numero_os() = 514, 'mesmo numero de OS em oticas diferentes');
select cliente_id as clib from ordens_servico where id = :'osb' \gset
select pg_temp.erra(format('select mudar_etapa(%L, %L)', :'os1', 'laboratorio'), 'não encontrada', 'nao mexe na OS de outra otica');
select pg_temp.erra(format('select mudar_status_os(%L, %L)', :'os1', 'laboratorio'), 'não encontrada', 'nem pela funcao antiga');
select pg_temp.erra(format('select entregar_os(%L)', :'os1'), 'não encontrada', 'nao entrega OS de outra otica');
select pg_temp.erra(format('select registrar_pagamento(%L, 1, %L)', :'os1', 'pix'), 'não encontrada', 'nao recebe em OS de outra otica');
select pg_temp.erra(format('select trocar_cliente(%L, %L)', :'osb', :'cli'), 'não encontrado', 'nao liga cliente de outra otica');
select pg_temp.erra(format('select juntar_clientes(%L, %L)', :'cli', :'clib'), 'não encontrado', 'nao mescla cliente de outra otica');
select pg_temp.erra(format('select registrar_receita(%L, null, %L)', :'cli', '{}'), 'foreign key', 'nao grava receita em cliente de outra otica');
select pg_temp.erra(format('insert into os_itens (os_id, descricao) values (%L, %L)', :'os1', 'x'), 'foreign key', 'nao grava item em OS de outra otica');
select pg_temp.erra(format('update ordens_servico set cliente_id = %L', :'cli'), 'foreign key', 'nao aponta OS para cliente de outra otica');
select pg_temp.erra($$update clientes set empresa_id = '00000000-0000-4000-8000-000000000001'$$, 'row-level security', 'registro nao muda de otica');
select pg_temp.erra($$insert into clientes (nome_contato, empresa_id) values ('x', '00000000-0000-4000-8000-000000000001')$$, 'row-level security', 'nao cria cliente em outra otica');
select pg_temp.erra(format($$insert into storage.objects (bucket_id, name) values ('anexos', 'os/%s/b.jpg')$$, :'os1'), 'row-level security', 'nao envia foto para OS de outra otica');
insert into storage.objects (bucket_id, name) values ('anexos', 'os/' || :'osb' || '/b.jpg');
select pg_temp.ok((select count(*) = 1 from storage.objects), 've so a propria foto');
select pg_temp.erra($$select definir_membro('00000000-0000-0000-0000-00000000000a', 'atendente', false)$$, 'não encontrada', 'nao mexe na equipe de outra otica');
select pg_temp.erra('select * from listar_empresas()', 'dono do sistema', 'otica nao abre o painel');
select pg_temp.erra($$insert into empresas (nome, email) values ('Penetra', 'x@y')$$, 'row-level security', 'otica nao cadastra otica');
update empresas set nome = 'Hackeada'; update plataforma set contato_nome = 'Hackeada';
select pg_temp.ok((select nome = 'Ótica Dois' from empresas) and (select contato_nome = 'Suporte' from plataforma), 'otica nao muda o proprio cadastro nem o contato');
select pg_temp.ok((select jsonb_array_length(b -> 'clientes') = 1 and jsonb_array_length(b -> 'ordens_servico') = 1 and jsonb_array_length(b -> 'pagamentos') = 1 from exportar_backup() b), 'backup leva so a propria otica');
update configuracoes set whatsapp_automatico = true;
select mudar_etapa(:'osb', 'laboratorio'), mudar_etapa(:'osb', 'montagem'), mudar_etapa(:'osb', 'pronto');
select pg_temp.ok(reservar_aviso_pronto(:'osb') is null, 'aviso automatico nao sai pelo numero da otica principal');

set request.jwt.claim.sub = :'dona';
select pg_temp.ok((select count(*) = 3 from ordens_servico) and not exists (select 1 from ordens_servico where id = :'osb') and not exists (select 1 from clientes where id = :'clib') and (select count(*) = 1 from storage.objects)
  and (select count(*) = 1 from configuracoes), 'dono do sistema nao ve os dados das outras oticas');
select pg_temp.erra($$update empresas set email = 'novo@dois' where nome = 'Ótica Dois'$$, 'já criou a conta', 'e-mail de quem ja tem conta nao muda');
reset role;
insert into storage.objects (bucket_id, name) values ('anexos', 'os/' || :'osb' || '/b.jpg');
insert into os_anexos (os_id, storage_path, empresa_id) values (:'osb', 'os/' || :'osb' || '/b.jpg', :'e2');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
create temp table antes as select exportar_backup() - 'gerado_em' as j, (select count(*) from storage.objects) as fotos;
set request.jwt.claim.sub = :'dona';
update empresas set ativa = false where nome = 'Ótica Dois';
select pg_temp.ok((select suspensa_em is not null and tem_conta and convite_vence_em is null from listar_empresas() where id = :'e2'), 'retirar o acesso mantem o login');

set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
select pg_temp.ok((select count(*) = 0 from ordens_servico) and (select count(*) = 0 from v_clientes) and (select count(*) = 0 from pagamentos) and (select count(*) = 0 from configuracoes) and (select count(*) = 0 from storage.objects), 'otica suspensa nao ve mais nada');
select pg_temp.erra($$select abrir_os('{"nome_contato":"X","previsao_entrega":"2030-01-01","valor_total":1}')$$, 'suspenso', 'otica suspensa nao cria OS');
select pg_temp.erra($$insert into clientes (nome_contato) values ('x')$$, 'row-level security', 'otica suspensa nao grava direto na tabela');
select pg_temp.erra('select exportar_backup()', 'dono', 'otica suspensa nao baixa backup');
update empresas set ativa = true;
select pg_temp.ok((select not (a ->> 'empresa_ativa')::boolean and a ->> 'contato_telefone' = '21900000000' from meu_acesso() a), 'suspensa nao se religa e ve o contato');
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c3';
select pg_temp.ok(proximo_numero_os() = 1 and (select count(*) = 1 from configuracoes), 'terceira otica segue normal, com numeracao propria');
set request.jwt.claim.sub = :'dona';
update empresas set ativa = true where nome = 'Ótica Dois';
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
select pg_temp.ok((select count(*) = 1 from v_ordens where saldo_restante = 50), 'religada, tudo volta como estava');
select pg_temp.ok((select j = exportar_backup() - 'gerado_em' and fotos = 2 and fotos = (select count(*) from storage.objects) from antes), 'religada com os mesmos clientes, OS, pagamentos e fotos');
reset role;
-- ---------------------------------------------------------------- cadastro completo e etapa por servico
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c3';
select abrir_os_unica('00000000-0000-0000-0000-00000000f001', '{"nome_receita":"Neide Sampaio","telefone":"21966665555","previsao_entrega":"2030-01-10","valor_total":100,
 "itens":[{"descricao":"Multifocal","valor":80},{"descricao":"Ajuste","valor":20}],"cadastro":{"nome_contato":"Dona Neide","endereco":"Rua A, 1","bairro":"Centro","cidade":"Vila","observacoes":"Armação leve"}}') as osc \gset
select pg_temp.ok((select endereco = 'Rua A, 1' and bairro = 'Centro' and cidade = 'Vila' and nome = 'Neide Sampaio' and nome_contato = 'Dona Neide' and observacoes = 'Armação leve' from v_clientes), 'cadastro completo gravado com a OS');
select pg_temp.ok(abrir_os_unica('00000000-0000-0000-0000-00000000f001', '{"nome_receita":"X","previsao_entrega":"2030-01-10","valor_total":1}') = :'osc' and (select count(*) = 1 from ordens_servico), 'repetir o pedido nao abre outra OS');
select abrir_os_unica('00000000-0000-0000-0000-00000000f002', '{"telefone":"21966665555","previsao_entrega":"2030-01-10","valor_total":1,"cadastro":{"endereco":" ","cidade":"Nova"}}') as osd \gset
select pg_temp.ok((select endereco = 'Rua A, 1' and cidade = 'Nova' from v_clientes), 'campo vazio nao apaga o cadastro');
select id as i1 from os_itens where os_id = :'osc' and ordem = 0 \gset
select id as i2 from os_itens where os_id = :'osc' and ordem = 1 \gset
select pg_temp.ok(mudar_etapa_servico(:'i2', 'pronto') = 'aguardando', 'um servico pronto nao puxa a OS');
select pg_temp.ok((select status = 'aguardando' from v_ordens where id = :'osc') and (select etapa = 'pronto' from os_itens where id = :'i2'), 'um servico pronto nao puxa a OS');
select pg_temp.ok(mudar_etapa_servico(:'i1', 'montagem') = 'montagem', 'a OS segue o servico mais atrasado');
select pg_temp.ok((select etapa is null from os_itens where id = :'i1') and (select etapa = 'pronto' from os_itens where id = :'i2'), 'a OS segue o servico mais atrasado');
select pg_temp.ok(mudar_etapa_servico(:'i1', 'laboratorio') = 'laboratorio', 'voltar um servico nao mexe no outro');
select pg_temp.ok((select etapa = 'pronto' from os_itens where id = :'i2'), 'voltar um servico nao mexe no outro');
select pg_temp.erra(format('select mudar_etapa_servico(%L, %L)', :'i1', 'entregue'), 'inteira', 'servico sozinho nao e entregue');
select editar_os(:'osc', '{"numero_os":1,"aberta_em":"2026-12-22","previsao_entrega":"2030-01-10","valor_total":100,"itens":[{"descricao":"Multifocal","valor":80},{"descricao":"Ajuste","valor":20,"etapa":"pronto"}]}');
select pg_temp.ok((select status = 'laboratorio' from v_ordens where id = :'osc') and (select etapa = 'pronto' from os_itens where os_id = :'osc' and ordem = 1), 'editar a OS guarda a etapa de cada servico');
select editar_os(:'osc', '{"numero_os":1,"aberta_em":"2026-12-22","previsao_entrega":"2030-01-10","valor_total":100,"itens":[{"descricao":"Ajuste","valor":20,"etapa":"pronto"}]}');
select pg_temp.ok((select status = 'pronto' from v_ordens where id = :'osc'), 'tirar o servico atrasado adianta a OS');
select mudar_etapa(:'osc', 'aguardando');
select pg_temp.ok((select bool_and(etapa is null) from os_itens where os_id = :'osc'), 'voltar a OS leva os servicos junto');
select id as i3 from os_itens where os_id = :'osc' \gset
select mudar_etapa(:'osc', 'cancelada');
select pg_temp.erra(format('select mudar_etapa_servico(%L, %L)', :'i3', 'pronto'), 'encerrada', 'OS cancelada nao muda servico');
select pg_temp.ok((select b -> 'clientes' -> 0 ->> 'endereco' = 'Rua A, 1' from exportar_backup() b), 'endereco vai no backup');
create temp table bk3 as select exportar_backup() as j;
reset role;
delete from app_private.operacoes; delete from os_eventos where os_id in (:'osc', :'osd'); delete from ordens_servico where id in (:'osc', :'osd'); delete from clientes where telefone = '21966665555';
set role authenticated;
select importar_dados(j) from bk3;
select pg_temp.ok((select endereco = 'Rua A, 1' and cidade = 'Nova' from v_clientes), 'endereco volta com o backup');
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
select pg_temp.erra(format('select mudar_etapa_servico(%L, %L)', :'i3', 'pronto'), 'não encontrado', 'nao mexe em servico de outra otica');
reset role;
-- ---------------------------------------------------------------- conserto
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c3';
select abrir_os_unica('00000000-0000-0000-0000-00000000f101', '{"tipo":"conserto","nome_receita":"Rui Tavora","previsao_entrega":"2030-01-10","valor_total":40,"itens":[{"descricao":"Solda","valor":30},{"descricao":"Parafuso","valor":10}]}') as con \gset
select abrir_os_unica('00000000-0000-0000-0000-00000000f102', '{"nome_receita":"Rui Tavora","previsao_entrega":"2030-01-10","valor_total":0,"itens":[{"descricao":"Multifocal"}]}') as gra \gset
select pg_temp.ok((select tipo = 'conserto' from v_ordens where id = :'con') and (select tipo = 'grau' from v_ordens where id = :'gra'), 'OS sem tipo e de grau');
select pg_temp.ok((select g.numero_os = c.numero_os + 1 from v_ordens c, v_ordens g where c.id = :'con' and g.id = :'gra'), 'conserto usa a mesma numeracao');
select pg_temp.erra($$select abrir_os('{"tipo":"outro","nome_contato":"X","previsao_entrega":"2030-01-01","valor_total":1}')$$, 'tipo_check', 'tipo desconhecido');
select pg_temp.erra(format('select mudar_etapa(%L, %L)', :'con', 'laboratorio'), 'só tem', 'conserto nao vai ao laboratorio');
select pg_temp.erra(format('select mudar_etapa(%L, %L)', :'con', 'entregue'), 'uma etapa', 'conserto nao pula o pronto');
select id as c1 from os_itens where os_id = :'con' and ordem = 0 \gset
select pg_temp.erra(format('select mudar_etapa_servico(%L, %L)', :'c1', 'montagem'), 'só tem', 'servico de conserto nao vai a montagem');
select pg_temp.ok(mudar_etapa_servico(:'c1', 'pronto') = 'aguardando', 'conserto espera o outro servico');
select mudar_etapa(:'con', 'pronto');
select mudar_etapa(:'con', 'entregue', 'pix');
select pg_temp.ok((select status = 'entregue' and saldo_restante = 0 from v_ordens where id = :'con') and (select sum(valor) = 40 from pagamentos where os_id = :'con'), 'conserto entregue entra no caixa');
select mudar_etapa(:'con', 'pronto');
select mudar_etapa(:'con', 'aguardando');
select pg_temp.erra(format('update ordens_servico set status = %L where id = %L', 'montagem', :'con'), 'tres_etapas', 'nem direto na tabela');
select mudar_etapa(:'gra', 'laboratorio');
select editar_os(:'gra', '{"tipo":"conserto","numero_os":900,"aberta_em":"2026-12-22","previsao_entrega":"2030-01-10","valor_total":0,"itens":[{"descricao":"Haste","etapa":"montagem"}]}');
select pg_temp.ok((select tipo = 'conserto' and status = 'aguardando' from v_ordens where id = :'gra') and (select etapa is null from os_itens where os_id = :'gra'), 'OS que vira conserto volta para aguardando');
select editar_os(:'gra', '{"numero_os":900,"aberta_em":"2026-12-22","previsao_entrega":"2030-01-10","valor_total":0,"itens":[]}');
select pg_temp.ok((select tipo = 'conserto' from v_ordens where id = :'gra'), 'editar sem dizer o tipo nao muda o tipo');
create temp table bk4 as select exportar_backup() as j;
reset role;
delete from app_private.operacoes; delete from os_eventos where os_id in (:'con', :'gra'); delete from ordens_servico where id in (:'con', :'gra');
set role authenticated;
select importar_dados(j) from bk4;
select pg_temp.ok((select count(*) = 2 from v_ordens where tipo = 'conserto'), 'o tipo volta com o backup');
reset role;
-- ---------------------------------------------------------------- mensalidades das oticas
select app_private.dia_da_loja(now()) as hj, date_trunc('month', app_private.dia_da_loja(now())::timestamp)::date as mes \gset
select pg_temp.ok(app_private.vencimento('2027-02-01', 31) = '2027-02-28' and app_private.vencimento('2028-02-01', 30) = '2028-02-29' and app_private.vencimento('2027-01-01', 31) = '2027-01-31', 'dia 31 vira o ultimo dia do mes curto');
set role authenticated;
set request.jwt.claim.sub = :'dona';
select pg_temp.erra('select definir_mensalidade(id, 99, 10) from empresas where principal', 'própria', 'otica principal nao paga');
select pg_temp.erra(format('select definir_mensalidade(%L, 99, 32)', :'e2'), '1 a 31', 'dia invalido');
select pg_temp.erra(format('select definir_mensalidade(%L, 0, 10)', :'e2'), 'valor', 'valor invalido');
select definir_mensalidade(:'e2', 99.90, 1, (:'mes'::date - interval '2 months')::date);
select definir_mensalidade(:'e3', 150, 31, (:'mes'::date + interval '1 month')::date);
select pg_temp.ok((select vence_em = (:'mes'::date - interval '2 months')::date and vencidas between 2 and 3 and abertas_no_mes = 3 and pagas = '[]' from listar_mensalidades() where empresa_id = :'e2'), 'conta os meses vencidos');
select pg_temp.ok((select vencidas = 0 and abertas_no_mes = 0 and vence_em > :'hj'::date from listar_mensalidades() where empresa_id = :'e3'), 'primeira cobranca no mes que vem');
select pg_temp.ok((select count(*) = 2 from listar_mensalidades()) and (select ativa from empresas where id = :'e2'), 'atraso nao suspende sozinho');
select pagar_mensalidade(:'e2', (:'mes'::date - interval '2 months')::date, 99.90, 'pix', :'hj');
select pg_temp.erra(format('select pagar_mensalidade(%L, %L, 99.90, %L, %L)', :'e2', (:'mes'::date - interval '2 months')::date, 'pix', :'hj'), 'já está marcado', 'tocar duas vezes nao paga em dobro');
select pg_temp.erra(format('select pagar_mensalidade(%L, %L, 99.90, %L, %L)', :'e2', :'mes', 'pix', :'hj'), 'mudaram', 'nao pula o mes mais antigo');
select pg_temp.erra(format('select pagar_mensalidade(%L, %L, 99.90, %L, %L)', :'e2', (:'mes'::date - interval '1 month')::date, 'pix', :'hj'::date + 1), 'futuro', 'nao recebe com data futura');
select pg_temp.ok((select vence_em = (:'mes'::date - interval '1 month')::date and jsonb_array_length(pagas) = 1 and pagas -> 0 ->> 'forma' = 'pix' from listar_mensalidades() where empresa_id = :'e2'), 'pago anda para o mes seguinte');
select pagas -> 0 ->> 'id' as pg1 from listar_mensalidades() where empresa_id = :'e2' \gset
select desfazer_mensalidade(:'pg1');
select pg_temp.erra(format('select desfazer_mensalidade(%L)', :'pg1'), 'já foi', 'desfazer uma vez so');
select pg_temp.ok((select vence_em = (:'mes'::date - interval '2 months')::date and pagas = '[]' from listar_mensalidades() where empresa_id = :'e2'), 'desfazer devolve o mes em aberto');
select definir_mensalidade(:'e2', 120, 1, '2020-01-01');
select pg_temp.ok((select valor = 120 and abertas_no_mes = 3 from listar_mensalidades() where empresa_id = :'e2'), 'mudar o valor nao muda o inicio');
select pagar_mensalidade(:'e3', (:'mes'::date + interval '1 month')::date, 150, 'dinheiro', :'hj');
select pg_temp.ok((select competencia = (:'mes'::date + interval '2 months')::date from listar_mensalidades() where empresa_id = :'e3'), 'aceita pagamento adiantado');
-- sem acesso, a conta para; ao voltar, os meses de fora nao viram divida
update empresas set ativa = false where id = :'e2';
reset role;
alter table empresas disable trigger user;
update empresas set suspensa_em = :'mes'::date - interval '40 days' where id = :'e2';
alter table empresas enable trigger user;
set role authenticated;
select pg_temp.ok((select suspensa and vencidas = 1 and abertas_no_mes = 1 from listar_mensalidades() where empresa_id = :'e2'), 'sem acesso a divida nao cresce');
select definir_mensalidade(:'e2', 120, 1);
update empresas set ativa = true where id = :'e2';
select pg_temp.ok((select vencidas = 1 and vence_em = (:'mes'::date - interval '2 months')::date and pagas = '[]' from listar_mensalidades() where empresa_id = :'e2'), 'voltou devendo so o que ja devia');
select definir_mensalidade(:'e3', null, null);
select pg_temp.ok((select valor is null and vence_em is null and jsonb_array_length(pagas) = 1 from listar_mensalidades() where empresa_id = :'e3'), 'parar de cobrar guarda o que foi pago');
select pg_temp.erra('select * from app_private.mensalidades', 'permission denied', 'ninguem le os pagamentos direto');
select pg_temp.erra('select * from app_private.assinaturas', 'permission denied', 'ninguem le as assinaturas direto');
-- nenhuma otica ve ou mexe, nem na propria situacao
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
select pg_temp.erra('select * from listar_mensalidades()', 'Só o dono', 'otica nao ve mensalidades');
select pg_temp.erra(format('select definir_mensalidade(%L, null, null)', :'e2'), 'Só o dono', 'otica nao tira a cobranca');
select pg_temp.erra(format('select pagar_mensalidade(%L, %L, 1, %L, %L)', :'e2', :'mes', 'pix', :'hj'), 'Só o dono', 'otica nao se marca como paga');
select pg_temp.erra(format('select desfazer_mensalidade(%L)', :'pg1'), 'Só o dono', 'otica nao desfaz pagamento');
select pg_temp.erra(format('select * from app_private.meses_em_aberto(%L)', :'e3'), 'permission denied', 'otica nao consulta os meses de outra');
reset role;
-- ---------------------------------------------------------------- acompanhamento pelo cliente
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c3';
select abrir_os_unica('00000000-0000-0000-0000-00000000f201', '{"nome_receita":"Lia Moura","previsao_entrega":"2030-01-10","valor_total":0,"itens":[{"descricao":"Multifocal"}]}') as aco \gset
select abrir_os_unica('00000000-0000-0000-0000-00000000f202', '{"nome_receita":"Lia Moura","previsao_entrega":"2030-01-10","valor_total":0,"itens":[{"descricao":"Antirreflexo"}]}') as aco2 \gset
select codigo_da_os(:'aco') as cod \gset
select pg_temp.ok(:'cod' ~ '^[A-Za-z0-9]{22}$' and codigo_da_os(:'aco') = :'cod', 'o codigo da OS e sempre o mesmo');
select pg_temp.ok(codigo_da_os(:'aco2') <> :'cod', 'cada OS tem o seu codigo');
select pg_temp.erra(format('insert into os_acompanhamentos (os_id, codigo) values (%L, %L)', :'aco', '1'), 'permission denied', 'ninguem escolhe o codigo');
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
select pg_temp.erra(format('select codigo_da_os(%L)', :'aco'), 'não encontrada', 'outra otica nao gera codigo');
select pg_temp.ok((select count(*) = 0 from os_acompanhamentos where os_id = :'aco'), 'nem ve o codigo');
set role anon;
set request.jwt.claim.sub = '';
select pg_temp.ok(acompanhar_oculos(:'cod') = 'confeccionando', 'visitante com o codigo ve confeccionando');
select pg_temp.ok(acompanhar_oculos('x') is null and acompanhar_oculos('') is null and acompanhar_oculos(null) is null, 'codigo errado nao diz nada');
select pg_temp.erra('select * from public.os_acompanhamentos', 'permission denied', 'visitante nao lista os codigos');
select pg_temp.erra(format('select public.codigo_da_os(%L)', :'aco'), 'permission denied', 'visitante nao gera codigo');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c3';
select mudar_etapa(:'aco', 'laboratorio');
select pg_temp.ok(acompanhar_oculos(:'cod') = 'confeccionando', 'laboratorio aparece como confeccionando');
select mudar_etapa(:'aco', 'montagem');
select pg_temp.ok(acompanhar_oculos(:'cod') = 'confeccionando', 'montagem aparece como confeccionando');
select mudar_etapa(:'aco', 'pronto');
select pg_temp.ok(acompanhar_oculos(:'cod') = 'pronto', 'pronto aparece como pronto');
select mudar_etapa(:'aco', 'entregue');
select pg_temp.ok(acompanhar_oculos(:'cod') is null, 'entregue encerra o link');
select mudar_etapa(:'aco', 'pronto');
select pg_temp.ok(acompanhar_oculos(:'cod') = 'pronto', 'desfazer a entrega reabre o link');
select codigo_da_os(:'aco2') as cod2 \gset
select mudar_etapa(:'aco2', 'cancelada');
select pg_temp.ok(acompanhar_oculos(:'cod2') is null, 'cancelada encerra o link');
reset role;
-- ---------------------------------------------------------------- marca da otica
select id as e1 from empresas where principal \gset
select empresa_id as e3 from equipe where user_id = '00000000-0000-0000-0000-0000000000c3' \gset
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c3';
insert into storage.objects (bucket_id, name) values ('marcas', :'e3' || '/00000000-0000-4000-8000-0000000000aa.png');
update configuracoes set logo_path = :'e3' || '/00000000-0000-4000-8000-0000000000aa.png', contato_loja = 'Rua A, 1' where empresa_id = :'e3';
select pg_temp.ok((select logo_path is not null and contato_loja = 'Rua A, 1' from configuracoes), 'dono grava a propria marca');
select pg_temp.erra(format('update configuracoes set logo_path = %L where empresa_id = %L', :'e1' || '/00000000-0000-4000-8000-0000000000aa.png', :'e3'), 'logo_da_otica', 'logo nao aponta para outra otica');
select pg_temp.erra(format($$insert into storage.objects (bucket_id, name) values ('marcas', '%s/x.png')$$, :'e1'), 'row-level security', 'nao envia logo para outra otica');
update configuracoes set nome_loja = 'Invadida', logo_path = null where empresa_id <> :'e3';
set request.jwt.claim.sub = :'dona';
select pg_temp.ok((select nome_loja <> 'Invadida' and logo_path is null from configuracoes) and (select count(*) = 0 from storage.objects where bucket_id = 'marcas'), 'uma otica nao ve nem muda a marca da outra');
delete from storage.objects where bucket_id = 'marcas';
reset role;
select pg_temp.ok((select count(*) = 1 from storage.objects where bucket_id = 'marcas'), 'nem apaga o logo da outra');
update equipe set papel = 'atendente' where user_id = '00000000-0000-0000-0000-0000000000c3';
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c3';
update configuracoes set logo_path = null; delete from storage.objects where bucket_id = 'marcas';
select pg_temp.ok((select logo_path is not null from configuracoes) and (select count(*) = 1 from storage.objects where bucket_id = 'marcas'), 'atendente ve a marca, mas nao muda');
select pg_temp.erra(format($$insert into storage.objects (bucket_id, name) values ('marcas', '%s/y.png')$$, :'e3'), 'row-level security', 'atendente nao envia logo');
reset role;
update equipe set papel = 'dono' where user_id = '00000000-0000-0000-0000-0000000000c3';
update empresas set ativa = false where id = :'e3';
set role authenticated;
select pg_temp.ok((select count(*) = 0 from storage.objects) and (select count(*) = 0 from configuracoes), 'otica suspensa nao le o logo');
reset role;
update empresas set ativa = true where id = :'e3';
select pg_temp.ok((select not public from storage.buckets where id = 'marcas'), 'logos fora de endereco publico');
-- ---------------------------------------------------------------- CPF e servico avulso (CPFs inventados)
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c3';
select pg_temp.ok(app_private.cpf_valido('52998224725') and app_private.cpf_valido('11144477735') and not app_private.cpf_valido('52998224724')
  and not app_private.cpf_valido('11111111111') and not app_private.cpf_valido('5299822472'), 'confere os digitos do CPF');
select abrir_os('{"tipo":"conserto","nome_receita":"Vera Cruz","telefone":"21955554444","cpf":"529.982.247-25","previsao_entrega":"2030-01-10","valor_total":40,"sinal":{"valor":40,"forma":"pix"}}') as cp1 \gset
select cliente_id as vera from ordens_servico where id = :'cp1' \gset
select abrir_os('{"nome_receita":"Vera C. Lima","telefone":"21944443333","cpf":"52998224725","previsao_entrega":"2030-01-10","valor_total":100,"sinal":{"valor":60,"forma":"pix"}}') as cp2 \gset
select pg_temp.ok((select cliente_id = :'vera' from ordens_servico where id = :'cp2'), 'mesmo CPF cai na mesma ficha, com outro nome e telefone');
select pg_temp.ok((select cpf = '52998224725' and total_gasto = 100 and gasto_consertos = 40 and saldo_aberto = 40 from v_clientes where id = :'vera'), 'ficha mostra o gasto total e o gasto em consertos');
select pg_temp.ok(buscar_cliente('21955554444', null, null, '111.444.777-35') is null, 'telefone da familia com outro CPF e outra pessoa');
select pg_temp.ok(buscar_cliente('21955554444', null, null) = :'vera', 'sem CPF, o telefone continua valendo');
select pg_temp.erra(format($$select abrir_os('{"cliente_id":"%s","cpf":"11144477735","previsao_entrega":"2030-01-10","valor_total":1}')$$, :'vera'), 'diferente', 'nao troca o CPF da ficha ao abrir OS');
select pg_temp.erra($$select abrir_os('{"criar_novo":true,"nome_receita":"Vera","cpf":"52998224725","previsao_entrega":"2030-01-10","valor_total":1}')$$, 'já está na ficha de Vera Cruz', 'nao cria segunda ficha com o mesmo CPF');
select pg_temp.erra($$select abrir_os('{"nome_receita":"Erro","cpf":"52998224724","previsao_entrega":"2030-01-10","valor_total":1}')$$, 'não existe', 'CPF errado e recusado');
-- CPF anotado na OS
select abrir_os('{"criar_novo":true,"nome_receita":"Verinha","previsao_entrega":"2030-01-10","valor_total":0,"observacoes":"cliente CPF 529.982.247-25"}') as cp3 \gset
select abrir_os('{"criar_novo":true,"nome_receita":"Ciro Paz","previsao_entrega":"2030-01-10","valor_total":0,"itens":[{"descricao":"Solda cpf: 11144477735"}]}') as cp4 \gset
select abrir_os('{"criar_novo":true,"nome_receita":"So Telefone","previsao_entrega":"2030-01-10","valor_total":0,"observacoes":"recado 52998224725, CPF 529.982.247-24"}') as cp5 \gset
select cliente_id as verinha from ordens_servico where id = :'cp3' \gset
select cliente_id as ciro from ordens_servico where id = :'cp4' \gset
select pg_temp.ok((select count(*) = 2 from cpfs_anotados()), 'acha so CPF valido e escrito como CPF');
select pg_temp.ok((select ficha_id = :'vera' and ficha_nome = 'Vera Cruz' from cpfs_anotados() where cliente_id = :'verinha'), 'aponta a ficha que ja tem o CPF');
select pg_temp.ok((select ficha_id is null and cpf = '11144477735' from cpfs_anotados() where cliente_id = :'ciro'), 'CPF sem ficha aparece para salvar');
select pg_temp.erra(format('update clientes set cpf = %L where id = %L', '529.982.247-25', :'verinha'), 'já está na ficha', 'editar tambem nao repete o CPF');
update clientes set cpf = '111.444.777-35' where id = :'ciro';
select pg_temp.ok((select cpf = '11144477735' from v_clientes where id = :'ciro') and (select count(*) = 1 from cpfs_anotados()), 'CPF salvo sem pontos e sai da lista');
select pg_temp.erra(format('select juntar_clientes(%L, %L)', :'ciro', :'vera'), 'duas pessoas', 'CPFs diferentes nao se juntam');
select juntar_clientes(:'verinha', :'vera');
select pg_temp.ok((select qtd_os = 3 and cpf = '52998224725' from v_clientes where id = :'vera') and (select mesclado_em_id = :'vera' and deleted_at is not null from clientes where id = :'verinha'), 'juntar leva as OS e arquiva a repetida');
-- o CPF da origem passa para o destino que nao tinha
select cliente_id as semcpf from ordens_servico where id = :'cp5' \gset
select juntar_clientes(:'ciro', :'semcpf');
select pg_temp.ok((select cpf = '11144477735' from v_clientes where id = :'semcpf'), 'CPF passa para a ficha que fica');
select pg_temp.erra(format('update clientes set deleted_at = null where id = %L', :'ciro'), 'já está na ficha', 'ficha arquivada nao volta com CPF repetido');
-- avulso
select registrar_avulso('00000000-0000-0000-0000-00000000fa01', ' Téo ', 'Limpar lentes', 15, 'dinheiro') as av \gset
select registrar_avulso(:'av', 'Téo', 'Limpar lentes', 15, 'dinheiro');
select pg_temp.ok((select count(*) = 1 and min(nome) = 'Téo' and min(valor) = 15 from servicos_avulsos), 'avulso gravado uma vez so');
select pg_temp.ok((select count(*) = 0 from v_clientes where nome = 'Téo'), 'avulso nao cria ficha');
select pg_temp.erra($$select registrar_avulso(gen_random_uuid(), '', 'Solda', 10, 'pix')$$, 'nome', 'avulso pede o nome');
select pg_temp.erra($$select registrar_avulso(gen_random_uuid(), 'A', ' ', 10, 'pix')$$, 'foi feito', 'avulso pede o servico');
select pg_temp.erra($$select registrar_avulso(gen_random_uuid(), 'A', 'Solda', 0, 'pix')$$, 'maior que zero', 'avulso pede o valor');
select pg_temp.erra('update servicos_avulsos set valor = 1', 'permission denied', 'avulso nao se edita por fora');
-- backup
create temp table bkc as select exportar_backup() as j;
select pg_temp.ok((select jsonb_array_length(j -> 'servicos_avulsos') = 1 from bkc), 'avulso vai no backup');
delete from servicos_avulsos;
select importar_dados(j) from bkc;
select pg_temp.ok((select count(*) = 1 from servicos_avulsos) and (select count(*) = 1 from v_clientes where cpf = '52998224725'), 'avulso volta e a ficha nao duplica');
select importar_dados(jsonb_build_object('versao', 1, 'ordens_servico', '[]'::jsonb, 'clientes',
  '[{"id":"00000000-0000-0000-0000-00000000fc01","nome_receita":"Vera de outro arquivo","cpf":"52998224725"}]'::jsonb));
select pg_temp.ok((select cpf is null from v_clientes where id = '00000000-0000-0000-0000-00000000fc01')
  and (select ficha_id = :'vera' from cpfs_anotados() where cliente_id = '00000000-0000-0000-0000-00000000fc01'), 'CPF repetido na importacao vira sugestao de juntar');
-- outra otica e atendente
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
select pg_temp.ok((select count(*) = 0 from servicos_avulsos) and (select count(*) = 0 from cpfs_anotados()) and buscar_cliente(null, null, null, '52998224725') is null, 'outra otica nao ve avulso nem CPF');
select abrir_os('{"nome_receita":"Vera Cruz","cpf":"52998224725","previsao_entrega":"2030-01-10","valor_total":0}') as cpo \gset
select pg_temp.ok((select count(*) = 1 from v_clientes where cpf = '52998224725'), 'a mesma pessoa pode ser cliente de duas oticas');
delete from servicos_avulsos;
reset role;
update equipe set papel = 'atendente' where user_id = '00000000-0000-0000-0000-0000000000c3';
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c3';
delete from servicos_avulsos;
select pg_temp.ok((select count(*) = 1 from servicos_avulsos), 'atendente registra, mas nao apaga avulso');
reset role;
update equipe set papel = 'dono' where user_id = '00000000-0000-0000-0000-0000000000c3';
set role anon;
select pg_temp.erra('select * from public.servicos_avulsos', 'permission denied', 'visitante nao ve avulsos');
select pg_temp.erra('select * from public.cpfs_anotados()', 'permission denied', 'visitante nao ve CPF');
reset role;
-- toda tabela da API com RLS, e toda tabela de dados com a otica
select pg_temp.ok(not exists (select 1 from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity), 'RLS ligado em todas as tabelas');
set role anon;
select pg_temp.erra('select * from public.clientes', 'permission denied', 'visitante sem acesso');
select pg_temp.erra('select public.proximo_numero_os()', 'permission denied', 'visitante nao chama funcoes');

select pg_temp.erra('select * from public.empresas', 'permission denied', 'visitante nao ve oticas');
select pg_temp.erra('select public.meu_acesso()', 'permission denied', 'visitante nao consulta acesso');
select pg_temp.erra('select * from public.listar_mensalidades()', 'permission denied', 'visitante nao ve mensalidades');
select pg_temp.erra('select * from copia_antes_das_oticas.clientes', 'permission denied', 'visitante nao le a copia');
set role authenticated;
select pg_temp.erra('select * from copia_antes_das_oticas.clientes', 'permission denied', 'nem quem esta logado');
