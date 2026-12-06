/* Avanço Licitações — front-end sem etapa de build.
   Fontes de dados, em ordem: Supabase (se configurado) → data/oportunidades.json → data/demo.json */
(function () {
  "use strict";

  const CFG = window.NEXORA_CONFIG || {};
  // Aceita o endereço do Supabase mesmo com "/" no fim ou com caminho a mais (ex.: /rest/v1/): usa só https://xxxx.supabase.co.
  const SB_URL = (() => { try { const u = new URL(String(CFG.SUPABASE_URL || "").trim()); return u.protocol === "https:" && /\.supabase\.(co|in)$/.test(u.hostname) ? u.origin : ""; } catch (e) { return ""; } })();
  const SB_KEY = String(CFG.SUPABASE_ANON_KEY || "").trim();
  const TEM_SUPABASE = !!(SB_URL && SB_KEY);
  // Os ids precisam ser os mesmos de collector/categorias.py (há um teste que confere).
  const CATEGORIAS = {
    escritorio_papelaria: "Escritório e papelaria",
    mobiliario: "Mobiliário",
    informatica_impressao: "Informática e impressão",
    tecnologia_software: "Software e serviços de TI",
    limpeza_higiene: "Limpeza e higiene",
    alimentos_bebidas: "Alimentos e bebidas",
    saude_medicamentos: "Saúde e medicamentos",
    construcao_obras: "Construção e obras",
    veiculos_combustiveis: "Veículos e combustíveis",
    uniformes_vestuario: "Uniformes e EPI",
    educacao_esporte: "Educação e esporte",
    eletrico_telecom: "Elétrica e telecomunicações",
    ferramentas_agro: "Ferramentas, máquinas e agro",
    casa_utensilios: "Casa, copa e eletrodomésticos",
    servicos_gerais: "Serviços gerais e terceirizados",
    outros: "Outros",
  };
  const TIPOS = { produtos: "Compra de produtos", servicos: "Serviços", obras: "Obras" };
  // Atalhos do perfil: o tipo de empresa marca as categorias que normalmente interessam a ela.
  const TIPOS_EMPRESA = {
    "Papelaria e material de escritório": ["escritorio_papelaria"],
    "Móveis e decoração": ["mobiliario", "casa_utensilios"],
    "Informática e tecnologia": ["informatica_impressao", "tecnologia_software", "eletrico_telecom"],
    "Limpeza e higiene": ["limpeza_higiene"],
    "Alimentos e bebidas": ["alimentos_bebidas"],
    "Saúde (farmácia, hospitalar, odontologia)": ["saude_medicamentos"],
    "Construção e engenharia": ["construcao_obras", "ferramentas_agro"],
    "Veículos, combustíveis e peças": ["veiculos_combustiveis"],
    "Uniformes e EPI": ["uniformes_vestuario"],
    "Educação e esporte": ["educacao_esporte"],
    "Elétrica e telecomunicações": ["eletrico_telecom"],
    "Serviços (vigilância, limpeza, eventos)": ["servicos_gerais"],
  };
  const UFS = ["AC","AL","AM","AP","BA","CE","DF","ES","GO","MA","MG","MS","MT","PA","PB","PE","PI","PR","RJ","RN","RO","RR","RS","SC","SE","SP","TO"];
  const SUGESTOES = ["cadeira", "papel A4", "medicamento", "uniforme", "combustível", "merenda", "software", "ar condicionado", "material de limpeza", "obra"];
  const PAGINA = 40;

  const S = {
    dados: [], demo: false, geradoEm: null, coleta: null, fonte: "",
    filtros: { q: "", uf: "", cat: "", tipo: "", vmin: "", vmax: "", prazo: "", novas: "", ordem: "prazo" },
    mostrar: PAGINA,
    perfil: lerLocal("nexora_perfil", { tipo: "visitante", razao: "", cnpj: "", ufs: [], cats: [], palavras: "", vmin: "", vmax: "", excluir: "", cidades: "", mods: [], prazomin: "", freq: "imediato", urgente: true, cnaeCats: [] }),
    sessao: lerSessao(),
    plano: "gratis",
    busca: "",
    buscaCat: "",
    mkt: { aba: "orgaos", q: "", uf: "", esfera: "", ordem: "compras", mostrar: 30 },
    fq: { q: "", uf: "", cat: "", ordem: "n", mostrar: 30 },
    precos: null,
    acompFiltro: "",
    vistoAte: lerLocal("nexora_visto_oport", 0),
    salvos: lerLocal("nexora_salvos", {}), // { id: { status, nota, salvoEm, o: oportunidade } } — só neste navegador
  };
  const CONTEUDO = window.NEXORA_CONTEUDO || { faq: [], planos: { gratis: [], pago: [] } };
  const STATUS = {
    interesse: "Tenho interesse",
    preparando: "Preparando proposta",
    enviada: "Proposta enviada",
    ganhei: "Ganhei",
    perdi: "Não ganhei ou desisti",
  };
  const STATUS_ATIVOS = ["interesse", "preparando", "enviada"];
  const emailContato = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(CFG.CONTATO_EMAIL || "") ? CFG.CONTATO_EMAIL : "";

  /* ------------------------------------------------ utilidades */
  function lerLocal(k, padrao) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : padrao; } catch (e) { return padrao; } }
  // A sessão de login fica só enquanto a aba estiver aberta: se algum dia um script malicioso rodasse aqui,
  // teria menos tempo para roubá-la. (Perfil e oportunidades acompanhadas continuam no localStorage.)
  function lerSessao() { try { const v = sessionStorage.getItem("nexora_sessao"); const j = v ? JSON.parse(v) : null; return j && typeof j.access_token === "string" && j.user && j.user.id ? j : null; } catch (e) { return null; } }
  function gravarSessao(v) { try { if (v) sessionStorage.setItem("nexora_sessao", JSON.stringify(v)); else sessionStorage.removeItem("nexora_sessao"); } catch (e) { /* bloqueado */ } }
  function gravarLocal(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* navegador bloqueou */ } }
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const brl = (n) => n == null ? "—" : Number(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
  const brlCurto = (n) => { n = Number(n) || 0; return n >= 1e9 ? "R$ " + (n / 1e9).toFixed(1).replace(".", ",") + " bi" : n >= 1e6 ? "R$ " + (n / 1e6).toFixed(1).replace(".", ",") + " mi" : n >= 1e3 ? "R$ " + Math.round(n / 1e3) + " mil" : brl(n); };
  const dataBR = (iso) => { if (!iso) return "—"; const d = new Date(iso); return isNaN(d) ? "—" : d.toLocaleDateString("pt-BR"); };
  // Dias de CALENDÁRIO até o fim da proposta: 0 = hoje, 1 = amanhã, -1 = já encerrou (inclusive hoje, se a hora passou).
  // O PNCP informa horário de Brasília sem fuso; o navegador lê como horário local (certo para quem está no Brasil).
  const diasAte = (iso) => {
    if (!iso) return null;
    const d = new Date(iso); if (isNaN(d)) return null;
    if (d < new Date()) return -1;
    const h = new Date(); h.setHours(0, 0, 0, 0);
    const a = new Date(d); a.setHours(0, 0, 0, 0);
    return Math.round((a - h) / 864e5);
  };
  const dataHoraBR = (iso) => { const d = new Date(iso); return isNaN(d) ? "—" : d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); };
  // "Nova" = apareceu na base nas últimas 24 horas (campo primeiro_visto, marcado pelo coletor)
  const nova = (o) => {
    if (!o.primeiro_visto) return false;
    const t = Date.parse(o.primeiro_visto);
    if (isNaN(t) || Date.now() - t >= 864e5) return false;
    const lim = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10); // publicada há no máximo ~2 dias
    return String(o.data_publicacao || "") >= lim;
  };
  const horaBR = (iso) => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); };
  const linkSeguro = (u) => (typeof u === "string" && /^https?:\/\//i.test(u)) ? u : null; // só http(s): bloqueia "javascript:"
  const soma = (a, f) => a.reduce((t, x) => t + (Number(f(x)) || 0), 0);
  const mediana = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const $ = (sel, el) => (el || document).querySelector(sel);

  /* ------------------------------------------------ oportunidades salvas (acompanhamento) */
  /* Sincronização com a nuvem (só com login): cada mudança é enviada em segundo plano; falha de rede não atrapalha o uso. */
  const nuvemFav = new Set();   // ids que já existem na conta
  const cabFav = () => ({ ...cabSupa(), "Content-Type": "application/json" });
  const logadoFav = () => TEM_SUPABASE && S.sessao && ID_UUID.test(S.sessao.user.id || "");
  async function enviarFav(id) {
    await garantirSessao();
    const r = S.salvos[id]; if (!logadoFav() || !r || !ID_OK.test(id)) return;
    const corpo = { etapa: STATUS[r.status] ? r.status : "interesse", nota: String(r.nota || "").slice(0, 500), atualizado_em: new Date().toISOString() };
    try {
      if (nuvemFav.has(id)) {
        await fetch(`${SB_URL}/rest/v1/favoritas?oportunidade_id=eq.${encodeURIComponent(id)}&usuario_id=eq.${S.sessao.user.id}`, { method: "PATCH", headers: { ...cabFav(), Prefer: "return=minimal" }, body: JSON.stringify(corpo) });
      } else {
        const x = await fetch(`${SB_URL}/rest/v1/favoritas`, { method: "POST", headers: { ...cabFav(), Prefer: "return=minimal" }, body: JSON.stringify({ usuario_id: S.sessao.user.id, oportunidade_id: id, salvo_em: r.salvoEm || new Date().toISOString(), ...corpo }) });
        if (x.ok || x.status === 409) nuvemFav.add(id);
      }
    } catch (e) { /* tenta de novo na próxima mudança ou no próximo login */ }
  }
  async function apagarFav(id) {
    await garantirSessao();
    if (!logadoFav() || !ID_OK.test(id)) return; nuvemFav.delete(id);
    try { await fetch(`${SB_URL}/rest/v1/favoritas?oportunidade_id=eq.${encodeURIComponent(id)}&usuario_id=eq.${S.sessao.user.id}`, { method: "DELETE", headers: cabFav() }); } catch (e) { /* idem */ }
  }
  // Depois do login: junta o que está na conta com o que está neste navegador (o mais recente de cada compra vence).
  async function sincronizarFavoritas() {
    await garantirSessao();
    if (!logadoFav()) return;
    try {
      const lista = await jget(`${SB_URL}/rest/v1/favoritas?select=oportunidade_id,etapa,nota,salvo_em,atualizado_em&limit=500`, { headers: cabSupa() });
      if (!Array.isArray(lista)) return;
      const remotas = new Map(); lista.forEach((f) => { if (f && ID_OK.test(String(f.oportunidade_id))) { remotas.set(f.oportunidade_id, f); nuvemFav.add(f.oportunidade_id); } });
      remotas.forEach((f, id) => {
        const o = S.dados.find((x) => x.numero_controle_pncp === id);
        const loc = S.salvos[id];
        if (!loc && o) S.salvos[id] = { status: STATUS[f.etapa] ? f.etapa : "interesse", nota: String(f.nota || "").slice(0, 500), salvoEm: f.salvo_em, o: { ...o } };
        else if (loc && STATUS[f.etapa] && Date.parse(f.atualizado_em) > Date.parse(loc.salvoEm || 0) && (loc.status !== f.etapa || (loc.nota || "") !== (f.nota || ""))) { loc.status = f.etapa; loc.nota = String(f.nota || "").slice(0, 500); }
      });
      gravarSalvos();
      for (const id of Object.keys(S.salvos)) if (!remotas.has(id)) await enviarFav(id);   // o que só existe aqui sobe para a conta
      render();
    } catch (e) { /* sem rede ou tabela ainda não criada: segue só com o navegador */ }
  }
  function gravarSalvos() { gravarLocal("nexora_salvos", S.salvos); }
  function estaSalvo(id) { return !!S.salvos[id]; }
  function alternarSalvo(id) {
    if (S.salvos[id]) { delete S.salvos[id]; gravarSalvos(); apagarFav(id); return; }
    const o = S.dados.find((x) => x.numero_controle_pncp === id);
    if (!o) return;
    S.salvos[id] = { status: "interesse", nota: "", salvoEm: new Date().toISOString(), o: { ...o } };
    gravarSalvos(); enviarFav(id);
  }
  // dado mais novo se a oportunidade ainda está na base; senão, a cópia guardada ao salvar
  function atual(reg, id) { return S.dados.find((x) => x.numero_controle_pncp === id) || reg.o; }

  function abertas() { return S.dados.filter((o) => { const d = diasAte(o.data_encerramento_proposta); return d === null || d >= 0; }); }

  function contar(lista, chave) {
    const m = new Map();
    lista.forEach((o) => { const k = o[chave]; if (k) { const e = m.get(k) || { n: 0, v: 0 }; e.n++; e.v += Number(o.valor_estimado) || 0; m.set(k, e); } });
    return [...m.entries()].map(([k, e]) => ({ k, ...e })).sort((a, b) => b.n - a.n);
  }

  const NOME_UF = { AC: "Acre", AL: "Alagoas", AM: "Amazonas", AP: "Amapá", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal", ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão", MG: "Minas Gerais", MS: "Mato Grosso do Sul", MT: "Mato Grosso", PA: "Pará", PB: "Paraíba", PE: "Pernambuco", PI: "Piauí", PR: "Paraná", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte", RO: "Rondônia", RR: "Roraima", RS: "Rio Grande do Sul", SC: "Santa Catarina", SE: "Sergipe", SP: "São Paulo", TO: "Tocantins" };
  // todos os 27 estados, mesmo os que estão com zero compras
  function porEstado(lista) {
    const c = new Map(contar(lista, "uf").map((i) => [i.k, i]));
    return UFS.map((u) => c.get(u) || { k: u, n: 0, v: 0 }).sort((a, b) => b.n - a.n || a.k.localeCompare(b.k));
  }
  const rotuloUF = (k) => NOME_UF[k] ? k + " · " + NOME_UF[k] : k;

  function barras(itens, rotulo) {
    if (!itens.length) return '<p class="empty">Sem dados para mostrar.</p>';
    const max = Math.max(1, ...itens.map((i) => i.n));
    return '<div class="bars">' + itens.map((i) =>
      `<div class="bar"><span>${esc(rotulo(i.k))}</span><span class="track"><span class="fill" style="display:block;width:${i.n ? Math.max(3, Math.round(i.n / max * 100)) : 0}%"></span></span><span class="n">${i.n}</span></div>`).join("") + "</div>";
  }

  /* compatibilidade 0–100 com o perfil da empresa */
  function aderencia(o) {
    const p = S.perfil; if (p.tipo !== "empresa") return null;
    const motivos = [], avisos = [];
    let pts = 0, max = 0;
    const cnae = p.cnaeCats || [];
    if (p.cats.length || cnae.length) {
      max += 40;
      if (p.cats.includes(o.categoria)) { pts += 40; motivos.push("É um tipo de produto que sua empresa vende"); }
      else if (cnae.includes(o.categoria)) { pts += 30; motivos.push("Combina com a atividade (CNAE) do seu CNPJ"); }
      else avisos.push("Categoria diferente do que sua empresa vende");
    }
    if (p.ufs.length) { max += 25; if (p.ufs.includes(o.uf)) { pts += 25; motivos.push("Fica em um estado que você atende (" + o.uf + ")"); } else avisos.push("Fora dos estados que você atende"); }
    const lista = (t) => norm(t || "").split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
    const pal = lista(p.palavras), texto = norm(o.objeto);
    if (pal.length) { max += 25; const w = pal.find((x) => texto.includes(x)); if (w) { pts += 25; motivos.push("Cita a palavra-chave \"" + w + "\""); } else avisos.push("Não cita nenhuma das suas palavras-chave"); }
    const exc = lista(p.excluir).find((x) => texto.includes(x));
    if (exc) return { nota: 0, motivos: [], avisos: ["Cita a palavra que você não quer: \"" + exc + "\""] };
    const cid = lista(p.cidades);
    if (cid.length) { max += 10; if (cid.includes(norm(o.municipio || ""))) { pts += 10; motivos.push("Fica em uma cidade que você escolheu"); } else avisos.push("Fora das cidades que você escolheu"); }
    if ((p.mods || []).length) { max += 5; if (p.mods.includes(o.modalidade_id)) { pts += 5; motivos.push("Modalidade que você disputa"); } else avisos.push("Modalidade que você não marcou"); }
    if (p.vmin !== "" || p.vmax !== "") {
      max += 10; const v = Number(o.valor_estimado) || 0;
      if ((p.vmin === "" || v >= Number(p.vmin)) && (p.vmax === "" || v <= Number(p.vmax))) { pts += 10; motivos.push("Valor dentro da sua faixa"); } else avisos.push("Valor fora da sua faixa");
    }
    return { nota: max ? Math.round(pts / max * 100) : null, motivos, avisos };
  }
  const compat = (o) => { const a = aderencia(o); return a ? a.nota : null; };

  /* ------------------------------------------------ dados */
  async function jget(url, opts) { const r = await fetch(url, opts); if (!r.ok) throw new Error(r.status); return r.json(); }

  // Aceita só uma lista de objetos com identificador em texto simples; o resto é descartado.
  const ID_OK = { test: (id) => /^[A-Za-z0-9._\/-]{1,80}$/.test(id) && !/^(__proto__|constructor|prototype)$/i.test(id) };
  function dadosValidos(lista) {
    if (!Array.isArray(lista)) return [];
    return lista.filter((o) => o && typeof o === "object" && !Array.isArray(o) && typeof o.numero_controle_pncp === "string" && ID_OK.test(o.numero_controle_pncp));
  }

  async function carregar() {
    if (TEM_SUPABASE) {
      try {
        const q = `${SB_URL}/rest/v1/oportunidades?select=*&order=data_encerramento_proposta.asc&limit=2000`;
        const linhas = dadosValidos(await jget(q, { headers: cabSupa() }));
        if (linhas.length) { S.dados = linhas; S.fonte = "PNCP (via Avanço Licitações)"; S.geradoEm = null; S.demo = false; return; }   // tabela vazia: usa os arquivos
      } catch (e) { /* cai para arquivos */ }
    }
    for (const arq of ["data/oportunidades.json", "data/demo.json"]) {
      try {
        const j = await jget(arq);
        if (j.oportunidades && j.oportunidades.length) {
          S.dados = dadosValidos(j.oportunidades); S.demo = !!j.demo; S.geradoEm = j.gerado_em; S.coleta = j.coleta || null; S.fonte = j.fonte || "";
          return;
        }
      } catch (e) { /* tenta o próximo */ }
    }
    S.dados = [];
  }

  // Preços pagos e fornecedores (gerado uma vez por dia). Se o arquivo não existir, as telas avisam.
  async function carregarPrecos() {
    try {
      const j = await jget("data/precos.json");
      const txt = (v, n) => String(v == null ? "" : v).slice(0, n);
      const num = (v) => { v = Number(v); return isFinite(v) && v >= 0 ? v : 0; };
      S.precos = {
        geradoEm: txt(j.gerado_em, 30),
        itens: (Array.isArray(j.itens) ? j.itens : []).filter((i) => i && Number(i.v) > 0).map((i) => ({ d: txt(i.d, 120), u: txt(i.u, 20), v: num(i.v), q: num(i.q), dt: txt(i.dt, 10), f: txt(i.f, 80), nd: norm(i.d) })),
        forn: (Array.isArray(j.fornecedores) ? j.fornecedores : []).filter((f) => f && /^[0-9]{14}$/.test(String(f.cnpj))).map((f) => ({
          cnpj: String(f.cnpj), nome: txt(f.nome, 120), n: num(f.n), valor: num(f.valor), ultima: txt(f.ultima, 10),
          ufs: (Array.isArray(f.ufs) ? f.ufs : []).map((u) => txt(u, 2)).filter((u) => UFS.includes(u)),
          cats: (Array.isArray(f.cats) ? f.cats : []).filter((c) => CATEGORIAS[c]),
          obj: (Array.isArray(f.obj) ? f.obj : []).slice(0, 3).map((o) => txt(o, 140)) })).map((f) => ({ ...f, busca: norm(f.nome + " " + f.cnpj + " " + f.obj.join(" ")) })),
      };
    } catch (e) { S.precos = null; }
  }
  // CPF (até 11 números) vira 000.000.000-00 e CNPJ (12 a 14) vira 00.000.000/0000-00, enquanto a pessoa digita
  function mascaraDoc(v) {
    const d = String(v || "").replace(/\D/g, "").slice(0, 14);
    if (d.length <= 11) return d.replace(/^(\d{3})(\d)/, "$1.$2").replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d)/, ".$1-$2");
    return d.replace(/^(\d{2})(\d)/, "$1.$2").replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d)/, ".$1/$2").replace(/(\d{4})(\d)/, "$1-$2");
  }
  const cnpjBR = (c) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  const dataCurta = (iso) => iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4) : "—";

  /* ------------------------------------------------ Supabase (login e perfil) */
  function cabSupa() {
    const h = { apikey: SB_KEY, "Content-Type": "application/json" };
    if (S.sessao) h.Authorization = "Bearer " + S.sessao.access_token;
    return h;
  }
  function abrirSessao(j) {
    S.sessao = { access_token: j.access_token, refresh_token: j.refresh_token || "", exp: Date.now() + (Number(j.expires_in) || 3600) * 1000, user: { id: j.user.id, email: j.user.email } };
    gravarSessao(S.sessao);
  }
  // O login do Supabase vale ~1 hora. Antes de falar com o servidor, renovamos se estiver perto de vencer.
  let renovando = null;
  async function garantirSessao() {
    const s = S.sessao; if (!s) return;
    if ((s.exp || 0) - Date.now() > 120000) return;
    if (renovando) return renovando;
    renovando = (async () => {
      try {
        if (!s.refresh_token) throw new Error("sem renovação");
        const r = await fetch(SB_URL + "/auth/v1/token?grant_type=refresh_token", { method: "POST", headers: { apikey: SB_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: s.refresh_token }) });
        const j = await r.json();
        if (!r.ok || !j.access_token || !j.user) throw new Error("renovação recusada");
        abrirSessao(j);
      } catch (e) {
        if (e.message !== "Failed to fetch") { S.sessao = null; gravarSessao(null); try { render(); } catch (e2) { /* a página ainda está abrindo */ } }   // sessão vencida de vez: volta a pedir login
      } finally { renovando = null; }
    })();
    return renovando;
  }
  // Código de verificação por e-mail (o Supabase manda o código no modelo "Confirm signup").
  async function postAuth(caminho, corpo) {
    const r = await fetch(SB_URL + caminho, { method: "POST", headers: { apikey: SB_KEY, "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    let j = {}; try { j = await r.json(); } catch (e) { /* sem corpo */ }
    return { ok: r.ok, j };
  }
  async function verificarCodigo(email, token) {
    const { ok, j } = await postAuth("/auth/v1/verify", { type: "signup", email, token });
    if (!ok || !j.access_token) throw new Error("Código incorreto ou vencido. Confira os números ou peça um novo código.");
    abrirSessao(j);
  }
  async function reenviarCodigo(email) {
    const { ok, j } = await postAuth("/auth/v1/resend", { type: "signup", email });
    if (!ok) throw new Error(/seconds|rate/i.test(String(j.msg || j.message || "")) ? "Aguarde um minuto para pedir outro código." : "Não foi possível reenviar o código agora.");
  }
  async function authSupa(modo, email, senha) {
    const url = modo === "criar" ? "/auth/v1/signup" : "/auth/v1/token?grant_type=password";
    const r = await fetch(SB_URL + url, { method: "POST", headers: { apikey: SB_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email, password: senha }) });
    const j = await r.json();
    if (!r.ok) {
      const m = String(j.msg || j.error_description || j.message || "");
      if (/email not confirmed|email_not_confirmed/i.test(m) || j.error_code === "email_not_confirmed") { const e = new Error("Falta confirmar o e-mail. Peça um novo código para continuar."); e.precisaCodigo = true; e.reenviar = true; throw e; }
      if (/invalid path|not found/i.test(m)) throw new Error("O endereço do Supabase em config.js parece incorreto. Use só https://SEU-PROJETO.supabase.co");
      if (/invalid api key|invalid jwt/i.test(m)) throw new Error("A chave pública em config.js está incorreta. Use a chave Publishable (ou anon), nunca a secret.");
      throw new Error(m || "Não foi possível entrar.");
    }
    if (!j.access_token) { const e = new Error("Enviamos um código de verificação para o seu e-mail."); e.precisaCodigo = true; throw e; }
    abrirSessao(j);
    try { localStorage.removeItem("nexora_sessao"); } catch (e) { /* versões antigas guardavam aqui */ }
  }
  const listaTexto = (t) => norm(t || "").split(/[,;\n]/).map((x) => x.trim()).filter(Boolean).slice(0, 30).map((x) => x.slice(0, 60));
  async function salvarPerfilRemoto() {
    await garantirSessao();
    if (!TEM_SUPABASE || !S.sessao) return;
    const p = S.perfil;
    const cnpj = String(p.cnpj || "").replace(/\D/g, "");
    const r = await fetch(SB_URL + "/rest/v1/perfis?on_conflict=id", {
      method: "POST", headers: { ...cabSupa(), Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ id: S.sessao.user.id, tipo: p.tipo, razao_social: (p.razao || "").slice(0, 200) || null, cnpj: cnpj.length === 14 ? cnpj : null, ufs_interesse: p.ufs, categorias_interesse: p.cats, palavras_chave: norm(p.palavras).split(/[,;\n]/).map((x) => x.trim()).filter(Boolean), valor_min: p.vmin === "" ? null : Number(p.vmin), valor_max: p.vmax === "" ? null : Number(p.vmax), alerta_email: !!p.alerta,
        palavras_excluir: listaTexto(p.excluir), cidades: listaTexto(p.cidades), modalidades: (p.mods || []).map(Number).filter((n) => n >= 1 && n <= 20),
        prazo_min_dias: p.prazomin === "" || p.prazomin == null ? null : Math.max(0, Math.min(90, Number(p.prazomin) || 0)),
        frequencia: ["imediato", "diario", "semanal"].includes(p.freq) ? p.freq : "imediato", urgente_imediato: p.urgente !== false }),
    });
    if (!r.ok) throw new Error("O servidor recusou o perfil (" + r.status + ").");   // antes: dizia "salvo" mesmo se falhasse
  }
  // Depois do login, o perfil guardado na nuvem vale mais do que o do navegador (se já for de empresa).
  async function carregarPerfilRemoto() {
    await garantirSessao();
    if (!TEM_SUPABASE || !S.sessao || !ID_UUID.test(S.sessao.user.id || "")) return;
    verificarAceite();
    try {
      const r = await jget(`${SB_URL}/rest/v1/perfis?id=eq.${S.sessao.user.id}&select=tipo,razao_social,cnpj,ufs_interesse,categorias_interesse,palavras_chave,valor_min,valor_max,plano,plano_ate,alerta_email,palavras_excluir,cidades,modalidades,prazo_min_dias,frequencia,urgente_imediato`, { headers: cabSupa() });
      const d = Array.isArray(r) && r[0]; if (!d) return;
      S.plano = d.plano !== "gratis" && (!d.plano_ate || Date.parse(d.plano_ate) > Date.now()) ? "pago" : "gratis";
      S.planoAte = d.plano_ate || null;
      try { const a = await jget(`${SB_URL}/rest/v1/assinaturas?select=status,teste_ate&limit=1`, { headers: cabSupa() }); S.assin = Array.isArray(a) && a[0] ? a[0] : null; } catch (e) { S.assin = null; }
      if (d.tipo === "empresa") {
        S.perfil = { tipo: "empresa", razao: String(d.razao_social || "").slice(0, 200), cnpj: String(d.cnpj || "").slice(0, 14),
          ufs: (d.ufs_interesse || []).filter((u) => UFS.includes(u)), cats: (d.categorias_interesse || []).filter((c) => CATEGORIAS[c]),
          palavras: (d.palavras_chave || []).slice(0, 50).join(", ").slice(0, 600), vmin: d.valor_min == null ? "" : String(d.valor_min), vmax: d.valor_max == null ? "" : String(d.valor_max), alerta: !!d.alerta_email,
          excluir: (d.palavras_excluir || []).slice(0, 30).join(", "), cidades: (d.cidades || []).slice(0, 30).join(", "), mods: (d.modalidades || []).filter((n) => Number.isInteger(n)),
          prazomin: d.prazo_min_dias == null ? "" : String(d.prazo_min_dias), freq: ["imediato", "diario", "semanal"].includes(d.frequencia) ? d.frequencia : "imediato", urgente: d.urgente_imediato !== false, cnaeCats: S.perfil.cnaeCats || [] };
        gravarLocal("nexora_perfil", S.perfil);
      } else { S.perfil.alerta = !!d.alerta_email; }
      render(); avisarNovidades();
    } catch (e) { /* segue com o perfil do navegador */ }
    sincronizarFavoritas();
  }

  /* ------------------------------------------------ LGPD: aceite dos termos, marketing, baixar e excluir os dados */
  const LEG = window.NEXORA_LEGAL || {};
  const VERSAO_TERMOS = String(LEG.TERMOS_VERSAO || "2026-12");
  const CHAVE_PENDENTE = "nexora_aceite_pendente";   // aceite marcado no cadastro, gravado depois que o e-mail é confirmado
  async function gravarConsentimentos(itens) {
    await garantirSessao(); if (!logadoFav()) return false;
    try {
      const r = await fetch(`${SB_URL}/rest/v1/consentimentos`, { method: "POST", headers: { ...cabFav(), Prefer: "return=minimal" },
        body: JSON.stringify(itens.map((i) => ({ tipo: i[0], versao: i[1] || VERSAO_TERMOS, aceito: !!i[2] }))) });
      return r.ok;
    } catch (e) { return false; }
  }
  async function lerConsentimentos() {   // o registro mais recente de cada tipo; null se não deu para ler
    await garantirSessao(); if (!logadoFav()) return null;
    try {
      const l = await jget(`${SB_URL}/rest/v1/consentimentos?select=tipo,versao,aceito,quando&order=id.desc&limit=200`, { headers: cabSupa() });
      if (!Array.isArray(l)) return null; const m = {}; for (const c of l) if (!m[c.tipo]) m[c.tipo] = c; return m;
    } catch (e) { return null; }
  }
  let verificandoAceite = false;
  async function verificarAceite(forcar) {
    if (verificandoAceite || !logadoFav()) return; verificandoAceite = true;
    try {
      let pend = null; try { pend = JSON.parse(sessionStorage.getItem(CHAVE_PENDENTE) || "null"); } catch (e) { /* sem pendência */ }
      if (pend && String(pend.email || "").toLowerCase() === String(S.sessao.user.email || "").toLowerCase()) {
        const ok = await gravarConsentimentos([["termos", pend.versao, true], ["privacidade", pend.versao, true], ["maioridade", pend.versao, true], ["marketing", pend.versao, !!pend.mkt]]);
        if (ok) { try { sessionStorage.removeItem(CHAVE_PENDENTE); } catch (e) { /* ok */ } }
      }
      const m = await lerConsentimentos(); if (!m) return;   // sem rede ou tabela ainda não criada: não trava o uso
      const antes = JSON.stringify(S.consent || null); S.consent = m;
      const em = (t) => m[t] && m[t].aceito && m[t].versao === VERSAO_TERMOS;
      if (!(em("termos") && em("privacidade") && m.maioridade && m.maioridade.aceito)) abrirAceite();
      else if (antes !== JSON.stringify(m) && viewAtual() === "conta") render();
    } finally { verificandoAceite = false; }
  }
  function abrirAceite() {
    const d = $("#dlg-aceite"); if (!d || d.open) return;
    if (document.getElementById("nx-banner")) { document.addEventListener("nx-cookies", abrirAceite, { once: true }); return; }   // primeiro a escolha de cookies (a janela de aceite bloquearia o aviso)
    ["ac-termos", "ac-maior", "ac-mkt"].forEach((id) => { $("#" + id).checked = false; }); $("#aceite-erro").textContent = "";
    d.showModal();
  }
  async function confirmarAceite() {
    const erro = $("#aceite-erro"); erro.textContent = "";
    if (!$("#ac-termos").checked || !$("#ac-maior").checked) { erro.textContent = "Marque os dois itens obrigatórios para continuar."; return; }
    const b = $("#aceite-ok"); b.disabled = true;
    const ok = await gravarConsentimentos([["termos", "", true], ["privacidade", "", true], ["maioridade", "", true], ["marketing", "", $("#ac-mkt").checked]]);
    b.disabled = false;
    if (!ok) { erro.textContent = "Não foi possível registrar o aceite agora. Tente de novo em instantes."; return; }
    S.consent = await lerConsentimentos(); $("#dlg-aceite").close(); render();
  }
  function blocoPrivacidade() {
    const mail = emailContato ? ` <a href="mailto:${esc(emailContato)}">${esc(emailContato)}</a>` : "";
    if (!S.sessao || !TEM_SUPABASE) return `<section class="card" style="margin-bottom:16px"><h2>Privacidade</h2>
      <p class="small" style="margin:8px 0;max-width:70ch">Sem login, o perfil e o que você acompanha ficam só neste navegador. Você pode apagá-los quando quiser.</p>
      <p><button class="btn sm" data-acao="limpar-local">Apagar os dados deste navegador</button> <a class="small" href="privacidade.html">Política de Privacidade</a></p></section>`;
    const mk = !!(S.consent && S.consent.marketing && S.consent.marketing.aceito);
    return `<section class="card" style="margin-bottom:16px" id="privacidade"><h2>Privacidade e dados</h2>
      <label class="chip" style="margin:10px 0;align-items:flex-start;gap:8px;text-align:left"><input type="checkbox" id="pv-mkt"${mk ? " checked" : ""} style="margin-top:3px"><span>Quero receber novidades e ofertas do Avanço Licitações por e-mail. <span class="muted small">(Opcional. Não tem relação com os alertas de licitações acima. Desmarque quando quiser.)</span></span></label>
      <p class="small" id="pv-msg" role="status" style="margin:0 0 10px"></p>
      <p style="display:flex;gap:8px;flex-wrap:wrap;margin:0 0 10px"><button class="btn sm" data-acao="baixar-dados">Baixar meus dados</button> <button class="btn sm" data-acao="excluir-conta">Excluir minha conta</button></p>
      <p class="small muted" style="margin:0;max-width:70ch">Ao excluir, cancelamos a assinatura e apagamos seus dados (exceto o que a lei manda guardar; veja a <a href="privacidade.html">Política de Privacidade</a>). Outros pedidos sobre os seus dados, ou dúvidas: fale com o encarregado${mail || " pelo canal de contato do site"}.</p></section>`;
  }
  async function baixarMeusDados() {
    await garantirSessao(); if (!logadoFav()) return;
    const h = cabSupa(), pegar = async (q) => { try { return await jget(`${SB_URL}/rest/v1/${q}`, { headers: h }); } catch (e) { return null; } };
    const dados = {
      gerado_em: new Date().toISOString(),
      conta: { id: S.sessao.user.id, email: S.sessao.user.email },
      perfil: await pegar("perfis?select=*"), licitacoes_favoritas: await pegar("favoritas?select=*"), buscas_salvas: await pegar("buscas_salvas?select=*"),
      assinatura: await pegar("assinaturas?select=status,teste_ate,criado_em"), aceites: await pegar("consentimentos?select=tipo,versao,aceito,quando&order=id"),
      neste_navegador: { perfil: lerLocal("nexora_perfil", null), acompanhando: S.salvos },
    };
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(dados, null, 2)], { type: "application/json" }));
    a.download = "meus-dados-avanco-licitacoes.json"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function limparLocal() {
    if (!confirm("Apagar o perfil e as licitações acompanhadas guardados neste navegador?")) return;
    try { Object.keys(localStorage).filter((k) => k.startsWith("nexora_")).forEach((k) => localStorage.removeItem(k)); } catch (e) { /* bloqueado */ }
    location.reload();
  }
  async function excluirConta() {
    const erro = $("#ex-erro"); erro.textContent = "";
    if ($("#ex-conf").value.trim().toUpperCase() !== "EXCLUIR") { erro.textContent = "Digite EXCLUIR para confirmar."; return; }
    const b = $("#ex-ok"); b.disabled = true; const rot = b.textContent; b.textContent = "Excluindo…";
    try {
      await chamarFuncao("excluir-conta", { confirmar: "EXCLUIR" }, "A exclusão automática não está disponível agora. Escreva para o encarregado (e-mail na Política de Privacidade) e apagamos a conta.");
      try { Object.keys(localStorage).filter((k) => k.startsWith("nexora_")).forEach((k) => localStorage.removeItem(k)); } catch (e) { /* ok */ }
      S.sessao = null; gravarSessao(null); S.plano = "gratis"; S.assin = null; S.consent = null; $("#dlg-excluir").close(); location.hash = "#quemsomos"; render();
      alert("Sua conta e seus dados foram excluídos. Se havia assinatura, ela foi cancelada.");
    } catch (e) { erro.textContent = e.message; }
    b.disabled = false; b.textContent = rot;
  }
  const ID_UUID = /^[0-9a-fA-F-]{36}$/;
  async function sair() {
    const token = S.sessao && S.sessao.access_token;
    S.sessao = null; gravarSessao(null); render();
    // encerra a sessão também no servidor, para o token não continuar valendo
    if (TEM_SUPABASE && token) { try { await fetch(SB_URL + "/auth/v1/logout", { method: "POST", headers: { apikey: SB_KEY, Authorization: "Bearer " + token } }); } catch (e) { /* sem rede: o token expira sozinho */ } }
  }

  /* ------------------------------------------------ filtros */
  function filtrar(lista, f) {
    const q = norm(f.q);
    return lista.filter((o) => {
      if (f.uf && o.uf !== f.uf) return false;
      if (f.cat && o.categoria !== f.cat) return false;
      if (f.tipo && o.tipo !== f.tipo) return false;
      if (f.novas && !nova(o)) return false;
      const v = Number(o.valor_estimado) || 0;
      if (f.vmin !== "" && v < Number(f.vmin)) return false;
      if (f.vmax !== "" && v > Number(f.vmax)) return false;
      if (f.prazo) { const d = diasAte(o.data_encerramento_proposta); if (d === null || d < 0 || d > Number(f.prazo)) return false; }
      if (q && !(norm(o.objeto).includes(q) || norm(o.orgao_nome).includes(q) || norm(o.municipio).includes(q))) return false;
      return true;
    });
  }
  function ordenar(lista, ordem) {
    const a = [...lista];
    if (ordem === "valor") a.sort((x, y) => (Number(y.valor_estimado) || 0) - (Number(x.valor_estimado) || 0));
    else if (ordem === "compat") a.sort((x, y) => (compat(y) ?? -1) - (compat(x) ?? -1));
    else if (ordem === "recentes") a.sort((x, y) => String(y.data_publicacao).localeCompare(String(x.data_publicacao)));
    else a.sort((x, y) => String(x.data_encerramento_proposta || "9").localeCompare(String(y.data_encerramento_proposta || "9")));
    return a;
  }

  /* ------------------------------------------------ componentes de tela */
  function selo(o) {
    return (nova(o) ? '<span class="tag ok">Nova</span> ' : "") + (alterada(o) ? '<span class="tag warn" title="' + esc(((o.alteracao && o.alteracao.textos) || []).join("; ")) + '">Edital alterado</span> ' : "") + seloPrazo(o);
  }
  const alterada = (o) => { const a = o && o.alteracao; const t = a && Date.parse(a.em); return !!t && Date.now() - t < 7 * 864e5; };
  function seloPrazo(o) {
    const d = diasAte(o.data_encerramento_proposta);
    if (d === null) return '<span class="tag off">Prazo não informado</span>';
    if (d < 0) return '<span class="tag off">Encerrada</span>';
    if (d === 0) return `<span class="tag warn">Encerra hoje${horaBR(o.data_encerramento_proposta) ? " às " + horaBR(o.data_encerramento_proposta) : ""}</span>`;
    if (d === 1) return '<span class="tag warn">Encerra amanhã</span>';
    if (d <= 3) return `<span class="tag warn">Encerra em ${d} dias</span>`;
    return `<span class="tag">Encerra em ${d} dias</span>`;
  }

  // Guia genérico de participação. Não substitui o edital: cada órgão pode pedir mais ou menos.
  function guia(o) {
    const docs = [
      "CNPJ ativo, com atividade (CNAE) compatível com o que está sendo comprado",
      "Certidões de regularidade: federal (Receita e PGFN), FGTS e trabalhista (CNDT), além da estadual e da municipal quando o edital pedir",
      "Cadastro na plataforma onde a disputa acontece (o botão “Enviar proposta” leva até ela)",
      "Proposta com preço, marca e especificação dos itens, como pede o termo de referência",
    ];
    if (o.tipo === "obras") docs.push("Registro da empresa e do responsável técnico no CREA ou CAU, e atestados de obras parecidas já executadas");
    if (o.tipo === "servicos") docs.push("Atestados de capacidade técnica de serviços parecidos (muitos editais pedem)");
    const mod = String(o.modalidade_nome || "");
    let nota = "";
    if (/dispensa/i.test(mod)) nota = "Dispensa costuma ter prazo curto, às vezes de poucos dias: confira a data e o horário limite.";
    else if (/preg/i.test(mod)) nota = "No pregão, em regra vence o menor preço depois da fase de lances.";
    else if (/concorr/i.test(mod)) nota = "Concorrência costuma pedir mais documentos de qualificação que o pregão.";
    else if (/credenc/i.test(mod)) nota = "No credenciamento, a empresa se cadastra para ser chamada quando houver demanda. As regras estão no edital.";
    return `<details class="guia"><summary>O que você precisa para participar</summary>
      <div class="guia-corpo">
        ${o.tipo === "obras" ? '<p class="aviso-obra"><b>Obra de engenharia.</b> Em geral só participa quem tem registro técnico (CREA ou CAU) e histórico de obras. Quem vende produtos costuma procurar compras de produtos.</p>' : ""}
        <h4>Documentos mais comuns</h4>
        <ul>${docs.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>
        <p class="small">MEI, ME e EPP costumam ter vantagens em licitações (como preferência no desempate). Confira no edital.</p>
        <h4>Passo a passo</h4>
        <ol>
          <li>Leia o edital e o termo de referência (botão “Ver edital”).</li>
          <li>Se tiver dúvida, peça esclarecimento por escrito no canal indicado no edital. A resposta fica pública para todos os concorrentes.</li>
          <li>Envie a proposta no sistema até o prazo.</li>
          <li>Se vencer, o órgão confere os documentos e depois assina o contrato ou emite a nota de empenho.</li>
        </ol>
        ${nota ? `<p class="small"><b>Esta modalidade:</b> ${esc(nota)}</p>` : ""}
        <p class="small muted">Lista geral. Não substitui o edital nem orientação jurídica: cada órgão define as próprias exigências.</p>
      </div></details>`;
  }

  function itemOpp(o) { return cartao(o, ""); } // não usar direto em .map(): ele passaria o índice como 2º argumento

  function cartao(o, extra) {
    const link = linkSeguro(o.link_pncp);
    const proposta = linkSeguro(o.link_origem);
    const c = compat(o);
    const id = o.numero_controle_pncp;
    const salvo = estaSalvo(id);
    return `<article class="opp">
      <div>
        <h3>${esc(o.objeto)}</h3>
        <div class="meta">
          <span>${esc(o.orgao_nome || "Órgão não informado")}</span>
          <span>${esc(o.municipio || "")}${o.uf ? " / " + esc(o.uf) : ""}</span>
          <span>${esc(o.modalidade_nome || "")}</span>
          ${o.tipo ? `<span><b>${esc(TIPOS[o.tipo] || o.tipo)}</b></span>` : ""}
          <span>${esc(CATEGORIAS[o.categoria] || "")}</span>
          <span>Proposta até ${dataBR(o.data_encerramento_proposta)}</span>
        </div>
      </div>
      <div class="side-r">
        <span class="val">${Number(o.valor_estimado) > 0 ? brl(o.valor_estimado) : '<span class="small muted" title="Valor não informado ou sigiloso no edital">Valor não informado</span>'}</span>
        ${selo(o)}
        ${c !== null ? `<details class="aderencia"><summary class="score">Aderência ${c}% <span class="muted small">(por quê?)</span></summary>${(() => { const ad = aderencia(o); return (ad.motivos.length ? `<ul class="ad-sim">${ad.motivos.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>` : "") + (ad.avisos.length ? `<ul class="ad-nao">${ad.avisos.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>` : ""); })()}</details>` : ""}
        <div class="acoes">
          ${link ? `<a class="btn sm" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Ver edital</a>` : '<span class="small muted">Sem link (demonstração)</span>'}
          ${proposta ? `<a class="btn sm primary" href="${esc(proposta)}" target="_blank" rel="noopener noreferrer">Enviar proposta</a>` : ""}
          ${id ? `<button class="btn sm${salvo ? " ligado" : ""}" data-acao="salvar" data-id="${esc(id)}" aria-pressed="${salvo}">${salvo ? "Acompanhando ✓" : "Acompanhar"}</button>` : ""}
        </div>
      </div>
      ${extra}
      ${guia(o)}
    </article>`;
  }

  // Foto da tela (web/fotos.js). Sem foto cadastrada, nada é mostrado.
  const FOTO_OK = /^fotos\/[A-Za-z0-9_-]+\.(jpe?g|webp|png)$/;
  const arte = (k) => {
    const f = window.FOTOS && window.FOTOS[k];
    if (!f || !FOTO_OK.test(f.src || "")) return "";
    return `<figure class="arte"><img src="${esc(f.src)}" alt="${esc(f.alt || "")}" loading="lazy" decoding="async">${f.credito ? `<figcaption>${esc(f.credito)}</figcaption>` : ""}</figure>`;
  };
  const saudacao = () => { const h = new Date().getHours(); return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite"; };

  function cabecalho(titulo, sub, extra, semAviso) {
    return `<div class="topline"><div><h1>${esc(titulo)}</h1><p>${esc(sub)}</p>${extra ? `<div class="tl-acoes no-print">${extra}</div>` : ""}</div>${arte(viewAtual())}</div>
      ${S.coleta && S.coleta.parcial && !S.demo && !semAviso ? '<div class="banner"><b>Atualização incompleta.</b> Na última coleta algumas consultas ao PNCP falharam (' + esc(S.coleta.n_erros || "") + '). Parte das oportunidades pode estar faltando ou desatualizada; a próxima coleta tenta de novo.</div>' : ""}
      ${S.demo && !semAviso ? '<div class="banner"><b>Dados de demonstração.</b> As oportunidades abaixo são fictícias, só para você testar o sistema. Rode o coletor para trazer compras reais do PNCP.</div>' : ""}`;
  }

  /* ------------------------------------------------ telas */
  function vPainel() {
    const ab = abertas();
    const urgentes = ordenar(ab.filter((o) => { const d = diasAte(o.data_encerramento_proposta); return d !== null && d <= 7; }), "prazo").slice(0, 5);
    const recentes = ordenar(ab, "recentes").slice(0, 5);
    const meu = S.perfil.tipo === "empresa" ? ordenar(ab, "compat").filter((o) => (compat(o) || 0) >= 60).slice(0, 5) : [];
    const prazosSalvos = ordenar(Object.entries(S.salvos).filter(([, r]) => STATUS_ATIVOS.includes(r.status)).map(([id, r]) => atual(r, id))
      .filter((o) => { const d = diasAte(o.data_encerramento_proposta); return d !== null && d >= 0; }), "prazo").slice(0, 5);
    const nSemana = ab.filter((o) => { const d = diasAte(o.data_encerramento_proposta); return d !== null && d <= 7; }).length;
    const nNovas = ab.filter(nova).length;
    const resumo = `Hoje há ${ab.length} compras públicas aceitando propostas` + (nSemana ? `, e ${nSemana} encerram nesta semana` : "") + "." + (nNovas ? ` ${nNovas} apareceram nas últimas 24 horas.` : "");
    return cabecalho("Painel", resumo, '<a class="btn primary" href="#radar">Ver o radar</a> <a class="btn" href="#pesquisa">Pesquisar um produto</a>') + `
    <section class="grid kpis" aria-label="Indicadores">
      <div class="card kpi"><div class="l">Oportunidades abertas</div><div class="v">${ab.length}</div></div>
      <div class="card kpi"><div class="l">Valor estimado total</div><div class="v">${brlCurto(soma(ab, (o) => o.valor_estimado))}</div></div>
      <div class="card kpi"><div class="l">Estados monitorados</div><div class="v">${new Set(S.dados.map((o) => o.uf).filter(Boolean)).size}</div></div>
      <div class="card kpi"><div class="l">Municípios monitorados</div><div class="v">${new Set(S.dados.map((o) => o.codigo_ibge).filter(Boolean)).size}</div></div>
    </section>
    <section class="grid two" style="margin-top:16px">
      <div class="card"><h2>Por categoria</h2>${barras(contar(ab, "categoria"), (k) => CATEGORIAS[k] || k)}</div>
      <div class="card"><h2>Oportunidades por estado</h2>${barras(porEstado(ab), rotuloUF)}</div>
    </section>
    ${prazosSalvos.length ? `<section class="card" style="margin-top:16px"><h2>Seus próximos prazos</h2>${prazosSalvos.map(itemOpp).join("")}<p style="margin:12px 0 0"><a href="#acompanhar">Ver todas as oportunidades que você acompanha</a></p></section>` : ""}
    ${meu.length ? `<section class="card" style="margin-top:16px"><h2>Combinam com o perfil da sua empresa</h2>${meu.map(itemOpp).join("")}</section>` : ""}
    <section class="grid two" style="margin-top:16px">
      <div class="card"><h2>Encerram nos próximos 7 dias</h2>${urgentes.length ? urgentes.map(itemOpp).join("") : '<p class="empty">Nada encerrando nesta semana.</p>'}</div>
      <div class="card"><h2>Publicadas recentemente</h2>${recentes.length ? recentes.map(itemOpp).join("") : '<p class="empty">Sem publicações recentes.</p>'}</div>
    </section>`;
  }

  function vRadar() {
    const f = S.filtros;
    const lista = ordenar(filtrar(abertas(), f), f.ordem);
    const opt = (v, t, sel) => `<option value="${esc(v)}"${sel === v ? " selected" : ""}>${esc(t)}</option>`;
    return cabecalho("Radar de oportunidades", "Todas as compras que estão aceitando proposta agora. Filtre pelo que a sua empresa vende.",
      `<button class="btn" data-acao="csv" data-fonte="radar">Baixar CSV</button> <button class="btn" data-acao="imprimir">Imprimir ou salvar em PDF</button>`) + `
    <form class="card filters" id="filtros" aria-label="Filtros">
      <div class="field"><label for="f-q">Buscar</label><input id="f-q" name="q" value="${esc(f.q)}" placeholder="produto, órgão ou cidade"></div>
      <div class="field"><label for="f-uf">Estado</label><select id="f-uf" name="uf">${opt("", "Todos", f.uf)}${UFS.map((u) => opt(u, u, f.uf)).join("")}</select></div>
      <div class="field"><label for="f-cat">Categoria</label><select id="f-cat" name="cat">${opt("", "Todas", f.cat)}${Object.entries(CATEGORIAS).map(([k, v]) => opt(k, v, f.cat)).join("")}</select></div>
      <div class="field"><label for="f-tipo">O que o órgão quer</label><select id="f-tipo" name="tipo">${opt("", "Tudo", f.tipo)}${Object.entries(TIPOS).map(([k, v]) => opt(k, v, f.tipo)).join("")}</select></div>
      <div class="field"><label for="f-vmin">Valor mínimo (R$)</label><input id="f-vmin" name="vmin" type="number" min="0" step="1000" value="${esc(f.vmin)}"></div>
      <div class="field"><label for="f-vmax">Valor máximo (R$)</label><input id="f-vmax" name="vmax" type="number" min="0" step="1000" value="${esc(f.vmax)}"></div>
      <div class="field"><label for="f-prazo">Prazo</label><select id="f-prazo" name="prazo">${opt("", "Qualquer", f.prazo)}${opt("3", "Até 3 dias", f.prazo)}${opt("7", "Até 7 dias", f.prazo)}${opt("15", "Até 15 dias", f.prazo)}${opt("30", "Até 30 dias", f.prazo)}</select></div>
      <div class="field"><label for="f-novas">Novidades</label><select id="f-novas" name="novas">${opt("", "Todas", f.novas)}${opt("1", "Só as novas (24 h)", f.novas)}</select></div>
      <div class="field"><label for="f-ordem">Ordenar por</label><select id="f-ordem" name="ordem">${opt("prazo", "Prazo mais próximo", f.ordem)}${opt("valor", "Maior valor", f.ordem)}${opt("recentes", "Mais recentes", f.ordem)}${S.perfil.tipo === "empresa" ? opt("compat", "Aderência ao meu perfil", f.ordem) : ""}</select></div>
      <div class="field"><button type="button" class="btn" data-acao="limpar">Limpar filtros</button></div>
    </form>
    <p class="muted small" style="margin:12px 2px" role="status">${lista.length} oportunidade${lista.length === 1 ? "" : "s"} encontrada${lista.length === 1 ? "" : "s"}</p>
    <section class="card">${lista.length ? lista.slice(0, S.mostrar).map(itemOpp).join("") : '<p class="empty">Nenhuma oportunidade com esses filtros. Tente ampliar o estado, o valor ou o prazo.</p>'}
      ${lista.length > S.mostrar ? `<div style="text-align:center;padding-top:12px"><button class="btn" data-acao="mais">Mostrar mais (${lista.length - S.mostrar} restantes)</button></div>` : ""}
    </section>`;
  }

  function quartil(a, p) { const s = [...a].sort((x, y) => x - y); const i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); }
  const brl2 = (n) => Number(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  // Quanto o governo pagou (preço unitário homologado) e quem vendeu
  function blocoPrecos(q) {
    const P = S.precos;
    const aviso = (t) => `<section class="card" style="margin-bottom:16px"><h2>Quanto o governo pagou</h2><p class="muted" style="margin:8px 0 0;max-width:70ch">${t}</p></section>`;
    if (!P || !P.itens.length) return aviso("Os preços realmente pagos ainda estão sendo coletados do PNCP. Eles aparecem aqui depois da primeira coleta diária concluída.");
    const termos = norm(q).split(/\s+/).filter((t) => t.length > 1);
    if (!termos.length) return "";
    const achados = P.itens.filter((i) => termos.every((t) => i.nd.includes(t)));
    if (achados.length < 3) return aviso(`Encontramos poucos preços pagos para “${esc(q)}” (${achados.length}). Tente um termo mais geral.`);
    // preços de unidades diferentes (caixa, resma, unidade) não se misturam: usamos a unidade mais comum
    const porUn = new Map(); achados.forEach((i) => { const u = norm(i.u) || "—"; porUn.set(u, (porUn.get(u) || 0) + 1); });
    const un = [...porUn.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const base = achados.filter((i) => (norm(i.u) || "—") === un);
    const v = base.map((i) => i.v);
    const nome = (base.find((i) => i.u) || {}).u || "unidade";
    const ven = new Map(); achados.forEach((i) => { if (i.f) { const e = ven.get(i.f) || { n: 0, tot: 0 }; e.n++; e.tot += i.v * (i.q || 1); ven.set(i.f, e); } });
    const topVen = [...ven.entries()].sort((a, b) => b[1].n - a[1].n || b[1].tot - a[1].tot).slice(0, 5);
    const exemplos = [...base].sort((a, b) => b.dt.localeCompare(a.dt)).slice(0, 8);
    return `<section class="card" style="margin-bottom:16px"><h2>Quanto o governo pagou por “${esc(q)}”</h2>
      <p class="muted small" style="margin:4px 0 12px">Preço por <b>${esc(nome)}</b>, nas compras já concluídas (${base.length} preço${base.length === 1 ? "" : "s"} pago${base.length === 1 ? "" : "s"}). Fonte: resultados dos itens no PNCP.</p>
      <div class="grid kpis" style="margin-bottom:14px">
        <div class="card kpi"><div class="l">Preço típico (mediana)</div><div class="v">${brl2(mediana(v))}</div></div>
        <div class="card kpi"><div class="l">Faixa comum (metade dos preços)</div><div class="v" style="font-size:19px">${brl2(quartil(v, 0.25))} a ${brl2(quartil(v, 0.75))}</div></div>
        <div class="card kpi"><div class="l">Menor e maior</div><div class="v" style="font-size:19px">${brl2(Math.min(...v))} a ${brl2(Math.max(...v))}</div></div>
      </div>
      <div class="note" style="margin-bottom:14px">Use como referência para montar a sua proposta. Itens com o mesmo nome podem ter especificações bem diferentes (tamanho, marca, qualidade): confira o edital.</div>
      <div class="tabela"><table><thead><tr><th>Item</th><th>Preço por ${esc(nome)}</th><th>Quantidade</th><th>Quem vendeu</th><th>Data</th></tr></thead><tbody>
        ${exemplos.map((i) => `<tr><td>${esc(i.d)}</td><td>${brl2(i.v)}</td><td>${i.q ? esc(String(i.q).replace(".", ",")) : "—"}</td><td>${esc(i.f || "—")}</td><td>${esc(dataCurta(i.dt))}</td></tr>`).join("")}
      </tbody></table></div>
      ${topVen.length ? `<h3 style="margin:16px 0 6px;font-size:15px">Quem mais vendeu isso</h3><ul class="dd sim">${topVen.map(([n, e]) => `<li>${esc(n)}: ${e.n} venda${e.n === 1 ? "" : "s"}</li>`).join("")}</ul>` : ""}</section>`;
  }

  function vPesquisa() {
    const q = S.busca.trim();
    let res = "";
    if (q) {
      const lista = filtrar(S.dados, { q, uf: "", cat: S.buscaCat, vmin: "", vmax: "", prazo: "" });
      const valores = lista.map((o) => Number(o.valor_estimado)).filter((v) => v > 0);
      res = lista.length ? `
        <section class="grid kpis" style="margin-bottom:16px">
          <div class="card kpi"><div class="l">Compras encontradas</div><div class="v">${lista.length}</div></div>
          <div class="card kpi"><div class="l">Valor típico da compra</div><div class="v">${brlCurto(mediana(valores))}</div></div>
          <div class="card kpi"><div class="l">Menor e maior valor</div><div class="v" style="font-size:19px">${valores.length ? brlCurto(Math.min(...valores)) + " a " + brlCurto(Math.max(...valores)) : "—"}</div></div>
          <div class="card kpi"><div class="l">Órgãos diferentes</div><div class="v">${new Set(lista.map((o) => o.orgao_cnpj || o.orgao_nome)).size}</div></div>
        </section>
        <div class="note" style="margin-bottom:16px">Os valores são o <b>total estimado de cada compra</b> (vários itens juntos), não o preço de uma unidade. Use como referência do tamanho do mercado; o preço por item está no edital.</div>
        <section class="grid two" style="margin-bottom:16px">
          <div class="card"><h2>Onde se compra (por estado)</h2>${barras(porEstado(lista), rotuloUF)}</div>
          <div class="card"><h2>Quem compra</h2>${barras(contar(lista, "esfera"), (k) => ({ M: "Municipal", E: "Estadual", F: "Federal", D: "Distrital" }[k] || k))}</div>
        </section>
        ${blocoPrecos(q)}
        <section class="card"><h2>Compras com “${esc(q)}”</h2>${ordenar(lista, "recentes").slice(0, 30).map(itemOpp).join("")}</section>`
        : `<div class="card"><h2>Nenhuma compra encontrada para “${esc(q)}”</h2>
            <p class="muted" style="margin:8px 0 0;max-width:70ch">Isso não quer dizer que ninguém compre isso. Quer dizer que o produto não está na base que o Avanço Licitações carregou até agora${S.buscaCat ? " (ou não está na categoria escolhida)" : ""}. Você pode:</p>
            <ul class="muted" style="margin:8px 0 0;padding-left:20px">
              <li>tentar um termo mais simples, no singular ou sem acento (“cadeira”, “papel”, “medicamento”);</li>
              ${S.buscaCat ? '<li>escolher “Todas as categorias” no filtro acima;</li>' : ""}
              <li>conferir a cobertura abaixo e coletar mais estados.</li>
            </ul></div>`;
    }
    const ufsBase = [...new Set(S.dados.map((o) => o.uf).filter(Boolean))].sort();
    const cobertura = `<p class="muted small" style="margin:0 2px 16px">Base atual: <b>${S.dados.length}</b> compras${ufsBase.length ? " de " + ufsBase.length + " estado" + (ufsBase.length === 1 ? "" : "s") + " (" + esc(ufsBase.join(", ")) + ")" : ""}${S.geradoEm ? ", atualizada em " + esc(dataHoraBR(S.geradoEm)) : ""}. A busca procura no texto do objeto, no órgão e na cidade.</p>`;
    return `
    ${S.demo ? '<div class="banner"><b>Dados de demonstração.</b> Resultados fictícios para teste.</div>' : ""}
    <section class="hero">
      <div class="hero-txt">
      <h1>Quanto o governo paga por aquilo que você vende?</h1>
      <p>Pesquise cadeiras, papel, mesas, impressoras e muito mais. Veja quem está comprando, onde e por quanto. Não precisa de empresa nem de cadastro.</p>
      <form class="searchbox" id="form-busca" role="search">
        <input id="busca" type="search" value="${esc(S.busca)}" placeholder="O que você quer pesquisar?" aria-label="Produto a pesquisar" autocomplete="off">
        <select id="busca-cat" class="hero-select" aria-label="Categoria">
          <option value="">Todas as categorias</option>
          ${Object.entries(CATEGORIAS).filter(([k]) => k !== "outros").map(([k, v]) => `<option value="${k}"${S.buscaCat === k ? " selected" : ""}>${esc(v)}</option>`).join("")}
        </select>
        <button class="btn primary">Pesquisar</button>
      </form>
      <div class="chips" style="margin-top:14px">${SUGESTOES.map((s) => `<button class="chip" data-busca="${esc(s)}">${esc(s)}</button>`).join("")}</div>
      </div>
      ${arte("pesquisa")}
    </section>
    ${cobertura}
    ${res}
    <section class="card" style="margin-top:16px">
      <h2>Ainda não tem empresa?</h2>
      <p class="muted" style="margin:6px 0 0;max-width:70ch">Para fornecer ao governo é preciso ter CNPJ, e o MEI também pode participar de compras públicas. Use esta pesquisa para medir a demanda antes de abrir a empresa. As regras mudam de edital para edital, então confira sempre as exigências no documento original.</p>
    </section>`;
  }

  /* ---- cadastro por CNPJ: a atividade (CNAE) da empresa sugere categorias e palavras-chave */
  const CNAE_DIV = { "10": "alimentos_bebidas", "11": "alimentos_bebidas", "13": "uniformes_vestuario", "14": "uniformes_vestuario", "17": "escritorio_papelaria", "18": "escritorio_papelaria",
    "21": "saude_medicamentos", "26": "informatica_impressao", "27": "eletrico_telecom", "31": "mobiliario", "33": "servicos_gerais", "41": "construcao_obras", "42": "construcao_obras", "43": "construcao_obras",
    "45": "veiculos_combustiveis", "58": "tecnologia_software", "61": "eletrico_telecom", "62": "tecnologia_software", "63": "tecnologia_software", "80": "servicos_gerais", "81": "limpeza_higiene", "82": "servicos_gerais",
    "85": "educacao_esporte", "86": "saude_medicamentos", "01": "ferramentas_agro", "02": "ferramentas_agro", "25": "ferramentas_agro", "28": "ferramentas_agro", "96": "servicos_gerais" };
  const CNAE_GRUPO = { "461": null, "464": "saude_medicamentos", "4641": "uniformes_vestuario", "4647": "escritorio_papelaria", "4649": "casa_utensilios", "4651": "informatica_impressao", "4652": "eletrico_telecom", "4673": "construcao_obras", "4681": "veiculos_combustiveis", "4684": "limpeza_higiene",
    "4711": "alimentos_bebidas", "4712": "alimentos_bebidas", "4721": "alimentos_bebidas", "4731": "veiculos_combustiveis", "4741": "construcao_obras", "4744": "construcao_obras", "4751": "informatica_impressao", "4752": "eletrico_telecom", "4753": "casa_utensilios", "4754": "mobiliario", "4755": "uniformes_vestuario", "4756": "eletrico_telecom", "4759": "casa_utensilios",
    "4761": "escritorio_papelaria", "4771": "saude_medicamentos", "4772": "limpeza_higiene", "4781": "uniformes_vestuario", "4789": null, "2061": "limpeza_higiene", "2062": "limpeza_higiene", "2063": "limpeza_higiene" };
  function categoriaDoCnae(codigo) {
    const c = String(codigo || "").replace(/\D/g, "");
    if (c.length < 4) return null;
    for (const n of [4, 3]) { const k = c.slice(0, n); if (k in CNAE_GRUPO) return CNAE_GRUPO[k]; }
    return CNAE_DIV[c.slice(0, 2)] || null;
  }
  function cnpjValido(v) {
    const d = String(v || "").replace(/\D/g, ""); if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
    const dv = (n) => { let t = 0, pe = n - 7; for (let i = 0; i < n; i++) { t += Number(d[i]) * pe--; if (pe < 2) pe = 9; } const r = t % 11; return r < 2 ? 0 : 11 - r; };
    return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
  }
  // Termos de busca a partir do nome das atividades (CNAE): tira o começo genérico e deixa o produto ou serviço.
  function sugestoesPalavras(cnaes) {
    const fora = /^(com[eé]rcio (varejista|atacadista) de|fabrica[cç][aã]o de|atividades? de|servi[cç]os? de|presta[cç][aã]o de servi[cç]os? de|outras?|outros|n[aã]o especificad[oa]s?.*)\s*/i;
    const vistos = new Set();
    cnaes.forEach((c) => String(c.descricao || "").split(/[,;]| e /i).forEach((t) => {
      const w = t.toLowerCase().replace(fora, "").replace(/\b(em geral|exceto.*|n[aã]o especificad.*)$/i, "").trim();
      if (w.length >= 4 && w.length <= 40 && vistos.size < 8) vistos.add(w);
    }));
    return [...vistos];
  }
  async function buscarCnpj() {
    const msg = $("#cnpj-msg"), campo = $("#p-cnpj");
    const d = campo.value.replace(/\D/g, "");
    if (!cnpjValido(d)) { msg.innerHTML = '<span class="erro">Esse CNPJ não parece válido. Confira os números.</span>'; return; }
    msg.textContent = "Consultando a Receita Federal…";
    try {
      const j = await jget("https://brasilapi.com.br/api/cnpj/v1/" + d);
      const nomes = [], cats = new Set();
      const cnaes = [{ codigo: j.cnae_fiscal, descricao: j.cnae_fiscal_descricao }].concat(Array.isArray(j.cnaes_secundarios) ? j.cnaes_secundarios.slice(0, 20) : []);
      cnaes.forEach((c) => { const k = categoriaDoCnae(c.codigo); if (k && CATEGORIAS[k]) cats.add(k); if (c.descricao && nomes.length < 4) nomes.push(String(c.descricao).toLowerCase().slice(0, 60)); });
      if (j.razao_social) $("#p-razao").value = String(j.razao_social).slice(0, 200);
      cats.forEach((k) => { const cx = document.querySelector(`input[name=cats][value="${k}"]`); if (cx) cx.checked = true; });
      if (j.uf && UFS.includes(j.uf)) { const cx = document.querySelector(`input[name=ufs][value="${j.uf}"]`); if (cx && !document.querySelector("input[name=ufs]:checked")) cx.checked = true; }
      S.perfil.cnaeCats = [...cats]; gravarLocal("nexora_perfil", S.perfil);
      const sug = sugestoesPalavras(cnaes);
      const sugHtml = sug.length ? `<br>Palavras-chave sugeridas (clique para adicionar): ${sug.map((w) => `<button type="button" class="chip" data-acao="addpal" data-pal="${esc(w)}">+ ${esc(w)}</button>`).join(" ")}` : "";
      const situ = String(j.descricao_situacao_cadastral || "");
      const ativa = /ativa/i.test(situ);
      msg.innerHTML = `<b>${esc(j.razao_social || "")}</b> — situação <b>${esc(situ || "não informada")}</b>${ativa ? "" : ' <span class="erro">(empresa que não está ativa não pode participar de licitação)</span>'}<br>`
        + `Atividade principal: ${esc(j.cnae_fiscal_descricao || "não informada")}.<br>`
        + (cats.size ? `Marcamos para você: <b>${[...cats].map((k) => esc(CATEGORIAS[k])).join(", ")}</b>. Desmarque o que não vender e clique em Salvar perfil.` : "Não achamos uma categoria para essa atividade. Marque as categorias à mão abaixo.") + sugHtml;
    } catch (e) { msg.innerHTML = '<span class="erro">Não foi possível consultar agora (CNPJ não encontrado ou serviço fora do ar). Preencha à mão.</span>'; }
  }
  /* ---- assinatura (Asaas, pelas funções do Supabase) */
  const URL_PAGAMENTO = /^https:\/\/(www\.)?(sandbox\.)?asaas\.com\//;
  async function chamarFuncao(nome, corpo, msgIndisponivel) {
    await garantirSessao();
    const r = await fetch(`${SB_URL}/functions/v1/${nome}`, { method: "POST", headers: cabSupa(), body: JSON.stringify(corpo || {}) });
    let j = {}; try { j = await r.json(); } catch (e) { /* sem corpo */ }
    if (r.status === 412 && j.precisaAceite) { verificarAceite(true); throw new Error(j.erro || "Aceite os Termos de Uso para continuar."); }
    if (msgIndisponivel && (r.status === 404 || (r.status === 503 && !j.erro))) throw new Error(msgIndisponivel);
    if (!msgIndisponivel && (r.status === 404 || r.status === 503)) throw new Error("Ainda não estamos cobrando. Assim que o pagamento abrir, você poderá assinar por aqui.");
    if (!r.ok) throw new Error(j.erro || "Não foi possível agora. Tente de novo em instantes.");
    return j;
  }
  async function iniciarAssinatura(forma) {
    const erro = $("#as-erro"), btn = forma === "pix" ? $("#as-pix") : $("#as-ok"); erro.textContent = "";
    if (forma !== "pix" && !$("#as-aceite").checked) { erro.textContent = "Marque a autorização da cobrança no cartão para continuar."; return; }
    const nome = $("#as-nome").value.trim(), documento = $("#as-doc").value.replace(/\D/g, "");
    if (nome.length < 3) { erro.textContent = "Informe o nome completo ou a razão social."; return; }
    if (documento.length !== 11 && documento.length !== 14) { erro.textContent = "Digite o CPF (11 números) ou o CNPJ (14 números)."; return; }
    const rotulo = btn.textContent; $("#as-ok").disabled = $("#as-pix").disabled = true; btn.textContent = "Aguarde…";
    try {
      const j = await chamarFuncao("assinar", { nome, documento, forma: forma === "pix" ? "pix" : "cartao" });
      await carregarPerfilRemoto();
      if (j.url && URL_PAGAMENTO.test(j.url)) { location.href = j.url; return; }
      $("#dlg-assinar").close(); location.hash = "#conta";
    } catch (e) { erro.textContent = e.message; }
    $("#as-ok").disabled = $("#as-pix").disabled = false; btn.textContent = rotulo;
  }
  // Cartão: vai direto para a página do Asaas (o Asaas pede CPF, telefone e endereço lá).
  async function assinarDireto(btn, msg) {
    const rotulo = btn.textContent; btn.disabled = true; btn.textContent = "Abrindo o Asaas…";
    try {
      const j = await chamarFuncao("assinar", { forma: "cartao" });
      await carregarPerfilRemoto();
      if (j.url && URL_PAGAMENTO.test(j.url)) { location.href = j.url; return; }
      location.hash = "#conta";
    } catch (e) { if (msg) msg.textContent = e.message; else alert(e.message); }
    btn.disabled = false; btn.textContent = rotulo;
  }
  async function cancelarAssinatura() {
    if (!confirm("Cancelar a assinatura? Você continua com o plano até o fim do período já pago ou do teste.")) return;
    try { await chamarFuncao("cancelar"); await carregarPerfilRemoto(); render(); } catch (e) { alert(e.message); }
  }
  function blocoPlano() {
    if (!S.sessao || !TEM_SUPABASE) return "";
    const fim = S.planoAte ? new Date(S.planoAte).toLocaleDateString("pt-BR") : "";
    const teste = S.assin && S.assin.teste_ate && Date.parse(S.assin.teste_ate) > Date.now();
    let corpo;
    if (S.plano !== "pago" && S.assin && S.assin.status === "aguardando") {
      corpo = '<p style="margin:8px 0"><b>Estamos confirmando o seu cartão.</b> Isso leva alguns instantes. Quando terminar, o plano aparece aqui.</p><button class="btn sm" data-acao="atualizar-plano">Atualizar agora</button> <button class="btn sm" data-acao="assinar">Tentar de novo</button> <span class="small muted" id="assinar-msg" role="status"></span>';
    } else if (S.plano === "pago") {
      corpo = `<p style="margin:8px 0"><b>Plano ativo</b>${teste ? " (semana grátis)" : ""}${fim ? ", válido até <b>" + esc(fim) + "</b>" : ""}.</p>`
        + (S.assin && S.assin.status === "cancelada" ? '<p class="small muted">Assinatura cancelada: você segue até a data acima e nada mais será cobrado.</p>'
          : '<p class="small muted">A renovação é mensal. Você pode cancelar quando quiser.</p><button class="btn sm" data-acao="cancelar-assinatura">Cancelar assinatura</button>');
    } else {
      corpo = '<p style="margin:8px 0">Você está no plano gratuito. No plano pago você recebe os avisos por e-mail e vê suas melhores oportunidades.</p><p class="small" style="margin:8px 0;max-width:62ch"><b>Como funciona a cobrança:</b> 7 dias grátis; depois, <b>R$ 9,99 por mês</b>, renovado automaticamente no cartão até você cancelar. Sem taxa de adesão nem custos extras. Para cancelar, é só voltar aqui, em Minha conta.</p><button class="btn primary sm" data-acao="assinar">Assinar com 7 dias grátis</button> <span class="small muted" id="assinar-msg" role="status"></span>';
    }
    return `<section class="card" style="margin-bottom:16px"><h2>Plano</h2>${corpo}</section>`;
  }
  const MODALIDADES_FILTRO = [[6, "Pregão eletrônico"], [4, "Concorrência eletrônica"], [8, "Dispensa"], [12, "Credenciamento"], [7, "Pregão presencial"], [5, "Concorrência presencial"]];
  function vConta() {
    const opt = (v, t, sel) => `<option value="${esc(v)}"${v === sel ? " selected" : ""}>${esc(t)}</option>`;
    const p = S.perfil;
    const logado = !!S.sessao;
    return cabecalho("Minha conta", "Conte o que a sua empresa vende e mostramos o que combina com ela.", "") + `
    <section class="card" style="margin-bottom:16px">
      <h2>Acesso</h2>
      ${TEM_SUPABASE
        ? (logado ? `<p style="margin:8px 0">Conectado como <b>${esc(S.sessao.user.email)}</b>. <button class="btn sm" data-acao="sair">Sair</button></p>`
          : `<p class="muted" style="margin:8px 0">Entre para salvar o perfil na nuvem e usar em qualquer aparelho. <button class="btn primary sm" data-acao="login">Login</button> <button class="btn sm" data-acao="cadastrar">Cadastrar</button></p>`)
        : '<p class="muted" style="margin:8px 0">O login será ativado quando o Supabase for configurado (veja o README). Por enquanto, o perfil fica salvo só neste navegador.</p>'}
    </section>
    ${blocoPlano()}
    <form class="card" id="form-perfil">
      <h2>Perfil</h2>
      <div class="chips" style="margin:12px 0" role="radiogroup" aria-label="Tipo de uso">
        <label class="chip"><input type="radio" name="tipo" value="empresa"${p.tipo === "empresa" ? " checked" : ""}>Tenho empresa</label>
        <label class="chip"><input type="radio" name="tipo" value="visitante"${p.tipo !== "empresa" ? " checked" : ""}>Só quero pesquisar produtos</label>
      </div>
      <div id="bloco-empresa" ${p.tipo === "empresa" ? "" : "hidden"}>
        <div class="grid two" style="margin-bottom:14px">
          <div class="field"><label for="p-razao">Razão social</label><input id="p-razao" name="razao" value="${esc(p.razao)}" autocomplete="organization"></div>
          <div class="field"><label for="p-cnpj">CNPJ</label><input id="p-cnpj" name="cnpj" value="${esc(p.cnpj)}" inputmode="numeric" placeholder="00.000.000/0000-00"> <button type="button" class="btn sm" data-acao="cnpj" style="margin-top:6px">Preencher pelo CNPJ</button></div>
        </div>
        <p id="cnpj-msg" class="small" style="margin:0 0 14px;max-width:80ch" role="status"></p>
        <div class="lbl">Qual é o tipo da sua empresa? <span class="muted small">(marca as categorias abaixo para você)</span></div>
        <div class="chips" style="margin:6px 0 14px">${Object.keys(TIPOS_EMPRESA).map((t) => `<label class="chip"><input type="checkbox" data-tipo="${esc(t)}">${esc(t)}</label>`).join("")}</div>
        <div class="lbl">Categorias que a empresa vende</div>
        <div class="chips" style="margin:6px 0 14px">${Object.entries(CATEGORIAS).filter(([k]) => k !== "outros").map(([k, v]) => `<label class="chip"><input type="checkbox" name="cats" value="${k}"${p.cats.includes(k) ? " checked" : ""}>${esc(v)}</label>`).join("")}</div>
        <div class="lbl">Estados atendidos</div>
        <div class="chips" style="margin:6px 0 14px">${UFS.map((u) => `<label class="chip"><input type="checkbox" name="ufs" value="${u}"${p.ufs.includes(u) ? " checked" : ""}>${u}</label>`).join("")}</div>
        <div class="grid two">
          <div class="field"><label for="p-pal">Palavras-chave (separe por vírgula)</label><input id="p-pal" name="palavras" value="${esc(p.palavras)}" placeholder="cadeira giratória, toner, armário de aço"></div>
          <div class="grid two"><div class="field"><label for="p-vmin">Valor mínimo (R$)</label><input id="p-vmin" name="vmin" type="number" min="0" value="${esc(p.vmin)}"></div>
          <div class="field"><label for="p-vmax">Valor máximo (R$)</label><input id="p-vmax" name="vmax" type="number" min="0" value="${esc(p.vmax)}"></div></div>
        </div>
      </div>
      <details class="filtros-finos" ${p.tipo === "empresa" ? "" : "hidden"} id="bloco-finos" style="margin-top:16px"${(p.excluir || p.cidades || (p.mods || []).length || p.prazomin) ? " open" : ""}>
        <summary><b>Filtros finos</b> <span class="muted small">(palavras que não quer, cidades, modalidade, prazo mínimo)</span></summary>
        <div class="grid two" style="margin-top:12px">
          <div class="field"><label for="p-exc">Palavras que você NÃO quer (separe por vírgula)</label><input id="p-exc" name="excluir" value="${esc(p.excluir || "")}" placeholder="reforma, locação, conserto"></div>
          <div class="field"><label for="p-cid">Cidades (separe por vírgula; vazio = todas)</label><input id="p-cid" name="cidades" value="${esc(p.cidades || "")}" placeholder="Fortaleza, Sobral"></div>
        </div>
        <div class="lbl" style="margin-top:12px">Modalidades que a empresa disputa <span class="muted small">(nenhuma marcada = todas)</span></div>
        <div class="chips" style="margin:6px 0 14px">${MODALIDADES_FILTRO.map(([n, t]) => `<label class="chip"><input type="checkbox" name="mods" value="${n}"${(p.mods || []).includes(n) ? " checked" : ""}>${esc(t)}</label>`).join("")}</div>
        <div class="field" style="max-width:260px"><label for="p-pm">Prazo mínimo para participar (dias)</label><input id="p-pm" name="prazomin" type="number" min="0" max="90" value="${esc(p.prazomin || "")}" placeholder="ex.: 5"></div>
        <p class="small muted" style="margin:6px 0 0;max-width:70ch">Com 5 dias, compras que fecham antes disso não aparecem nos alertas, porque dá pouco tempo para montar a proposta.</p>
      </details>
      ${logado ? `<div id="bloco-alerta" ${p.tipo === "empresa" ? "" : "hidden"} style="margin-top:16px"><label class="chip"><input type="checkbox" name="alerta"${p.alerta ? " checked" : ""}>Receber alertas por e-mail: compras novas que combinam com o perfil, prazos chegando e mudanças nas compras que você acompanha</label>
        <div class="grid two" style="margin-top:12px;max-width:640px">
          <div class="field"><label for="p-freq">Com que frequência?</label><select id="p-freq" name="freq">${opt("imediato", "Em até 1 hora (a cada nova compra)", p.freq)}${opt("diario", "Um resumo por dia (de manhã)", p.freq)}${opt("semanal", "Um resumo por semana", p.freq)}</select></div>
          <label class="chip" style="align-self:end"><input type="checkbox" name="urgente"${p.urgente !== false ? " checked" : ""}>Avisar em até 1 hora se faltar 3 dias ou menos</label>
        </div>
        <p class="small muted" style="margin:6px 0 0;max-width:70ch">${S.plano === "pago" ? "Seu plano pago está ativo: os avisos chegam no e-mail da sua conta." : "Os alertas são enviados no plano pago. Você já pode deixar marcado."} Para parar, é só desmarcar aqui.</p></div>` : ""}
      <p style="margin:18px 0 0"><button class="btn primary">Salvar perfil</button> <span id="p-ok" class="small muted" role="status"></span></p>
    </form>
    ${blocoPrivacidade()}`;
  }

  /* ------------------------------------------------ CSV */
  function celula(v) {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // evita injeção de fórmula ao abrir no Excel
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function baixarCSV(lista, nome) {
    const cols = [["Objeto", "objeto"], ["Órgão", "orgao_nome"], ["Município", "municipio"], ["UF", "uf"], ["Modalidade", "modalidade_nome"], ["Tipo", "tipo"], ["Categoria", "categoria"], ["Valor estimado", "valor_estimado"], ["Proposta até", "data_encerramento_proposta"], ["Link do edital", "link_pncp"], ["Link para enviar proposta", "link_origem"]];
    const linhas = [cols.map((c) => celula(c[0])).join(";")].concat(lista.map((o) => cols.map((c) => celula(o[c[1]])).join(";")));
    const blob = new Blob(["﻿" + linhas.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nome; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  /* ------------------------------------------------ roteamento e eventos */
  /* ------------------------------------------------ telas: acompanhar, ajuda, planos */
  function vAcompanhar() {
    const regs = Object.keys(S.salvos).map((id) => ({ id, reg: S.salvos[id], o: atual(S.salvos[id], id), naBase: S.dados.some((x) => x.numero_controle_pncp === id) }));
    const cont = {}; Object.keys(STATUS).forEach((k) => { cont[k] = regs.filter((r) => r.reg.status === k).length; });
    const f = S.acompFiltro;
    const prazo = (r) => String(r.o.data_encerramento_proposta || "9");
    const lista = regs.filter((r) => !f || r.reg.status === f).sort((a, b) => {
      const ka = STATUS_ATIVOS.includes(a.reg.status) ? 0 : 1, kb = STATUS_ATIVOS.includes(b.reg.status) ? 0 : 1;
      return ka !== kb ? ka - kb : prazo(a).localeCompare(prazo(b));
    });
    const chips = [["", "Todas", regs.length]].concat(Object.entries(STATUS).map(([k, v]) => [k, v, cont[k]]))
      .map(([k, v, n]) => `<button class="chip${f === k ? " ativo" : ""}" data-acao="acfiltro" data-v="${k}" aria-pressed="${f === k}">${esc(v)} (${n})</button>`).join("");
    const controles = (r) => `<div class="acomp">
      <div class="field"><label for="st-${esc(r.id)}">Situação</label>
        <select id="st-${esc(r.id)}" class="status-sel" data-id="${esc(r.id)}">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}"${r.reg.status === k ? " selected" : ""}>${esc(v)}</option>`).join("")}</select></div>
      <div class="field" style="flex:1;min-width:220px"><label for="nt-${esc(r.id)}">Anotações</label>
        <textarea id="nt-${esc(r.id)}" class="nota" data-id="${esc(r.id)}" rows="2" maxlength="500" placeholder="Ex.: falta a certidão estadual; pedir preço ao fornecedor">${esc(r.reg.nota)}</textarea></div>
      <button class="btn sm" data-acao="remover" data-id="${esc(r.id)}">Remover da lista</button>
      ${r.naBase ? "" : '<p class="small muted" style="flex-basis:100%;margin:0">Esta oportunidade saiu da base atual. Mostrando os dados de quando você a salvou.</p>'}
    </div>`;
    return cabecalho("Acompanhando", "Acompanhe cada licitação, do primeiro interesse até o resultado.", '<a class="btn primary" href="#radar">Encontrar oportunidades</a>') + `
      <p class="muted small" style="margin:0 2px 14px">Salvo neste navegador. Com o login (plano pago), o acompanhamento ficará guardado na nuvem e disponível em qualquer aparelho.</p>
      ${regs.length ? `<div class="chips no-print" style="margin-bottom:14px">${chips}</div>` : ""}
      <section class="card">${lista.length ? lista.map((r) => cartao(r.o, controles(r))).join("")
        : regs.length ? '<p class="empty">Nenhuma oportunidade nessa situação.</p>'
        : '<p class="empty">Você ainda não acompanha nenhuma oportunidade.<br>No <a href="#radar">Radar</a>, clique em “Acompanhar” nas que interessam. Elas aparecem aqui, com a situação e suas anotações.</p>'}</section>`;
  }

  /* ------------------------------------------------ Minhas oportunidades (plano pago): as melhores para o perfil */
  const LIMITE_ADERENCIA = 60;
  function melhores() {
    if (S.perfil.tipo !== "empresa") return [];
    return abertas().map((o) => ({ o, n: compat(o) || 0 })).filter((x) => x.n >= LIMITE_ADERENCIA)
      .sort((a, b) => b.n - a.n || String(a.o.data_encerramento_proposta || "9").localeCompare(String(b.o.data_encerramento_proposta || "9"))).map((x) => x.o);
  }
  const ehNovidade = (o) => { const t = Date.parse(o.primeiro_visto || ""); return !isNaN(t) && t > (S.vistoAte || 0); };
  function novidades() { return S.plano === "pago" ? melhores().filter(ehNovidade) : []; }
  function atualizarSelo() {
    const b = $("#nav-badge"); if (!b) return;
    const n = viewAtual() === "oportunidades" ? 0 : novidades().length;
    b.hidden = !n; b.textContent = n > 99 ? "99+" : String(n);
  }
  // Aviso do navegador (só funciona com o site aberto; aviso com o site fechado é o e-mail)
  function avisarNovidades() {
    try {
      if (!("Notification" in window) || Notification.permission !== "granted") return;
      const novas = novidades(); if (!novas.length) return;
      const topo = Math.max(...novas.map((o) => Date.parse(o.primeiro_visto) || 0));
      if (topo <= (lerLocal("nexora_notif_ultimo", 0) || 0)) return;
      gravarLocal("nexora_notif_ultimo", topo);
      new Notification("Avanço Licitações", { body: novas.length === 1 ? "1 nova oportunidade para a sua empresa." : novas.length + " novas oportunidades para a sua empresa." });
    } catch (e) { /* navegador sem suporte */ }
  }
  function vOportunidades() {
    const lista = melhores();
    const acao = '<a class="btn primary" href="#conta">Ajustar meu perfil</a>';
    const cab = cabecalho("Minhas oportunidades", "As compras abertas que mais combinam com a sua empresa, escolhidas pelo seu perfil.", acao);
    if (S.perfil.tipo !== "empresa") return cab + '<section class="card"><p class="empty">Para ver as melhores oportunidades para você, conte o que a sua empresa vende.<br><a href="#conta">Preencher o perfil da empresa</a> (dá para buscar pelo CNPJ).</p></section>';
    if (S.plano !== "pago") {
      return cab + `<section class="qs-plano plano-trava" aria-labelledby="pt-t">
        <p class="qs-plano-preco"><b>R$ 9,99</b> <span>por mês</span></p>
        <p class="small" style="margin:4px 0 0;font-weight:700;color:var(--g-d)">Primeira semana grátis</p>
        <h2 id="pt-t">${lista.length ? `Encontramos <b>${lista.length}</b> ${lista.length === 1 ? "compra aberta" : "compras abertas"} que combinam com a sua empresa` : "Receba as oportunidades certas para a sua empresa"}</h2>
        <ul class="plano-beneficios">
          <li>Suas melhores oportunidades aparecem aqui, em ordem de aderência, assim que são publicadas</li>
          <li>Novidades destacadas e contador na aba, para você ver o que chegou desde a última visita</li>
          <li>Aviso por e-mail de cada compra nova que combina com o seu perfil</li>
          <li>Aviso 3 dias e 1 dia antes do prazo e quando o edital muda, nas compras que você acompanha</li>
          <li>Você escolhe: aviso em até 1 hora, resumo por dia ou resumo por semana</li>
        </ul>
        <button class="btn primary" data-acao="assinar" style="width:100%">Assinar</button>
        <p class="small muted" id="assinar-msg" role="status" style="margin:10px 0 0"></p>
      </section>`;
    }
    const novas = lista.filter(ehNovidade);
    const pode = "Notification" in window && Notification.permission === "default";
    return cab + `${novas.length ? `<p class="trava" role="status"><b>${novas.length} ${novas.length === 1 ? "novidade" : "novidades"}</b> desde a sua última visita, marcadas abaixo.</p>` : ""}
      ${pode ? '<p class="small" style="margin:0 2px 12px"><button class="btn sm" data-acao="avisos-navegador">Ativar avisos neste aparelho</button> <span class="muted">Mostra um aviso quando chegar oportunidade nova com o site aberto.</span></p>' : ""}
      <section class="card">${lista.length ? lista.slice(0, 50).map((o) => ehNovidade(o) ? `<div class="novo-dest"><p class="small" style="margin:0"><b>Novidade</b></p>${itemOpp(o)}</div>` : itemOpp(o)).join("")
        : '<p class="empty">Nenhuma compra aberta passa de ' + LIMITE_ADERENCIA + '% de aderência agora. Amplie os estados, categorias ou palavras-chave no <a href="#conta">perfil</a>.</p>'}</section>`;
  }

  /* ------------------------------------------------ mercado: órgãos que estão comprando */
  const ESFERA = { F: "Federal", E: "Estadual", M: "Municipal" };
  function orgaos() {
    const m = new Map();
    for (const o of abertas()) {
      if (!o.orgao_nome) continue;
      const k = o.orgao_nome + "|" + (o.uf || "") + "|" + (o.municipio || "");
      let r = m.get(k);
      if (!r) { r = { nome: o.orgao_nome, uf: o.uf || "", mun: o.municipio || "", esfera: o.esfera || "", n: 0, valor: 0, cats: {}, prazo: null }; m.set(k, r); }
      r.n++; r.valor += Number(o.valor_estimado) > 0 ? Number(o.valor_estimado) : 0;
      if (o.categoria) r.cats[o.categoria] = (r.cats[o.categoria] || 0) + 1;
      const d = diasAte(o.data_encerramento_proposta);
      if (d !== null && (r.prazo === null || d < r.prazo)) r.prazo = d;
    }
    return [...m.values()];
  }
  function vMercado() {
    const M = S.mkt;
    const todos = orgaos();
    const q = norm(M.q.trim());
    let lista = todos.filter((r) => (!M.uf || r.uf === M.uf) && (!M.esfera || r.esfera === M.esfera) && (!q || norm(r.nome + " " + r.mun).includes(q)));
    lista.sort(M.ordem === "valor" ? (a, b) => b.valor - a.valor : M.ordem === "nome" ? (a, b) => a.nome.localeCompare(b.nome, "pt-BR") : (a, b) => b.n - a.n);
    const opt = (v, t, sel) => `<option value="${esc(v)}"${v === sel ? " selected" : ""}>${esc(t)}</option>`;
    const card = (r) => {
      const top = Object.entries(r.cats).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c]) => CATEGORIAS[c]).filter(Boolean);
      return `<article class="org">
        <div><h3>${esc(r.nome)}</h3>
          <p class="small muted">${esc(ESFERA[r.esfera] || "")}${r.mun ? " · " + esc(r.mun) : ""}${r.uf ? " / " + esc(r.uf) : ""}</p>
          ${top.length ? `<p class="small" style="margin:6px 0 0">Compra principalmente: ${top.map(esc).join(", ")}</p>` : ""}</div>
        <div class="org-n"><b>${r.n}</b> <span>${r.n === 1 ? "compra aberta" : "compras abertas"}</span>
          ${r.valor > 0 ? `<span class="small muted">${esc(brlCurto(r.valor))} estimados</span>` : ""}
          ${r.prazo !== null ? `<span class="small muted">${r.prazo <= 0 ? "encerra hoje" : "próximo prazo em " + r.prazo + (r.prazo === 1 ? " dia" : " dias")}</span>` : ""}
          <button class="btn sm" data-acao="ver-orgao" data-q="${esc(r.nome)}" data-uf="${esc(r.uf)}">Ver as compras</button></div>
      </article>`;
    };
    const nUF = new Set(todos.map((r) => r.uf).filter(Boolean)).size;
    const corpo = `
    <section class="grid kpis" aria-label="O mercado hoje">
      <div class="card kpi"><div class="l">Órgãos comprando agora</div><div class="v">${todos.length}</div></div>
      <div class="card kpi"><div class="l">Estados</div><div class="v">${nUF}</div></div>
      <div class="card kpi"><div class="l">Compras abertas</div><div class="v">${abertas().length}</div></div>
    </section>
    <form class="card filters" id="filtros-mkt" aria-label="Filtrar órgãos" style="margin-bottom:16px">
      <div class="field"><label for="m-q">Buscar órgão ou cidade</label><input id="m-q" name="q" value="${esc(M.q)}" placeholder="ex.: prefeitura, universidade, Fortaleza"></div>
      <div class="field"><label for="m-uf">Estado</label><select id="m-uf" name="uf">${opt("", "Todos", M.uf)}${UFS.map((u) => opt(u, u, M.uf)).join("")}</select></div>
      <div class="field"><label for="m-esf">Esfera</label><select id="m-esf" name="esfera">${opt("", "Todas", M.esfera)}${Object.entries(ESFERA).map(([k, v]) => opt(k, v, M.esfera)).join("")}</select></div>
      <div class="field"><label for="m-ord">Ordenar por</label><select id="m-ord" name="ordem">${opt("compras", "Mais compras abertas", M.ordem)}${opt("valor", "Maior valor estimado", M.ordem)}${opt("nome", "Nome", M.ordem)}</select></div>
    </form>
    <p class="muted small" style="margin:0 2px 10px" role="status">${lista.length} órgão${lista.length === 1 ? "" : "s"} encontrado${lista.length === 1 ? "" : "s"}.</p>
    <section class="card">${lista.length ? lista.slice(0, M.mostrar).map(card).join("") : '<p class="empty">Nenhum órgão com esses filtros.</p>'}
      ${lista.length > M.mostrar ? `<p style="text-align:center;margin:14px 0 0"><button class="btn" data-acao="mais-orgaos">Mostrar mais órgãos</button></p>` : ""}</section>
    `;
    const abas = `<div class="chips no-print" style="margin-bottom:14px" role="tablist">
      <button class="chip${M.aba === "orgaos" ? " ativo" : ""}" data-acao="mkt-aba" data-v="orgaos" role="tab" aria-selected="${M.aba === "orgaos"}">Órgãos que compram</button>
      <button class="chip${M.aba === "fornecedores" ? " ativo" : ""}" data-acao="mkt-aba" data-v="fornecedores" role="tab" aria-selected="${M.aba === "fornecedores"}">Fornecedores que vendem</button></div>`;
    const sub = M.aba === "fornecedores" ? "Quem está vendendo para o governo: empresas com contratos assinados recentemente, o que vendem e onde." : "Quem está comprando agora. Cada órgão público com compras abertas, com o que ele compra e quando fecha o prazo.";
    return cabecalho("Mercado", sub, "", true) + abas + (M.aba === "fornecedores" ? vFornecedores() : corpo + canais);
  }
  const canais = `<section class="grid two" style="margin-top:16px">
      <div class="card"><h2>Para fornecedores e distribuidoras</h2>
        <p style="margin:8px 0 0;max-width:62ch">Na aba “Fornecedores que vendem” você já vê quem vende para o governo, com dados públicos do PNCP. Um cadastro próprio, para que órgãos e revendedores encontrem a sua empresa, depende do login e está em desenvolvimento.</p></div>
      <div class="card"><h2>Para órgãos públicos</h2>
        <p style="margin:8px 0 0;max-width:62ch">As compras dos órgãos já aparecem aqui assim que são publicadas no PNCP, sem cadastro. Um canal próprio para o órgão divulgar suas necessidades e receber fornecedores está em desenvolvimento.</p></div>
    </section>`;

  function vFornecedores() {
    const P = S.precos, F = S.fq;
    if (!P || !P.forn.length) return `<div class="card"><h2>Fornecedores ainda não carregados</h2><p class="muted" style="margin:8px 0 0;max-width:70ch">Os dados de quem assina contratos com o governo são coletados do PNCP uma vez por dia. Eles aparecem aqui depois da primeira coleta diária concluída.</p></div>` + canais;
    const q = norm(F.q.trim());
    const lista = P.forn.filter((f) => (!F.uf || f.ufs.includes(F.uf)) && (!F.cat || f.cats.includes(F.cat)) && (!q || f.busca.includes(q)))
      .sort(F.ordem === "valor" ? (a, b) => b.valor - a.valor : F.ordem === "recente" ? (a, b) => b.ultima.localeCompare(a.ultima) : (a, b) => b.n - a.n || b.valor - a.valor);
    const opt = (v, t, sel) => `<option value="${esc(v)}"${v === sel ? " selected" : ""}>${esc(t)}</option>`;
    const card = (f) => `<article class="org"><div><h3>${esc(f.nome)}</h3>
        <p class="small muted">CNPJ ${esc(cnpjBR(f.cnpj))}${f.ufs.length ? " · vendeu em " + f.ufs.map(esc).join(", ") : ""}</p>
        ${f.cats.length ? `<p class="small" style="margin:6px 0 0">Costuma vender: ${f.cats.map((c) => esc(CATEGORIAS[c])).join(", ")}</p>` : ""}
        ${f.obj.length ? `<p class="small muted" style="margin:6px 0 0">Exemplo: ${esc(f.obj[0])}</p>` : ""}</div>
      <div class="org-n"><b>${f.n}</b> <span>${f.n === 1 ? "contrato" : "contratos"}</span>
        ${f.valor > 0 ? `<span class="small muted">${esc(brlCurto(f.valor))} contratados</span>` : ""}
        ${f.ultima ? `<span class="small muted">último em ${esc(dataCurta(f.ultima))}</span>` : ""}</div></article>`;
    return `<p class="muted small" style="margin:0 2px 12px">Empresas (CNPJ) com contratos assinados com órgãos públicos nos últimos dias, segundo o PNCP${P.geradoEm ? ", atualizado em " + esc(dataHoraBR(P.geradoEm)) : ""}. Pessoas físicas não são listadas.</p>
    <form class="card filters" id="filtros-forn" aria-label="Filtrar fornecedores" style="margin-bottom:16px">
      <div class="field"><label for="fq-q">Buscar por nome, CNPJ ou produto</label><input id="fq-q" name="q" value="${esc(F.q)}" placeholder="ex.: cadeira, medicamento, 12.345.678"></div>
      <div class="field"><label for="fq-uf">Vendeu em</label><select id="fq-uf" name="uf">${opt("", "Todos os estados", F.uf)}${UFS.map((u) => opt(u, u, F.uf)).join("")}</select></div>
      <div class="field"><label for="fq-cat">Categoria</label><select id="fq-cat" name="cat">${opt("", "Todas", F.cat)}${Object.entries(CATEGORIAS).filter(([k]) => k !== "outros").map(([k, v]) => opt(k, v, F.cat)).join("")}</select></div>
      <div class="field"><label for="fq-ord">Ordenar por</label><select id="fq-ord" name="ordem">${opt("n", "Mais contratos", F.ordem)}${opt("valor", "Maior valor", F.ordem)}${opt("recente", "Mais recentes", F.ordem)}</select></div>
    </form>
    <p class="muted small" style="margin:0 2px 10px" role="status">${lista.length} fornecedor${lista.length === 1 ? "" : "es"} encontrado${lista.length === 1 ? "" : "s"}.</p>
    <section class="card">${lista.length ? lista.slice(0, F.mostrar).map(card).join("") : '<p class="empty">Nenhum fornecedor com esses filtros.</p>'}
      ${lista.length > F.mostrar ? '<p style="text-align:center;margin:14px 0 0"><button class="btn" data-acao="mais-forn">Mostrar mais</button></p>' : ""}</section>` + canais;
  }

  function vQuemSomos() {
    const Q = CONTEUDO.quemsomos;
    if (!Q) {
      return cabecalho("Quem somos", "", "", true) + `<div class="card"><h2>Não foi possível carregar esta página</h2>
        <p class="muted" style="margin:8px 0 0;max-width:70ch">O arquivo <b>conteudo.js</b> não está atualizado na pasta <b>web</b>. Substitua-o pelo novo e aperte Ctrl + F5.</p></div>`;
    }
    const ab = abertas();
    const nUF = new Set(S.dados.map((o) => o.uf).filter(Boolean)).size;
    const paras = (arr) => (arr || []).map((p) => `<p>${esc(p)}</p>`).join("");
    const sec = (titulo, corpo, cls) => `<section class="qs-sec${cls ? " " + cls : ""}"><h2>${esc(titulo)}</h2><div class="qs-body">${corpo}</div></section>`;
    const lista = (arr, cls) => `<ul class="dd ${cls}">${(arr || []).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`;
    const cats = Object.entries(CATEGORIAS).filter(([k]) => k !== "outros").map(([, v]) => `<span class="chip">${esc(v)}</span>`).join("");
    const contato = emailContato
      ? `<a class="btn" href="mailto:${esc(emailContato)}?subject=${encodeURIComponent("Contato pelo site Avanço Licitações")}">Falar com a gente</a>` : "";
    const equipe = (Q.equipe || "").trim()
      ? sec("Quem está por trás", Q.equipe.split(/\n\s*\n/).map((p) => `<p>${esc(p.trim())}</p>`).join(""))
      : "";
    const planoCard = S.plano === "pago" ? "" : `<aside class="qs-plano" id="plano" aria-label="Plano pago">
      <p class="qs-plano-preco"><b>R$ 9,99</b> <span>por mês</span></p>
        <p class="small" style="margin:4px 0 0;font-weight:700;color:var(--g-d)">Primeira semana grátis</p>
      <h2>Receba atualizações de novas licitações que combinam com a sua empresa</h2>
      <p>Você diz o que vende e onde atua. Quando aparecer uma compra nova para você, chega um e-mail, sem precisar entrar no site.</p>
      <button class="btn primary grande" data-acao="assinar">Assinar</button>
      <p class="small muted" id="assinar-msg" role="status" style="margin:10px 0 0"></p>
    </aside>`;
    return `
    <section class="qs-hero${planoCard ? "" : " sem-plano"}">
      <div class="qs-hero-txt">
        <h1>${esc(Q.titulo)}</h1>
        <p>${esc(Q.intro)}</p>
        <div class="tl-acoes"><a class="btn primary" href="#pesquisa">Pesquisar um produto</a><a class="btn" href="#radar">Ver o radar</a></div>
      </div>
      ${planoCard}
    </section>
    ${S.demo ? "" : `<section class="grid kpis" aria-label="A base hoje">
      <div class="card kpi"><div class="l">Compras aceitando proposta agora</div><div class="v">${ab.length}</div></div>
      <div class="card kpi"><div class="l">Estados acompanhados</div><div class="v">${nUF}</div></div>
      <div class="card kpi"><div class="l">Categorias de produtos e serviços</div><div class="v">${Object.keys(CATEGORIAS).length - 1}</div></div>
      <div class="card kpi"><div class="l">Última atualização</div><div class="v" style="font-size:24px;line-height:1.5">${S.geradoEm ? esc(dataHoraBR(S.geradoEm)) : "—"}</div></div>
    </section>`}
    ${sec(Q.oque.titulo, paras(Q.oque.paragrafos))}
    ${sec(Q.objetivo.titulo, `<p class="qs-destaque">${esc(Q.objetivo.texto)}</p>`)}
    ${sec("Como funciona", `<ol class="passos">${(Q.passos || []).map((p) => `<li><h3>${esc(p.t)}</h3><p>${esc(p.d)}</p></li>`).join("")}</ol>`)}
    ${sec("Para quem é", `<div class="publico">${(Q.publico || []).map((p) => `<div><h3>${esc(p.t)}</h3><p>${esc(p.d)}</p></div>`).join("")}</div>
      <p class="small muted" style="margin:18px 0 8px">Categorias que acompanhamos hoje:</p><div class="chips">${cats}</div>`)}
    ${sec("O que fazemos e o que não fazemos", `<div class="grid two"><div><h3>O que fazemos</h3>${lista(Q.fazemos, "sim")}</div><div><h3>O que não fazemos</h3>${lista(Q.naoFazemos, "nao")}</div></div>`)}
    ${equipe}
    ${contato ? `<section class="qs-cta"><div><h2>Ficou com alguma dúvida?</h2></div><div class="tl-acoes">${contato}</div></section>` : ""}`;
  }

  const VIEWS = { quemsomos: vQuemSomos, painel: vPainel, radar: vRadar, pesquisa: vPesquisa, mercado: vMercado, acompanhar: vAcompanhar, oportunidades: vOportunidades, conta: vConta };
  function viewAtual() { const h = location.hash.replace("#", ""); return Object.prototype.hasOwnProperty.call(VIEWS, h) ? h : "quemsomos"; }

  function render(manterFoco) {
    const v = viewAtual();
    const el = $("#conteudo");
    const ativo = manterFoco && document.activeElement && document.activeElement.id;
    const pos = ativo && document.activeElement.selectionStart;
    el.innerHTML = VIEWS[v]();
    document.querySelectorAll("#nav a").forEach((a) => {
      if (a.dataset.v === v) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    if (v !== "oportunidades" && S._estavaOp) { S.vistoAte = Date.now(); gravarLocal("nexora_visto_oport", S.vistoAte); }
    S._estavaOp = v === "oportunidades";
    atualizarSelo(); atualizarNavConta();
    $("#rodape").textContent = S.demo ? "Modo demonstração" : "";
    if (ativo) { const n = document.getElementById(ativo); if (n) { n.focus(); try { if (pos != null) n.setSelectionRange(pos, pos); } catch (e) { /* tipo sem seleção */ } } }
  }

  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t.closest("#filtros-forn")) { S.fq[t.name] = t.value; S.fq.mostrar = 30; render(true); return; }
    if (t.closest("#filtros-mkt")) { S.mkt[t.name] = t.value; S.mkt.mostrar = 30; render(true); return; }
    if (t.closest("#filtros")) { S.filtros[t.name] = t.value; S.mostrar = PAGINA; render(true); }
    if (t.classList && t.classList.contains("nota") && S.salvos[t.dataset.id]) { S.salvos[t.dataset.id].nota = t.value; gravarSalvos(); clearTimeout(S._tn); const idn = t.dataset.id; S._tn = setTimeout(() => enviarFav(idn), 1200); } // sem redesenhar, para não perder o cursor
  });
  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t.id === "r-dias") { S.relDias = t.value; render(); }
    if (t.classList && t.classList.contains("status-sel") && S.salvos[t.dataset.id] && STATUS[t.value]) {
      S.salvos[t.dataset.id].status = t.value; gravarSalvos(); enviarFav(t.dataset.id); render();
    }
    if (t.id === "busca-cat") {
      // trocar a categoria vale para o que já está digitado no campo (e não apaga o texto)
      S.buscaCat = t.value; S.busca = $("#busca").value;
      if (S.busca.trim()) render(true);
    }
    if (t.dataset && t.dataset.tipo) {
      // marcar um tipo de empresa liga as categorias sugeridas (desmarcar não apaga as que você escolheu à mão)
      const cats = TIPOS_EMPRESA[t.dataset.tipo] || [];
      if (t.checked) cats.forEach((c) => { const box = document.querySelector(`input[name=cats][value="${c}"]`); if (box) box.checked = true; });
    }
    if (t.name === "tipo" && t.closest("#form-perfil")) { $("#bloco-empresa").hidden = t.value !== "empresa"; const ba = $("#bloco-alerta"); if (ba) ba.hidden = t.value !== "empresa"; const bf = $("#bloco-finos"); if (bf) bf.hidden = t.value !== "empresa"; }
  });
  document.addEventListener("submit", (e) => {
    const f = e.target;
    if (f.id === "form-busca") { e.preventDefault(); S.busca = $("#busca").value; S.buscaCat = $("#busca-cat").value; render(); }
    if (f.id === "form-perfil") {
      e.preventDefault();
      const d = new FormData(f);
      S.perfil = { tipo: d.get("tipo") || "visitante", razao: d.get("razao") || "", cnpj: d.get("cnpj") || "", ufs: d.getAll("ufs"), cats: d.getAll("cats"), palavras: d.get("palavras") || "", alerta: d.get("alerta") === "on", vmin: d.get("vmin") || "", vmax: d.get("vmax") || "",
        excluir: d.get("excluir") || "", cidades: d.get("cidades") || "", mods: d.getAll("mods").map(Number), prazomin: d.get("prazomin") || "", freq: d.get("freq") || "imediato", urgente: d.has("freq") ? d.get("urgente") === "on" : S.perfil.urgente !== false, cnaeCats: S.perfil.cnaeCats || [] };
      gravarLocal("nexora_perfil", S.perfil);
      $("#p-ok").textContent = "Salvando…";
      salvarPerfilRemoto().then(() => { $("#p-ok").textContent = "Perfil salvo."; }).catch(() => { $("#p-ok").textContent = "Salvo neste navegador. Não foi possível salvar na nuvem agora."; });
    }
  });
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-acao],[data-busca]"); if (!b) return;
    if (b.dataset.busca) { S.busca = b.dataset.busca; render(); return; }
    const a = b.dataset.acao;
    if (a === "avisos-navegador") { try { Notification.requestPermission().then(() => render()); } catch (e) { /* sem suporte */ } return; }
    if (a === "atualizar-plano") { carregarPerfilRemoto().then(() => render()); return; }
    if (a === "cancelar-assinatura") { cancelarAssinatura(); return; }
    if (a === "baixar-dados") { baixarMeusDados(); return; }
    if (a === "limpar-local") { limparLocal(); return; }
    if (a === "excluir-conta") { $("#ex-conf").value = ""; $("#ex-erro").textContent = ""; $("#dlg-excluir").showModal(); return; }
    if (a === "cnpj") { buscarCnpj(); return; }
    if (a === "addpal") { const c = $("#p-pal"); const w = b.dataset.pal || ""; if (c && w && !norm(c.value).includes(norm(w))) c.value = (c.value.trim() ? c.value.trim().replace(/[,;]\s*$/, "") + ", " : "") + w; b.disabled = true; return; }
    if (a === "limpar") { S.filtros = { q: "", uf: "", cat: "", tipo: "", vmin: "", vmax: "", prazo: "", novas: "", ordem: "prazo" }; S.mostrar = PAGINA; render(); }
    if (a === "assinar-pix") {
      if (!S.sessao) { abrirLogin(); return; }
      $("#as-erro").textContent = ""; $("#dlg-assinar").showModal(); return;
    }
    if (a === "assinar") {
      const m = $("#assinar-msg");
      if (TEM_SUPABASE && !S.sessao) { abrirLogin("cadastrar"); if (m) m.textContent = "Crie sua conta para ser avisado quando o plano abrir. Ainda não estamos cobrando."; return; }
      if (TEM_SUPABASE && S.plano === "pago") { location.hash = "#conta"; return; }
      if (TEM_SUPABASE) { assinarDireto(b, m); return; }
      if (emailContato) { location.href = `mailto:${emailContato}?subject=${encodeURIComponent("Quero assinar os avisos por e-mail")}`; return; }
      if (m) m.textContent = "O pagamento ainda não foi ativado. Assim que estiver pronto, o botão passa a funcionar.";
      return;
    }
    if (a === "mkt-aba") { S.mkt.aba = b.dataset.v === "fornecedores" ? "fornecedores" : "orgaos"; render(); return; }
    if (a === "mais-forn") { S.fq.mostrar += 30; render(); }
    if (a === "mais-orgaos") { S.mkt.mostrar += 30; render(); }
    if (a === "ver-orgao") { S.filtros = { q: (b.dataset.q || "").slice(0, 200), uf: UFS.includes(b.dataset.uf) ? b.dataset.uf : "", cat: "", tipo: "", vmin: "", vmax: "", prazo: "", novas: "", ordem: "prazo" }; S.mostrar = PAGINA; location.hash = "#radar"; return; }
    if (a === "mais") { S.mostrar += PAGINA; render(); }
    if (a === "salvar" && ID_OK.test(b.dataset.id || "")) { alternarSalvo(b.dataset.id); render(); }
    if (a === "remover" && ID_OK.test(b.dataset.id || "")) { delete S.salvos[b.dataset.id]; gravarSalvos(); apagarFav(b.dataset.id); render(); }
    if (a === "acfiltro") { S.acompFiltro = b.dataset.v || ""; render(); }
    if (a === "imprimir") window.print();
    if (a === "csv") {
      const lista = ordenar(filtrar(abertas(), S.filtros), S.filtros.ordem);
      baixarCSV(lista, "ferramenta-licitacoes-oportunidades.csv");
    }

    if (a === "login" || a === "cadastrar") { e.preventDefault(); abrirLogin(a); return; }
    if (a === "tab-login" || a === "tab-cadastrar") { modoDialogo(a === "tab-login" ? "login" : "cadastrar"); return; }
    if (a === "sair") sair();
  });

  let emailPendente = "", esperaReenvio = null, modoRec = false;
  function telaCodigo(ligada, msg) {
    $("#lg-campos").hidden = ligada; $("#lg-botoes").style.display = ligada ? "none" : "flex";
    $("#lg-codigo").hidden = !ligada; const bc = $("#lg-botoes-cod"); bc.hidden = !ligada; bc.style.display = ligada ? "flex" : "none";
    $("#login-titulo").textContent = ligada ? (modoRec ? "Criar uma nova senha" : "Confirme o seu e-mail") : "Entrar no Avanço Licitações";
    $("#lg-nova-box").hidden = !(ligada && modoRec); $("#lg-nova").value = "";
    $("#lg-cod-msg").textContent = ligada ? msg : ""; $("#lg-cod").value = "";
    if (ligada) setTimeout(() => $("#lg-cod").focus(), 50);
  }
  // Janela de Login / Cadastrar (a mesma, com duas abas) e entrada pelo Google
  let modoLogin = "login", googleOk = false;
  function modoDialogo(m) {
    modoLogin = m === "cadastrar" ? "cadastrar" : "login"; const cad = modoLogin === "cadastrar";
    $("#tab-login").setAttribute("aria-selected", String(!cad)); $("#tab-cadastrar").setAttribute("aria-selected", String(cad));
    $("#login-titulo").textContent = cad ? "Criar conta no Avanço Licitações" : "Entrar no Avanço Licitações";
    $("#lg-sub").textContent = cad ? "Crie sua conta para salvar filtros e o perfil da empresa e receber alertas por e-mail." : "Entre para continuar de onde parou.";
    $("#lg-google-txt").textContent = cad ? "Cadastrar com o Google" : "Entrar com o Google";
    $("#lg-entrar").hidden = cad; $("#lg-criar").hidden = !cad; $("#lg-esqueci").hidden = cad;
    $("#lg-criar").classList.toggle("primary", cad);
    $("#lg-senha").autocomplete = cad ? "new-password" : "current-password";
    $("#lg-aceites").hidden = !cad;
    $("#lg-erro").textContent = "";
  }
  function abrirLogin(m) { resetLogin(); modoDialogo(m === "cadastrar" ? "cadastrar" : "login"); $("#lg-google").hidden = !googleOk; $("#dlg-login").showModal(); }
  function entrarComGoogle() {
    if (!SB_URL) return;
    location.href = SB_URL + "/auth/v1/authorize?provider=google&prompt=select_account&redirect_to=" + encodeURIComponent(location.href.split("#")[0]);
  }
  // O Supabase só mostra o botão do Google se o login com Google estiver ligado no projeto.
  async function verificarGoogle() {
    if (!TEM_SUPABASE) return;
    try { const r = await fetch(SB_URL + "/auth/v1/settings", { headers: { apikey: SB_KEY } }); const j = await r.json(); googleOk = !!(j.external && j.external.google); } catch (e) { googleOk = false; }
  }
  // Volta do Google: os dados do login chegam no endereço (#access_token=...). Guardamos a sessão e limpamos o endereço.
  async function entrarPeloEndereco() {
    const h = location.hash; if (!TEM_SUPABASE || !/^#(access_token|error)=/.test(h)) return "";
    const q = new URLSearchParams(h.slice(1));
    history.replaceState(null, "", location.href.split("#")[0] + "#conta");
    if (q.get("error")) return "Não foi possível entrar com o Google. Tente de novo ou use o e-mail e a senha.";
    try {
      const r = await fetch(SB_URL + "/auth/v1/user", { headers: { apikey: SB_KEY, Authorization: "Bearer " + q.get("access_token") } });
      const u = await r.json(); if (!r.ok || !u.id) throw new Error("usuário");
      abrirSessao({ access_token: q.get("access_token"), refresh_token: q.get("refresh_token") || "", expires_in: q.get("expires_in"), user: u });
    } catch (e) { return "Não foi possível entrar com o Google. Tente de novo ou use o e-mail e a senha."; }
    return "";
  }
  function atualizarNavConta() {
    const sem = TEM_SUPABASE && !S.sessao;
    $("#nav-login").hidden = !sem; $("#nav-cadastrar").hidden = !sem; $("#nav-conta").hidden = sem;
  }
  function resetLogin() { modoRec = false; emailPendente = ""; telaCodigo(false); $("#lg-erro").textContent = ""; $("#lg-senha").value = ""; }
  function contagemReenvio() {
    const b = $("#lg-reenviar"); let n = 60; clearInterval(esperaReenvio); b.disabled = true;
    esperaReenvio = setInterval(() => { n--; if (n <= 0) { clearInterval(esperaReenvio); b.disabled = false; b.textContent = "Reenviar código"; } else b.textContent = `Reenviar código (${n}s)`; }, 1000);
  }
  async function enviarLogin(modo) {
    const email = $("#lg-email").value.trim(), senha = $("#lg-senha").value;
    $("#lg-erro").textContent = ""; modoRec = false;   // entrar ou criar conta nunca é "esqueci a senha"
    if (!email || !senha) { $("#lg-erro").textContent = "Informe o e-mail e a senha."; return; }
    if (modo === "criar" && (senha.length < 10 || senha.length > 72)) { $("#lg-erro").textContent = "Escolha uma senha de 10 a 72 caracteres. Uma frase longa é mais segura que uma palavra complicada."; return; }
    if (modo === "criar") {
      if (!$("#lg-ac-termos").checked || !$("#lg-ac-maior").checked) { $("#lg-erro").textContent = "Para criar a conta, marque que aceita os Termos de Uso e a Política de Privacidade e que tem 18 anos ou mais."; return; }
      try { sessionStorage.setItem(CHAVE_PENDENTE, JSON.stringify({ email: email.toLowerCase(), versao: VERSAO_TERMOS, mkt: $("#lg-ac-mkt").checked })); } catch (e) { /* sem armazenamento: o aviso de aceite aparece depois do login */ }
    }
    try { await authSupa(modo, email, senha); $("#dlg-login").close(); render(); carregarPerfilRemoto(); }
    catch (err) {
      if (err.precisaCodigo) {
        emailPendente = email; telaCodigo(true, `Enviamos um código para ${email}. Digite os números abaixo para confirmar que o e-mail é seu. Confira também a caixa de spam.`);
        if (err.reenviar) { try { await reenviarCodigo(email); } catch (e2) { $("#lg-erro").textContent = e2.message; } }
        contagemReenvio();
      } else $("#lg-erro").textContent = err.message;
    }
  }
  async function esqueciSenha() {
    const email = $("#lg-email").value.trim(); $("#lg-erro").textContent = "";
    if (!email) { $("#lg-erro").textContent = "Digite o seu e-mail no campo acima e clique em “Esqueci a senha” de novo."; return; }
    const { ok, j } = await postAuth("/auth/v1/recover", { email });
    if (!ok && /seconds|rate/i.test(String(j.msg || j.message || ""))) { $("#lg-erro").textContent = "Aguarde um minuto para pedir outro código."; return; }
    modoRec = true; emailPendente = email;   // a resposta é sempre a mesma, exista a conta ou não
    telaCodigo(true, `Se existir uma conta com ${email}, enviamos um código para ele. Digite o código e escolha uma nova senha. Confira também a caixa de spam.`);
    contagemReenvio();
  }
  async function trocarSenha(cod) {
    const nova = $("#lg-nova").value;
    if (nova.length < 10 || nova.length > 72) { $("#lg-erro").textContent = "Escolha uma senha de 10 a 72 caracteres."; return; }
    const v = await postAuth("/auth/v1/verify", { type: "recovery", email: emailPendente, token: cod });
    if (!v.ok || !v.j.access_token) throw new Error("Código incorreto ou vencido. Confira os números ou peça um novo código.");
    const r = await fetch(SB_URL + "/auth/v1/user", { method: "PUT", headers: { apikey: SB_KEY, Authorization: "Bearer " + v.j.access_token, "Content-Type": "application/json" }, body: JSON.stringify({ password: nova }) });
    if (!r.ok) { let m = ""; try { m = (await r.json()).msg || ""; } catch (e) { /* sem corpo */ } throw new Error(/same|different/i.test(m) ? "Escolha uma senha diferente da anterior." : "Não foi possível salvar a nova senha. Use uma senha mais longa e diferente das que já usou."); }
    abrirSessao(v.j);
  }
  async function confirmarCodigo() {
    const cod = $("#lg-cod").value.replace(/\s/g, ""); $("#lg-erro").textContent = "";
    if (!/^[0-9]{6,10}$/.test(cod)) { $("#lg-erro").textContent = "Digite o código com 6 a 10 números."; return; }
    try { if (modoRec) await trocarSenha(cod); else await verificarCodigo(emailPendente, cod); if (!S.sessao) return; $("#dlg-login").close(); render(); carregarPerfilRemoto(); }
    catch (err) { $("#lg-erro").textContent = err.message; }
  }
  $("#form-login")?.addEventListener("submit", (e) => {
    e.preventDefault();
    if (e.submitter && e.submitter.value === "cancel") { $("#dlg-login").close(); return; }
    if (!$("#lg-codigo").hidden) { confirmarCodigo(); return; }
    enviarLogin(modoLogin === "cadastrar" ? "criar" : "entrar");
  });
  $("#lg-google-btn")?.addEventListener("click", entrarComGoogle);
  $("#aceite-ok")?.addEventListener("click", confirmarAceite);
  $("#aceite-sair")?.addEventListener("click", async () => { $("#dlg-aceite").close(); await sair(); });
  $("#dlg-aceite")?.addEventListener("cancel", (e) => e.preventDefault());   // não fecha com Esc: é preciso aceitar ou sair
  $("#ex-ok")?.addEventListener("click", excluirConta);
  document.addEventListener("change", async (e) => {
    if (!e.target || e.target.id !== "pv-mkt") return;
    const msg = $("#pv-msg"), marcado = e.target.checked; msg.textContent = "Salvando…";
    const ok = await gravarConsentimentos([["marketing", "", marcado]]);
    if (ok) { S.consent = await lerConsentimentos() || S.consent; msg.textContent = marcado ? "Pronto: você vai receber novidades e ofertas." : "Pronto: você não vai receber novidades e ofertas."; }
    else { e.target.checked = !marcado; msg.textContent = "Não foi possível salvar agora. Tente de novo."; }
  });
  document.addEventListener("input", (e) => { if (e.target && e.target.id === "p-cnpj") e.target.value = mascaraDoc(e.target.value); });
  $("#as-ok")?.addEventListener("click", () => iniciarAssinatura("cartao"));
  $("#as-pix")?.addEventListener("click", () => iniciarAssinatura("pix"));
  $("#as-doc")?.addEventListener("input", (e) => { e.target.value = mascaraDoc(e.target.value); });
  $("#lg-criar")?.addEventListener("click", () => enviarLogin("criar"));
  $("#lg-confirmar")?.addEventListener("click", confirmarCodigo);
  $("#lg-esqueci")?.addEventListener("click", esqueciSenha);
  $("#lg-reenviar")?.addEventListener("click", async () => { $("#lg-erro").textContent = ""; try { if (modoRec) await postAuth("/auth/v1/recover", { email: emailPendente }); else await reenviarCodigo(emailPendente); $("#lg-cod-msg").textContent = "Enviamos um novo código. Use o mais recente."; contagemReenvio(); } catch (e) { $("#lg-erro").textContent = e.message; } });
  $("#dlg-login")?.addEventListener("close", resetLogin);
  window.addEventListener("hashchange", () => { render(); window.scrollTo(0, 0); });

  // Cada etapa da abertura é protegida: se uma falhar (ex.: login antigo que não renova), as outras seguem e a tela nunca fica em "Carregando…".
  let erroGoogle = "";
  Promise.resolve().then(() => entrarPeloEndereco()).then((m) => { erroGoogle = m || ""; }).catch(() => { /* segue sem login */ })
    .then(() => garantirSessao()).catch(() => { /* segue sem login */ })
    .then(() => verificarGoogle())
    .then(() => carregar()).catch(() => { S.dados = []; })
    .then(() => { render(); carregarPerfilRemoto(); if (erroGoogle) { abrirLogin(); $("#lg-erro").textContent = erroGoogle; } });
  setInterval(() => { garantirSessao(); }, 240000);
  carregarPrecos().then(() => { if (["pesquisa", "mercado"].includes(viewAtual())) render(true); });
})();
