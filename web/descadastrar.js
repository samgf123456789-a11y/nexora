(function () {
  var C = window.NEXORA_CONFIG || {}, q = new URLSearchParams(location.search), u = q.get("u") || "", t = q.get("t") || "";
  var msg = document.getElementById("msg"), btn = document.getElementById("ok");
  if (!/^[0-9a-f-]{36}$/i.test(u) || !/^[0-9a-f]{64}$/i.test(t) || !C.SUPABASE_URL) { msg.className = "legal-erro"; msg.textContent = "Link inválido ou incompleto. Entre em Minha conta para ajustar os avisos."; btn.hidden = true; return; }
  btn.addEventListener("click", function () {
    btn.disabled = true; msg.className = ""; msg.textContent = "Aguarde…";
    fetch(C.SUPABASE_URL + "/functions/v1/descadastrar", { method: "POST", headers: { "Content-Type": "application/json", apikey: C.SUPABASE_ANON_KEY || "" }, body: JSON.stringify({ u: u, t: t }) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (x.ok) { msg.className = "legal-ok"; msg.textContent = "Pronto. Você não vai mais receber e-mails neste cadastro."; btn.hidden = true; }
        else { msg.className = "legal-erro"; msg.textContent = x.j.erro || "Não foi possível agora."; btn.disabled = false; }
      }).catch(function () { msg.className = "legal-erro"; msg.textContent = "Sem conexão. Tente de novo."; btn.disabled = false; });
  });
})();
