// Teste das funções de pagamento com Supabase e Asaas falsos (rode: node supabase/functions/teste_pagamento.mjs)
import assert from "node:assert/strict";
const ENV = { LIMITE_POR_10MIN: "1000", SUPABASE_URL: "https://abc.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "svc", ASAAS_API_KEY: "$aact_hmlg_x", ASAAS_URL: "https://api-sandbox.asaas.com/v3", CPF_PEPPER: "segredo-longo-segredo-longo-segredo-longo", ASAAS_WEBHOOK_TOKEN: "t".repeat(40) };
let handler; globalThis.Deno = { env: { get: (k) => ENV[k] }, serve: (h) => { handler = h; } };

const UID = "11111111-2222-3333-4444-555555555555";
const aceites = () => [{ usuario_id: UID, tipo: "termos", versao: "2026-12", aceito: true }, { usuario_id: UID, tipo: "privacidade", versao: "2026-12", aceito: true }];
const db = { assinaturas: [], perfis: [], eventos_pagamento: [], teste_usado: [], consentimentos: aceites() }; const asaasChamadas = []; const usuariosApagados = []; let asaasPagamentos = {};
const R = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const m = init.method || "GET"; const body = init.body ? JSON.parse(init.body) : null;
  if (url.endsWith("/auth/v1/user")) { const t = init.headers.Authorization; return t === "Bearer bom" ? R({ id: "11111111-2222-3333-4444-555555555555", email: "a@b.com", email_confirmed_at: "x" }) : R({}, 401); }
  if (url.includes("/auth/v1/admin/users/") && m === "DELETE") { usuariosApagados.push(url.split("/").pop()); return R({}); }
  if (url.includes("/rest/v1/")) {
    const [tab, qs = ""] = url.split("/rest/v1/")[1].split("?"); const q = new URLSearchParams(qs); const t = db[tab];
    const filtro = (l) => l.filter((r) => [...q.entries()].every(([k, v]) => !v.startsWith("eq.") || String(r[k]) === decodeURIComponent(v.slice(3))));
    if (m === "GET") return R(filtro(t));
    if (m === "POST") {
      const ign = (init.headers.Prefer || "").includes("ignore-duplicates"), merge = (init.headers.Prefer || "").includes("merge-duplicates");
      const chave = tab === "perfis" ? "id" : tab === "eventos_pagamento" ? "id" : "usuario_id"; const ex = t.find((r) => r[chave] === body[chave]);
      if (ex && ign) return R([]); if (ex && merge) { Object.assign(ex, body); return R([]); }
      if (tab === "assinaturas" && t.some((r) => r.documento_hash === body.documento_hash)) return R({}, 409);
      t.push({ ...(tab === "assinaturas" ? { status: "ativa" } : {}), ...body }); return R([body]);
    }
    if (m === "PATCH") { filtro(t).forEach((r) => Object.assign(r, body)); return R([]); }
    if (m === "DELETE") { db[tab] = t.filter((r) => !filtro([r]).length); return R([]); }
  }
  if (url.startsWith(ENV.ASAAS_URL)) {
    const c = url.slice(ENV.ASAAS_URL.length); asaasChamadas.push([m, c, body]);
    if (c === "/customers") return R({ id: "cus_1" });
    if (c.startsWith("/customers/") && m === "GET") return R({ id: "cus_1", cpfCnpj: cpfCliente });
    if (c === "/checkouts") return R({ id: "chk_1" });
    if (c.startsWith("/subscriptions?customer=")) return R({ data: [{ id: "sub_auto" }] });
    if (c === "/subscriptions" && m === "POST") return R({ id: "sub_1" });
    if (c.endsWith("/payments") && c.startsWith("/subscriptions/")) return R({ data: [{ invoiceUrl: "https://sandbox.asaas.com/i/abc" }] });
    if (c.startsWith("/payments/")) return R(asaasPagamentos[c.slice(10)] || {}, asaasPagamentos[c.slice(10)] ? 200 : 404);
    if (c.startsWith("/subscriptions/") && m === "DELETE") return R({ deleted: true });
  }
  throw new Error("chamada inesperada " + m + " " + url);
};
let cpfCliente = "529.982.247-25";
const post = (tratar, corpo, token = "bom", extra = {}) => tratar(new Request("https://x/f", { method: "POST", headers: { authorization: "Bearer " + token, "Content-Type": "application/json", ...extra }, body: JSON.stringify(corpo) }));
const carregar = async (n) => { handler = null; const mod = await import(`./${n}/index.ts?${Math.random()}`); return mod.tratar; };

const assinar = await carregar("assinar");
let r = await post(assinar, { nome: "Maria Silva", documento: "529.982.247-25", forma: "pix" }, "ruim"); assert.equal(r.status, 401);
{ const guarda = db.consentimentos; db.consentimentos = []; r = await post(assinar, { nome: "Maria Silva", documento: "529.982.247-25", forma: "pix" }); assert.equal(r.status, 412); assert.equal((await r.json()).precisaAceite, true);   // sem aceite não assina
  db.consentimentos = [{ usuario_id: UID, tipo: "termos", versao: "2020-01", aceito: true }]; r = await post(assinar, { nome: "Maria Silva", documento: "529.982.247-25", forma: "pix" }); assert.equal(r.status, 412);   // versão antiga não vale
  db.consentimentos = guarda; }
r = await post(assinar, { nome: "Maria Silva", documento: "111.111.111-11" }); assert.equal(r.status, 400);           // CPF inválido
r = await post(assinar, { nome: "Ma", documento: "529.982.247-25", forma: "pix" }); assert.equal(r.status, 400);
r = await post(assinar, { nome: "Maria Silva", documento: "529.982.247-25", forma: "pix" }); assert.equal(r.status, 200);
let j = await r.json(); assert.match(j.url, /^https:\/\/sandbox\.asaas\.com\//);
assert.equal(db.perfis[0].plano, "starter"); assert.ok(Date.parse(db.perfis[0].plano_ate) > Date.now() + 7 * 864e5);
assert.equal(db.assinaturas.length, 1); assert.ok(!JSON.stringify(db.assinaturas).includes("52998224725"));      // não guarda o CPF
const criada = asaasChamadas.find((c) => c[1] === "/subscriptions" && c[0] === "POST")[2];
assert.equal(criada.value, 9.99); assert.equal(criada.billingType, "UNDEFINED"); assert.equal(criada.cycle, "MONTHLY");
const dias = (Date.parse(criada.nextDueDate) - Date.now()) / 864e5; assert.ok(dias > 5.5 && dias < 7.5, "1ª cobrança em ~7 dias: " + dias);
const antes = asaasChamadas.length;
r = await post(assinar, { nome: "Maria Silva", documento: "529.982.247-25", forma: "pix" }); j = await r.json(); assert.equal(j.jaTinha, true);      // não cria outra
assert.ok(!asaasChamadas.slice(antes).some((c) => c[0] === "POST" && c[1] === "/subscriptions"));
db.assinaturas = []; db.assinaturas.push({ usuario_id: "outro", documento_hash: await (async () => { const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(ENV.CPF_PEPPER), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return [...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode("52998224725")))].map((b) => b.toString(16).padStart(2, "0")).join(""); })(), status: "ativa" });
r = await post(assinar, { nome: "Maria Silva", documento: "52998224725", forma: "pix" }); assert.equal(r.status, 409);                                   // mesmo CPF, outra conta

// webhook
db.assinaturas = [{ usuario_id: "11111111-2222-3333-4444-555555555555", asaas_subscription_id: "sub_1", status: "ativa" }]; db.perfis = [{ id: "11111111-2222-3333-4444-555555555555", plano: "starter", plano_ate: new Date(Date.now() + 864e5).toISOString() }];
const hook = await carregar("webhook-asaas");
const ev = { id: "evt_1", event: "PAYMENT_RECEIVED", payment: { id: "pay_1", subscription: "sub_1" } };
asaasPagamentos = { pay_1: { id: "pay_1", subscription: "sub_1", status: "RECEIVED", value: 9.99 } };
r = await post(hook, ev, "x", { "asaas-access-token": "errado" }); assert.equal(r.status, 401);
r = await post(hook, ev, "x", { "asaas-access-token": ENV.ASAAS_WEBHOOK_TOKEN }); assert.equal(r.status, 200);
assert.ok(Date.parse(db.perfis[0].plano_ate) > Date.now() + 30 * 864e5);                      // 1 dia que faltava + 31
const ate = db.perfis[0].plano_ate;
r = await post(hook, ev, "x", { "asaas-access-token": ENV.ASAAS_WEBHOOK_TOKEN }); assert.equal((await r.json()).repetido, true); assert.equal(db.perfis[0].plano_ate, ate);   // repetido não soma de novo
asaasPagamentos = { pay_2: { id: "pay_2", subscription: "OUTRA", status: "RECEIVED" } };
r = await post(hook, { id: "evt_2", event: "PAYMENT_RECEIVED", payment: { id: "pay_2", subscription: "sub_1" } }, "x", { "asaas-access-token": ENV.ASAAS_WEBHOOK_TOKEN }); assert.equal(r.status, 500);   // aviso falso não libera
assert.equal(db.perfis[0].plano_ate, ate);
asaasPagamentos = { pay_3: { id: "pay_3", subscription: "sub_1", status: "PENDING" } };
r = await post(hook, { id: "evt_3", event: "PAYMENT_RECEIVED", payment: { id: "pay_3", subscription: "sub_1" } }, "x", { "asaas-access-token": ENV.ASAAS_WEBHOOK_TOKEN }); assert.equal(r.status, 500);
r = await post(hook, { id: "evt_4", event: "SUBSCRIPTION_DELETED", subscription: { id: "sub_1" } }, "x", { "asaas-access-token": ENV.ASAAS_WEBHOOK_TOKEN });
assert.equal(db.assinaturas[0].status, "cancelada"); assert.equal(db.perfis[0].plano, "starter");        // fica até o fim do pago
r = await post(hook, { id: "evt_5", event: "PAYMENT_REFUNDED", payment: { id: "p", subscription: "sub_1" } }, "x", { "asaas-access-token": ENV.ASAAS_WEBHOOK_TOKEN });
assert.equal(db.perfis[0].plano, "gratis");

// cancelar
db.assinaturas[0].status = "ativa"; const canc = await carregar("cancelar");
r = await post(canc, {}, "ruim"); assert.equal(r.status, 401);
r = await post(canc, {}); assert.equal(r.status, 200); assert.equal(db.assinaturas[0].status, "cancelada");
assert.ok(asaasChamadas.some((c) => c[0] === "DELETE" && c[1] === "/subscriptions/sub_1"));

// ---- cartão (Checkout): cartão validado agora, plano só quando o checkout é concluído
db.assinaturas = []; db.perfis = []; asaasChamadas.length = 0;
r = await post(assinar, { forma: "cartao" }); assert.equal(r.status, 200); j = await r.json();      // direto, sem nome nem CPF
assert.equal(j.url, "https://sandbox.asaas.com/checkoutSession/show?id=chk_1");
assert.equal(db.assinaturas[0].status, "aguardando"); assert.equal(db.assinaturas[0].forma, "cartao"); assert.equal(db.perfis.length, 0);   // ainda sem plano
const ck = asaasChamadas.find((c) => c[1] === "/checkouts")[2];
assert.deepEqual(ck.billingTypes, ["CREDIT_CARD"]); assert.deepEqual(ck.chargeTypes, ["RECURRENT"]); assert.equal(ck.customer, undefined); assert.equal(ck.customerData, undefined); assert.equal(ck.items[0].value, 9.99);
const d2 = (Date.parse(ck.subscription.nextDueDate.replace(" ", "T")) - Date.now()) / 864e5; assert.ok(d2 > 5.5 && d2 < 7.9, "1ª cobrança em ~7 dias: " + d2);
assert.ok(!asaasChamadas.some((c) => c[1] === "/subscriptions" && c[0] === "POST"));                  // quem cria a assinatura é o Asaas, depois do cartão
r = await post(assinar, { forma: "cartao" }); assert.equal(r.status, 200); assert.equal(db.assinaturas.length, 1);   // tentar de novo funciona
const hook2 = await carregar("webhook-asaas"); const tk = { "asaas-access-token": ENV.ASAAS_WEBHOOK_TOKEN };
r = await post(hook2, { id: "e1", event: "CHECKOUT_PAID", checkout: { id: "chk_1", customer: "cus_1" } }, "x", tk); assert.equal(r.status, 200);
assert.equal(db.perfis[0].plano, "starter"); assert.ok(Date.parse(db.perfis[0].plano_ate) > Date.now() + 7 * 864e5 && Date.parse(db.perfis[0].plano_ate) < Date.now() + 9 * 864e5);
assert.equal(db.assinaturas[0].status, "ativa"); assert.ok(!db.assinaturas[0].documento_hash.startsWith("pendente")); assert.equal(db.assinaturas[0].asaas_customer_id, "cus_1");   // CPF conferido pelo webhook
// 1ª cobrança automática (dia 8): o Asaas manda o aviso com o cliente, ainda sem o código da assinatura guardado
asaasPagamentos = { pay_a: { id: "pay_a", subscription: "sub_auto", customer: "cus_1", status: "CONFIRMED", value: 9.99 } };
r = await post(hook2, { id: "e2", event: "PAYMENT_CONFIRMED", payment: { id: "pay_a", subscription: "sub_auto", customer: "cus_1" } }, "x", tk); assert.equal(r.status, 200);
assert.ok(Date.parse(db.perfis[0].plano_ate) > Date.now() + 30 * 864e5); assert.equal(db.assinaturas[0].asaas_subscription_id, "sub_auto");
// só o PAYMENT_CREATED chegou (o Asaas não mandou CHECKOUT_PAID): cartão registrado também libera
{
  const salvaPerfis = db.perfis, salvaAss = db.assinaturas; db.perfis = []; asaasChamadas.length = 0;
  db.assinaturas = [{ usuario_id: "u3", asaas_checkout_id: "chk_pc", asaas_customer_id: "checkout-u3", documento_hash: "pendente-u3", status: "aguardando" }];
  asaasPagamentos = { pay_c: { id: "pay_c", customer: "cus_1", subscription: "sub_chk", checkoutSession: "chk_pc", billingType: "CREDIT_CARD", value: 9.99 } };
  const evc = { id: "e8", event: "PAYMENT_CREATED", payment: { id: "pay_c", customer: "cus_1", subscription: "sub_chk", checkoutSession: "chk_pc", billingType: "CREDIT_CARD", creditCard: { creditCardToken: "tok" }, status: "PENDING" } };
  r = await post(hook2, evc, "x", tk); assert.equal(r.status, 200);
  assert.equal(db.perfis[0].plano, "starter"); assert.equal(db.assinaturas[0].status, "ativa"); assert.equal(db.assinaturas[0].asaas_subscription_id, "sub_chk");
  const ate1 = db.perfis[0].plano_ate;
  r = await post(hook2, { ...evc, id: "e9" }, "x", tk); assert.equal(db.perfis[0].plano_ate, ate1);       // aviso repetido não estende
  r = await post(hook2, { id: "e10", event: "PAYMENT_CREATED", payment: { id: "pay_d", subscription: "sub_chk", billingType: "PIX" } }, "x", tk); assert.equal(r.status, 200);   // outros PAYMENT_CREATED são ignorados
  db.perfis = salvaPerfis; db.assinaturas = salvaAss;
}
// aviso falso de cartão (a cobrança não confere no Asaas): não libera
{
  const salvaPerfis = db.perfis, salvaAss = db.assinaturas; db.perfis = [];
  db.assinaturas = [{ usuario_id: "u4", asaas_checkout_id: "chk_f", asaas_customer_id: "checkout-u4", documento_hash: "pendente-u4", status: "aguardando" }];
  asaasPagamentos = { pay_f: { id: "pay_f", checkoutSession: "OUTRO", billingType: "CREDIT_CARD", value: 9.99 } };
  r = await post(hook2, { id: "e20", event: "PAYMENT_CREATED", payment: { id: "pay_f", customer: "cus_1", subscription: "s", checkoutSession: "chk_f", billingType: "CREDIT_CARD", creditCard: { creditCardToken: "t" } } }, "x", tk);
  assert.equal(db.perfis.length, 0); assert.equal(db.assinaturas[0].status, "aguardando");
  // pagamento de valor muito abaixo do preço não libera plano
  db.assinaturas[0].asaas_subscription_id = "sub_baixo";
  asaasPagamentos = { pay_b: { id: "pay_b", subscription: "sub_baixo", status: "RECEIVED", value: 0.5 } };
  r = await post(hook2, { id: "e21", event: "PAYMENT_RECEIVED", payment: { id: "pay_b", subscription: "sub_baixo" } }, "x", tk); assert.equal(r.status, 200);
  assert.equal(db.perfis.length, 0);
  db.perfis = salvaPerfis; db.assinaturas = salvaAss;
}
// mesmo CPF em outra conta: não libera o plano e cancela a assinatura criada
{
  const hashDe = async (d) => { const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(ENV.CPF_PEPPER), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return [...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(d)))].map((b) => b.toString(16).padStart(2, "0")).join(""); };
  const salvaPerfis = db.perfis; db.perfis = []; asaasChamadas.length = 0;
  db.assinaturas = [{ usuario_id: "outro", documento_hash: await hashDe("52998224725"), status: "ativa" }, { usuario_id: "u2", asaas_checkout_id: "chk_7", asaas_customer_id: "checkout-u2", documento_hash: "pendente-u2", status: "aguardando" }];
  r = await post(hook2, { id: "e7", event: "CHECKOUT_PAID", checkout: { id: "chk_7", customer: "cus_1" } }, "x", tk); assert.equal(r.status, 200);
  assert.equal(db.perfis.length, 0); assert.equal(db.assinaturas.find((a) => a.usuario_id === "u2").status, "cancelada");
  assert.ok(asaasChamadas.some((c) => c[0] === "DELETE" && c[1] === "/subscriptions/sub_auto"));
  db.perfis = salvaPerfis;
}
// checkout abandonado libera para tentar de novo
db.assinaturas = [{ usuario_id: "u", asaas_checkout_id: "chk_9", status: "aguardando" }];
await post(hook2, { id: "e3", event: "CHECKOUT_EXPIRED", checkout: { id: "chk_9" } }, "x", tk); assert.equal(db.assinaturas.length, 0);
// cancelar assinatura criada pelo checkout (sem código de assinatura guardado): procura no Asaas
db.assinaturas = [{ usuario_id: "11111111-2222-3333-4444-555555555555", asaas_customer_id: "cus_1", asaas_subscription_id: null, status: "ativa" }];
asaasChamadas.length = 0; const canc2 = await carregar("cancelar"); r = await post(canc2, {}); assert.equal(r.status, 200);
assert.ok(asaasChamadas.some((c) => c[0] === "DELETE" && c[1] === "/subscriptions/sub_auto")); assert.equal(db.assinaturas[0].status, "cancelada");
// ---- segurança das funções ----
{
  const assin = await carregar("assinar"), canc = await carregar("cancelar");
  const comOrigem = (o) => ({ origin: o });
  // CORS fechado: outra origem é recusada; a do site passa e recebe só a própria origem
  r = await post(assin, { forma: "cartao" }, "bom", comOrigem("https://site-malicioso.example")); assert.equal(r.status, 403);
  r = await post(canc, {}, "bom", comOrigem("https://site-malicioso.example")); assert.equal(r.status, 403);
  r = await post(assin, { forma: "cartao" }, "bom", comOrigem("https://samgf123456789-a11y.github.io")); assert.notEqual(r.status, 403);
  assert.equal(r.headers.get("access-control-allow-origin"), "https://samgf123456789-a11y.github.io");
  r = await assin(new Request("https://x/f", { method: "OPTIONS", headers: { origin: "https://samgf123456789-a11y.github.io" } })); assert.equal(r.headers.get("access-control-allow-origin"), "https://samgf123456789-a11y.github.io");
  // sem login: 401
  r = await post(assin, { forma: "cartao" }, "token-ruim"); assert.equal(r.status, 401);
  // limite de pedidos: depois de 6 por usuário, 429
  ENV.LIMITE_POR_10MIN = "6"; const lim = await carregar("assinar"); let ultimo = 0; for (let i = 0; i < 9; i++) ultimo = (await post(lim, { forma: "cartao" })).status;
  assert.equal(ultimo, 429); ENV.LIMITE_POR_10MIN = "1000";
  // ASAAS_URL trocada por engano/ataque: a função se recusa a mandar a chave
  const urlOk = ENV.ASAAS_URL; ENV.ASAAS_URL = "https://asaas.evil.example/v3";
  const ruim = await carregar("assinar"); r = await post(ruim, { forma: "cartao" }); assert.equal(r.status, 503);
  const hookRuim = await carregar("webhook-asaas"); r = await post(hookRuim, { id: "z", event: "X" }, "x", { "asaas-access-token": ENV.ASAAS_WEBHOOK_TOKEN }); assert.equal(r.status, 503);
  ENV.ASAAS_URL = urlOk;
  // webhook com token errado: 401
  const hk = await carregar("webhook-asaas"); r = await post(hk, { id: "z1", event: "X" }, "x", { "asaas-access-token": "errado" }); assert.equal(r.status, 401);
  // pepper curto demais: não opera
  const pepperOk = ENV.CPF_PEPPER; ENV.CPF_PEPPER = "curto"; const pc = await carregar("assinar"); r = await post(pc, { forma: "cartao" }); assert.equal(r.status, 503); ENV.CPF_PEPPER = pepperOk;
}

// ---- LGPD: descadastro, exclusão da conta, CPF de conta excluída ----
{
  ENV.DESCADASTRO_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres!";
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(ENV.DESCADASTRO_SEGREDO), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const cod = async (u) => [...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode("descadastrar:" + u)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const des = await carregar("descadastrar"); db.perfis = [{ id: UID, alerta_email: true }]; db.consentimentos = aceites();
  const chama = (u, t, extra = {}) => des(new Request(`https://x/f?u=${u}&t=${t}`, { method: "POST", headers: extra }));
  let r2 = await chama(UID, "0".repeat(64)); assert.equal(r2.status, 400); assert.equal(db.perfis[0].alerta_email, true);   // código errado não faz nada
  r2 = await chama(UID, "zz"); assert.equal(r2.status, 400);
  r2 = await chama(UID, await cod(UID), { origin: "https://evil.example" }); assert.equal(r2.status, 403);
  r2 = await chama(UID, await cod(UID)); assert.equal(r2.status, 200); assert.equal(db.perfis[0].alerta_email, false);   // um clique, sem login
  assert.ok(db.consentimentos.some((c) => c.tipo === "marketing" && c.aceito === false));
  r2 = await chama("99999999-2222-3333-4444-555555555555", await cod(UID)); assert.equal(r2.status, 400);   // código de outra pessoa não serve
  const semSeg = ENV.DESCADASTRO_SEGREDO; ENV.DESCADASTRO_SEGREDO = "curto"; r2 = await (await carregar("descadastrar"))(new Request(`https://x/f?u=${UID}&t=${await cod(UID)}`, { method: "POST" })); assert.equal(r2.status, 503); ENV.DESCADASTRO_SEGREDO = semSeg;

  // exclusão: pede confirmação, cancela a cobrança, guarda só o código do CPF, apaga o usuário
  const ex = await carregar("excluir-conta");
  r2 = await post(ex, {}, "ruim"); assert.equal(r2.status, 401);
  r2 = await post(ex, { confirmar: "excluir" }); assert.equal(r2.status, 400); assert.equal(usuariosApagados.length, 0);
  db.assinaturas = [{ usuario_id: UID, status: "ativa", asaas_subscription_id: "sub_9", asaas_customer_id: "cus_1", documento_hash: "a".repeat(64) }]; const antes2 = asaasChamadas.length;
  r2 = await post(ex, { confirmar: "EXCLUIR" }); assert.equal(r2.status, 200);
  assert.ok(asaasChamadas.slice(antes2).some((c) => c[0] === "DELETE" && c[1] === "/subscriptions/sub_9"));
  assert.deepEqual(usuariosApagados, [UID]); assert.equal(db.teste_usado[0].documento_hash, "a".repeat(64));
  assert.deepEqual(Object.keys(db.teste_usado[0]), ["documento_hash"]);   // nada que ligue à pessoa

  // quem usou a semana grátis, apagou a conta e voltou com o mesmo CPF não ganha outra
  db.assinaturas = []; db.consentimentos = aceites(); db.teste_usado = [{ documento_hash: await (async () => { const kk = await crypto.subtle.importKey("raw", new TextEncoder().encode(ENV.CPF_PEPPER), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return [...new Uint8Array(await crypto.subtle.sign("HMAC", kk, new TextEncoder().encode("52998224725")))].map((b) => b.toString(16).padStart(2, "0")).join(""); })() }];
  r2 = await post(await carregar("assinar"), { nome: "Maria Silva", documento: "529.982.247-25", forma: "pix" }); assert.equal(r2.status, 409);
}
console.log("pagamento: todos os testes passaram");
