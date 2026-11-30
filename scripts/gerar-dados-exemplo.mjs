// Gerador de dados de exemplo (W3)
//
// Inventa 30 dias de movimento do "Estacionamento Demonstração" (máquinas DEMO-01 e DEMO-02)
// e envia tudo pela função receber-eventos, como uma A960 de verdade faria.
//
// Como rodar (PowerShell, na pasta do projeto C:\Users\andre\LibberPark):
//   node scripts\gerar-dados-exemplo.mjs              -> envia e mostra o resumo
//   node scripts\gerar-dados-exemplo.mjs --so-resumo  -> só mostra o resumo, sem enviar
//
// Pode rodar quantas vezes quiser, em qualquer dia:
//   * cada dia do calendário sempre gera os mesmos carros (sorteio com semente fixa por dia),
//     então o que já foi enviado volta como "aceito" e nada duplica;
//   * rodar num dia novo só acrescenta os dias que faltam e as saídas que já aconteceram.
// Lê URL, seriais e chaves do arquivo .env (que nunca vai para o repositório).

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// ---------------------------------------------------------------------------
// Configuração
// ---------------------------------------------------------------------------
const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const env = Object.fromEntries(
  readFileSync(join(raiz, ".env"), "utf8")
    .split(/\r?\n/)
    .map((linha) => linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);

const URL_FUNCAO = `${env.LIBBERPARK_URL.replace(/\/$/, "")}/functions/v1/receber-eventos`;
const MAQUINAS = [
  { serial: env.DEMO_01_SERIAL, chave: env.DEMO_01_CHAVE, parte: 0.6 }, // 60% do movimento
  { serial: env.DEMO_02_SERIAL, chave: env.DEMO_02_CHAVE, parte: 0.4 },
];
for (const m of MAQUINAS) {
  if (!m.serial || !m.chave) {
    console.error("Preencha DEMO_01_* e DEMO_02_* no .env (veja .env.example)");
    process.exit(1);
  }
}

const SO_RESUMO = process.argv.includes("--so-resumo");
const DIAS = 30;
const SEMENTE = "libberpark-demo-v1";
const FUSO_SP_HORAS = -3; // America/Sao_Paulo (sem horário de verão desde 2019)
const TAMANHO_LOTE = 100;

const ESTABELECIMENTO = {
  documento: "99999999000272",
  nomeFantasia: "Estacionamento Demonstração",
  telefone: "1130000000",
  endereco: "Av. Exemplo, 1000 - Centro, São Paulo/SP",
};

// Preços em centavos. Formato provisório: o app usa ConfiguracaoTarifas.paraJson.
const TARIFAS = {
  provisorio: true,
  toleranciaMinutos: 15,
  CARRO: { primeiraHora: 1000, horaAdicional: 500 },
  MOTO: { primeiraHora: 500, horaAdicional: 250 },
  UTILITARIO: { primeiraHora: 1500, horaAdicional: 750 },
};

// Carros por dia (as duas máquinas juntas): domingo, segunda ... sábado
const CARROS_POR_DIA_SEMANA = [40, 150, 150, 150, 150, 150, 90];
// Peso de cada hora de chegada, das 7h às 21h (horário de Brasília)
const PESO_HORA = [3, 8, 9, 6, 5, 5, 6, 5, 5, 6, 8, 9, 8, 5, 3];

// ---------------------------------------------------------------------------
// Sorteio com semente (sempre o mesmo resultado para o mesmo dia e máquina)
// ---------------------------------------------------------------------------
function hash32(texto) {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function criarSorteio(semente) {
  let a = semente;
  const aleatorio = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const inteiro = (min, max) => min + Math.floor(aleatorio() * (max - min + 1));
  const digitos = (n) => Array.from({ length: n }, () => inteiro(0, 9)).join("");
  return { aleatorio, inteiro, digitos };
}

// ---------------------------------------------------------------------------
// Datas: tudo guardado em UTC; dias contados no fuso de São Paulo
// ---------------------------------------------------------------------------
const MS_MIN = 60_000;
const MS_DIA = 86_400_000;

const diaSP = (ms) => new Date(ms + FUSO_SP_HORAS * 3_600_000).toISOString().slice(0, 10);
const utcDeSP = (dia, hora, minuto, segundo) => {
  const [a, m, d] = dia.split("-").map(Number);
  return Date.UTC(a, m - 1, d, hora - FUSO_SP_HORAS, minuto, segundo);
};
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
const somarDias = (dia, n) => new Date(Date.parse(`${dia}T00:00:00Z`) + n * MS_DIA).toISOString().slice(0, 10);
const diaDaSemana = (dia) => new Date(`${dia}T00:00:00Z`).getUTCDay();
const numeroDoDia = (dia) => Math.round((Date.parse(`${dia}T00:00:00Z`) - Date.UTC(2026, 0, 1)) / MS_DIA);

// ---------------------------------------------------------------------------
// Gera os carros de um dia numa máquina
// ---------------------------------------------------------------------------
function sortearPlaca(s) {
  const letra = () => String.fromCharCode(65 + s.inteiro(0, 25));
  return s.aleatorio() < 0.7
    ? `${letra()}${letra()}${letra()}${s.inteiro(0, 9)}${letra()}${s.digitos(2)}` // Mercosul
    : `${letra()}${letra()}${letra()}${s.digitos(4)}`; // modelo antigo
}

function sortearHora(s) {
  const total = PESO_HORA.reduce((a, b) => a + b, 0);
  let r = s.aleatorio() * total;
  for (let i = 0; i < PESO_HORA.length; i++) {
    r -= PESO_HORA[i];
    if (r < 0) return 7 + i;
  }
  return 21;
}

function sortearPermanenciaMin(s) {
  const r = s.aleatorio();
  if (r < 0.05) return s.inteiro(5, 14); // dentro da tolerância: sem cobrança
  if (r < 0.3) return s.inteiro(15, 60);
  if (r < 0.7) return s.inteiro(61, 180);
  if (r < 0.9) return s.inteiro(181, 360);
  return s.inteiro(361, 600);
}

function calcularValor(tipoVeiculo, minutos) {
  if (minutos < TARIFAS.toleranciaMinutos) return 0;
  const t = TARIFAS[tipoVeiculo];
  return t.primeiraHora + (Math.ceil(minutos / 60) - 1) * t.horaAdicional;
}

function gerarDia(maquina, dia) {
  const s = criarSorteio(hash32(`${SEMENTE}|${maquina.serial}|${dia}`));
  const base = CARROS_POR_DIA_SEMANA[diaDaSemana(dia)] * maquina.parte;
  const quantidade = Math.round(base * (0.85 + 0.3 * s.aleatorio()));

  const carros = [];
  for (let i = 0; i < quantidade; i++) {
    const entradaEm = utcDeSP(dia, sortearHora(s), s.inteiro(0, 59), s.inteiro(0, 59));
    const r = s.aleatorio();
    const tipoVeiculo = r < 0.75 ? "CARRO" : r < 0.95 ? "MOTO" : "UTILITARIO";
    const placa = sortearPlaca(s);
    const minutos = sortearPermanenciaMin(s);
    const saidaEm = entradaEm + minutos * MS_MIN + s.inteiro(0, 59) * 1000;
    const valorCentavos = calcularValor(tipoVeiculo, minutos);

    let forma = "SEM_COBRANCA";
    let idTransacao = null;
    let confirmadoGerente = false;
    let estornadaEm = null;
    if (valorCentavos > 0) {
      const f = s.aleatorio();
      forma = f < 0.42 ? "PIX" : f < 0.74 ? "CREDITO" : "DEBITO";
      idTransacao = forma === "PIX" ? `E${s.digitos(16)}` : s.digitos(12);
      const extra = s.aleatorio();
      if (extra < 0.01) {
        idTransacao = `GERENTE-${s.digitos(8)}`; // resolvido na Verificação de pagamento
        confirmadoGerente = true;
      } else if (extra < 0.02) {
        estornadaEm = saidaEm + s.inteiro(5, 30) * MS_MIN;
      }
    }
    carros.push({ entradaEm, tipoVeiculo, placa, saidaEm, valorCentavos, forma, idTransacao, confirmadoGerente, estornadaEm });
  }

  // ticket: sequência da máquina no dia, em ordem de chegada (ex.: dia 333, carro 45 -> 333045)
  carros.sort((a, b) => a.entradaEm - b.entradaEm);
  carros.forEach((c, i) => (c.ticket = numeroDoDia(dia) * 1000 + i + 1));
  return carros;
}

// ---------------------------------------------------------------------------
// Monta os eventos (só o que já aconteceu até agora)
// ---------------------------------------------------------------------------
function evento(serial, id, tipo, ocorridoEm, dados) {
  return { id: `${serial}-${id}`, tipo, versao: 1, ocorridoEm: iso(ocorridoEm), terminal: serial, dados };
}

function montarEventos(maquina, dias, agora) {
  const { serial } = maquina;
  const carga = Date.UTC(2026, 10, 1, 12, 0, 0); // data fictícia da carga da LibberPay
  const eventos = [
    evento(serial, "ESTAB-20261101", "ESTABELECIMENTO_ATUALIZADO", carga, ESTABELECIMENTO),
    evento(serial, "TARIFAS-1", "TARIFAS_ALTERADAS", carga, { versao: 1, configuracao: TARIFAS }),
  ];
  const carros = [];

  for (const dia of dias) {
    for (const c of gerarDia(maquina, dia)) {
      if (c.entradaEm > agora) continue; // ainda não chegou
      carros.push(c);
      eventos.push(evento(serial, `ENTRADA-${c.ticket}`, "ENTRADA_REGISTRADA", c.entradaEm, {
        ticket: c.ticket, placa: c.placa, tipoVeiculo: c.tipoVeiculo, entradaEm: iso(c.entradaEm),
      }));
      if (c.saidaEm > agora) continue; // ainda no pátio
      eventos.push(evento(serial, `SAIDA-${c.ticket}`, "SAIDA_REGISTRADA", c.saidaEm, {
        ticket: c.ticket, placa: c.placa, tipoVeiculo: c.tipoVeiculo,
        entradaEm: iso(c.entradaEm), saidaEm: iso(c.saidaEm),
        valorCentavos: c.valorCentavos, forma: c.forma,
        idTransacao: c.idTransacao, confirmadoGerente: c.confirmadoGerente,
      }));
      if (c.estornadaEm && c.estornadaEm <= agora) {
        eventos.push(evento(serial, `ESTORNO-${c.idTransacao}`, "VENDA_ESTORNADA", c.estornadaEm, {
          idTransacao: c.idTransacao, estornadaEm: iso(c.estornadaEm),
        }));
      }
    }
  }

  eventos.sort((a, b) => a.ocorridoEm.localeCompare(b.ocorridoEm));
  const noPatio = carros.filter((c) => c.saidaEm > agora).length;
  const minuto = iso(agora).slice(0, 16).replace(/[-:T]/g, "");
  eventos.push(evento(serial, `STATUS-${minuto}`, "TERMINAL_STATUS", agora, {
    versaoApp: "1.0.0-demo", ambiente: "hml", veiculosNoPatio: noPatio,
  }));
  return { eventos, carros };
}

// ---------------------------------------------------------------------------
// Envio (com reenvios e lotes fora de ordem de propósito)
// ---------------------------------------------------------------------------
async function enviarLote(maquina, lote) {
  for (let tentativa = 1; ; tentativa++) {
    try {
      const resp = await fetch(URL_FUNCAO, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Terminal-Serial": maquina.serial,
          "X-Terminal-Chave": maquina.chave,
        },
        body: JSON.stringify({ eventos: lote }),
      });
      const corpo = await resp.json().catch(() => ({}));
      if (resp.status === 200) return corpo;
      if (resp.status < 500 || tentativa >= 3) {
        throw new Error(`HTTP ${resp.status}: ${JSON.stringify(corpo)}`);
      }
    } catch (erro) {
      if (tentativa >= 3) throw erro;
    }
    await new Promise((r) => setTimeout(r, 2000 * tentativa));
  }
}

async function enviarMaquina(maquina, eventos) {
  const lotes = [];
  for (let i = 0; i < eventos.length; i += TAMANHO_LOTE) lotes.push(eventos.slice(i, i + TAMANHO_LOTE));

  // ordem de envio: troca lotes vizinhos de vez em quando (internet instável) e reenvia alguns
  const ordem = lotes.map((_, i) => i);
  for (let i = 4; i + 1 < ordem.length; i += 5) [ordem[i], ordem[i + 1]] = [ordem[i + 1], ordem[i]];
  const envios = ordem.flatMap((i) => (i % 7 === 3 ? [i, i] : [i]));

  const aceitos = new Set();
  const recusados = [];
  for (const [n, i] of envios.entries()) {
    const r = await enviarLote(maquina, lotes[i]);
    (r.aceitos ?? []).forEach((id) => aceitos.add(id));
    recusados.push(...(r.recusados ?? []));
    process.stdout.write(`\r  ${maquina.serial}: lote ${n + 1}/${envios.length}`);
  }
  process.stdout.write("\n");
  return { aceitos, recusados, lotes: lotes.length, envios: envios.length };
}

// ---------------------------------------------------------------------------
// Resumo calculado pelo próprio script (para comparar com o banco/painel)
// ---------------------------------------------------------------------------
const reais = (c) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function resumir(carros, agora, dias) {
  const porDia = new Map(dias.map((d) => [d, { entradas: 0, saidas: 0, faturamento: 0, estornos: 0, valorEstornado: 0 }]));
  const porForma = {};
  let pagas = 0;
  let faturamento = 0;
  let gerente = 0;
  let noPatio = 0;

  for (const c of carros) {
    porDia.get(diaSP(c.entradaEm)).entradas++;
    if (c.saidaEm > agora) {
      noPatio++;
      continue;
    }
    const d = porDia.get(diaSP(c.saidaEm));
    if (!d) continue; // saiu depois da meia-noite do último dia (não acontece com saídas <= agora)
    d.saidas++;
    const estornada = c.estornadaEm && c.estornadaEm <= agora;
    if (estornada) {
      d.estornos++;
      d.valorEstornado += c.valorCentavos;
      continue;
    }
    d.faturamento += c.valorCentavos;
    faturamento += c.valorCentavos;
    porForma[c.forma] = porForma[c.forma] ?? { quantidade: 0, valor: 0 };
    porForma[c.forma].quantidade++;
    porForma[c.forma].valor += c.valorCentavos;
    if (c.valorCentavos > 0) pagas++;
    if (c.confirmadoGerente) gerente++;
  }

  console.log("\nDia (São Paulo)  Entradas  Saídas  Faturamento     Estornos");
  for (const [dia, d] of porDia) {
    console.log(
      `${dia}       ${String(d.entradas).padStart(5)}  ${String(d.saidas).padStart(6)}  ${reais(d.faturamento).padStart(13)}` +
        `  ${d.estornos ? `${d.estornos} (${reais(d.valorEstornado)})` : "-"}`,
    );
  }
  console.log("\nPor forma de pagamento (sem estornos):");
  for (const [forma, f] of Object.entries(porForma).sort()) {
    console.log(`  ${forma.padEnd(13)} ${String(f.quantidade).padStart(5)}  ${reais(f.valor)}`);
  }
  const totalEstornos = [...porDia.values()].reduce((a, d) => a + d.estornos, 0);
  console.log(`\nFaturamento 30 dias: ${reais(faturamento)}`);
  console.log(`Ticket médio (saídas pagas, sem estorno): ${reais(Math.round(faturamento / Math.max(pagas, 1)))}`);
  console.log(`Estornos: ${totalEstornos}   Confirmados pelo gerente: ${gerente}   No pátio agora: ${noPatio}`);
}

// ---------------------------------------------------------------------------
// Principal
// ---------------------------------------------------------------------------
const agora = Date.now();
const hoje = diaSP(agora);
const dias = Array.from({ length: DIAS }, (_, i) => somarDias(hoje, i - (DIAS - 1)));

console.log(`Estacionamento Demonstração: ${dias[0]} a ${hoje} (agora ${iso(agora)})`);
console.log(SO_RESUMO ? "Modo --so-resumo: nada será enviado." : `Enviando para ${URL_FUNCAO}`);

const todosCarros = [];
let falhou = false;
for (const maquina of MAQUINAS) {
  const { eventos, carros } = montarEventos(maquina, dias, agora);
  todosCarros.push(...carros);
  if (SO_RESUMO) {
    console.log(`  ${maquina.serial}: ${eventos.length} eventos`);
    continue;
  }
  const r = await enviarMaquina(maquina, eventos);
  const faltando = eventos.filter((e) => !r.aceitos.has(e.id));
  console.log(`  ${maquina.serial}: ${eventos.length} eventos em ${r.lotes} lotes (${r.envios} envios), ` +
    `${r.aceitos.size} aceitos, ${r.recusados.length} recusados`);
  if (r.recusados.length || faltando.length) {
    falhou = true;
    r.recusados.slice(0, 10).forEach((x) => console.log(`    recusado ${x.id}: ${x.motivo}`));
    faltando.slice(0, 10).forEach((e) => console.log(`    sem resposta: ${e.id}`));
  }
}

resumir(todosCarros, agora, dias);
if (falhou) {
  console.error("\nHouve eventos recusados ou sem resposta (veja acima).");
  process.exit(1);
}
