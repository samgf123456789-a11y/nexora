// Função "webhook-asaas": o Asaas avisa aqui quando um pagamento é recebido, a assinatura é cancelada etc.
// DESLIGUE "Verify JWT" nesta função (o Asaas não tem login). A proteção é o token secreto do cabeçalho asaas-access-token.
// Segredos: ASAAS_API_KEY, ASAAS_URL, ASAAS_WEBHOOK_TOKEN. No Asaas, ligue os eventos de Cobranças, Assinaturas e Checkout.
const env = (k, d = "") => Deno.env.get(k) ?? d;
async function registrar(tipo, detalhe = {}) {   // trilha de segurança (tabela eventos_seguranca); nunca derruba o pedido
  console.warn(JSON.stringify({ seguranca: tipo, ...detalhe }));
  try { const b = env("SUPABASE_URL"), k = env("SUPABASE_SERVICE_ROLE_KEY"); if (!b || !k) return;
    await fetch(`${b}/rest/v1/eventos_seguranca`, { method: "POST", headers: { apikey: k, Authorization: `Bearer ${k}`, "Content-Type": "application/json", Prefer: "return=minimal" }, body: JSON.stringify({ tipo, detalhe: JSON.stringify(detalhe).slice(0, 500) }) }); } catch { /* sem trilha, segue */ }
}
const URL_ASAAS_API = /^https:\/\/(api|api-sandbox)\.asaas\.com\/v3$/;
const resp = (status, obj = { ok: true }) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });
const DIAS_POR_PAGAMENTO = 31;

function igual(a, b) {   // comparação sem pistas de tempo
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

async function hmac(texto, chave) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(chave), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(texto));
  return [...new Uint8Array(s)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function tratar(req) {
  if (req.method !== "POST") return resp(405, { erro: "método" });
  const base = env("SUPABASE_URL"), servico = env("SUPABASE_SERVICE_ROLE_KEY"), asaas = env("ASAAS_URL", "https://api.asaas.com/v3").replace(/\/$/, "");
  const chaveAsaas = env("ASAAS_API_KEY"), segredo = env("ASAAS_WEBHOOK_TOKEN");
  if (!base || !servico || !chaveAsaas || segredo.length < 32 || !URL_ASAAS_API.test(asaas)) return resp(503, { erro: "não configurado" });
  if (!igual(req.headers.get("asaas-access-token") || "", segredo)) { await registrar("webhook_token_errado", { ip: String(req.headers.get("x-forwarded-for") || "").split(",")[0].trim().slice(0, 64) }); return resp(401, { erro: "token" }); }
  if (Number(req.headers.get("content-length") || 0) > 200000) return resp(413, { erro: "grande demais" });

  let ev; try { ev = await req.json(); } catch { return resp(400, { erro: "json" }); }
  const idEvento = String(ev.id || ""), tipo = String(ev.event || "");
  if (!idEvento || idEvento.length > 120 || !tipo) return resp(400, { erro: "evento" });
  const sb = (caminho, init = {}) => fetch(`${base}/rest/v1/${caminho}`, { ...init, headers: { apikey: servico, Authorization: `Bearer ${servico}`, "Content-Type": "application/json", ...(init.headers || {}) } });
  const asDel = (caminho) => fetch(`${asaas}${caminho}`, { method: "DELETE", headers: { access_token: chaveAsaas, "User-Agent": "FerramentaLicitacoes" } });
  const as = (caminho) => fetch(`${asaas}${caminho}`, { headers: { access_token: chaveAsaas, "User-Agent": "FerramentaLicitacoes" } });

  // o mesmo aviso pode chegar duas vezes: o segundo é ignorado
  const reg = await sb("eventos_pagamento?on_conflict=id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=representation" }, body: JSON.stringify({ id: idEvento }) });
  if (reg.ok && (await reg.json()).length === 0) return resp(200, { ok: true, repetido: true });

  const iso = () => new Date().toISOString();
  // acha a assinatura do cliente: pelo código da assinatura ou, se ela ainda não foi guardada, pelo código do cliente no Asaas
  const achar = async (subId, clienteId) => {
    for (const filtro of [subId && `asaas_subscription_id=eq.${encodeURIComponent(subId)}`, clienteId && `asaas_customer_id=eq.${encodeURIComponent(clienteId)}`]) {
      if (!filtro) continue;
      const r = await sb(`assinaturas?${filtro}&select=usuario_id,asaas_subscription_id,forma`); const l = r.ok ? await r.json() : [];
      if (l[0]) return l[0];
    }
    return null;
  };
  const planoAte = async (uid) => {
    const r = await sb(`perfis?id=eq.${uid}&select=plano_ate`); const l = r.ok ? await r.json() : [];
    return l[0] && l[0].plano_ate ? Date.parse(l[0].plano_ate) : 0;
  };
  const dias = Math.max(0, Math.min(30, Number(env("DIAS_TESTE", "7")) || 7));
  const PRECO_MINIMO = Math.max(1, (Number(env("PRECO", "9.99")) || 9.99) * 0.9);   // aceita pequenas diferenças de taxa/arredondamento, não valores bem menores

  // Cartão registrado no checkout: o Asaas avisa com CHECKOUT_PAID e/ou, ao criar a 1ª cobrança (que vence daqui a 7 dias)
  // já com o cartão do cliente guardado, com PAYMENT_CREATED. Qualquer um dos dois libera o teste grátis.
  const pg = ev.payment || {};
  const cartaoRegistrado = tipo === "PAYMENT_CREATED" && pg.checkoutSession && pg.billingType === "CREDIT_CARD" && pg.creditCard && pg.creditCard.creditCardToken;
  if (tipo === "CHECKOUT_PAID" || cartaoRegistrado) {
    const cid = String(tipo === "CHECKOUT_PAID" ? ((ev.checkout && ev.checkout.id) || "") : pg.checkoutSession);
    const r = cid ? await sb(`assinaturas?asaas_checkout_id=eq.${encodeURIComponent(cid)}&status=eq.aguardando&select=usuario_id`) : null;
    let linha = r && r.ok ? (await r.json())[0] : null;   // só quem está aguardando: o segundo aviso não libera de novo
    if (linha && cartaoRegistrado) {   // não confia só no aviso: confere no Asaas que a cobrança existe, é desse checkout e tem o valor certo
      const rp = await as(`/payments/${encodeURIComponent(String(pg.id || ""))}`); const p = rp.ok ? await rp.json() : null;
      if (!p || p.checkoutSession !== cid || p.billingType !== "CREDIT_CARD" || !(Number(p.value) >= PRECO_MINIMO)) { await registrar("pagamento_nao_confere", { evento: tipo, cid }); linha = null; }
    }
    if (linha) {
      const uid = String(linha.usuario_id); const ate = new Date(Date.now() + (dias + 1) * 864e5).toISOString();
      // o Asaas cria o cliente na própria tela de pagamento: pega o código e o CPF dele
      const cli = String(tipo === "CHECKOUT_PAID" ? ((ev.checkout && ev.checkout.customer) || "") : (pg.customer || ""));
      const subId = tipo === "CHECKOUT_PAID" ? "" : String(pg.subscription || "");
      let doc = "";
      if (cli) { const rc = await as(`/customers/${encodeURIComponent(cli)}`); const c = rc.ok ? await rc.json() : null; doc = String((c && c.cpfCnpj) || "").replace(/\D/g, ""); }
      const pepper = env("CPF_PEPPER");
      let hash = "";
      if (doc && pepper) {
        hash = await hmac(doc, pepper);
        const rd = await sb(`assinaturas?documento_hash=eq.${hash}&usuario_id=neq.${uid}&select=usuario_id`);
        const ru2 = await sb(`teste_usado?documento_hash=eq.${hash}&select=documento_hash`);
        if ((rd.ok && (await rd.json()).length) || (ru2.ok && (await ru2.json()).length)) {
          // este CPF/CNPJ já usou o teste em outra conta: não libera o plano e cancela a assinatura criada
          await registrar("cpf_repetido_checkout", { cid });
          const rs = cli ? await as(`/subscriptions?customer=${encodeURIComponent(cli)}`) : null; const ls = rs && rs.ok ? (await rs.json()).data || [] : [];
          for (const sub of ls) await asDel(`/subscriptions/${encodeURIComponent(sub.id)}`);
          await sb(`assinaturas?usuario_id=eq.${uid}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status: "cancelada", atualizado_em: iso() }) });
          return resp(200, { ok: true, cpfRepetido: true });
        }
      }
      await sb("perfis?on_conflict=id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ id: uid, plano: "starter", plano_ate: ate }) });
      await sb(`assinaturas?usuario_id=eq.${uid}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status: "ativa", teste_ate: ate, atualizado_em: iso(), ...(cli ? { asaas_customer_id: cli } : {}), ...(subId ? { asaas_subscription_id: subId } : {}), ...(hash ? { documento_hash: hash } : {}) }) });
    }
  } else if (tipo === "CHECKOUT_CANCELED" || tipo === "CHECKOUT_EXPIRED") {
    const cid = String((ev.checkout && ev.checkout.id) || "");
    if (cid) await sb(`assinaturas?asaas_checkout_id=eq.${encodeURIComponent(cid)}&status=eq.aguardando`, { method: "DELETE" });   // libera para tentar de novo
  } else if (tipo === "PAYMENT_RECEIVED" || tipo === "PAYMENT_CONFIRMED") {
    const pid = String((ev.payment && ev.payment.id) || "");
    if (!pid) return resp(200, { ok: true, ignorado: true });
    // confere no Asaas se o pagamento existe de fato e é de uma assinatura (não confia só no aviso)
    const rp = await as(`/payments/${encodeURIComponent(pid)}`); const p = rp.ok ? await rp.json() : null;
    if (!p || !p.subscription || p.subscription !== ev.payment.subscription || !["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"].includes(p.status)) {
      await sb(`eventos_pagamento?id=eq.${encodeURIComponent(idEvento)}`, { method: "DELETE" });   // deixa o Asaas tentar de novo
      return resp(500, { erro: "pagamento não confere" });
    }
    if (!(Number(p.value) >= PRECO_MINIMO)) { await registrar("valor_abaixo_do_preco", { pid, valor: Number(p.value) }); return resp(200, { ok: true, ignorado: true }); }   // não libera plano por valor menor que o preço
    let linha = await achar(p.subscription, p.customer);
    if (!linha && p.checkoutSession) {   // cobrança nascida do checkout: acha pelo código do checkout
      const rk = await sb(`assinaturas?asaas_checkout_id=eq.${encodeURIComponent(String(p.checkoutSession))}&select=usuario_id,asaas_subscription_id,forma`);
      linha = rk.ok ? (await rk.json())[0] || null : null;
    }
    if (!linha) return resp(200, { ok: true, ignorado: true });
    const uid = String(linha.usuario_id);
    const ate = new Date(Math.max(Date.now(), await planoAte(uid)) + DIAS_POR_PAGAMENTO * 864e5).toISOString();
    await sb("perfis?on_conflict=id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ id: uid, plano: "starter", plano_ate: ate }) });
    await sb(`assinaturas?usuario_id=eq.${uid}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status: "ativa", asaas_subscription_id: p.subscription, atualizado_em: iso() }) });
  } else if (tipo === "PAYMENT_REFUNDED" || tipo === "PAYMENT_CHARGEBACK_REQUESTED") {
    const linha = await achar(String((ev.payment && ev.payment.subscription) || ""), String((ev.payment && ev.payment.customer) || ""));
    if (linha) await sb(`perfis?id=eq.${linha.usuario_id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ plano: "gratis", plano_ate: iso() }) });
  } else if (tipo === "SUBSCRIPTION_DELETED" || tipo === "SUBSCRIPTION_INACTIVATED") {
    const linha = await achar(String((ev.subscription && ev.subscription.id) || ""), String((ev.subscription && ev.subscription.customer) || ""));   // o cliente continua até o fim do que já pagou
    if (linha) await sb(`assinaturas?usuario_id=eq.${linha.usuario_id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status: "cancelada", atualizado_em: iso() }) });
  }
  return resp(200);
}
Deno.serve(tratar);
