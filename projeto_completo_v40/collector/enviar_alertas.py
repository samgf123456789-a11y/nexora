#!/usr/bin/env python3
"""Alertas por e-mail: avisa quem tem plano pago sobre compras que combinam com o perfil, prazos e alterações de editais.

O cliente escolhe a frequência (imediato, resumo diário, resumo semanal); compras urgentes (prazo em até 3 dias) saem na hora.
Avisos das compras que ele acompanha (favoritas): 3 dias e 1 dia antes do prazo, e quando o edital muda.

Roda depois da coleta. Precisa destes segredos (GitHub > Settings > Secrets and variables > Actions):
  SUPABASE_URL, SUPABASE_SERVICE_KEY            banco (a chave service_role NUNCA vai ao site)
  SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS    serviço de envio de e-mail (qualquer um que ofereça SMTP)
  ALERTA_REMETENTE                              ex.: Avanço Licitações <alertas@seudominio.com.br>
  SITE_URL                                      endereço do site (para o link de descadastro)
  DESCADASTRO_SEGREDO                           texto longo e secreto (32+ caracteres), o MESMO segredo da função 'descadastrar' no Supabase.
                                                Sem ele nenhum e-mail sai: todo e-mail precisa ter o link de descadastro.
Sem esses segredos, o programa só avisa e termina sem erro.
"""
from __future__ import annotations

import hashlib
import hmac
import html
import json
import os
import re
import smtplib
import ssl
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from email.utils import formataddr, parseaddr
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pncp_collector as pc  # noqa: E402
from categorias import normalizar  # noqa: E402

EMAIL_OK = re.compile(r"[^\s@<>\"',;]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,}")
MAX_POR_EMAIL = 15
MAX_EMAILS_POR_EXECUCAO = 200


BRASILIA = timedelta(hours=-3)
JANELA_NOVAS_DIAS = 8          # compras vistas pela primeira vez nos últimos 8 dias entram na conta (o registro de enviadas evita repetir)
ETAPAS_ATIVAS = ("interesse", "preparando")


def _brasilia(agora: datetime) -> datetime:
    return agora + BRASILIA


def dias_ate(iso, agora: datetime):
    """Dias (de calendário, horário de Brasília) até o fim do prazo de propostas; None se não houver data."""
    try:
        alvo = datetime.strptime(str(iso)[:10], "%Y-%m-%d").date()
    except ValueError:
        return None
    return (alvo - _brasilia(agora).date()).days


def _parse_utc(v):
    try:
        return datetime.strptime(str(v)[:19], "%Y-%m-%dT%H:%M:%S").replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def novas_oportunidades(lista: list[dict], dias: float = JANELA_NOVAS_DIAS, agora: datetime | None = None) -> list[dict]:
    agora = agora or datetime.now(timezone.utc)
    corte = agora - timedelta(days=dias)
    saida = []
    for o in lista:
        quando = _parse_utc(o.get("primeiro_visto"))
        if quando and quando >= corte and o.get("numero_controle_pncp"):
            d = dias_ate(o.get("data_encerramento_proposta"), agora)
            if d is None or d >= 0:
                saida.append(o)
    return saida


def _lista(perfil: dict, chave: str) -> list:
    v = perfil.get(chave)
    return v if isinstance(v, list) else []


def combina(o: dict, perfil: dict, agora: datetime | None = None) -> bool:
    """Regras do cliente: (categoria OU palavra-chave) E estado E cidade E modalidade E valor E prazo mínimo, e nenhuma palavra excluída."""
    agora = agora or datetime.now(timezone.utc)
    cats = _lista(perfil, "categorias_interesse")
    palavras = [normalizar(p) for p in _lista(perfil, "palavras_chave") if str(p).strip()]
    if not cats and not palavras:
        return False  # sem nada escolhido, não mandamos tudo
    texto = normalizar(o.get("objeto") or "")
    if any(normalizar(x) in texto for x in _lista(perfil, "palavras_excluir") if str(x).strip()):
        return False
    ufs = _lista(perfil, "ufs_interesse")
    if ufs and o.get("uf") not in ufs:
        return False
    cidades = [normalizar(c) for c in _lista(perfil, "cidades") if str(c).strip()]
    if cidades and normalizar(o.get("municipio") or "") not in cidades:
        return False
    mods = _lista(perfil, "modalidades")
    if mods and o.get("modalidade_id") not in mods:
        return False
    v = o.get("valor_estimado")
    try:
        v = float(v) if v is not None else None
    except (TypeError, ValueError):
        v = None
    if v and v > 0:
        if perfil.get("valor_min") is not None and v < float(perfil["valor_min"]):
            return False
        if perfil.get("valor_max") is not None and v > float(perfil["valor_max"]):
            return False
    pm = perfil.get("prazo_min_dias")
    if pm:
        d = dias_ate(o.get("data_encerramento_proposta"), agora)
        if d is not None and d < int(pm):
            return False
    return (o.get("categoria") in cats) or any(p in texto for p in palavras)


def resumo_devido(perfil: dict, agora: datetime) -> bool:
    """Resumo diário/semanal: no máximo um por período e só depois das 7h de Brasília."""
    freq = perfil.get("frequencia") or "imediato"
    if freq == "imediato":
        return True
    if _brasilia(agora).hour < 7:
        return False
    ultimo = _parse_utc(perfil.get("ultimo_resumo_em"))
    if ultimo is None:
        return True
    return agora - ultimo >= (timedelta(hours=23) if freq == "diario" else timedelta(days=6, hours=23))


def _brl(v) -> str:
    try:
        return "R$ " + f"{float(v):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    except (TypeError, ValueError):
        return "valor não informado"


def _fmt_prazo(iso) -> str:
    v = str(iso or "")
    return f"{v[8:10]}/{v[5:7]}/{v[0:4]}" if len(v) >= 10 else "ver edital"


def _item(o: dict, linha_extra: str = "") -> tuple[str, str]:
    """(texto simples, html) de uma compra."""
    obj = (o.get("objeto") or "")[:220]
    local = f"{o.get('municipio') or ''}/{o.get('uf') or ''}".strip("/")
    link = o.get("link_pncp") or ""
    link = link if link.startswith("https://pncp.gov.br/") else ""
    mod = o.get("modalidade_nome") or ""
    linha = f"{_brl(o.get('valor_estimado'))} | proposta até {_fmt_prazo(o.get('data_encerramento_proposta'))}" + (f" | {mod}" if mod else "")
    txt = f"- {obj}\n  {o.get('orgao_nome') or ''} - {local}\n  {linha}\n" + (f"  {linha_extra}\n" if linha_extra else "") + (f"  {link}\n" if link else "")
    h = (f"<li style='margin-bottom:12px'><b>{html.escape(obj)}</b><br>{html.escape(o.get('orgao_nome') or '')} · {html.escape(local)}<br>"
         f"{html.escape(linha)}" + (f"<br><b style='color:#B83A22'>{html.escape(linha_extra)}</b>" if linha_extra else "")
         + (f"<br><a href='{html.escape(link, quote=True)}'>Ver o edital</a>" if link else "") + "</li>")
    return txt, h


def token_descadastro(segredo: str, uid: str) -> str:
    """Código que prova que o link de descadastro foi gerado por nós para este usuário (HMAC; não dá para adivinhar)."""
    return hmac.new(segredo.encode(), f"descadastrar:{uid}".encode(), hashlib.sha256).hexdigest()


def links_descadastro(site: str, base: str, segredo: str, uid: str) -> tuple[str, str]:
    """(página no site, endereço de um clique para o cabeçalho List-Unsubscribe)"""
    t = token_descadastro(segredo, uid)
    q = urllib.parse.urlencode({"u": uid, "t": t})
    return f"{site}/descadastrar.html?{q}", f"{base}/functions/v1/descadastrar?{q}"


def montar_email(secoes: list[tuple[str, list[tuple[dict, str]]]], remetente: str, destino: str, site: str, assunto: str,
                 descadastro: str = "", um_clique: str = "") -> EmailMessage:
    """secoes: [(título, [(compra, linha_extra), ...]), ...]. `descadastro`: link da página; `um_clique`: link do cabeçalho List-Unsubscribe."""
    msg = EmailMessage()
    msg["Subject"] = assunto
    msg["From"] = remetente
    msg["To"] = destino
    txt, h = [], []
    for titulo, itens in secoes:
        if not itens:
            continue
        txt.append(f"\n== {titulo} ==\n")
        h.append(f"<h3 style='margin:18px 0 6px'>{html.escape(titulo)}</h3><ul style='padding-left:18px'>")
        for o, extra in itens[:MAX_POR_EMAIL]:
            t, hh = _item(o, extra)
            txt.append(t); h.append(hh)
        if len(itens) > MAX_POR_EMAIL:
            txt.append(f"E mais {len(itens) - MAX_POR_EMAIL} no site.\n")
            h.append(f"<li>E mais {len(itens) - MAX_POR_EMAIL} no site.</li>")
        h.append("</ul>")
    if um_clique:
        msg["List-Unsubscribe"] = f"<{um_clique}>"
        msg["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click"
    rodape = ((f"Parar de receber estes avisos (um clique, sem login): {descadastro}\n" if descadastro else "")
              + (f"Para mudar a frequência, abra Minha conta: {site}/#conta\nPolítica de Privacidade: {site}/privacidade.html" if site
                 else "Para mudar a frequência, abra Minha conta no site."))
    txt.append("\nConfira sempre o edital oficial: ele é o documento que vale.\n" + rodape)
    h.append(f"<p style='color:#555;font-size:13px'>Confira sempre o edital oficial: ele é o documento que vale.<br>{html.escape(rodape).replace(chr(10), '<br>')}</p>")
    msg.set_content("Avanço Licitações\n" + "\n".join(txt))
    msg.add_alternative("<html><body style='font-family:Arial,sans-serif;font-size:15px;color:#11302A'>" + "".join(h) + "</body></html>", subtype="html")
    return msg


# ---------------------------------------------------------------- Supabase (somente com a chave de serviço)
def _req(base: str, chave: str, caminho: str, metodo="GET", corpo=None):
    r = urllib.request.Request(base + caminho, method=metodo, data=None if corpo is None else json.dumps(corpo).encode(),
                               headers={"apikey": chave, "Authorization": "Bearer " + chave, "Content-Type": "application/json", "Prefer": "return=minimal"})
    with urllib.request.urlopen(r, timeout=40) as resp:
        t = resp.read().decode()
        return json.loads(t) if t.strip() else None


def _plural(n: int, um: str, varios: str) -> str:
    return f"{n} {um if n == 1 else varios}"


def montar_para_cliente(perfil: dict, favoritas: list[dict], por_id: dict, novas: list[dict], ja: set, agora: datetime):
    """Decide o que enviar a um cliente. Devolve (secoes, chaves_novas, resumo_enviado)."""
    secoes, chaves = [], []
    # 1) editais alterados que o cliente acompanha
    alt = []
    for f in favoritas:
        o = por_id.get(f.get("oportunidade_id"))
        a = (o or {}).get("alteracao")
        if not a or not a.get("id") or f.get("etapa") not in ETAPAS_ATIVAS + ("enviada",):
            continue
        quando = _parse_utc(a.get("em"))
        chave = f"alt:{o['numero_controle_pncp']}:{a['id']}"[:120]
        if quando and agora - quando <= timedelta(days=3) and chave not in ja:
            alt.append((o, "; ".join(a.get("textos") or [])[:300])); chaves.append(chave)
    # 2) prazos chegando (3 dias e 1 dia antes)
    prazos = []
    for f in favoritas:
        o = por_id.get(f.get("oportunidade_id"))
        if not o or f.get("etapa") not in ETAPAS_ATIVAS:
            continue
        d = dias_ate(o.get("data_encerramento_proposta"), agora)
        if d is None or d < 0 or d > 3:
            continue
        marca = "prazo1" if d <= 1 else "prazo3"
        chave = f"{marca}:{o['numero_controle_pncp']}"[:120]
        if chave in ja or (marca == "prazo3" and f"prazo1:{o['numero_controle_pncp']}"[:120] in ja):
            continue
        prazos.append((o, "Termina hoje" if d == 0 else "Falta 1 dia" if d == 1 else f"Faltam {d} dias")); chaves.append(chave)
    # 3) compras novas que combinam com o perfil
    casam = [o for o in novas if o["numero_controle_pncp"][:120] not in ja and combina(o, perfil, agora)]
    freq = perfil.get("frequencia") or "imediato"
    resumo = False
    if freq == "imediato":
        enviar = casam
    else:
        urgentes = [o for o in casam if perfil.get("urgente_imediato", True) and (dias_ate(o.get("data_encerramento_proposta"), agora) or 99) <= 3]
        resto = [o for o in casam if o not in urgentes]
        devido = resumo_devido(perfil, agora) and bool(resto)
        resumo = devido
        enviar = urgentes + (resto if devido else [])
    for o in enviar:
        chaves.append(o["numero_controle_pncp"][:120])
    secoes = [("Editais que mudaram (compras que você acompanha)", alt), ("Prazos chegando nas compras que você acompanha", prazos),
              ("Novas compras para a sua empresa", [(o, "") for o in enviar])]
    return [x for x in secoes if x[1]], chaves, resumo


def assunto_do_email(secoes) -> str:
    n = {t: len(i) for t, i in secoes}
    alt = next((v for t, v in n.items() if t.startswith("Editais")), 0)
    pz = next((v for t, v in n.items() if t.startswith("Prazos")), 0)
    nv = next((v for t, v in n.items() if t.startswith("Novas")), 0)
    if alt:
        return f"Atenção: {_plural(alt, 'edital que você acompanha mudou', 'editais que você acompanha mudaram')}"
    if pz:
        return f"Prazo chegando: {_plural(pz, 'compra que você acompanha', 'compras que você acompanha')}"
    return f"{_plural(nv, 'nova compra pública', 'novas compras públicas')} para a sua empresa"


def executar(oportunidades: list[dict], env: dict, horas: int = 0, req=_req, smtp_factory=None, agora: datetime | None = None) -> dict:
    agora = agora or datetime.now(timezone.utc)
    obrig = ["SUPABASE_URL", "SUPABASE_SERVICE_KEY", "SMTP_HOST", "SMTP_USER", "SMTP_PASS", "ALERTA_REMETENTE", "DESCADASTRO_SEGREDO", "SITE_URL"]
    falta = [k for k in obrig if not env.get(k)]
    if falta:
        print("Alertas desligados (faltam segredos: " + ", ".join(falta) + ").")
        return {"enviados": 0, "ligado": False}
    base = pc.validar_url_supabase(env["SUPABASE_URL"]).rstrip("/")
    chave = env["SUPABASE_SERVICE_KEY"]
    nome, endereco = parseaddr(env["ALERTA_REMETENTE"])
    if not EMAIL_OK.fullmatch(endereco or ""):
        raise ValueError("ALERTA_REMETENTE inválido")
    remetente = formataddr((nome, endereco))
    site = (env.get("SITE_URL") or "").rstrip("/")
    segredo = env["DESCADASTRO_SEGREDO"]
    if len(segredo) < 32:
        print("Alertas desligados: DESCADASTRO_SEGREDO precisa ter 32 caracteres ou mais.")
        return {"enviados": 0, "ligado": False}
    limpar_antigos(req, base, chave, agora)
    por_id = {o["numero_controle_pncp"]: o for o in oportunidades if o.get("numero_controle_pncp")}
    novas = novas_oportunidades(oportunidades, agora=agora)
    campos = ("id,ufs_interesse,categorias_interesse,palavras_chave,palavras_excluir,cidades,modalidades,prazo_min_dias,"
              "valor_min,valor_max,frequencia,urgente_imediato,ultimo_resumo_em")
    perfis = req(base, chave, "/rest/v1/perfis?alerta_email=eq.true&plano=neq.gratis&plano_ate=gt." + agora.strftime("%Y-%m-%dT%H:%M:%SZ") + "&tipo=eq.empresa&select=" + campos) or []
    enviados = 0
    smtp = None
    try:
        for perfil in perfis[:MAX_EMAILS_POR_EXECUCAO]:
            uid = str(perfil.get("id", ""))
            if not re.fullmatch(r"[0-9a-fA-F-]{36}", uid):
                continue
            ja = req(base, chave, f"/rest/v1/alertas_enviados?usuario_id=eq.{uid}&select=oportunidade_id&order=enviado_em.desc&limit=5000") or []
            ja = {x["oportunidade_id"] for x in ja}
            favs = req(base, chave, f"/rest/v1/favoritas?usuario_id=eq.{uid}&select=oportunidade_id,etapa&limit=500") or []
            secoes, chaves, resumo = montar_para_cliente(perfil, favs, por_id, novas, ja, agora)
            if not secoes:
                continue
            usuario = req(base, chave, f"/auth/v1/admin/users/{uid}") or {}
            destino = usuario.get("email") or ""
            if not EMAIL_OK.fullmatch(destino) or not usuario.get("email_confirmed_at"):
                continue  # só e-mail confirmado
            if smtp is None:
                smtp = smtp_factory() if smtp_factory else _abrir_smtp(env)
            pagina, um_clique = links_descadastro(site, base, segredo, uid)
            smtp.send_message(montar_email(secoes, remetente, destino, site, assunto_do_email(secoes), pagina, um_clique))
            req(base, chave, "/rest/v1/alertas_enviados?on_conflict=usuario_id,oportunidade_id", "POST",
                [{"usuario_id": uid, "oportunidade_id": k} for k in dict.fromkeys(chaves)])
            if resumo:
                req(base, chave, f"/rest/v1/perfis?id=eq.{uid}", "PATCH", {"ultimo_resumo_em": agora.strftime("%Y-%m-%dT%H:%M:%SZ")})
            enviados += 1
    finally:
        if smtp is not None:
            try:
                smtp.quit()
            except Exception:  # noqa: BLE001
                pass
    print(f"Alertas: {enviados} e-mail(s) enviado(s).")
    return {"enviados": enviados, "ligado": True}


# Quanto tempo cada registro técnico fica guardado (a Política de Privacidade diz o mesmo; mude os dois juntos).
RETENCAO_DIAS = {"alertas_enviados": ("enviado_em", 90), "eventos_pagamento": ("recebido_em", 180),
                 "eventos_seguranca": ("quando", 180), "teste_usado": ("usado_em", 5 * 365)}


def limpar_antigos(req, base: str, chave: str, agora: datetime) -> None:
    """Apaga o que passou do prazo de guarda. Falha aqui não impede o envio dos avisos."""
    for tabela, (coluna, dias) in RETENCAO_DIAS.items():
        limite = (agora - timedelta(days=dias)).strftime("%Y-%m-%dT%H:%M:%SZ")
        try:
            req(base, chave, f"/rest/v1/{tabela}?{coluna}=lt.{limite}", "DELETE")
        except Exception as e:  # noqa: BLE001
            print(f"Limpeza de {tabela} não feita: {type(e).__name__}")


def _abrir_smtp(env):
    porta = int(env.get("SMTP_PORT") or 587)
    ctx = ssl.create_default_context()
    if porta == 465:
        s = smtplib.SMTP_SSL(env["SMTP_HOST"], porta, context=ctx, timeout=40)
    else:
        s = smtplib.SMTP(env["SMTP_HOST"], porta, timeout=40)
        s.starttls(context=ctx)
    s.login(env["SMTP_USER"], env["SMTP_PASS"])
    return s


def main(argv=None) -> int:
    caminho = Path((argv or sys.argv[1:] or ["web/data/oportunidades.json"])[0])
    try:
        dados = json.loads(caminho.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        print("Alertas: sem arquivo de oportunidades.")
        return 0
    executar(dados.get("oportunidades", []), dict(os.environ))
    return 0


if __name__ == "__main__":
    sys.exit(main())
