# LibberPark Web — painel do dono do estacionamento

Painel web onde o dono do estacionamento acompanha o que acontece nas máquinas PAX A960 que rodam o app LibberPark POS (cliente LibberPay).

O nome do produto é **LibberPark**. Não usar mais "ConfraPark" em código, tabelas, textos ou nomes de arquivo.

## Leia antes de qualquer coisa

- `docs/contrato-de-dados-painel.md` — tabelas, eventos, endpoint, segurança, telas e ordem de construção. É a fonte da verdade deste projeto; se algo no código divergir dele, pare e pergunte.

## Fase atual: validação gratuita

- Banco, login e função: **Supabase** (plano grátis, região São Paulo `sa-east-1`).
- Site: **React + Vite + TypeScript**, publicado na **Cloudflare Pages** (`*.pages.dev`). Não usar Vercel Hobby (proíbe uso comercial).
- Domínio futuro: subdomínio de `libberpay.com` via CNAME na Hostinger.
- O painel é **somente leitura**. Só a Edge Function `receber-eventos` escreve no banco.

## Regras que não podem ser quebradas

- A chave `service_role` nunca vai para o site nem para o APK; nenhuma chave ou senha vai para o repositório (usar `.env`, que está no `.gitignore`).
- Nenhum dado de cartão no servidor: só forma de pagamento e id da transação.
- Dinheiro sempre em centavos (inteiro). Horários em UTC; "hoje" e relatórios no fuso `America/Sao_Paulo`.
- RLS ativo em todas as tabelas: um dono nunca vê dados de outro estabelecimento.
- Eventos com id determinístico: reenviar não pode duplicar nada.
- Números do painel precisam bater com o Caixa da máquina (`ResumoCaixa`).

## Como trabalhar comigo (André)

- Sou iniciante em web e Supabase: explique o que vamos fazer e por quê antes de fazer, e traduza termos novos.
- Uma etapa por vez (W1, W2, …, como no contrato). Ao fim de cada etapa, diga como eu testo e espere eu confirmar antes de seguir.
- Mostre o que mudou em cada arquivo; não substitua arquivos inteiros sem explicar.
- Faça commit ao fim de cada etapa validada.
- Ambiente: Windows, PowerShell. Comandos sempre indicando onde rodar.

## Estrutura planejada

```
docs/                 contrato e decisões
supabase/migrations/  tabelas e RLS (SQL versionado)
supabase/functions/   receber-eventos
scripts/              gerador de dados de exemplo
web/                  painel React
```
