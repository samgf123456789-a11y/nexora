"""Gera páginas públicas (HTML estático) para o Google: licitações abertas por categoria e estado, guias e sitemap.

Uso: python3 collector/gerar_seo.py [web/data/oportunidades.json] [web]   (SITE_URL no ambiente, ex.: https://usuario.github.io/repo)

Segurança: todo texto vindo do PNCP passa por html.escape; links para fora só se começarem com https://pncp.gov.br/;
nomes de arquivo são só letras minúsculas, números e hífen; as páginas têm CSP própria (sem scripts).
Páginas com menos de MIN_COMPRAS compras abertas não são criadas (conteúdo fraco prejudica o site no Google).
"""
from __future__ import annotations

import html
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from categorias import CATEGORIAS  # noqa: E402

NOME_SITE = "Avanço Licitações"
MIN_COMPRAS = 3
POR_PAGINA = 30
NOME_UF = {"AC": "Acre", "AL": "Alagoas", "AM": "Amazonas", "AP": "Amapá", "BA": "Bahia", "CE": "Ceará", "DF": "Distrito Federal", "ES": "Espírito Santo", "GO": "Goiás",
           "MA": "Maranhão", "MG": "Minas Gerais", "MS": "Mato Grosso do Sul", "MT": "Mato Grosso", "PA": "Pará", "PB": "Paraíba", "PE": "Pernambuco", "PI": "Piauí", "PR": "Paraná",
           "RJ": "Rio de Janeiro", "RN": "Rio Grande do Norte", "RO": "Rondônia", "RR": "Roraima", "RS": "Rio Grande do Sul", "SC": "Santa Catarina", "SE": "Sergipe", "SP": "São Paulo", "TO": "Tocantins"}
PASTA = "licitacoes"
CSP = "default-src 'none'; style-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'"
E = html.escape


def slug_cat(c: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", c.lower()).strip("-")


def arq_cat(c): return f"{slug_cat(c)}.html"
def arq_uf(u): return f"estado-{u.lower()}.html"
def arq_cat_uf(c, u): return f"{slug_cat(c)}-{u.lower()}.html"


def brl(v) -> str:
    try:
        return "R$ " + f"{float(v):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    except (TypeError, ValueError):
        return "valor não informado"


def data_br(iso) -> str:
    s = str(iso or "")
    return f"{s[8:10]}/{s[5:7]}/{s[0:4]}" if re.match(r"\d{4}-\d{2}-\d{2}", s) else "ver edital"


def abertas(lista: list[dict], hoje: str) -> list[dict]:
    saida = []
    for o in lista:
        enc = str(o.get("data_encerramento_proposta") or "")[:10]
        if o.get("categoria") in CATEGORIAS and o.get("uf") in NOME_UF and (not enc or enc >= hoje):
            saida.append(o)
    return saida


def ordenar(l: list[dict]) -> list[dict]:
    return sorted(l, key=lambda o: str(o.get("data_encerramento_proposta") or "9999"))


def pagina(titulo: str, descricao: str, corpo: str, arquivo: str, site: str) -> str:
    canon = f'<link rel="canonical" href="{E(site + "/" + PASTA + "/" + arquivo, quote=True)}">' if site else ""
    return f"""<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="{CSP}">
<title>{E(titulo)}</title><meta name="description" content="{E(descricao, quote=True)}">{canon}
<link rel="icon" type="image/png" href="../favicon-32.png"><link rel="stylesheet" href="../styles.css"><link rel="stylesheet" href="../seo.css"></head>
<body class="seo"><header class="seo-topo"><a href="../index.html" class="seo-marca"><img src="../logo-96.png" alt="" width="32" height="32"><b>{NOME_SITE}</b></a><nav><a href="index.html">Licitações abertas</a> <a href="guia-mei-licitacao.html">Guias</a> <a href="../index.html#pesquisa">Pesquisar no site</a></nav></header>
<main class="seo-main">{corpo}</main>
<footer class="seo-rodape"><p>Dados do Portal Nacional de Contratações Públicas (PNCP). Confira sempre o edital oficial: ele é o documento que vale. {NOME_SITE} não é um órgão do governo.</p><p><a href="../privacidade.html">Política de Privacidade</a> · <a href="../termos.html">Termos de Uso</a></p></footer></body></html>
"""


def lista_html(compras: list[dict]) -> str:
    itens = []
    for o in ordenar(compras)[:POR_PAGINA]:
        link = str(o.get("link_pncp") or "")
        a = f'<a href="{E(link, quote=True)}" rel="nofollow noopener">Ver o edital no PNCP</a>' if link.startswith("https://pncp.gov.br/") else ""
        local = "/".join(x for x in [str(o.get("municipio") or ""), str(o.get("uf") or "")] if x)
        itens.append(f'<li><h3>{E(str(o.get("objeto") or "")[:240])}</h3><p>{E(str(o.get("orgao_nome") or ""))} · {E(local)}<br>'
                     f'{E(brl(o.get("valor_estimado")) if float(o.get("valor_estimado") or 0) > 0 else "Valor não informado")} · proposta até {E(data_br(o.get("data_encerramento_proposta")))} · {E(str(o.get("modalidade_nome") or ""))}<br>{a}</p></li>')
    return '<ol class="seo-lista">' + "".join(itens) + "</ol>"


def resumo(compras: list[dict]) -> str:
    v = sum(float(o.get("valor_estimado") or 0) for o in compras)
    return f"{len(compras)} compras abertas" + (f", somando {brl(v)} em valores estimados" if v > 0 else "")


def cta(rotulo: str) -> str:
    return f'<p class="seo-cta"><a class="btn primary" href="../index.html#pesquisa">{E(rotulo)}</a></p>'


GUIAS = {
    "guia-mei-licitacao.html": ("Como o MEI pode vender para o governo", "Passo a passo para MEI e pequenas empresas participarem de licitações: requisitos, documentos, benefícios e cuidados.", [
        ("Posso participar de licitação sendo MEI?", ["Sim. O MEI tem CNPJ e pode vender para prefeituras, estados e órgãos federais. Duas condições pesam: o CNPJ precisa estar ativo e a atividade da empresa (CNAE) precisa ser compatível com o que o órgão está comprando."]),
         ("O que olhar antes de começar", ["Veja se o objeto da compra combina com as atividades registradas no seu CNPJ.", "Lembre do limite anual de faturamento do MEI: ganhar contratos grandes pode fazer a empresa passar dele. Confira o valor vigente no Portal do Empreendedor.", "Leia o edital inteiro, principalmente prazos, documentos exigidos e forma de entrega."]),
         ("Vantagens para micro e pequenas empresas", ["A Lei Complementar 123/2006 e a Lei 14.133/2021 dão tratamento diferenciado a micro e pequenas empresas, incluindo o MEI. Entre os benefícios previstos estão a preferência em caso de empate dentro de uma margem, a possibilidade de regularizar pendências fiscais depois da disputa e licitações reservadas a esse público em compras de menor valor. As regras e os limites mudam por tipo de compra, então confirme no edital."]),
         ("Como achar compras para a sua empresa", ["Todas as compras federais, estaduais e municipais que usam a lei nova aparecem no PNCP. Aqui no site você filtra por produto, estado e valor e acompanha o prazo de cada uma."]),
        ]),
    "guia-documentos-habilitacao.html": ("Documentos de habilitação em licitações", "Quais documentos o órgão costuma pedir para habilitar uma empresa: jurídica, fiscal, trabalhista, econômica e técnica.", [
        ("O que é habilitação", ["É a etapa em que o órgão confere se a empresa está em condições de ser contratada. Só o edital diz o que é exigido naquela compra, mas os grupos abaixo se repetem na maioria."]),
        ("Habilitação jurídica", ["Documentos que provam que a empresa existe e quem a representa: ato constitutivo, contrato social ou certificado do MEI, e documento do responsável."]),
        ("Regularidade fiscal, social e trabalhista", ["Costumam ser pedidos: prova de inscrição no CNPJ, certidão de tributos federais e dívida ativa da União, certificado de regularidade do FGTS, certidão negativa de débitos trabalhistas, e certidões estadual e municipal conforme o local da empresa. Certidões vencem: confira a validade antes de enviar."]),
        ("Qualificação econômico-financeira", ["Em geral, certidão negativa de falência e, para compras maiores, balanço patrimonial ou outros índices definidos no edital."]),
        ("Qualificação técnica", ["Para serviços e compras mais complexas o órgão pode pedir atestados de capacidade técnica, que provam que a empresa já entregou algo parecido. Em compras simples de produtos, muitas vezes não é exigido."]),
        ("Dica prática", ["Mantenha uma pasta com os documentos e as datas de validade. Muita proposta boa é perdida por certidão vencida ou documento faltando."]),
        ]),
    "guia-dispensa-eletronica.html": ("Dispensa eletrônica: o que é e como participar", "Entenda a dispensa eletrônica da Lei 14.133: quando acontece, como enviar proposta e o que observar.", [
        ("O que é", ["É uma forma de contratação direta, sem licitação completa, usada em compras de menor valor e em situações previstas em lei (Lei 14.133/2021, artigo 75). A disputa é feita pela internet: o órgão publica o aviso, os fornecedores enviam propostas e vence, em regra, o menor preço."]),
        ("Limites de valor", ["Os valores máximos são atualizados por decreto e mudam com o tempo. Por isso, confira o valor vigente antes de contar com esse limite."]),
        ("Prazo para proposta", ["O aviso de contratação direta fixa o prazo para enviar propostas. Ele costuma ser curto, de poucos dias úteis, e por isso vale acompanhar os avisos todos os dias."]),
        ("Como participar", ["Tenha cadastro no sistema indicado no aviso (muitos órgãos usam o Compras.gov.br ou plataformas próprias), documentos em dia e preço já calculado com frete e impostos.", "Envie a proposta dentro do prazo e responda rápido a qualquer pedido do órgão."]),
        ("Onde acompanhar", ["As dispensas eletrônicas aparecem no PNCP. Aqui no site você filtra por modalidade, produto e estado e recebe aviso por e-mail no plano pago."]),
        ]),
}
AVISO_GUIA = "Este texto é informativo e não substitui o edital nem a orientação de um contador ou advogado. As regras podem mudar."


def gerar(oportunidades: list[dict], saida: Path, site: str = "", agora: datetime | None = None) -> list[str]:
    agora = agora or datetime.now(timezone.utc)
    hoje = (agora + timedelta(hours=-3)).strftime("%Y-%m-%d")
    site = site.rstrip("/")
    dados = abertas(oportunidades, hoje)
    pasta = saida / PASTA
    pasta.mkdir(parents=True, exist_ok=True)
    for f in pasta.glob("*.html"):
        f.unlink()   # sempre recria do zero, para não ficar página de região que ficou sem compras
    criadas: dict[str, str] = {}

    def grava(arq, titulo, desc, corpo):
        (pasta / arq).write_text(pagina(titulo, desc, corpo, arq, site), encoding="utf-8")
        criadas[arq] = hoje

    por_cat: dict[str, list] = {}
    por_uf: dict[str, list] = {}
    por_cu: dict[tuple, list] = {}
    for o in dados:
        por_cat.setdefault(o["categoria"], []).append(o)
        por_uf.setdefault(o["uf"], []).append(o)
        por_cu.setdefault((o["categoria"], o["uf"]), []).append(o)
    atualizado = f"Atualizado em {data_br(hoje)}."

    for (c, u), l in por_cu.items():
        if len(l) < MIN_COMPRAS:
            continue
        nome, uf = CATEGORIAS[c]["nome"], NOME_UF[u]
        outros = sorted([(len(x), uu) for (cc, uu), x in por_cu.items() if cc == c and uu != u and len(x) >= MIN_COMPRAS], reverse=True)[:8]
        mais = "".join(f'<li><a href="{arq_cat_uf(c, uu)}">{E(nome)} em {E(NOME_UF[uu])}</a></li>' for _, uu in outros)
        corpo = (f"<h1>Licitações de {E(nome)} em {E(uf)}</h1><p class='seo-intro'>{E(resumo(l))}. {atualizado} Mostramos as {min(len(l), POR_PAGINA)} com prazo mais próximo.</p>"
                 + cta(f"Filtrar licitações de {nome} em {uf}") + lista_html(l)
                 + f'<h2>Veja também</h2><ul class="seo-links"><li><a href="{arq_cat(c)}">{E(nome)} em todo o Brasil</a></li><li><a href="{arq_uf(u)}">Todas as licitações em {E(uf)}</a></li>{mais}</ul>')
        grava(arq_cat_uf(c, u), f"Licitações de {nome} em {uf}: {len(l)} abertas", f"{len(l)} licitações abertas de {nome} em {uf}, com órgão, valor e prazo. Dados do PNCP.", corpo)

    for c, l in por_cat.items():
        if len(l) < MIN_COMPRAS:
            continue
        nome = CATEGORIAS[c]["nome"]
        ufs = sorted([(len(x), u) for (cc, u), x in por_cu.items() if cc == c and len(x) >= MIN_COMPRAS], reverse=True)
        links = "".join(f'<li><a href="{arq_cat_uf(c, u)}">{E(NOME_UF[u])} ({n})</a></li>' for n, u in ufs)
        corpo = (f"<h1>Licitações de {E(nome)} abertas no Brasil</h1><p class='seo-intro'>{E(resumo(l))}. {atualizado}</p>" + cta(f"Pesquisar licitações de {nome}")
                 + (f'<h2>Por estado</h2><ul class="seo-links">{links}</ul>' if links else "") + "<h2>Próximas a encerrar</h2>" + lista_html(l))
        grava(arq_cat(c), f"Licitações de {nome} abertas: {len(l)} no Brasil", f"{len(l)} licitações abertas de {nome} em todo o Brasil, com prazo, valor e link do edital. Dados do PNCP.", corpo)

    for u, l in por_uf.items():
        if len(l) < MIN_COMPRAS:
            continue
        uf = NOME_UF[u]
        cats = sorted([(len(x), c) for (c, uu), x in por_cu.items() if uu == u and len(x) >= MIN_COMPRAS], reverse=True)
        links = "".join(f'<li><a href="{arq_cat_uf(c, u)}">{E(CATEGORIAS[c]["nome"])} ({n})</a></li>' for n, c in cats)
        corpo = (f"<h1>Licitações abertas em {E(uf)}</h1><p class='seo-intro'>{E(resumo(l))}. {atualizado}</p>" + cta(f"Pesquisar licitações em {uf}")
                 + (f'<h2>Por categoria</h2><ul class="seo-links">{links}</ul>' if links else "") + "<h2>Próximas a encerrar</h2>" + lista_html(l))
        grava(arq_uf(u), f"Licitações abertas em {uf}: {len(l)} compras", f"{len(l)} licitações abertas em {uf}, com prazo, valor e link do edital. Dados do PNCP.", corpo)

    for arq, (tit, desc, secoes) in GUIAS.items():
        corpo = f"<h1>{E(tit)}</h1>" + "".join(f"<h2>{E(h)}</h2>" + "".join(f"<p>{E(p)}</p>" for p in ps) for h, ps in secoes)
        corpo += f"<p class='seo-aviso'>{E(AVISO_GUIA)}</p>" + cta("Ver licitações abertas")
        grava(arq, f"{tit} | {NOME_SITE}", desc, corpo)

    cats_ok = sorted([(len(l), c) for c, l in por_cat.items() if len(l) >= MIN_COMPRAS], reverse=True)
    ufs_ok = sorted([(NOME_UF[u], u) for u, l in por_uf.items() if len(l) >= MIN_COMPRAS])
    corpo = (f"<h1>Licitações abertas no Brasil</h1><p class='seo-intro'>{E(resumo(dados))}. {atualizado}</p>" + cta("Pesquisar todas as licitações")
             + '<h2>Por categoria</h2><ul class="seo-links">' + "".join(f'<li><a href="{arq_cat(c)}">{E(CATEGORIAS[c]["nome"])} ({n})</a></li>' for n, c in cats_ok) + "</ul>"
             + '<h2>Por estado</h2><ul class="seo-links">' + "".join(f'<li><a href="{arq_uf(u)}">{E(n)}</a></li>' for n, u in ufs_ok) + "</ul>"
             + '<h2>Guias</h2><ul class="seo-links">' + "".join(f'<li><a href="{a}">{E(t[0])}</a></li>' for a, t in GUIAS.items()) + "</ul>")
    grava("index.html", f"Licitações abertas no Brasil por categoria e estado | {NOME_SITE}", "Licitações abertas em todo o Brasil por categoria e estado, com prazo, valor e link do edital. Dados do PNCP.", corpo)

    if site:
        urls = [f"{site}/"] + [f"{site}/{PASTA}/{a}" for a in sorted(criadas)]
        xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + "".join(
            f"<url><loc>{E(u)}</loc><lastmod>{hoje}</lastmod></url>\n" for u in urls) + "</urlset>\n"
        (saida / "sitemap.xml").write_text(xml, encoding="utf-8")
        (saida / "robots.txt").write_text(f"User-agent: *\nAllow: /\nSitemap: {site}/sitemap.xml\n", encoding="utf-8")
    return sorted(criadas)


def main(argv=None) -> int:
    a = argv if argv is not None else sys.argv[1:]
    fonte = Path(a[0] if a else "web/data/oportunidades.json")
    saida = Path(a[1] if len(a) > 1 else "web")
    try:
        dados = json.loads(fonte.read_text(encoding="utf-8")).get("oportunidades", [])
    except (OSError, ValueError):
        print("Páginas para o Google: sem dados, nada gerado.")
        return 0
    site = os.environ.get("SITE_URL", "")
    if site and not re.fullmatch(r"https://[A-Za-z0-9.-]+(/[A-Za-z0-9._-]+)?", site):
        site = ""
    n = gerar(dados, saida, site)
    print(f"Páginas para o Google: {len(n)} criadas.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
