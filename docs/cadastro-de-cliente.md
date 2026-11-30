# Cadastro de um cliente novo (fase de validação)

Quando chega um cliente novo, a LibberPay entrega uma máquina A960 com o LibberPark POS
e o dono passa a ver o painel do estacionamento dele. Tudo é feito no **SQL Editor** do
Supabase (projeto LibberPark → SQL Editor → New query). O site nunca consegue rodar estes comandos.

Você precisa de:

- o **serial** da máquina (etiqueta da A960 ou `adb shell getprop ro.serialno`);
- o **CNPJ** do cliente (o mesmo da carga da LibberPay; pode colar com pontos e traços);
- o **e-mail** do dono que vai entrar no painel.

## 1. Ligar a máquina ao cliente

```sql
select privado.cadastrar_terminal('1180080890', '12.345.678/0001-90', 'Caixa da entrada', 'prod');
```

- Os dois últimos campos são opcionais: o **apelido** que aparece no painel e o **ambiente**
  (`hml` para teste, `prod` para produção; o padrão é `hml`).
- Se o CNPJ é novo, o estabelecimento é criado como "Aguardando dados da máquina".
  Nome fantasia, telefone e endereço chegam sozinhos no primeiro envio da máquina.
- Se o CNPJ já existe (segunda máquina do mesmo cliente), a máquina entra no mesmo estabelecimento.
- O resultado é a **chave do terminal**. Ela aparece **uma única vez**: coloque no app
  (Área do Gerente → Conectar ao painel, etapa A2). O banco só guarda o hash.

## 2. Criar o login do dono

Em **Authentication → Users → Add user**:

- **Send invitation**: o dono recebe um e-mail e escolhe a própria senha (preferível); ou
- **Create new user**: você define e-mail e senha e passa para ele.

## 3. Liberar o painel para o dono

```sql
select privado.liberar_acesso('dono@exemplo.com', '12.345.678/0001-90');
```

Use `'gerente'` como terceiro valor para um gerente em vez de dono. Um mesmo login pode
receber acesso a mais de um CNPJ (filiais).

## Situações do dia a dia

**Máquina perdida ou roubada** (para de enviar na hora):

```sql
update public.terminais set ativo = false where serial = '1180080890';
```

**Chave perdida ou vazada** (gera outra; a antiga deixa de funcionar):

```sql
select privado.trocar_chave_terminal('1180080890');
```

**Conferir o que um cliente tem:**

```sql
select e.nome_fantasia, e.documento, t.serial, t.apelido, t.ambiente, t.ativo, t.ultimo_contato_em
from public.estabelecimentos e
join public.terminais t on t.estabelecimento_id = e.id
where e.documento = '12345678000190';
```

## Por que a máquina não escolhe o próprio cliente

A máquina informa nome, telefone e endereço, mas **não** a qual CNPJ pertence. Se pudesse,
uma máquina adulterada diria "sou do CNPJ do concorrente" e as vendas dela apareceriam no
painel de outro dono. Por isso a ligação máquina ↔ CNPJ é feita aqui, por quem cadastra, e
um evento com CNPJ diferente do cadastrado é recusado.

Depois da validação, este passo pode ir para o painel: o dono cadastra o serial, recebe um
código de 8 caracteres e o gerente digita na máquina (ver o contrato).
