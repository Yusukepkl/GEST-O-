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
select pg_temp.ok((select papel = 'admin' and ativo from perfis where email = 'dono@teste'), 'primeira conta vira admin');
select pg_temp.ok((select papel = 'operador' and not ativo from perfis where email = 'intruso@teste'), 'segunda conta espera liberacao');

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

select pg_temp.erra(format('select mudar_status(%L, %L)', :'os1', 'pronto'), 'uma etapa', 'nao pula etapa');
select mudar_status(:'os1', 'laboratorio'), mudar_status(:'os1', 'montagem'), mudar_status(:'os1', 'pronto');
select pg_temp.erra(format('select mudar_status(%L, %L)', :'os1', 'entregue'), 'saldo', 'entrega com saldo avisa');
select pg_temp.erra(format('select registrar_pagamento(%L, 201, %L)', :'os1', 'pix'), 'passa do saldo', 'nao recebe mais que o saldo');
select mudar_status(:'os1', 'entregue', null, true);
select pg_temp.ok((select status = 'entregue' and saldo_restante = 200 and entregue_em is not null from v_ordens where id = :'os1'), 'operador pode liberar com saldo');
select mudar_status(:'os1', 'pronto');
select mudar_status(:'os1', 'entregue', 'dinheiro');
select pg_temp.ok((select saldo_restante = 0 from v_ordens where id = :'os1'), 'receber na entrega zera o saldo');
select pg_temp.erra(format('select mudar_status(%L, %L)', :'os1', 'cancelada'), 'Desfaça', 'entregue nao cancela direto');
select pg_temp.ok((select count(*) = 7 from os_eventos where os_id = :'os1'), 'historico de etapas registrado');

select abrir_os('{"nome_contato":"Zé Silva","telefone":"2133334444","previsao_entrega":"2030-01-01","valor_total":50}') as os3 \gset
select cliente_id as dup from ordens_servico where id = :'os3' \gset
select cliente_id as cli from ordens_servico where id = :'os1' \gset
select mesclar_clientes(:'dup', :'cli');
select pg_temp.ok((select qtd_os = 3 and total_gasto = 350 and saldo_aberto = 50 and telefone = '21988887777' and observacoes like '%2133334444%Zé Silva%' from v_clientes where id = :'cli'), 'mesclagem leva tudo e guarda o telefone que sobrou');
select pg_temp.ok((select count(*) = 1 from v_clientes), 'cadastro de origem arquivado');
select pg_temp.ok((select ultimo_grau ->> 'od_esf' = '-1.25' from v_clientes), 'ultimo grau no topo da ficha');
select pg_temp.erra('update receitas_graus set od_esf = 0', 'permission denied', 'grau antigo nao pode ser reescrito');
select pg_temp.erra('delete from ordens_servico', 'permission denied', 'OS nunca e apagada');
select mudar_status(:'os3', 'cancelada');
select pg_temp.ok((select saldo_aberto = 0 from v_clientes) and proximo_numero() = 516, 'cancelada sai do saldo e mantem o numero');
select pg_temp.erra($$update perfis set papel = 'operador' where email = 'dono@teste'$$, 'pelo menos um administrador', 'ultimo admin protegido');

select mudar_status(:'os1', 'pronto');
select pg_temp.ok(reservar_aviso_pronto(:'os1') is null, 'aviso automatico desligado nao reserva');
update configuracoes set whatsapp_automatico = true;
select pg_temp.ok(reservar_aviso_pronto(:'os1') is not null, 'aviso automatico reservado');
select pg_temp.ok(reservar_aviso_pronto(:'os1') is null, 'aviso automatico nunca repete');
update whatsapp_logs set status_envio = 'falhou';
select pg_temp.ok(reservar_aviso_pronto(:'os1') is not null, 'aviso que falhou pode ser tentado de novo');

create temp table bk as select exportar_dados() as j;
select pg_temp.ok((select (r ->> 'clientes')::int + (r ->> 'ordens_servico')::int + (r ->> 'pagamentos')::int = 0 from (select importar_dados(j) r from bk) x), 'importar o proprio backup nao duplica');
reset role;
truncate clientes, ordens_servico, os_itens, receitas_graus, pagamentos, os_anexos, os_eventos, whatsapp_logs;
set role authenticated;
select pg_temp.ok((select r ->> 'clientes' = '2' and r ->> 'ordens_servico' = '3' and r ->> 'pagamentos' = '2' and r ->> 'receitas_graus' = '1' from (select importar_dados(j) r from bk) x), 'backup restaura num banco vazio');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.ok((select count(*) = 0 from clientes) and (select count(*) = 0 from v_ordens) and (select count(*) = 1 from perfis), 'conta nao liberada nao ve nada');
select pg_temp.erra($$select abrir_os('{"nome_contato":"X","previsao_entrega":"2030-01-01","valor_total":1}')$$, 'liberada', 'conta nao liberada nao cria OS');
select pg_temp.erra('select exportar_dados()', 'administrador', 'so admin baixa backup');
select pg_temp.erra($$insert into storage.objects (bucket_id, name) values ('anexos', 'x')$$, 'row-level security', 'conta nao liberada nao envia foto');
update perfis set ativo = true, papel = 'admin';
select pg_temp.ok((select not ativo from perfis), 'conta nao libera a si mesma');
set role anon;
select pg_temp.erra('select * from public.clientes', 'permission denied', 'visitante sem acesso');
select pg_temp.erra('select public.proximo_numero()', 'permission denied', 'visitante nao chama funcoes');
