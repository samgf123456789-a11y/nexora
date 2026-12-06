// Função "descadastrar": link de um clique dos e-mails. Desliga os alertas e registra que o marketing foi recusado. Não exige login:
// o link carrega um código (HMAC) que só nós sabemos gerar. Segredo: DESCADASTRO_SEGREDO (32+ caracteres, o mesmo do GitHub Actions).
// Esta função precisa estar com "Verify JWT" DESLIGADO (quem clica no e-mail não está logado).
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

const igual = (a, b) => { if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; };
async function hmacHex(segredo, texto) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(texto)))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function tratar(req) {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors() });
  if (req.method !== "POST") return json({ erro: "Método não permitido." }, 405);
  const origem = req.headers.get("origin");   // o clique de um clique do e-mail vem sem "Origin"; do navegador, só do nosso site
  if (origem && origem !== ORIGEM()) { await registrar("origem_recusada", { origem: origem.slice(0, 100) }); return json({ erro: "Origem não permitida." }, 403); }
  if (!limite("ip:" + ipDe(req), 30, 600000)) return json({ erro: "Muitas tentativas. Aguarde alguns minutos." }, 429);
  const base = env("SUPABASE_URL"), servico = env("SUPABASE_SERVICE_ROLE_KEY"), segredo = env("DESCADASTRO_SEGREDO");
  if (!base || !servico || segredo.length < 32) return json({ erro: "Serviço ainda não configurado." }, 503);
  const q = new URL(req.url).searchParams; let u = q.get("u") || "", t = q.get("t") || "";
  if (!u || !t) { try { const c = await req.json(); u = String(c.u || ""); t = String(c.t || ""); } catch { /* sem corpo JSON */ } }
  if (!/^[0-9a-f-]{36}$/i.test(u) || !/^[0-9a-f]{64}$/i.test(t)) return json({ erro: "Link inválido." }, 400);
  if (!igual((await hmacHex(segredo, `descadastrar:${u}`)), t.toLowerCase())) { await registrar("descadastro_codigo_errado", {}); return json({ erro: "Link inválido." }, 400); }
  const sb = (c, init = {}) => fetch(`${base}/rest/v1/${c}`, { ...init, headers: { apikey: servico, Authorization: `Bearer ${servico}`, "Content-Type": "application/json", Prefer: "return=minimal", ...(init.headers || {}) } });
  const r1 = await sb(`perfis?id=eq.${u}`, { method: "PATCH", body: JSON.stringify({ alerta_email: false }) });
  const r2 = await sb("consentimentos", { method: "POST", body: JSON.stringify({ usuario_id: u, tipo: "marketing", versao: "descadastro", aceito: false }) });
  if (!r1.ok || !r2.ok) { console.error("descadastro falhou", r1.status, r2.status); return json({ erro: "Não foi possível agora. Entre em Minha conta e desligue os avisos." }, 502); }
  return json({ ok: true });
}
Deno.serve(tratar);
