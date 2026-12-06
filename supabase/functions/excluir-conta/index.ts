// Função "excluir-conta": o titular apaga a própria conta e os dados (LGPD, art. 18, VI). Cancela antes a assinatura, para não haver cobrança depois.
// Segredos: ASAAS_API_KEY, ASAAS_URL (os mesmos de "cancelar").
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
  if (!limite("ip:" + ipDe(req), 20, 600000)) return json({ erro: "Muitas tentativas. Aguarde alguns minutos." }, 429);
  const base = env("SUPABASE_URL"), servico = env("SUPABASE_SERVICE_ROLE_KEY"), asaas = env("ASAAS_URL", "https://api.asaas.com/v3").replace(/\/$/, ""), chave = env("ASAAS_API_KEY");
  if (!base || !servico) return json({ erro: "Serviço ainda não configurado." }, 503);
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const ru = await fetch(`${base}/auth/v1/user`, { headers: { apikey: servico, Authorization: `Bearer ${token}` } });
  if (!ru.ok) return json({ erro: "Entre na sua conta." }, 401);
  const uid = String((await ru.json()).id || "");
  if (!/^[0-9a-f-]{36}$/i.test(uid)) return json({ erro: "Entre na sua conta." }, 401);
  if (!limite("uid:" + uid, 3, 600000)) return json({ erro: "Muitas tentativas. Aguarde alguns minutos." }, 429);
  let corpo = {}; try { corpo = await req.json(); } catch { /* corpo vazio */ }
  if (String(corpo.confirmar || "") !== "EXCLUIR") return json({ erro: "Digite EXCLUIR para confirmar." }, 400);   // evita exclusão por clique sem querer
  const sb = (c, init = {}) => fetch(`${base}/rest/v1/${c}`, { ...init, headers: { apikey: servico, Authorization: `Bearer ${servico}`, "Content-Type": "application/json", ...(init.headers || {}) } });
  const r = await sb(`assinaturas?usuario_id=eq.${uid}&select=asaas_subscription_id,asaas_customer_id,documento_hash,status`);
  const a = r.ok ? (await r.json())[0] : null;
  if (a && (a.status === "ativa" || a.asaas_subscription_id)) {
    // cancela a cobrança antes de apagar; se não der, NÃO apaga (senão a pessoa continuaria sendo cobrada sem conta)
    if (!chave || !URL_ASAAS_API.test(asaas)) return json({ erro: "Não foi possível cancelar a cobrança agora. Tente mais tarde." }, 503);
    const AS = (c, m = "GET") => fetch(`${asaas}${c}`, { method: m, headers: { access_token: chave, "User-Agent": "FerramentaLicitacoes" } });
    let subs = a.asaas_subscription_id ? [a.asaas_subscription_id] : [];
    if (!subs.length && a.asaas_customer_id && !String(a.asaas_customer_id).startsWith("checkout-")) {
      const rl = await AS(`/subscriptions?customer=${encodeURIComponent(a.asaas_customer_id)}`); const l = rl.ok ? await rl.json() : { data: [] };
      subs = (l.data || []).map((x) => String(x.id)).filter(Boolean);
    }
    for (const id of subs) {
      const d = await AS(`/subscriptions/${encodeURIComponent(id)}`, "DELETE");
      if (!d.ok && d.status !== 404) return json({ erro: "Não foi possível cancelar a cobrança agora. Tente de novo." }, 502);
    }
  }
  // guarda só o código irreversível do CPF/CNPJ, sem ligação com a pessoa, para a semana grátis não ser repetida (5 anos)
  if (a && /^[0-9a-f]{64}$/i.test(String(a.documento_hash || ""))) {
    await sb("teste_usado?on_conflict=documento_hash", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify({ documento_hash: a.documento_hash }) });
  }
  // apaga o usuário; perfil, favoritas, buscas, consentimentos e assinatura saem junto (on delete cascade)
  const del = await fetch(`${base}/auth/v1/admin/users/${uid}`, { method: "DELETE", headers: { apikey: servico, Authorization: `Bearer ${servico}` } });
  if (!del.ok) { console.error("excluir usuário falhou", del.status); return json({ erro: "Não foi possível excluir agora. Tente de novo." }, 502); }
  await registrar("conta_excluida", {});   // sem identificar a pessoa
  return json({ ok: true });
}
Deno.serve(tratar);
