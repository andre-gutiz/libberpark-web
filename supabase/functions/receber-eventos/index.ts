// receber-eventos — única porta de entrada das máquinas (W2)
//
// POST /functions/v1/receber-eventos
//   Cabeçalhos: X-Terminal-Serial, X-Terminal-Chave
//   Corpo:      { "eventos": [ ...até 100... ] }
//   Resposta:   { "aceitos": [ids], "recusados": [{ "id", "motivo" }] }
//
// Publicada com verify_jwt = false: a máquina não usa login do Supabase.
// Quem confere a máquina é a função SQL public.receber_eventos (serial + hash da chave).
// Toda a regra de negócio está no banco; aqui só tratamos o HTTP.

import { createClient } from "npm:@supabase/supabase-js@2";

const LIMITE_BYTES = 1_000_000; // 1 MB por lote
const LIMITE_EVENTOS = 100;

const STATUS_POR_ERRO: Record<string, number> = {
  terminal_nao_autorizado: 401,
  terminal_desativado: 403,
  lote_maior_que_100: 413,
  eventos_deve_ser_lista: 400,
};

function responder(status: number, corpo: unknown): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, // chave mestra: só existe aqui, no servidor
  { auth: { persistSession: false, autoRefreshToken: false } },
);

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return responder(405, { erro: "use_post" });
  }

  const serial = req.headers.get("x-terminal-serial")?.trim();
  const chave = req.headers.get("x-terminal-chave")?.trim();
  if (!serial || !chave) {
    return responder(401, { erro: "terminal_nao_autorizado" });
  }

  const texto = await req.text();
  if (texto.length > LIMITE_BYTES) {
    return responder(413, { erro: "lote_grande_demais" });
  }

  let corpo: { eventos?: unknown };
  try {
    corpo = JSON.parse(texto);
  } catch {
    return responder(400, { erro: "json_invalido" });
  }

  const eventos = corpo?.eventos;
  if (!Array.isArray(eventos)) {
    return responder(400, { erro: "eventos_deve_ser_lista" });
  }
  if (eventos.length > LIMITE_EVENTOS) {
    return responder(413, { erro: "lote_maior_que_100" });
  }

  const { data, error } = await supabase.rpc("receber_eventos", {
    p_serial: serial,
    p_chave: chave,
    p_eventos: eventos,
  });

  if (error) {
    // nunca registrar a chave no log
    console.error("receber_eventos falhou", { serial, codigo: error.code, mensagem: error.message });
    return responder(500, { erro: "falha_interna" });
  }

  if (data?.erro) {
    if (data.erro === "terminal_nao_autorizado") {
      console.warn("terminal nao autorizado", { serial });
    }
    return responder(STATUS_POR_ERRO[data.erro] ?? 400, { erro: data.erro });
  }

  return responder(200, data);
});
