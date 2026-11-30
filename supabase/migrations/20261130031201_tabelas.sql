-- W1 · Migration 1: as sete tabelas do contrato (docs/contrato-de-dados-painel.md)
--
-- Regras seguidas aqui:
--   * dinheiro em centavos (bigint), nunca decimal
--   * horários em timestamptz (gravados em UTC)
--   * toda linha de dado tem estabelecimento_id
--   * id do evento é texto determinístico (ex.: 1180080890-ENTRADA-42), então reenviar não duplica
--   * cada tabela já nasce com RLS ligado; as regras de leitura vêm na migration 2
--     (até lá, ninguém além do servidor enxerga nada)

-- ---------------------------------------------------------------------------
-- estabelecimentos: um por CNPJ (ou CPF)
-- ---------------------------------------------------------------------------
create table public.estabelecimentos (
  id             uuid primary key default gen_random_uuid(),
  documento      text not null unique
                 check (documento ~ '^([0-9]{11}|[0-9]{14})$'),   -- só dígitos: CPF (11) ou CNPJ (14)
  nome_fantasia  text not null,
  telefone       text,
  endereco       text,
  criado_em      timestamptz not null default now()
);
comment on table public.estabelecimentos is 'Um estacionamento cliente (um por CNPJ/CPF).';

-- ---------------------------------------------------------------------------
-- terminais: cada máquina PAX A960
-- ---------------------------------------------------------------------------
create table public.terminais (
  id                 uuid primary key default gen_random_uuid(),
  estabelecimento_id uuid not null references public.estabelecimentos (id),
  serial             text not null unique,
  apelido            text,
  chave_hash         text not null,      -- só o hash da chave do terminal; a chave em si nunca é guardada
  ambiente           text not null default 'hml' check (ambiente in ('hml', 'prod')),
  versao_app         text,
  ultimo_contato_em  timestamptz,
  ativo              boolean not null default true,
  criado_em          timestamptz not null default now(),
  -- permite que as outras tabelas exijam "este terminal é deste estabelecimento"
  unique (id, estabelecimento_id)
);
comment on table  public.terminais is 'Cada máquina. Máquina perdida = ativo false.';
comment on column public.terminais.chave_hash is 'Hash da chave do terminal. Nunca exposto ao painel.';

-- ---------------------------------------------------------------------------
-- acessos: quem (login do Supabase) pode ver qual estabelecimento
-- ---------------------------------------------------------------------------
create table public.acessos (
  user_id            uuid not null references auth.users (id) on delete cascade,
  estabelecimento_id uuid not null references public.estabelecimentos (id) on delete cascade,
  papel              text not null default 'dono' check (papel in ('dono', 'gerente')),
  criado_em          timestamptz not null default now(),
  primary key (user_id, estabelecimento_id)   -- um usuário pode ter vários estabelecimentos (filiais)
);
comment on table public.acessos is 'Liga um login do painel a um estabelecimento. Base de todas as regras RLS.';

-- ---------------------------------------------------------------------------
-- entradas: cada entrada registrada na máquina
-- ---------------------------------------------------------------------------
create table public.entradas (
  id                 text primary key,           -- id do evento: <serial>-ENTRADA-<ticket>
  estabelecimento_id uuid not null,
  terminal_id        uuid not null,
  ticket             bigint not null check (ticket > 0),
  placa              text not null check (placa ~ '^[A-Z0-9]*$'),   -- normalizada: maiúsculas, sem traço
  tipo_veiculo       text not null check (tipo_veiculo in ('CARRO', 'MOTO', 'UTILITARIO')),
  entrada_em         timestamptz not null,
  recebido_em        timestamptz not null default now(),
  unique (terminal_id, ticket),
  foreign key (terminal_id, estabelecimento_id)
    references public.terminais (id, estabelecimento_id)
);
comment on table public.entradas is 'Uma linha por entrada. "No pátio agora" = entrada sem saída correspondente.';

-- ---------------------------------------------------------------------------
-- saidas: cada saída (com ou sem cobrança)
-- ---------------------------------------------------------------------------
create table public.saidas (
  id                 text primary key,           -- id do evento: <serial>-SAIDA-<ticket>
  estabelecimento_id uuid not null,
  terminal_id        uuid not null,
  ticket             bigint not null check (ticket > 0),
  placa              text not null check (placa ~ '^[A-Z0-9]*$'),
  tipo_veiculo       text not null check (tipo_veiculo in ('CARRO', 'MOTO', 'UTILITARIO')),
  entrada_em         timestamptz not null,       -- repetido da entrada, caso ela chegue depois
  saida_em           timestamptz not null,
  valor_centavos     bigint not null check (valor_centavos >= 0),
  forma              text not null check (forma in ('DEBITO', 'CREDITO', 'PIX', 'SEM_COBRANCA')),
  id_transacao       text,                       -- TID; nada de número de cartão
  confirmado_gerente boolean not null default false,
  estornada_em       timestamptz,                -- preenchido pelo evento VENDA_ESTORNADA
  recebido_em        timestamptz not null default now(),
  unique (terminal_id, ticket),
  foreign key (terminal_id, estabelecimento_id)
    references public.terminais (id, estabelecimento_id)
);
comment on table public.saidas is 'Uma linha por saída. O dinheiro pertence ao dia de saida_em em America/Sao_Paulo.';

-- ---------------------------------------------------------------------------
-- tarifas: a última tabela de preço de cada máquina
-- ---------------------------------------------------------------------------
create table public.tarifas (
  terminal_id        uuid primary key,
  estabelecimento_id uuid not null,              -- acrescentado ao contrato para a regra RLS ficar simples
  versao             integer not null,
  configuracao       jsonb not null,             -- = ConfiguracaoTarifas.paraJson
  recebido_em        timestamptz not null default now(),
  foreign key (terminal_id, estabelecimento_id)
    references public.terminais (id, estabelecimento_id)
);

-- ---------------------------------------------------------------------------
-- eventos_recebidos: registro bruto de tudo que chegou (uso interno, o painel não lê)
-- ---------------------------------------------------------------------------
create table public.eventos_recebidos (
  id           text primary key,                 -- id do evento; repetir o mesmo id não cria linha nova
  terminal_id  uuid not null references public.terminais (id),
  tipo         text not null,
  versao       integer not null,
  dados        jsonb not null,
  ocorrido_em  timestamptz not null,
  recebido_em  timestamptz not null default now(),
  processado   boolean not null default false,
  erro         text
);
comment on table public.eventos_recebidos is 'Cópia bruta dos eventos. Só a função receber-eventos usa.';

-- ---------------------------------------------------------------------------
-- RLS ligado em todas: sem regra de leitura, ninguém do site vê nada ainda
-- ---------------------------------------------------------------------------
alter table public.estabelecimentos  enable row level security;
alter table public.terminais         enable row level security;
alter table public.acessos           enable row level security;
alter table public.entradas          enable row level security;
alter table public.saidas            enable row level security;
alter table public.tarifas           enable row level security;
alter table public.eventos_recebidos enable row level security;
