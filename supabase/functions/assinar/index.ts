// Função "assinar": cria o cliente no Asaas e devolve o link de pagamento. O plano é liberado pelo servidor, nunca pelo navegador.
//  forma "cartao": Asaas Checkout recorrente. O cartão é validado agora e a 1ª cobrança (R$ 9,99) só ocorre daqui a 7 dias,
//                  depois todo mês sozinha. O plano é liberado quando o Asaas avisa que o checkout foi concluído (webhook).
//  forma "pix": assinatura em que o cliente recebe a cobrança todo mês (Pix, boleto ou cartão). O teste começa na hora.
// Segredos (Edge Functions > Secrets): ASAAS_API_KEY, ASAAS_URL, CPF_PEPPER. Opcionais: SITE_URL (volta do checkout), PRECO (9.99), DIAS_TESTE (7), TERMOS_VERSAO (igual ao do site, em web/legal.js).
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

function documentoValido(d) {
  d = String(d || "").replace(/\D/g, "");
  if (/^(\d)\1+$/.test(d)) return false;
  if (d.length === 11) {
    for (const n of [9, 10]) { let t = 0; for (let i = 0; i < n; i++) t += Number(d[i]) * (n + 1 - i); const r = (t * 10) % 11 % 10; if (r !== Number(d[n])) return false; }
    return true;
  }
  if (d.length === 14) {
    const dv = (n) => { let t = 0, pe = n - 7; for (let i = 0; i < n; i++) { t += Number(d[i]) * pe--; if (pe < 2) pe = 9; } const r = t % 11; return r < 2 ? 0 : 11 - r; };
    return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
  }
  return false;
}
async function hmac(texto, chave) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(chave), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(texto));
  return [...new Uint8Array(s)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const hojeMaisDias = (dias) => { const d = new Date(Date.now() - 3 * 36e5 + dias * 864e5); return d.toISOString().slice(0, 10); };   // data de Brasília
// Lê a resposta do Asaas. Se deu erro, guarda no log do Supabase e devolve só a frase do Asaas (ex.: "CPF inválido").
async function lerAsaas(r, acao) {
  let j = {}; try { j = await r.json(); } catch { /* sem corpo */ }
  if (r.ok) return j;
  const motivo = r.status === 401 ? "pagamento indisponível no momento, tente mais tarde"   // o detalhe (chave/URL) fica só no log do Supabase
    : (Array.isArray(j.errors) && j.errors.map((e) => String(e.description || e.code || "")).filter(Boolean).join("; ")) || `erro ${r.status}`;
  console.error("Asaas", acao, r.status, r.status === 401 ? "chave recusada: confira ASAAS_API_KEY e ASAAS_URL (chave de teste só funciona com a URL de teste)" : JSON.stringify(j).slice(0, 500));
  return { motivo: motivo.slice(0, 300) };
}
const URL_ASAAS = /^https:\/\/(www\.)?(sandbox\.)?asaas\.com\//;

export async function tratar(req) {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors() });
  if (req.method !== "POST") return json({ erro: "Método não permitido." }, 405);
  const origem = req.headers.get("origin");
  if (origem && origem !== ORIGEM()) { await registrar("origem_recusada", { origem: origem.slice(0, 100) }); return json({ erro: "Origem não permitida." }, 403); }
  const ip = ipDe(req);
  if (!limite("ip:" + ip, 40, 600000)) return json({ erro: "Muitas tentativas. Aguarde alguns minutos." }, 429);
  const base = env("SUPABASE_URL"), servico = env("SUPABASE_SERVICE_ROLE_KEY"), asaas = env("ASAAS_URL", "https://api.asaas.com/v3").replace(/\/$/, "");
  const chaveAsaas = env("ASAAS_API_KEY"), pepper = env("CPF_PEPPER");
  if (!base || !servico || !chaveAsaas || pepper.length < 32) return json({ erro: "Pagamento ainda não configurado." }, 503);
  if (!URL_ASAAS_API.test(asaas)) { console.error("ASAAS_URL inválida (use https://api.asaas.com/v3 ou https://api-sandbox.asaas.com/v3)"); return json({ erro: "Pagamento ainda não configurado." }, 503); }

  // 1) quem está pedindo? (o token de login vem no cabeçalho)
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const ru = await fetch(`${base}/auth/v1/user`, { headers: { apikey: servico, Authorization: `Bearer ${token}` } });
  if (!ru.ok) return json({ erro: "Entre na sua conta para assinar." }, 401);
  const usuario = await ru.json();
  const uid = String(usuario.id || ""), email = String(usuario.email || "");
  if (!/^[0-9a-f-]{36}$/i.test(uid) || !email || !usuario.email_confirmed_at) return json({ erro: "Confirme o seu e-mail antes de assinar." }, 403);
  if (!limite("uid:" + uid, Math.max(1, Number(env("LIMITE_POR_10MIN", "6")) || 6), 600000)) { await registrar("limite_assinar", { uid }, uid); return json({ erro: "Muitas tentativas. Aguarde alguns minutos." }, 429); }

  let corpo; try { corpo = await req.json(); } catch { return json({ erro: "Pedido inválido." }, 400); }
  const forma = corpo.forma === "pix" ? "pix" : "cartao";
  const nome = String(corpo.nome || "").trim().slice(0, 100);
  const doc = String(corpo.documento || "").replace(/\D/g, "");
  // No cartão, o CPF é pedido pelo Asaas e conferido depois pelo webhook; no Pix/boleto, pedimos aqui.
  const comDoc = forma === "pix" || doc.length > 0;
  if (forma === "pix" && nome.length < 3) return json({ erro: "Informe o nome completo ou a razão social." }, 400);
  if (comDoc && !documentoValido(doc)) return json({ erro: "CPF ou CNPJ inválido. Confira os números." }, 400);

  const sb = (caminho, init = {}) => fetch(`${base}/rest/v1/${caminho}`, { ...init, headers: { apikey: servico, Authorization: `Bearer ${servico}`, "Content-Type": "application/json", ...(init.headers || {}) } });
  const as = (caminho, init = {}) => fetch(`${asaas}${caminho}`, { ...init, headers: { access_token: chaveAsaas, "User-Agent": "FerramentaLicitacoes", "Content-Type": "application/json", ...(init.headers || {}) } });
  const linkDe = async (subId) => {
    const r = await as(`/subscriptions/${encodeURIComponent(subId)}/payments`);
    const j = r.ok ? await r.json() : null;
    const url = j && j.data && j.data[0] && j.data[0].invoiceUrl;
    return URL_ASAAS.test(String(url || "")) ? url : null;
  };

  // limpa tentativas de cartão que não foram concluídas (do próprio usuário, ou antigas), para a pessoa poder tentar de novo
  await sb(`assinaturas?status=eq.aguardando&usuario_id=eq.${uid}`, { method: "DELETE" });
  await sb(`assinaturas?status=eq.aguardando&criado_em=lt.${encodeURIComponent(new Date(Date.now() - 2 * 36e5).toISOString())}`, { method: "DELETE" });

  // 1b) o aceite dos Termos e da Privacidade (versão atual) precisa estar registrado: o servidor confere, não o navegador
  const versao = env("TERMOS_VERSAO", "2026-12");
  const rcn = await sb(`consentimentos?usuario_id=eq.${uid}&aceito=eq.true&versao=eq.${encodeURIComponent(versao)}&tipo=in.(termos,privacidade)&select=tipo`);
  const tipos = rcn.ok ? (await rcn.json()).map((x) => x.tipo) : [];
  if (!tipos.includes("termos") || !tipos.includes("privacidade")) return json({ erro: "Antes de assinar, aceite os Termos de Uso e a Política de Privacidade.", precisaAceite: true }, 412);

  // 2) já assinou antes? Devolve o link da cobrança que existe, sem criar outro teste.
  const rj = await sb(`assinaturas?usuario_id=eq.${uid}&select=asaas_subscription_id,status,teste_ate`);
  const ja = rj.ok ? await rj.json() : [];
  if (ja[0]) {
    if (ja[0].status === "ativa") return json({ url: ja[0].asaas_subscription_id ? await linkDe(ja[0].asaas_subscription_id) : null, jaTinha: true, testeAte: ja[0].teste_ate });
    return json({ erro: "Esta conta já usou o período de teste. Fale com a gente para reativar." }, 409);
  }
  const hash = comDoc ? await hmac(doc, pepper) : "pendente-" + uid;
  if (comDoc) {
    const rd = await sb(`assinaturas?documento_hash=eq.${hash}&select=usuario_id`);
    const ru2 = await sb(`teste_usado?documento_hash=eq.${hash}&select=documento_hash`);   // contas já excluídas: só o código irreversível ficou
    if ((rd.ok && (await rd.json()).length) || (ru2.ok && (await ru2.json()).length)) { await registrar("cpf_repetido_assinar", {}, uid); return json({ erro: "Este CPF/CNPJ já usou o período de teste." }, 409); }
  }

  // 3) cliente + assinatura no Asaas
  // No cartão, o próprio checkout do Asaas pede telefone e endereço e cria o cliente; aqui não mandamos nenhum dado (o Asaas recusa dados incompletos).
  let cliente = { id: "" };
  if (forma !== "cartao") {
    const rc = await as("/customers", { method: "POST", body: JSON.stringify({ name: nome, cpfCnpj: doc, email, externalReference: uid }) });
    cliente = await lerAsaas(rc, "criar cliente");
    if (!cliente.id) return json({ erro: "O Asaas recusou os dados: " + cliente.motivo }, 502);
  }
  const dias = Math.max(0, Math.min(30, Number(env("DIAS_TESTE", "7")) || 7));
  const preco = (() => { const n = Number(env("PRECO", "9.99")); return Number.isFinite(n) && n >= 5 && n <= 500 ? Math.round(n * 100) / 100 : 9.99; })();   // o preço vem só do servidor, nunca do navegador
  const testeAte = new Date(Date.now() + (dias + 1) * 864e5).toISOString();

  if (forma === "cartao") {
    const site = env("SITE_URL", "https://samgf123456789-a11y.github.io/nexora").replace(/\/$/, "");
    const corpo = {
      billingTypes: ["CREDIT_CARD"], chargeTypes: ["RECURRENT"], minutesToExpire: 60,
      items: [{ name: "Avanço Licitações mensal", description: "Assinatura mensal", quantity: 1, value: preco }],
      subscription: { cycle: "MONTHLY", nextDueDate: `${hojeMaisDias(dias)} 12:00:00` } };
    // O Asaas só aceita endereços de volta que ele reconhece. Se recusar, abre o pagamento sem o "voltar ao site".
    let ck = { motivo: "" };
    let motivo1 = "";
    if (site) {
      const rk1 = await as("/checkouts", { method: "POST", body: JSON.stringify({ ...corpo, callback: { successUrl: `${site}/`, cancelUrl: `${site}/`, expiredUrl: `${site}/` } }) });
      ck = await lerAsaas(rk1, "criar checkout (com retorno)");
      motivo1 = ck.motivo || "";
    }
    if (!ck.id) {
      const rk = await as("/checkouts", { method: "POST", body: JSON.stringify(corpo) });
      ck = await lerAsaas(rk, "criar checkout");
      if (!ck.id && motivo1) ck = { motivo: motivo1 };   // o primeiro erro é o que explica o problema
    }
    if (!ck.id) return json({ erro: "O Asaas não abriu o pagamento no cartão: " + ck.motivo }, 502);
    const rgc = await sb("assinaturas", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ usuario_id: uid, asaas_customer_id: "checkout-" + uid, asaas_checkout_id: ck.id, documento_hash: hash, status: "aguardando", forma: "cartao", teste_ate: testeAte }) });
    if (!rgc.ok) { console.error("Supabase gravar assinatura", rgc.status, (await rgc.text()).slice(0, 500)); return json({ erro: "Não foi possível concluir. Tente de novo." }, 500); }
    const host = asaas.includes("sandbox") ? "https://sandbox.asaas.com" : "https://asaas.com";
    const link = URL_ASAAS.test(String(ck.link || "")) ? ck.link : `${host}/checkoutSession/show?id=${encodeURIComponent(ck.id)}`;
    return json({ url: link, forma: "cartao" });
  }
  const rs = await as("/subscriptions", { method: "POST", body: JSON.stringify({
    customer: cliente.id, billingType: "UNDEFINED", value: preco, nextDueDate: hojeMaisDias(dias), cycle: "MONTHLY",
    description: "Avanço Licitações - plano mensal", externalReference: uid }) });
  const sub = await lerAsaas(rs, "criar assinatura");
  if (!sub.id) return json({ erro: "O Asaas não criou a assinatura: " + sub.motivo }, 502);

  // 4) libera o teste grátis (vale os dias de teste + 1 dia de folga) e guarda a assinatura
  const rg = await sb("assinaturas", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ usuario_id: uid, asaas_customer_id: cliente.id, asaas_subscription_id: sub.id, documento_hash: hash, teste_ate: testeAte }) });
  if (!rg.ok) { console.error("Supabase gravar assinatura", rg.status, (await rg.text()).slice(0, 500)); await as(`/subscriptions/${encodeURIComponent(sub.id)}`, { method: "DELETE" }); return json({ erro: "Não foi possível concluir. Tente de novo." }, 500); }
  await sb("perfis?on_conflict=id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ id: uid, plano: "starter", plano_ate: testeAte }) });
  return json({ url: await linkDe(sub.id), testeAte });
}
Deno.serve(tratar);
