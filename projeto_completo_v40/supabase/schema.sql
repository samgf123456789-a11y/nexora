-- Avanço Licitações — esquema do banco (PostgreSQL / Supabase)
-- Execute no SQL Editor do Supabase.

create extension if not exists unaccent;
create extension if not exists pg_trgm;

-- ---------------------------------------------------------------
-- Oportunidades coletadas do PNCP
-- ---------------------------------------------------------------
create table if not exists oportunidades (
  numero_controle_pncp   text primary key,
  numero_compra          text,
  ano_compra             int,
  processo               text,
  modalidade_id          int,
  modalidade_nome        text,
  situacao_nome          text,
  objeto                 text not null,
  informacao_complementar text,
  srp                    boolean,
  valor_estimado         numeric(18,2),
  valor_homologado       numeric(18,2),
  data_abertura_proposta timestamptz,
  data_encerramento_proposta timestamptz,
  data_publicacao        date,
  data_atualizacao       timestamptz,
  orgao_cnpj             text,
  orgao_nome             text,
  esfera                 text,           -- F, E, M, D
  uf                     char(2),
  municipio              text,
  codigo_ibge            text,
  categoria              text,           -- escritorio_papelaria, mobiliario, informatica_impressao, outros
  subcategorias          text[] default '{}',
  tipo                   text,           -- produtos, servicos, obras (inferido do texto)
  palavras_encontradas   text[] default '{}',
  link_pncp              text,
  link_origem            text,
  coletado_em            timestamptz default now()
);

create index if not exists idx_oport_uf        on oportunidades (uf);
create index if not exists idx_oport_categoria on oportunidades (categoria);
create index if not exists idx_oport_tipo      on oportunidades (tipo);
create index if not exists idx_oport_prazo     on oportunidades (data_encerramento_proposta);
create index if not exists idx_oport_valor     on oportunidades (valor_estimado);
create index if not exists idx_oport_objeto_trgm
  on oportunidades using gin (objeto gin_trgm_ops);

-- Se a tabela já existia antes desta versão, rode também:
--   alter table oportunidades add column if not exists tipo text;

-- ---------------------------------------------------------------
-- Perfis de empresa (área do cliente)
-- ---------------------------------------------------------------
create table if not exists perfis (
  id            uuid primary key references auth.users (id) on delete cascade,
  tipo          text not null default 'visitante' check (tipo in ('visitante','empresa')),
  razao_social  text,
  cnpj          text,
  ufs_interesse text[] default '{}',
  categorias_interesse text[] default '{}',
  palavras_chave text[] default '{}',
  valor_min     numeric(18,2),
  valor_max     numeric(18,2),
  plano         text not null default 'gratis' check (plano in ('gratis','starter','business','premium')),
  criado_em     timestamptz default now()
);
-- Alertas por e-mail: o cliente liga/desliga em "Minha conta". O envio só acontece se o plano não for 'gratis'.
alter table perfis add column if not exists alerta_email boolean not null default false;
-- Filtros finos e frequência dos alertas
alter table perfis add column if not exists palavras_excluir text[] not null default '{}';
alter table perfis add column if not exists cidades text[] not null default '{}';
alter table perfis add column if not exists modalidades int[] not null default '{}';
alter table perfis add column if not exists prazo_min_dias int;
alter table perfis add column if not exists frequencia text not null default 'imediato';
alter table perfis add column if not exists urgente_imediato boolean not null default true;
alter table perfis add column if not exists ultimo_resumo_em timestamptz;   -- só o servidor grava

-- Cria o perfil automaticamente quando alguém se cadastra
create or replace function public.criar_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfis (id) values (new.id) on conflict do nothing;
  return new;
end $$;

drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario after insert on auth.users
  for each row execute function public.criar_perfil();

-- ---------------------------------------------------------------
-- Oportunidades salvas e alertas
-- ---------------------------------------------------------------
create table if not exists favoritos (
  usuario_id uuid references auth.users (id) on delete cascade,
  numero_controle_pncp text references oportunidades (numero_controle_pncp) on delete cascade,
  criado_em timestamptz default now(),
  primary key (usuario_id, numero_controle_pncp)
);

create table if not exists buscas_salvas (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid references auth.users (id) on delete cascade,
  nome text not null,
  filtros jsonb not null,
  alerta_email boolean default false,
  criado_em timestamptz default now()
);

-- ---------------------------------------------------------------
-- Segurança (Row Level Security)
-- ---------------------------------------------------------------
alter table oportunidades  enable row level security;
alter table perfis         enable row level security;
alter table favoritos      enable row level security;
alter table buscas_salvas  enable row level security;

-- Dados públicos do PNCP: qualquer pessoa pode ler (inclusive quem não tem empresa).
-- Somente o coletor, com a chave de serviço, escreve.
drop policy if exists "leitura publica" on oportunidades;
create policy "leitura publica" on oportunidades for select using (true);

drop policy if exists "perfil proprio" on perfis;
create policy "perfil proprio" on perfis for all
  using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "favoritos proprios" on favoritos;
create policy "favoritos proprios" on favoritos for all
  using (auth.uid() = usuario_id) with check (auth.uid() = usuario_id);

-- ---------------------------------------------------------------
-- Travas extras (importante para o plano pago)
-- ---------------------------------------------------------------
-- A política "perfil proprio" deixa o usuário alterar a própria linha. Sem as linhas abaixo ele poderia
-- mudar a coluna "plano" e se dar o plano pago de graça. Aqui o usuário só mexe nas colunas de perfil;
-- "plano" só pode ser alterado pelo servidor (chave service_role, usada pelo sistema de pagamento).
revoke insert, update on perfis from anon, authenticated;
grant insert (id, tipo, razao_social, cnpj, ufs_interesse, categorias_interesse, palavras_chave, valor_min, valor_max, alerta_email, palavras_excluir, cidades, modalidades, prazo_min_dias, frequencia, urgente_imediato)
  on perfis to authenticated;
-- "id" entra na lista do update porque o salvamento do site é um "upsert" (insere ou atualiza), que reescreve o id.
-- Isso é seguro: a política (with check) impede trocar o id por o de outra pessoa.
grant update (id, tipo, razao_social, cnpj, ufs_interesse, categorias_interesse, palavras_chave, valor_min, valor_max, alerta_email, palavras_excluir, cidades, modalidades, prazo_min_dias, frequencia, urgente_imediato)
  on perfis to authenticated;
-- Oportunidades: leitura para todos, gravação só pelo coletor (service_role).
revoke insert, update, delete on oportunidades from anon, authenticated;
-- Limites contra abuso (textos e listas enormes)
alter table perfis drop constraint if exists perfis_limites;
alter table perfis add constraint perfis_limites check (
  coalesce(length(razao_social), 0) <= 200 and (cnpj is null or cnpj ~ '^[0-9]{14}$')
  and coalesce(cardinality(ufs_interesse), 0) <= 27 and coalesce(cardinality(categorias_interesse), 0) <= 30
  and coalesce(cardinality(palavras_chave), 0) <= 50
  and coalesce(cardinality(palavras_excluir), 0) <= 50 and coalesce(cardinality(cidades), 0) <= 50
  and coalesce(cardinality(modalidades), 0) <= 20
  and (prazo_min_dias is null or prazo_min_dias between 0 and 90)
  and frequencia in ('imediato', 'diario', 'semanal')
  and pg_column_size(palavras_excluir) + pg_column_size(cidades) + pg_column_size(palavras_chave) <= 6000);
alter table buscas_salvas drop constraint if exists buscas_limites;
alter table buscas_salvas add constraint buscas_limites check (length(nome) <= 100 and pg_column_size(filtros) <= 4000);

drop policy if exists "buscas proprias" on buscas_salvas;
create policy "buscas proprias" on buscas_salvas for all
  using (auth.uid() = usuario_id) with check (auth.uid() = usuario_id);

-- ---------------------------------------------------------------
-- Views para o dashboard
-- ---------------------------------------------------------------
create or replace view resumo_geral as
select
  count(*)                                            as total,
  count(*) filter (where data_encerramento_proposta > now()) as abertas,
  coalesce(sum(valor_estimado) filter (where data_encerramento_proposta > now()), 0) as valor_abertas,
  count(distinct uf)                                  as ufs,
  count(distinct codigo_ibge)                         as municipios
from oportunidades;

create or replace view resumo_por_uf as
select uf, count(*) as total, coalesce(sum(valor_estimado),0) as valor
from oportunidades
where data_encerramento_proposta > now()
group by uf order by total desc;

create or replace view resumo_por_categoria as
select categoria, count(*) as total, coalesce(sum(valor_estimado),0) as valor
from oportunidades
where data_encerramento_proposta > now()
group by categoria order by total desc;

-- ---------------------------------------------------------------
-- Alertas por e-mail: registro do que já foi enviado (evita e-mail repetido)
-- Só o servidor (service_role) lê e grava; clientes não têm acesso nenhum.
-- ---------------------------------------------------------------
create table if not exists alertas_enviados (
  usuario_id     uuid not null references auth.users (id) on delete cascade,
  oportunidade_id text not null check (length(oportunidade_id) <= 120),
  enviado_em     timestamptz not null default now(),
  primary key (usuario_id, oportunidade_id)
);
alter table alertas_enviados enable row level security;
revoke all on alertas_enviados from anon, authenticated;

-- ---------------------------------------------------------------
-- Favoritas (Minhas oportunidades) guardadas na conta do cliente
-- ---------------------------------------------------------------
create table if not exists favoritas (
  usuario_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  oportunidade_id text not null check (length(oportunidade_id) between 5 and 120),
  etapa           text not null default 'interesse' check (etapa in ('interesse','preparando','enviada','ganhei','perdi')),
  nota            text check (nota is null or length(nota) <= 500),
  salvo_em        timestamptz not null default now(),
  atualizado_em   timestamptz not null default now(),
  primary key (usuario_id, oportunidade_id)
);
alter table favoritas enable row level security;
revoke all on favoritas from anon, authenticated;
grant select, delete on favoritas to authenticated;
grant insert (usuario_id, oportunidade_id, etapa, nota, salvo_em, atualizado_em) on favoritas to authenticated;
grant update (etapa, nota, atualizado_em) on favoritas to authenticated;
drop policy if exists "favoritas proprias" on favoritas;
create policy "favoritas proprias" on favoritas for all
  using (auth.uid() = usuario_id) with check (auth.uid() = usuario_id);
-- no máximo 500 favoritas por pessoa
create or replace function limite_favoritas() returns trigger language plpgsql as $$
begin
  if (select count(*) from favoritas where usuario_id = new.usuario_id) >= 500 then
    raise exception 'limite de 500 oportunidades acompanhadas';
  end if;
  return new;
end $$;
drop trigger if exists favoritas_limite on favoritas;
create trigger favoritas_limite before insert on favoritas for each row execute function limite_favoritas();

-- ---------------------------------------------------------------
-- Assinatura paga (Asaas): o plano só é liberado pelo servidor (funções "assinar" e "webhook-asaas")
-- ---------------------------------------------------------------
-- Até quando o plano pago vale (inclui os 7 dias de teste). Só o servidor escreve (não está nas listas de grant acima).
alter table perfis add column if not exists plano_ate timestamptz;

create table if not exists assinaturas (
  usuario_id            uuid primary key references auth.users (id) on delete cascade,
  asaas_customer_id     text not null,
  asaas_subscription_id text not null unique,
  documento_hash        text not null,                       -- impressão digital do CPF/CNPJ (não guardamos o número)
  status                text not null default 'ativa' check (status in ('ativa','cancelada')),
  teste_ate             timestamptz,
  criado_em             timestamptz not null default now(),
  atualizado_em         timestamptz not null default now()
);
-- um teste grátis por CPF/CNPJ
create unique index if not exists assinaturas_documento_unico on assinaturas (documento_hash);
alter table assinaturas enable row level security;
revoke all on assinaturas from anon, authenticated;
grant select (usuario_id, status, teste_ate, criado_em) on assinaturas to authenticated;   -- o cliente só vê o estado, nunca os códigos do Asaas
drop policy if exists "assinatura propria" on assinaturas;
create policy "assinatura propria" on assinaturas for select using (auth.uid() = usuario_id);

-- eventos do Asaas já processados (o Asaas pode repetir o mesmo aviso)
create table if not exists eventos_pagamento (
  id          text primary key,
  recebido_em timestamptz not null default now()
);
alter table eventos_pagamento enable row level security;
revoke all on eventos_pagamento from anon, authenticated;

-- ---------------------------------------------------------------
-- Permissões explícitas (projetos novos do Supabase não concedem acesso automático às tabelas)
-- ---------------------------------------------------------------
-- service_role é a chave do servidor (funções de pagamento e envio de alertas); nunca vai para o navegador.
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
-- leitura que o site já usa (as políticas de segurança continuam valendo)
grant select on oportunidades to anon, authenticated;
grant select on perfis to authenticated;
grant select, insert, update, delete on favoritos, buscas_salvas to authenticated;

-- ---------------------------------------------------------------
-- Assinatura com cartão (Asaas Checkout): o cartão é validado na hora e a 1ª cobrança só ocorre depois do teste grátis
-- ---------------------------------------------------------------
alter table assinaturas alter column asaas_subscription_id drop not null;     -- no checkout, o Asaas cria a assinatura depois
alter table assinaturas add column if not exists asaas_checkout_id text;
alter table assinaturas add column if not exists forma text not null default 'pix';
alter table assinaturas drop constraint if exists assinaturas_status_check;
alter table assinaturas add constraint assinaturas_status_check check (status in ('aguardando','ativa','cancelada'));
alter table assinaturas drop constraint if exists assinaturas_forma_check;
alter table assinaturas add constraint assinaturas_forma_check check (forma in ('pix','cartao'));
create index if not exists assinaturas_checkout on assinaturas (asaas_checkout_id);
create index if not exists assinaturas_cliente on assinaturas (asaas_customer_id);
grant all on assinaturas to service_role;


-- ---------------------------------------------------------------
-- Trilha de segurança: as funções de pagamento registram aqui tentativas suspeitas
-- (token errado no webhook, origem não permitida, excesso de tentativas, CPF repetido, pagamento que não confere).
-- Só o servidor lê e grava. Veja em Table Editor > eventos_seguranca.
-- ---------------------------------------------------------------
create table if not exists eventos_seguranca (
  id bigserial primary key,
  quando timestamptz not null default now(),
  tipo text not null check (length(tipo) <= 60),
  usuario_id uuid,
  detalhe text check (length(detalhe) <= 500)
);
create index if not exists eventos_seguranca_quando on eventos_seguranca (quando desc);
alter table eventos_seguranca enable row level security;
revoke all on eventos_seguranca from anon, authenticated;
grant all on eventos_seguranca to service_role;
grant all on sequence eventos_seguranca_id_seq to service_role;

-- ---------------------------------------------------------------
-- LGPD: registro de aceites e consentimentos (Termos, Privacidade, maioridade, marketing)
-- Só se acrescenta: o usuário lê e grava os próprios registros, mas não altera nem apaga (é a prova do aceite).
-- Mudou de ideia sobre marketing? Grava-se uma nova linha com aceito = false.
-- ---------------------------------------------------------------
create table if not exists consentimentos (
  id         bigserial primary key,
  usuario_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tipo       text not null check (tipo in ('termos','privacidade','maioridade','marketing')),
  versao     text not null check (length(versao) between 1 and 20),
  aceito     boolean not null,
  quando     timestamptz not null default now()
);
create index if not exists consentimentos_usuario on consentimentos (usuario_id, tipo, quando desc);
alter table consentimentos enable row level security;
drop policy if exists "consentimento proprio ler" on consentimentos;
drop policy if exists "consentimento proprio gravar" on consentimentos;
create policy "consentimento proprio ler" on consentimentos for select to authenticated using (auth.uid() = usuario_id);
create policy "consentimento proprio gravar" on consentimentos for insert to authenticated with check (auth.uid() = usuario_id);
revoke all on consentimentos from anon, authenticated;
grant select on consentimentos to authenticated;
grant insert (tipo, versao, aceito) on consentimentos to authenticated;
grant usage on sequence consentimentos_id_seq to authenticated;
grant all on consentimentos to service_role;
grant all on sequence consentimentos_id_seq to service_role;

-- Quem já usou a semana grátis (só o código irreversível do CPF/CNPJ, sem ligação com a conta). Vale por 5 anos.
create table if not exists teste_usado (
  documento_hash text primary key check (length(documento_hash) = 64),
  usado_em timestamptz not null default now()
);
alter table teste_usado enable row level security;
revoke all on teste_usado from anon, authenticated;
grant all on teste_usado to service_role;
