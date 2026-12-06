// Função "cancelar": o cliente cancela a própria assinatura. Ele continua com o plano até o fim do que já foi pago/testado.
// Segredos: ASAAS_API_KEY, ASAAS_URL.
const env = (k, d = "") => Deno.env.get(k) ?? d;
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...cors(), "Content-Type": "application/json" } });

// ---- Segurança comum (as três funções repetem este bloco, porque cada uma é colada separadamente no painel do Supabase) ----
// Só o seu site pode chamar esta função pelo navegador (CORS fechado). Chamadas sem "Origin" (servidor a servidor) seguem para a checagem de login.
const ORIGEM = () => { try { return new URL(env("SITE_URL", "https://samgf123456789-a11y.github.io/nexora")).origin; } catch { return "https://samgf123456789-a11y.github.io"; } };
const cors = () => ({ "Access-Control-Allow-Origin": ORIGEM(), "Vary": "Origin", "Access-Control-Allow-Headers": "authorization, content-type, apikey", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Max-Age": "600" });
const URL_ASAAS_API = /^https:\/\/(api|api-sandbox)\.asaas\.com\/v3$/;   // evita mandar a chave do Asaas para um endereço trocado por engano
// Limite de pedidos (em memória: segura o abuso comum; o Supabase e o Asaas também têm limites próprios).
const _uso = new Map();
function limite(chave, max, janelaMs) {
  const agora = Date.now(); const lista = (_uso.get(chave) || []).filter((t) => agora - t < janelaMs);
  if (lista.length >= max) { _uso.set(chave, lista); return false; }
  lista.push(agora); _uso.set(chave, lista);
  if (_uso.size > 5000) for (const [k, v] of _uso) if (!v.some((t) => agora - t < janelaMs)) _uso.delete(k);
  return true;
}
async function registrar(tipo, detalhe = {}, uid = null) {   // trilha de segurança (tabela eventos_seguranca); nunca derruba o pedido
  console.warn(JSON.stringify({ seguranca: tipo, ...detalhe }));
  try { const b = env("SUPABASE_URL"), k = env("SUPABASE_SERVICE_ROLE_KEY"); if (!b || !k) return;
    await fetch(`${b}/rest/v1/eventos_seguranca`, { method: "POST", headers: { apikey: k, Authorization: `Bearer ${k}`, "Content-Type": "application/json", Prefer: "return=minimal" }, body: JSON.stringify({ tipo, usuario_id: uid, detalhe: JSON.stringify(detalhe).slice(0, 500) }) }); } catch { /* sem trilha, segue */ }
}
const ipDe = (req) => String(req.headers.get("x-forwarded-for") || "").split(",")[0].trim().slice(0, 64) || "?";

export async function tratar(req) {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors() });
  if (req.method !== "POST") return json({ erro: "Método não permitido." }, 405);
  const origem = req.headers.get("origin");
  if (origem && origem !== ORIGEM()) { await registrar("origem_recusada", { origem: origem.slice(0, 100) }); return json({ erro: "Origem não permitida." }, 403); }
  if (!limite("ip:" + ipDe(req), 40, 600000)) return json({ erro: "Muitas tentativas. Aguarde alguns minutos." }, 429);
  const base = env("SUPABASE_URL"), servico = env("SUPABASE_SERVICE_ROLE_KEY"), asaas = env("ASAAS_URL", "https://api.asaas.com/v3").replace(/\/$/, ""), chave = env("ASAAS_API_KEY");
  if (!base || !servico || !chave) return json({ erro: "Pagamento ainda não configurado." }, 503);
  if (!URL_ASAAS_API.test(asaas)) { console.error("ASAAS_URL inválida"); return json({ erro: "Pagamento ainda não configurado." }, 503); }
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const ru = await fetch(`${base}/auth/v1/user`, { headers: { apikey: servico, Authorization: `Bearer ${token}` } });
  if (!ru.ok) return json({ erro: "Entre na sua conta." }, 401);
  const uid = String((await ru.json()).id || "");
  if (!/^[0-9a-f-]{36}$/i.test(uid)) return json({ erro: "Entre na sua conta." }, 401);
  if (!limite("uid:" + uid, Math.max(1, Number(env("LIMITE_POR_10MIN", "6")) || 6), 600000)) return json({ erro: "Muitas tentativas. Aguarde alguns minutos." }, 429);
  const sb = (c, init = {}) => fetch(`${base}/rest/v1/${c}`, { ...init, headers: { apikey: servico, Authorization: `Bearer ${servico}`, "Content-Type": "application/json", ...(init.headers || {}) } });
  const r = await sb(`assinaturas?usuario_id=eq.${uid}&select=asaas_subscription_id,asaas_customer_id,status`);
  const a = r.ok ? (await r.json())[0] : null;
  if (!a) return json({ erro: "Você não tem assinatura." }, 404);
  if (a.status === "cancelada") return json({ ok: true });
  if (a.status === "aguardando") { await sb(`assinaturas?usuario_id=eq.${uid}`, { method: "DELETE" }); return json({ ok: true }); }   // cartão ainda não concluído
  const AS = (c, m = "GET") => fetch(`${asaas}${c}`, { method: m, headers: { access_token: chave, "User-Agent": "FerramentaLicitacoes" } });
  let subs = a.asaas_subscription_id ? [a.asaas_subscription_id] : [];
  if (!subs.length && a.asaas_customer_id) {   // assinatura criada pelo checkout: procura pelo cliente
    const rl = await AS(`/subscriptions?customer=${encodeURIComponent(a.asaas_customer_id)}`); const l = rl.ok ? await rl.json() : { data: [] };
    subs = (l.data || []).map((x) => String(x.id)).filter(Boolean);
  }
  for (const id of subs) {
    const d = await AS(`/subscriptions/${encodeURIComponent(id)}`, "DELETE");
    if (!d.ok && d.status !== 404) return json({ erro: "Não foi possível cancelar agora. Tente de novo." }, 502);
  }
  await sb(`assinaturas?usuario_id=eq.${uid}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status: "cancelada", atualizado_em: new Date().toISOString() }) });
  return json({ ok: true });
}
Deno.serve(tratar);
