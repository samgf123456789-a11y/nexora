/* Aviso de cookies. Só o que é NECESSÁRIO roda sem consentimento. Hoje o único item opcional é a fonte de letra do Google:
   ela só é carregada depois de "Aceitar". "Recusar" tem o mesmo destaque que "Aceitar" e o site funciona igual (com fontes do aparelho). */
(function () {
  var CHAVE = "nx_cookies", VERSAO = 1;
  function ler() { try { var j = JSON.parse(localStorage.getItem(CHAVE) || "null"); return j && j.v === VERSAO && (j.escolha === "aceito" || j.escolha === "recusado") ? j.escolha : null; } catch (e) { return null; } }
  function gravar(e) { try { localStorage.setItem(CHAVE, JSON.stringify({ v: VERSAO, escolha: e, em: new Date().toISOString() })); } catch (x) { /* sem armazenamento: pergunta de novo na próxima visita */ } }
  function carregarFontes() {
    if (document.getElementById("nx-fontes")) return;
    var l = document.createElement("link"); l.id = "nx-fontes"; l.rel = "stylesheet";
    l.href = "https://fonts.googleapis.com/css2?family=Public+Sans:wght@400;500;600;700&family=Source+Serif+4:opsz,wght@8..60,500;8..60,600&display=swap";
    document.head.appendChild(l);
  }
  function aplicar(e) { if (e === "aceito") carregarFontes(); }
  function fechar() { var b = document.getElementById("nx-banner"); if (b) b.remove(); }
  function abrir() {
    if (document.getElementById("nx-banner")) return;
    var b = document.createElement("div"); b.id = "nx-banner"; b.setAttribute("role", "dialog"); b.setAttribute("aria-labelledby", "nx-bt"); b.setAttribute("aria-modal", "false");
    b.innerHTML = '<p id="nx-bt"><b>Sua privacidade</b></p><p>Usamos só o necessário para o site funcionar. Se você aceitar, também carregamos as fontes de letra do Google (o seu navegador se conecta à Google). Não usamos cookies de publicidade nem de rastreamento. <a href="privacidade.html#cookies">Saiba mais</a></p>'
      + '<div class="nx-bt-botoes"><button type="button" id="nx-recusar">Recusar</button><button type="button" id="nx-aceitar">Aceitar</button></div>';
    document.body.appendChild(b);
    function escolher(e) { gravar(e); aplicar(e); fechar(); document.dispatchEvent(new Event("nx-cookies")); var f = document.getElementById("abrir-cookies"); if (f) f.focus(); }
    document.getElementById("nx-recusar").onclick = function () { escolher("recusado"); };
    document.getElementById("nx-aceitar").onclick = function () { escolher("aceito"); };
    document.getElementById("nx-recusar").focus();
    b.addEventListener("keydown", function (ev) { if (ev.key === "Escape") { ev.preventDefault(); escolher("recusado"); } });
  }
  function iniciar() {
    var e = ler(); aplicar(e); if (!e) abrir();
    var f = document.getElementById("abrir-cookies"); if (f) f.addEventListener("click", function () { try { localStorage.removeItem(CHAVE); } catch (x) { /* ok */ } fechar(); if (document.getElementById("nx-fontes")) document.getElementById("nx-fontes").remove(); abrir(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();
