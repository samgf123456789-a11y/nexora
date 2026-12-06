/* Preenche os dados da empresa nas páginas legais e mostra o aviso de rascunho. */
(function () {
  var L = window.NEXORA_LEGAL || {}, C = window.NEXORA_CONFIG || {};
  var email = L.EMAIL_PRIVACIDADE || C.CONTATO_EMAIL || "";
  var vals = { empresa: L.EMPRESA, cnpj: L.CNPJ, endereco: L.ENDERECO, encarregado: L.ENCARREGADO_NOME, email: email, atualizado: L.ATUALIZADO_EM, versao: L.TERMOS_VERSAO };
  document.querySelectorAll("[data-legal]").forEach(function (el) {
    var k = el.getAttribute("data-legal"), v = vals[k];
    if (k === "email" && v) { var a = document.createElement("a"); a.href = "mailto:" + v; a.textContent = v; el.textContent = ""; el.appendChild(a); return; }
    if (v) el.textContent = v; else { el.textContent = "[preencher em legal.js]"; el.className = "faltando"; }
  });
  var av = document.getElementById("aviso-rascunho"); if (av) av.hidden = !L.RASCUNHO;
})();
