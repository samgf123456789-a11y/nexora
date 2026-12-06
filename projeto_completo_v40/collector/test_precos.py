import json, sys, tempfile, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import pncp_precos as pp

CNPJ_F = "11222333000181"
ID = "12345678000190-1-000123/2026"

def contrato(**kw):
    c = {"niFornecedor": CNPJ_F, "tipoPessoa": "PJ", "nomeRazaoSocialFornecedor": "Móveis Boa Vista LTDA",
         "objetoContrato": "Aquisição de cadeiras giratórias para escritório", "valorGlobal": 12000.5,
         "unidadeOrgao": {"ufSigla": "CE"}, "dataAssinatura": "2026-11-10T00:00:00", "numeroControlePncpCompra": ID}
    c.update(kw); return c

def falso(url):
    if "/contratos" in url:
        pg = int(url.split("pagina=")[1].split("&")[0])
        return {"data": [contrato(), contrato(valorGlobal=3000), contrato(niFornecedor="12345678901", tipoPessoa="PF", nomeRazaoSocialFornecedor="João da Silva")] if pg == 1 else [], "totalPaginas": 1}
    if url.endswith("/resultados"):
        return [{"valorUnitarioHomologado": 310.0, "quantidadeHomologada": 20, "niFornecedor": CNPJ_F, "tipoPessoa": "PJ",
                 "nomeRazaoSocialFornecedor": "Móveis Boa Vista LTDA", "dataResultado": "2026-11-12T10:00:00"}]
    if "/itens" in url:
        return [{"numeroItem": 1, "descricao": "Cadeira giratória com braços", "unidadeMedida": "Unidade", "materialOuServico": "M", "temResultado": True},
                {"numeroItem": 2, "descricao": "Serviço de montagem", "materialOuServico": "S"},
                {"numeroItem": 3, "descricao": "Mesa", "materialOuServico": "M", "temResultado": False}]
    return None

class T(unittest.TestCase):
    def test_fornecedores_sem_pessoa_fisica(self):
        f, compras = pp.agregar_fornecedores(pp.coletar_contratos(30, 3, falso))
        self.assertEqual(len(f), 1)
        self.assertEqual((f[0]["n"], f[0]["valor"], f[0]["ufs"], f[0]["cats"]), (2, 15000.5, ["CE"], ["mobiliario"]))
        self.assertEqual(compras, [ID])
        self.assertNotIn("12345678901", json.dumps(f))

    def test_precos_so_de_produtos_com_resultado(self):
        orc = [50]
        r = pp.precos_da_compra(ID, falso, orc)
        self.assertEqual(len(r), 1)
        self.assertEqual((r[0]["v"], r[0]["q"], r[0]["u"]), (310.0, 20, "Unidade"))
        self.assertEqual(orc[0], 48)   # 1 consulta de itens + 1 de resultado

    def test_id_invalido(self):
        self.assertEqual(pp.precos_da_compra("lixo", falso, [10]), [])
        self.assertEqual(pp.precos_da_compra("../../x-1-1/2026", falso, [10]), [])

    def test_executar_acumula_e_nao_repete(self):
        with tempfile.TemporaryDirectory() as d:
            arq = Path(d) / "precos.json"
            pp.executar(arq, 30, 3, 100, http=falso)
            n = {"c": 0}
            def contador(u):
                n["c"] += 1; return falso(u)
            out = pp.executar(arq, 30, 3, 100, http=contador)
            self.assertEqual(len(out["itens"]), 1)
            self.assertEqual(n["c"], 1)    # só a consulta de contratos, nada de itens de novo

    def test_falha_mantem_dados_anteriores(self):
        with tempfile.TemporaryDirectory() as d:
            arq = Path(d) / "precos.json"
            pp.executar(arq, 30, 3, 100, http=falso)
            def quebra(u): raise RuntimeError("fora do ar")
            out = pp.executar(arq, 30, 3, 100, http=quebra)
            self.assertEqual(len(out["fornecedores"]), 1)
            self.assertEqual(out["n_erros"], 1)

if __name__ == "__main__":
    unittest.main()
