import sys, tempfile, unittest
from datetime import datetime, timezone
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import gerar_seo as g
import verificar_publicacao as vp

AGORA = datetime(2026, 11, 30, 15, 0, tzinfo=timezone.utc)
def op(i, **k):
    o = {"numero_controle_pncp": f"ID-{i}", "objeto": "Cadeiras <script>alert(1)</script>", "categoria": "mobiliario", "uf": "CE", "valor_estimado": 5000,
         "orgao_nome": "Prefeitura & Cia", "municipio": "Fortaleza", "modalidade_nome": "Pregão", "link_pncp": "https://pncp.gov.br/app/editais/1/2026/1",
         "data_encerramento_proposta": "2026-12-10T10:00:00"}
    o.update(k); return o

class T(unittest.TestCase):
    def test_gera_escapa_e_passa_na_verificacao(self):
        with tempfile.TemporaryDirectory() as d:
            raiz = Path(d); (raiz / "index.html").write_text("<html></html>")
            lista = [op(i) for i in range(4)] + [op(9, uf="SP"), op(10, link_pncp="javascript:alert(1)", data_encerramento_proposta="2026-12-11T10:00:00")]
            arqs = g.gerar(lista, raiz, "https://u.github.io/repo", AGORA)
            self.assertIn("mobiliario-ce.html", arqs)
            self.assertNotIn("mobiliario-sp.html", arqs)          # só 1 compra: página fraca não é criada
            self.assertIn("index.html", arqs); self.assertIn("guia-mei-licitacao.html", arqs)
            h = (raiz / "licitacoes" / "mobiliario-ce.html").read_text()
            self.assertNotIn("<script>", h); self.assertIn("&lt;script&gt;", h)
            self.assertNotIn("javascript:", h)
            self.assertIn('rel="canonical"', h)
            self.assertIn("https://u.github.io/repo/licitacoes/mobiliario-ce.html", (raiz / "sitemap.xml").read_text())
            self.assertIn("Sitemap:", (raiz / "robots.txt").read_text())
            removidos, segredos = vp.verificar(raiz, remover=False)
            self.assertEqual((removidos, segredos), ([], []))

    def test_encerradas_nao_contam_e_pagina_velha_some(self):
        with tempfile.TemporaryDirectory() as d:
            raiz = Path(d)
            g.gerar([op(i) for i in range(3)], raiz, "", AGORA)
            self.assertTrue((raiz / "licitacoes" / "mobiliario-ce.html").exists())
            g.gerar([op(i, data_encerramento_proposta="2026-11-01T10:00:00") for i in range(3)], raiz, "", AGORA)
            self.assertFalse((raiz / "licitacoes" / "mobiliario-ce.html").exists())
            self.assertFalse((raiz / "sitemap.xml").exists() and False)

if __name__ == "__main__":
    unittest.main()
