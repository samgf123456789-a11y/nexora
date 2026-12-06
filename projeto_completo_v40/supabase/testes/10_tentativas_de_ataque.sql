\set ON_ERROR_STOP off
\pset format unaligned
\pset tuples_only on
-- dados de preparação (como administrador)
insert into auth.users(id,email) values ('aaaaaaaa-0000-0000-0000-00000000000a','a@teste'),('bbbbbbbb-0000-0000-0000-00000000000b','b@teste');
insert into oportunidades(numero_controle_pncp,objeto,uf) values ('op-1','cadeira','SP');
insert into favoritos(usuario_id,numero_controle_pncp) values ('bbbbbbbb-0000-0000-0000-00000000000b','op-1');
insert into buscas_salvas(usuario_id,nome,filtros) values ('bbbbbbbb-0000-0000-0000-00000000000b','busca do B','{}');

\echo === ANÔNIMO (visitante sem login)
set role anon; select set_config('request.jwt.claim.sub','',false);
\echo [esperado: 1] ler oportunidades:
select count(*) from oportunidades;
\echo [esperado: ERRO] inserir oportunidade falsa:
insert into oportunidades(numero_controle_pncp,objeto) values ('falsa','x');
\echo [esperado: ERRO] apagar oportunidades:
delete from oportunidades;
\echo [esperado: ERRO] atualizar oportunidades:
update oportunidades set objeto='hackeado';
\echo [esperado: 0] ver perfis:
select count(*) from perfis;
\echo [esperado: ERRO] criar perfil:
insert into perfis(id) values ('aaaaaaaa-0000-0000-0000-00000000000a');
\echo [esperado: 1] ver resumo (visão pública):
select count(*)>=0 from resumo_geral;
reset role;

\echo === USUÁRIO A (logado)
set role authenticated; select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-00000000000a',false);
\echo [esperado: 1] ver o próprio perfil:
select count(*) from perfis;
\echo [esperado: UPDATE 1] mudar o próprio perfil (tipo, razão):
update perfis set tipo='empresa', razao_social='Minha Loja' where id=auth.uid();
\echo [esperado: ERRO] SE DAR O PLANO PAGO (update):
update perfis set plano='premium' where id=auth.uid();
\echo [esperado: ERRO] SE DAR O PLANO PAGO (insert/upsert):
insert into perfis(id,plano) values (auth.uid(),'premium') on conflict (id) do update set plano=excluded.plano;
\echo [esperado: ok] upsert como o site faz (merge-duplicates, com id na lista):
insert into perfis(id,tipo,razao_social,cnpj,ufs_interesse,categorias_interesse,palavras_chave,valor_min,valor_max)
 values (auth.uid(),'empresa','Loja A','12345678000199','{SP}','{mobiliario}','{cadeira}',null,null)
 on conflict (id) do update set id=excluded.id,tipo=excluded.tipo,razao_social=excluded.razao_social,cnpj=excluded.cnpj,ufs_interesse=excluded.ufs_interesse,categorias_interesse=excluded.categorias_interesse,palavras_chave=excluded.palavras_chave,valor_min=excluded.valor_min,valor_max=excluded.valor_max;
\echo [esperado: ERRO] roubar a linha de B (mudar id para o de B):
update perfis set id='bbbbbbbb-0000-0000-0000-00000000000b' where id=auth.uid();
\echo [esperado: ERRO] criar perfil em nome de B:
insert into perfis(id) values ('bbbbbbbb-0000-0000-0000-00000000000b');
\echo [esperado: UPDATE 0] alterar perfil de B:
update perfis set razao_social='invadido' where id='bbbbbbbb-0000-0000-0000-00000000000b';
\echo [esperado: DELETE 0] apagar perfil de B:
delete from perfis where id='bbbbbbbb-0000-0000-0000-00000000000b';
\echo [esperado: 0] ver favoritos de B:
select count(*) from favoritos;
\echo [esperado: 0] ver buscas salvas de B:
select count(*) from buscas_salvas;
\echo [esperado: ERRO] gravar favorito em nome de B:
insert into favoritos(usuario_id,numero_controle_pncp) values ('bbbbbbbb-0000-0000-0000-00000000000b','op-1');
\echo [esperado: ERRO] apagar oportunidades:
delete from oportunidades;
\echo [esperado: ERRO] inserir oportunidade:
insert into oportunidades(numero_controle_pncp,objeto) values ('falsa2','x');
\echo [esperado: ERRO] razão social gigante (201+ caracteres):
update perfis set razao_social=repeat('x',500) where id=auth.uid();
\echo [esperado: ERRO] busca salva com nome gigante:
insert into buscas_salvas(usuario_id,nome,filtros) values (auth.uid(),repeat('x',300),'{}');
\echo [esperado: ERRO] busca salva com filtros gigantes:
insert into buscas_salvas(usuario_id,nome,filtros) values (auth.uid(),'ok',jsonb_build_object('x',repeat('y',9000)));
\echo [esperado: ok] busca salva normal:
insert into buscas_salvas(usuario_id,nome,filtros) values (auth.uid(),'minha busca','{"uf":"SP"}');
\echo [esperado: ERRO] ler a tabela de usuários do sistema (auth.users):
select count(*) from auth.users;
reset role;

\echo === CONFERÊNCIA FINAL (como administrador): plano de A e B continuam 'gratis'?
select id, plano, razao_social from perfis order by id;
\echo === EXTRA: CNPJ
set role authenticated; select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-00000000000a',false);
\echo [esperado: ERRO] CNPJ com letras/formato errado:
update perfis set cnpj='<script>alert(1)</script>' where id=auth.uid();
\echo [esperado: UPDATE 1] CNPJ só dígitos:
update perfis set cnpj='12345678000199' where id=auth.uid();
reset role;
\echo === EXTRA: alertas por e-mail
set role authenticated; select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-00000000000a',false);
\echo [esperado: UPDATE 1] ligar o próprio alerta:
update perfis set alerta_email=true where id=auth.uid();
\echo [esperado: ERRO] ler o registro de alertas enviados:
select * from alertas_enviados;
\echo [esperado: ERRO] escrever no registro de alertas:
insert into alertas_enviados (usuario_id, oportunidade_id) values (auth.uid(), 'x');
\echo [esperado: ERRO] continuar sem poder mudar o próprio plano:
update perfis set plano='premium' where id=auth.uid();
reset role;
set role anon;
\echo [esperado: ERRO] visitante sem login lendo o registro de alertas:
select * from alertas_enviados;
reset role;
\echo === EXTRA 2: favoritas e novos filtros
set role authenticated; select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-00000000000a',false);
\echo [esperado: INSERT 0 1] salvar uma favorita própria:
insert into favoritas (oportunidade_id, etapa) values ('12345678000190-1-000001/2026', 'interesse');
\echo [esperado: ERRO] salvar favorita em nome de outra pessoa:
insert into favoritas (usuario_id, oportunidade_id) values ('bbbbbbbb-0000-0000-0000-00000000000b', '12345678000190-1-000002/2026');
\echo [esperado: ERRO] etapa inventada:
insert into favoritas (oportunidade_id, etapa) values ('12345678000190-1-000003/2026', 'hackeada');
\echo [esperado: ERRO] anotação gigante:
insert into favoritas (oportunidade_id, nota) values ('12345678000190-1-000004/2026', repeat('x', 501));
\echo [esperado: UPDATE 1] mudar a etapa da própria favorita:
update favoritas set etapa='enviada', atualizado_em=now() where oportunidade_id='12345678000190-1-000001/2026';
\echo [esperado: ERRO] mover a favorita para outra pessoa:
update favoritas set usuario_id='bbbbbbbb-0000-0000-0000-00000000000b';
\echo [esperado: UPDATE 1] gravar filtros finos no próprio perfil:
update perfis set palavras_excluir=array['usado'], cidades=array['fortaleza'], modalidades=array[6], prazo_min_dias=3, frequencia='diario' where id=auth.uid();
\echo [esperado: ERRO] frequência inventada:
update perfis set frequencia='a cada segundo' where id=auth.uid();
\echo [esperado: ERRO] prazo mínimo absurdo:
update perfis set prazo_min_dias=9999 where id=auth.uid();
\echo [esperado: ERRO] cliente mexer no controle de envio (ultimo_resumo_em):
update perfis set ultimo_resumo_em=now() where id=auth.uid();
reset role;
set role anon;
\echo [esperado: ERRO] visitante lendo favoritas:
select * from favoritas;
reset role;
\echo [esperado: 0] outra pessoa não vê as favoritas de A:
set role authenticated; select set_config('request.jwt.claim.sub','bbbbbbbb-0000-0000-0000-00000000000b',false);
select count(*) from favoritas;
reset role;

\echo === EXTRA 3: assinatura (Asaas)
insert into assinaturas(usuario_id, asaas_customer_id, asaas_subscription_id, documento_hash) values ('bbbbbbbb-0000-0000-0000-00000000000b','cus_b','sub_b','hashb');
insert into perfis(id) values ('aaaaaaaa-0000-0000-0000-00000000000a') on conflict do nothing;
set role authenticated; select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-00000000000a',false);
\echo [esperado: ERRO] cliente se dar o plano pago:
update perfis set plano='premium' where id=auth.uid();
\echo [esperado: ERRO] cliente estender a validade do plano:
update perfis set plano_ate=now()+interval '10 years' where id=auth.uid();
\echo [esperado: ERRO] cliente criar assinatura de si mesmo:
insert into assinaturas(usuario_id, asaas_customer_id, asaas_subscription_id, documento_hash) values (auth.uid(),'x','y','z');
\echo [esperado: 0] cliente A vendo a assinatura de B:
select count(*) from assinaturas;
\echo [esperado: ERRO] ler os códigos do Asaas (coluna sem permissão):
select asaas_subscription_id from assinaturas;
\echo [esperado: ERRO] cliente lendo eventos de pagamento:
select * from eventos_pagamento;
reset role;
set role anon;
\echo [esperado: ERRO] visitante lendo assinaturas:
select * from assinaturas;
reset role;
