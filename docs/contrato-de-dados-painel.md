# Contrato de dados — Painel LibberPark

Versão de 29/11/2026 · André Gutierrez
Documento vivo (editável): https://claude.ai/artifact/1g2ktgzchcUgfyweTq37b5

## Objetivo e escopo

A validação entrega ao dono do estacionamento um painel web **somente leitura**, alimentado pelas máquinas PAX A960, custando R$ 0 (Supabase grátis + Cloudflare Pages grátis).

- **A máquina continua sendo a fonte da verdade.** Entrada, saída e cobrança funcionam sem internet; o servidor recebe uma cópia do que aconteceu.
- **O site só mostra.** Editar tarifas e operadores pela web fica para depois da validação.
- **O contrato não depende do Supabase.** A máquina só conhece "envio estes eventos para este endereço". Trocar o Supabase por um servidor próprio depois muda o endereço, não o app.
- **Endereço:** primeiro `*.pages.dev`; depois um subdomínio de `libberpay.com` (CNAME na Hostinger); no futuro, domínio próprio.

```
Máquina A960 ──(chave do terminal)──> receber-eventos ──(grava)──> Banco Supabase ──(lê)──> Painel web <──(login)── Dono
patio.json + fila                     confere a chave              7 tabelas, São Paulo      Cloudflare Pages
sem internet, a fila espera           ignora duplicatas            regra por dono (RLS)      somente leitura
```

A máquina envia para uma única função; só ela escreve no banco, e o painel do dono apenas lê.

## Princípios

As mesmas regras do app valem no servidor; nada é recalculado lá.

1. **Eventos imutáveis.** A máquina envia fatos que já aconteceram ("entrada registrada", "saída registrada"). O servidor guarda, não decide.
2. **Id determinístico, reenvio seguro.** O id de cada evento é montado a partir do serial, do tipo e do ticket (ex.: `1180080890-ENTRADA-42`). Reenviar o mesmo evento não duplica nada, e a máquina pode reconstruir e reenviar todo o histórico a partir do `patio.json`.
3. **Dinheiro em centavos** (inteiro, `bigint`), nunca decimal.
4. **Horário em UTC** (ISO 8601 com `Z`). Dias, meses e "hoje" são calculados no fuso `America/Sao_Paulo`.
5. **Placa normalizada** (maiúsculas, sem traço), como `Placa.normalizar`.
6. **Sem dado de cartão.** Só forma de pagamento e id da transação (TID). Nada de número de cartão, nem final.
7. **Separado por estabelecimento.** Toda linha tem `estabelecimento_id`; um dono nunca vê dados de outro.
8. **Campo novo sempre opcional**, com `versao` no evento, como no `patio.json`.

## Tabelas no Supabase

Sete tabelas cobrem a validação; "no pátio agora" é uma consulta (entradas sem saída), não uma tabela.

| Tabela | Para quê | Campos principais |
| --- | --- | --- |
| `estabelecimentos` | Um por CNPJ | `id` uuid, `documento` (só dígitos, único), `nome_fantasia`, `telefone`, `endereco`, `criado_em` |
| `terminais` | Cada máquina | `id` uuid, `estabelecimento_id`, `serial` (único), `apelido`, `chave_hash`, `ambiente` (hml/prod), `versao_app`, `ultimo_contato_em`, `ativo` |
| `acessos` | Quem entra no painel | `user_id` (login do Supabase), `estabelecimento_id`, `papel` (dono/gerente), `criado_em` |
| `entradas` | Cada entrada | `id` (do evento), `estabelecimento_id`, `terminal_id`, `ticket`, `placa`, `tipo_veiculo`, `entrada_em`, `recebido_em`; único (`terminal_id`, `ticket`) |
| `saidas` | Cada saída | `id`, `estabelecimento_id`, `terminal_id`, `ticket`, `placa`, `tipo_veiculo`, `entrada_em`, `saida_em`, `valor_centavos`, `forma`, `id_transacao`, `confirmado_gerente`, `estornada_em`, `recebido_em`; único (`terminal_id`, `ticket`) |
| `tarifas` | Última tabela de preço de cada máquina | `terminal_id`, `versao`, `configuracao` (jsonb = `ConfiguracaoTarifas.paraJson`), `recebido_em` |
| `eventos_recebidos` | Registro bruto de tudo que chegou | `id` (chave primária = id do evento), `terminal_id`, `tipo`, `versao`, `dados` (jsonb), `ocorrido_em`, `recebido_em`, `processado`, `erro` |

- `forma`: `DEBITO`, `CREDITO`, `PIX`, `SEM_COBRANCA`.
- `confirmado_gerente` = saída resolvida pela Verificação de pagamento (`idTransacao` com prefixo `GERENTE-`).
- Cada máquina tem sua própria sequência de ticket, por isso a chave é (`terminal_id`, `ticket`).

## Eventos que a máquina envia

Todo evento tem o mesmo envelope; só o bloco `dados` muda conforme o tipo.

```json
{
  "id": "1180080890-SAIDA-42",
  "tipo": "SAIDA_REGISTRADA",
  "versao": 1,
  "ocorridoEm": "2026-11-29T18:05:31Z",
  "terminal": "1180080890",
  "dados": { }
}
```

| Tipo | Id | Dados |
| --- | --- | --- |
| `ENTRADA_REGISTRADA` | `<serial>-ENTRADA-<ticket>` | `ticket`, `placa`, `tipoVeiculo`, `entradaEm` |
| `SAIDA_REGISTRADA` | `<serial>-SAIDA-<ticket>` | `ticket`, `placa`, `tipoVeiculo`, `entradaEm`, `saidaEm`, `valorCentavos`, `forma`, `idTransacao`, `confirmadoGerente` |
| `VENDA_ESTORNADA` | `<serial>-ESTORNO-<idTransacao>` | `idTransacao`, `estornadaEm` |
| `TARIFAS_ALTERADAS` | `<serial>-TARIFAS-<versao>` | `versao` (segundos desde 1970 da última alteração da tabela), `configuracao` (= `ConfiguracaoTarifas.paraJson`) |
| `ESTABELECIMENTO_ATUALIZADO` | `<serial>-ESTAB-<data da carga>` | `documento`, `nomeFantasia`, `telefone`, `endereco` |
| `TERMINAL_STATUS` | `<serial>-STATUS-<minuto>` | `versaoApp`, `ambiente`, `veiculosNoPatio` |

Exemplo de saída paga no cartão:

```json
"dados": {
  "ticket": 42,
  "placa": "ABC1D23",
  "tipoVeiculo": "CARRO",
  "entradaEm": "2026-11-29T15:12:08Z",
  "saidaEm": "2026-11-29T18:05:10Z",
  "valorCentavos": 1800,
  "forma": "CREDITO",
  "idTransacao": "000123456789",
  "confirmadoGerente": false
}
```

- A saída repete placa e entrada para o servidor funcionar mesmo se a entrada chegar depois.
- `TERMINAL_STATUS` mantém o "último contato" no painel e ajuda a evitar a pausa do Supabase grátis.

## Como a máquina envia

A máquina guarda os eventos numa fila e envia em lotes para uma única função do Supabase; só tira da fila o que o servidor confirmou.

**Endereço:** `POST <url do supabase>/functions/v1/receber-eventos`

**Cabeçalho:** `X-Terminal-Serial: 1180080890` e `X-Terminal-Chave: <chave do terminal>`

**Corpo:** `{ "eventos": [ …até 100 eventos… ] }`

**Resposta:**

```json
{
  "aceitos": ["1180080890-ENTRADA-42", "1180080890-SAIDA-41"],
  "recusados": [{ "id": "1180080890-SAIDA-40", "motivo": "valorCentavos negativo" }]
}
```

Regras no app (`sincronizacao/`):

1. A fila é **calculada a partir do `patio.json`**: todos os eventos que o pátio e o histórico representam, menos os que o servidor já confirmou ou recusou. `fila_envio.json` guarda só esse controle (confirmados, recusados, último envio). Decisão aprovada em 01/12/2026, no lugar de copiar cada evento para a fila na hora.
2. O envio tenta logo depois de cada gravação do pátio, depois a cada 5 minutos e ao abrir o app. Sem internet, nada trava: a fila espera.
3. Evento já recebido antes volta como **aceito** (o servidor ignora a duplicata).
4. Recusado não volta para a fila; fica marcado para aparecer num diagnóstico do gerente.
5. A **reconciliação** é automática: como a fila sai do pátio, um app que caiu logo depois de gravar envia tudo ao reabrir. Se o `fila_envio.json` se perder, tudo é reenviado; como o id é determinístico, reenviar é seguro.
6. O envio nunca bloqueia a operação nem a cobrança ("um extra nunca derruba a ação principal").

## Segurança, acesso e LGPD

Só a função `receber-eventos` escreve no banco; o navegador do dono só lê o que é do estabelecimento dele.

- **Chave mestra (`service_role`) nunca sai do servidor.** Não vai no APK nem no site.
- **Chave por terminal.** Gerada aleatoriamente ao cadastrar o terminal; o servidor guarda só o hash (como o PIN do gerente). Máquina perdida = desativar o terminal.
- **Vincular a máquina:** na validação, a LibberPay cadastra só o serial e o CNPJ (`privado.cadastrar_terminal`); nome, telefone e endereço vêm da própria máquina no `ESTABELECIMENTO_ATUALIZADO`, que nunca pode trocar o CNPJ. A chave gerada é colocada no app. Passo a passo em `docs/cadastro-de-cliente.md`. Depois: o dono cadastra o serial no painel, recebe um código de 8 caracteres e o gerente digita em "Conectar ao painel" na Área do Gerente.
- **RLS (regra por linha):** cada tabela de dados só devolve linhas cujo `estabelecimento_id` está em `acessos` do usuário logado. Sem permissão de inserir, alterar ou apagar pelo site.
- **Login do dono:** e-mail e senha do Supabase. Na validação, as contas são criadas pela LibberPay.
- **Região:** projeto Supabase em São Paulo (`sa-east-1`).
- **LGPD:** placa com horário é dado pessoal. Definir prazo de guarda no servidor (ex.: 12 meses) e mencionar o painel na política de privacidade antes de clientes reais.
- **Backup:** o plano grátis não tem backup automático; exportar o banco toda semana durante a validação.

## Telas do painel e regras de cálculo

Seis telas, com a identidade visual do app (Grafite + Limão, Space Grotesk e Inter).

| Tela | O que mostra |
| --- | --- |
| Login | E-mail e senha; esqueci a senha |
| Visão geral | Hoje: faturamento, pagamentos recebidos, entradas, saídas, no pátio agora, ticket médio, valor por forma de pagamento, entradas por hora |
| Pátio agora | Veículos sem saída: ticket, placa, tipo, hora de entrada, tempo parado, máquina |
| Movimentações | Entradas e saídas com filtro por placa, ticket, período e forma de pagamento |
| Relatórios | Dia, mês ou período: totais, por dia, por forma, estornos e confirmados pelo gerente; exportar CSV |
| Terminais | Máquinas do estabelecimento, último contato, versão do app, ambiente (teste/produção) |

Regras iguais ao Caixa da máquina (`ResumoCaixa`), para os números baterem:

- O dinheiro pertence ao **dia da saída**, no fuso `America/Sao_Paulo`.
- Saída estornada sai do faturamento e aparece como estorno.
- Ticket médio só com saídas pagas (valor > 0, não estornadas).
- Pagamento confirmado pelo gerente conta no faturamento e aparece destacado.
- Cada tela mostra "atualizado até" com o último evento recebido, porque uma máquina sem internet pode estar atrasada.

## Fora do escopo e decisões pendentes

Fica para depois da validação: editar tarifas e operadores pelo site (e descer para a máquina), foto da placa, notificações, cobrança da assinatura do painel e servidor próprio.

Decisões em aberto:

- [x] Nome do produto: **LibberPark** (decidido em 29/11/2026)
- [x] Supabase: organização `Projects LibberPay`, projeto `LibberPark` (ref `yubfagvmuytckbzensio`, São Paulo `sa-east-1`)
- [ ] Subdomínio (`park.libberpay.com`?)
- [ ] Quem cria o CNAME na Hostinger (o responsável pelo domínio)
- [ ] Autorização da LibberPay para usar o domínio
- [ ] Prazo de guarda das placas no servidor (LGPD)
- [ ] Quem cria e administra as contas dos donos
- [ ] Um dono pode ver mais de um estabelecimento (filiais)?

## Operação pelo site (proposta de 02/12/2026, aguardando aprovação)

Pedido do gestor: o dono poder dar **entrada e saída pelo site**, para estacionamentos que cobram em outra máquina ou em dinheiro mas querem usar o LibberPark para acompanhar o pátio e o caixa. Isso muda a regra "o site só lê".

Escolhas do André (02/12/2026, revisadas no mesmo dia):

- **Um pátio só, um ticket só.** O site dá baixa em qualquer ticket da A960 **pelo mesmo número impresso**; não existe "ticket do site" separado.
- **Entrada pelo site** entra no mesmo pátio (aparece também na A960 e pode sair na máquina ou no site). O número vem de uma **faixa reservada** da mesma máquina, a partir de **900001**, para nunca repetir os números que a A960 dá sozinha sem internet (1, 2, 3…).
- O valor sai da **tabela de preços** (mesma conta do app); quem opera marca a forma: Dinheiro, Cartão em outra máquina, PIX em outra máquina ou Sem cobrança.
- **Tabela editável no site e na máquina; vale a alteração mais recente.** A versão é o momento em que foi salva; o painel mostra quem alterou (site ou máquina) e quando.
- **Dono e gerente** podem operar.

Como fica:

1. **Escrita pelo site:** funções do banco `registrar_entrada_web`, `registrar_saida_web` e `salvar_tarifas_web` conferem o acesso do login (nada de escrita direta nas tabelas). Os ids continuam os do contrato (`<serial>-ENTRADA-<ticket>`, `<serial>-SAIDA-<ticket>`, `<serial>-TARIFAS-<versao>`), então clicar duas vezes não duplica.
2. **Numeração da entrada pelo site:** o banco guarda o próximo número da faixa 900001+ de cada máquina e entrega um por vez (dois cliques ao mesmo tempo nunca pegam o mesmo número). Estacionamento **sem A960** ganha uma máquina virtual `WEB-<CNPJ>`, sem chave, só para numerar.
3. **Formas novas:** `DINHEIRO`, `CARTAO_EXTERNO`, `PIX_EXTERNO`, além das atuais. Contam no faturamento, separadas no relatório ("recebido fora da A960").
4. **A máquina fica sabendo:** a resposta da `receber-eventos` passa a trazer o que o site fez para aquela máquina: **entradas** (o carro entra no pátio da A960 com o número 900001+), **baixas** (o carro sai do pátio dela com a forma informada) e a **tabela** mais nova. O Caixa da máquina passa a mostrar as formas novas, e os números continuam batendo com o painel.
4b. **Automático, sem clicar em nada:** a cada 15 segundos a máquina faz uma pergunta leve ao banco, `novidades_maquina(serial, chave)`, que devolve quantas ações do site esperam por ela. Se for maior que zero, ela faz o envio normal na hora e aplica o que vier. A pergunta é feita direto na API do banco, com a chave pública do projeto, e não pela Edge Function, para não gastar a cota mensal de chamadas de função do plano grátis. Ela só lê e confere a chave da máquina. (Decidido em 04/12/2026.)
5. **Sem internet na A960:** ela só fica sabendo quando a conexão voltar. Se nesse meio-tempo der saída num carro que o site já baixou, **vale a primeira saída**; a segunda vira um aviso no painel ("saída em duplicidade") para o dono conferir — o servidor nunca soma as duas.

Etapas propostas (uma por vez, com teste e commit):

- **O1 Banco:** formas novas, faixa 900001+, máquina virtual para quem não tem A960, funções de escrita, resposta da `receber-eventos` com o que o site fez, aviso de duplicidade; testes de acesso (dono de outro estabelecimento não escreve).
- **O2 Site:** no Pátio agora, **tocar num veículo abre o menu dele** (ticket, placa, entrada, tempo parado, valor pela tabela e "Dar saída" com a forma de pagamento); botão "Dar entrada"; tabela de preços editável em Configurações.
- **O3 App:** aplicar no pátio as entradas e baixas feitas no site, aceitar tickets 900001+, baixar a tabela mais nova e mostrar as formas novas no Caixa.

## Ordem de construção no Claude Code

Primeiro o site com dados de exemplo (para mostrar ao gestor), depois a máquina enviando dados reais. Um repositório novo, `libberpark-web`, com commit a cada etapa.

1. **W1 Banco:** projeto Supabase em São Paulo; as sete tabelas e as regras RLS como *migrations* versionadas no repositório.
2. **W2 Função `receber-eventos`:** valida o terminal, grava em `eventos_recebidos` e preenche entradas/saídas; testes com eventos repetidos, fora de ordem e inválidos.
3. **W3 Dados de exemplo:** script que gera 30 dias de movimento de um estacionamento fictício, enviando pela própria função.
4. **W4 Painel — Login e Visão geral:** React + Vite + TypeScript, identidade visual do app.
5. **W5 Painel — Pátio, Movimentações, Relatórios e Terminais.**
6. **W6 Publicar** na Cloudflare Pages (`*.pages.dev`). Ponto de demonstração para o gestor.
7. **A1 App — fila e envio:** pacote `sincronizacao/` na A960 (fila, envio, reconciliação), com testes.
8. **A2 App — Conectar ao painel:** tela na Área do Gerente para informar a chave do terminal e ver o status do envio.
9. **W7 Domínio:** CNAME na Hostinger para o subdomínio escolhido.
