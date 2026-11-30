#!/usr/bin/env python3
"""Preços pagos e fornecedores vencedores — dados abertos do PNCP.

Gera web/data/precos.json com duas partes:
  - "fornecedores": quem assinou contratos com o governo nos últimos dias (empresas, nunca pessoas físicas),
    com quantidade de contratos, valor somado, estados e o que costuma vender;
  - "itens": preço unitário HOMOLOGADO (o que o governo realmente pagou) de itens de compras de produtos.

Só usa a biblioteca padrão do Python. Os nomes dos campos do PNCP são lidos de forma tolerante
(vários nomes possíveis), porque a API pode mudar. Se algo falhar, o site continua com os dados anteriores.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.parse
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pncp_collector as pc  # noqa: E402
from categorias import classificar  # noqa: E402

BASE_CONSULTA = pc.BASE                              # https://pncp.gov.br/api/consulta/v1
BASE_PNCP = "https://pncp.gov.br/api/pncp/v1"        # itens e resultados de cada compra
MAX_ITENS_SITE = 15000
MAX_FORNECEDORES_SITE = 4000
MAX_COMPRAS_VISTAS = 40000


def _g(d, *nomes, padrao=None):
    """Primeiro campo existente entre vários nomes possíveis."""
    if not isinstance(d, dict):
        return padrao
    for n in nomes:
        v = d.get(n)
        if v not in (None, ""):
            return v
    return padrao


def _num(v):
    try:
        n = float(v)
        return n if n == n and n >= 0 else None
    except (TypeError, ValueError):
        return None


def _so_digitos(s) -> str:
    return "".join(c for c in str(s or "") if c.isdigit())


def _empresa(d) -> bool:
    """Só pessoa jurídica (CNPJ de 14 dígitos). Pessoa física não entra, por privacidade."""
    tipo = str(_g(d, "tipoPessoa", "tipoPessoaFornecedor", padrao="PJ")).upper()
    return tipo in ("PJ", "J") and len(_so_digitos(_g(d, "niFornecedor", "cnpjFornecedor"))) == 14


# ---------------------------------------------------------------- contratos -> fornecedores
def coletar_contratos(dias: int, max_paginas: int, http=None):
    http = http or pc.http_get_json
    fim = date.today()
    ini = fim - timedelta(days=dias)
    pagina, vistos = 1, 0
    while pagina <= max_paginas:
        q = {"dataInicial": ini.strftime("%Y%m%d"), "dataFinal": fim.strftime("%Y%m%d"), "pagina": pagina, "tamanhoPagina": 500}
        dados = http(f"{BASE_CONSULTA}/contratos?{urllib.parse.urlencode(q)}")
        regs = (dados.get("data") if isinstance(dados, dict) else dados) or []
        if not regs:
            return
        for r in regs:
            vistos += 1
            yield r
        total = dados.get("totalPaginas") if isinstance(dados, dict) else None
        if total is not None and pagina >= int(total):
            return
        pagina += 1
        time.sleep(0.4)


def agregar_fornecedores(contratos) -> tuple[list[dict], list[str]]:
    """Devolve (fornecedores ordenados por nº de contratos, ids de compras de produtos para buscar preços)."""
    forn: dict[str, dict] = {}
    compras: list[str] = []
    for c in contratos:
        if not _empresa(c):
            continue
        cnpj = _so_digitos(_g(c, "niFornecedor", "cnpjFornecedor"))
        nome = str(_g(c, "nomeRazaoSocialFornecedor", "razaoSocialFornecedor", padrao="")).strip()[:120]
        if not nome:
            continue
        objeto = str(_g(c, "objetoContrato", "objeto", padrao="")).strip()
        valor = _num(_g(c, "valorGlobal", "valorInicial")) or 0.0
        uni = _g(c, "unidadeOrgao", padrao={}) or {}
        uf = str(_g(uni, "ufSigla", padrao="")).upper()[:2]
        cls = classificar(objeto)
        f = forn.get(cnpj)
        if not f:
            f = forn[cnpj] = {"cnpj": cnpj, "nome": nome, "n": 0, "valor": 0.0, "ufs": set(), "cats": {}, "obj": [], "ultima": ""}
        f["n"] += 1
        f["valor"] += valor
        if uf:
            f["ufs"].add(uf)
        if cls["categoria"] != "outros":
            f["cats"][cls["categoria"]] = f["cats"].get(cls["categoria"], 0) + 1
        if objeto and len(f["obj"]) < 3:
            f["obj"].append(objeto[:140])
        ass = str(_g(c, "dataAssinatura", "dataVigenciaInicio", padrao=""))[:10]
        if ass > f["ultima"]:
            f["ultima"] = ass
        idc = _g(c, "numeroControlePncpCompra")
        if idc and cls["categoria"] != "outros":
            compras.append(str(idc))
    saida = []
    for f in forn.values():
        saida.append({"cnpj": f["cnpj"], "nome": f["nome"], "n": f["n"], "valor": round(f["valor"], 2), "ufs": sorted(f["ufs"]),
                      "cats": [k for k, _ in sorted(f["cats"].items(), key=lambda x: -x[1])[:3]], "obj": f["obj"], "ultima": f["ultima"]})
    saida.sort(key=lambda x: (-x["n"], -x["valor"]))
    return saida[:MAX_FORNECEDORES_SITE], list(dict.fromkeys(compras))


# ---------------------------------------------------------------- itens e preços homologados
def _partes_compra(idc: str):
    """'12345678000190-1-000123/2026' -> (cnpj, ano, sequencial) ou None."""
    try:
        esq, ano = idc.split("/")
        cnpj, _, seq = esq.split("-")
        if len(cnpj) == 14 and cnpj.isdigit() and ano.isdigit() and seq.isdigit():
            return cnpj, int(ano), int(seq)
    except ValueError:
        pass
    return None


def precos_da_compra(idc: str, http, orcamento: list[int], max_itens: int = 12) -> list[dict]:
    """Itens de produtos de uma compra, com o preço unitário homologado. `orcamento[0]` conta as requisições."""
    p = _partes_compra(idc)
    if not p:
        return []
    cnpj, ano, seq = p
    base = f"{BASE_PNCP}/orgaos/{cnpj}/compras/{ano}/{seq}"
    orcamento[0] -= 1
    itens = http(f"{base}/itens?pagina=1&tamanhoPagina=50")
    itens = itens.get("data", []) if isinstance(itens, dict) else (itens or [])
    saida = []
    for it in itens:
        if len(saida) >= max_itens or orcamento[0] <= 0:
            break
        if str(_g(it, "materialOuServico", padrao="M")).upper() not in ("M", "MATERIAL"):
            continue
        if _g(it, "temResultado") is False:
            continue
        n = _g(it, "numeroItem")
        desc = str(_g(it, "descricao", padrao="")).strip()
        if n is None or not desc:
            continue
        orcamento[0] -= 1
        res = http(f"{base}/itens/{n}/resultados")
        res = res.get("data", []) if isinstance(res, dict) else (res or [])
        for r in res:
            vu = _num(_g(r, "valorUnitarioHomologado"))
            if not vu or vu <= 0 or not _empresa(r):
                continue
            saida.append({"k": f"{idc}#{n}", "d": desc[:120], "u": str(_g(it, "unidadeMedida", "unidadeMedidaNome", padrao=""))[:20],
                          "v": round(vu, 2), "q": _num(_g(r, "quantidadeHomologada", "quantidade")) or 0,
                          "dt": str(_g(r, "dataResultado", "dataInclusao", padrao=""))[:10],
                          "f": str(_g(r, "nomeRazaoSocialFornecedor", padrao=""))[:80]})
            break  # um resultado por item basta
    return saida


# ---------------------------------------------------------------- arquivo
def _agora() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def ler_anterior(caminho: Path) -> dict:
    try:
        d = json.loads(caminho.read_text(encoding="utf-8"))
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def executar(caminho: Path, dias: int, max_paginas: int, max_req: int, http=None, salvar_uf=None) -> dict:
    http = http or pc.http_get_json
    antes = ler_anterior(caminho)
    itens = {i["k"]: i for i in antes.get("itens", []) if isinstance(i, dict) and "k" in i}
    vistas = list(antes.get("compras_vistas", []))
    conjunto = set(vistas)
    erros: list[str] = []
    forn = antes.get("fornecedores", [])
    try:
        forn, compras = agregar_fornecedores(coletar_contratos(dias, max_paginas, http))
    except Exception as e:  # noqa: BLE001 — mantém o que já se sabia
        erros.append(f"contratos: {e}")
        compras = []
    orc = [max_req]
    novas = 0
    for idc in compras:
        if orc[0] <= 0:
            break
        if idc in conjunto:
            continue
        try:
            for r in precos_da_compra(idc, http, orc):
                itens[r["k"]] = r
                novas += 1
        except Exception as e:  # noqa: BLE001
            erros.append(f"{idc}: {e}")
            if len(erros) > 30:
                break
            continue
        conjunto.add(idc)
        vistas.append(idc)
        time.sleep(0.3)
    lim = (date.today() - timedelta(days=120)).isoformat()
    lista = [i for i in itens.values() if not i.get("dt") or i["dt"] >= lim]
    lista.sort(key=lambda i: i.get("dt", ""), reverse=True)
    out = {"gerado_em": _agora(), "janela_dias": dias, "fonte": "PNCP (contratos e resultados de itens)",
           "fornecedores": forn, "itens": lista[:MAX_ITENS_SITE], "compras_vistas": vistas[-MAX_COMPRAS_VISTAS:], "n_erros": len(erros)}
    caminho.parent.mkdir(parents=True, exist_ok=True)
    caminho.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"precos.json: {len(forn)} fornecedores, {len(out['itens'])} itens ({novas} novos), {len(erros)} erro(s)")
    for e in erros[:5]:
        print("  aviso:", e)
    return out


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description="Preços pagos e fornecedores — Ferramenta Licitações")
    p.add_argument("--saida", default="web/data/precos.json")
    p.add_argument("--dias", type=int, default=45, help="janela de contratos (dias)")
    p.add_argument("--max-paginas", type=int, default=60, help="páginas de contratos (500 por página)")
    p.add_argument("--max-requisicoes", type=int, default=1500, help="limite de consultas de itens por execução")
    a = p.parse_args(argv)
    out = executar(Path(a.saida), a.dias, a.max_paginas, a.max_requisicoes)
    # se nada veio e nada existia, não é sucesso
    return 0 if (out["fornecedores"] or out["itens"]) else 1


if __name__ == "__main__":
    sys.exit(main())
