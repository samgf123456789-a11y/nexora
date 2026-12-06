import sys, unittest
from datetime import datetime, timezone
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import enviar_alertas as ea

AGORA = datetime(2026, 11, 25, 12, 0, 0, tzinfo=timezone.utc)
def op(i, **k):
    o = {"numero_controle_pncp": f"ID-{i}", "objeto": "Aquisição de cadeiras giratórias", "categoria": "mobiliario", "uf": "CE", "valor_estimado": 5000,
         "orgao_nome": "Prefeitura <b>X</b>", "municipio": "Fortaleza", "link_pncp": "https://pncp.gov.br/app/editais/1/2026/1",
         "data_encerramento_proposta": "2026-12-01T10:00:00", "primeiro_visto": "2026-11-25T11:30:00Z"}
    o.update(k); return o
ENV = dict(SUPABASE_URL="https://abc.supabase.co", SUPABASE_SERVICE_KEY="k", SMTP_HOST="h", SMTP_USER="u", SMTP_PASS="p",
           ALERTA_REMETENTE="Ferramenta <alertas@exemplo.com.br>", SITE_URL="https://x.github.io/nexora", DESCADASTRO_SEGREDO="segredo-de-teste-com-mais-de-32-caracteres!")
APAGADOS = []
UID = "11111111-2222-3333-4444-555555555555"

class FakeSMTP:
    def __init__(s): s.msgs = []
    def send_message(s, m): s.msgs.append(m)
    def quit(s): pass

def fake_req_factory(perfis, ja=(), usuario=None, gravados=None, favoritas=(), patches=None):
    usuario = usuario or {"email": "cliente@exemplo.com", "email_confirmed_at": "2026-01-01"}
    def req(base, chave, caminho, metodo="GET", corpo=None):
        if metodo == "DELETE":
            APAGADOS.append(caminho); return None
        if "/rest/v1/perfis" in caminho and metodo == "PATCH":
            if patches is not None: patches.append(corpo)
            return None
        if "/rest/v1/perfis" in caminho: return perfis
        if "/rest/v1/favoritas" in caminho: return list(favoritas)
        if "alertas_enviados" in caminho and metodo == "GET": return [{"oportunidade_id": x} for x in ja]
        if "alertas_enviados" in caminho:
            if gravados is not None: gravados.extend(corpo)
            return None
        if "/auth/v1/admin/users/" in caminho: return usuario
    return req

P0 = {"id": UID, "categorias_interesse": ["mobiliario"]}

def rodar(oports, perfil=P0, agora=AGORA, **kw):
    smtp = FakeSMTP(); grav = []
    r = ea.executar(oports, ENV, req=fake_req_factory([perfil], gravados=grav, **kw), smtp_factory=lambda: smtp, agora=agora)
    return r, smtp, grav

class T(unittest.TestCase):
    def test_janela(self):
        l = [op(1), op(2, primeiro_visto="2026-11-10T00:00:00Z"), op(3, primeiro_visto=None), op(4, data_encerramento_proposta="2026-11-20T10:00:00")]
        self.assertEqual([o["numero_controle_pncp"] for o in ea.novas_oportunidades(l, 8, AGORA)], ["ID-1"])

    def test_combina_filtros(self):
        P = dict(categorias_interesse=["mobiliario"], ufs_interesse=["CE"], palavras_chave=[], valor_min=1000, valor_max=9000)
        self.assertTrue(ea.combina(op(1), P, AGORA))
        self.assertFalse(ea.combina(op(1, uf="SP"), P, AGORA))
        self.assertFalse(ea.combina(op(1, valor_estimado=20000), P, AGORA))
        self.assertFalse(ea.combina(op(1, categoria="saude"), P, AGORA))
        self.assertTrue(ea.combina(op(1, categoria="saude"), dict(P, palavras_chave=["CADEIRA"]), AGORA))
        self.assertFalse(ea.combina(op(1), dict(categorias_interesse=[], palavras_chave=[]), AGORA))
        self.assertFalse(ea.combina(op(1), dict(P, palavras_excluir=["Giratórias"]), AGORA))
        self.assertTrue(ea.combina(op(1), dict(P, cidades=["fortaleza"]), AGORA))
        self.assertFalse(ea.combina(op(1), dict(P, cidades=["Sobral"]), AGORA))
        self.assertTrue(ea.combina(op(1, modalidade_id=6), dict(P, modalidades=[6, 8]), AGORA))
        self.assertFalse(ea.combina(op(1, modalidade_id=4), dict(P, modalidades=[6, 8]), AGORA))
        self.assertTrue(ea.combina(op(1), dict(P, prazo_min_dias=5), AGORA))     # faltam 6 dias
        self.assertFalse(ea.combina(op(1), dict(P, prazo_min_dias=7), AGORA))

    def test_todo_email_tem_link_de_descadastro(self):
        r, smtp, _ = rodar([op(1)])
        m = smtp.msgs[0]
        t = ea.token_descadastro(ENV["DESCADASTRO_SEGREDO"], UID)
        corpo = m.get_body(("plain",)).get_content()
        self.assertIn(f"https://x.github.io/nexora/descadastrar.html?u={UID}&t={t}", corpo)
        self.assertIn("privacidade.html", corpo)
        self.assertEqual(m["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click")
        self.assertIn(f"https://abc.supabase.co/functions/v1/descadastrar?u={UID}&t={t}", m["List-Unsubscribe"])
        self.assertNotEqual(t, ea.token_descadastro(ENV["DESCADASTRO_SEGREDO"], "outro-usuario"))   # o código é de cada pessoa

    def test_sem_segredo_de_descadastro_nada_sai(self):
        for env in (dict(ENV, DESCADASTRO_SEGREDO=""), dict(ENV, DESCADASTRO_SEGREDO="curto")):
            smtp = FakeSMTP()
            r = ea.executar([op(1)], env, req=fake_req_factory([P0]), smtp_factory=lambda: smtp, agora=AGORA)
            self.assertEqual(smtp.msgs, []); self.assertFalse(r["ligado"])

    def test_limpa_registros_antigos(self):
        APAGADOS.clear(); rodar([op(1)])
        tabelas = " ".join(APAGADOS)
        for t in ("alertas_enviados", "eventos_pagamento", "eventos_seguranca", "teste_usado"):
            self.assertIn(f"/rest/v1/{t}?", tabelas)

    def test_sem_segredos_nao_faz_nada(self):
        self.assertFalse(ea.executar([op(1)], {})["ligado"])

    def test_envia_e_registra(self):
        r, smtp, grav = rodar([op(1), op(2, categoria="saude")])
        self.assertEqual(r["enviados"], 1)
        m = smtp.msgs[0]
        self.assertEqual(m["To"], "cliente@exemplo.com")
        corpo = m.get_body(("html",)).get_content()
        self.assertNotIn("<b>X</b>", corpo)
        self.assertIn("&lt;b&gt;X&lt;/b&gt;", corpo)
        self.assertEqual([g["oportunidade_id"] for g in grav], ["ID-1"])

    def test_nao_repete(self):
        r, smtp, _ = rodar([op(1), op(2)], ja=["ID-1", "ID-2"])
        self.assertEqual(r["enviados"], 0)

    def test_email_nao_confirmado_ou_invalido(self):
        for u in ({"email": "x@exemplo.com"}, {"email": "a@b.com\nBcc: v@x.com", "email_confirmed_at": "1"}):
            r, _, _ = rodar([op(1)], usuario=u)
            self.assertEqual(r["enviados"], 0)

    def test_id_de_usuario_estranho_e_url_perigosa(self):
        r, _, _ = rodar([op(1)], perfil={"id": "../../x", "categorias_interesse": ["mobiliario"]})
        self.assertEqual(r["enviados"], 0)
        with self.assertRaises(SystemExit):
            ea.executar([op(1)], dict(ENV, SUPABASE_URL="https://evil.com"), req=fake_req_factory([]))

    def test_link_fora_do_pncp_nao_entra(self):
        m = ea.montar_email([("Novas", [(op(1, link_pncp="javascript:alert(1)"), "")])], "a@b.com", "c@d.com", "", "x")
        self.assertNotIn("javascript:", m.get_body(("html",)).get_content())

    def test_so_busca_quem_esta_com_plano_valido(self):
        pedidos = []
        def req(base, chave, caminho, metodo="GET", corpo=None):
            pedidos.append(caminho); return []
        ea.executar([op(1)], ENV, req=req, smtp_factory=lambda: FakeSMTP(), agora=AGORA)
        q = [c for c in pedidos if "/rest/v1/perfis" in c][0]
        self.assertIn("plano=neq.gratis", q); self.assertIn("plano_ate=gt.2026-11-25T12:00:00Z", q)

    def test_resumo_diario_espera_horario_e_periodo(self):
        P = dict(P0, frequencia="diario", urgente_imediato=False)
        manha = datetime(2026, 11, 25, 5, 0, tzinfo=timezone.utc)       # 02h em Brasília
        self.assertEqual(rodar([op(1)], P, agora=manha)[0]["enviados"], 0)
        patches = []
        smtp = FakeSMTP()
        r = ea.executar([op(1)], ENV, req=fake_req_factory([P], patches=patches, gravados=[]), smtp_factory=lambda: smtp, agora=AGORA)
        self.assertEqual(r["enviados"], 1)
        self.assertEqual(len(patches), 1)
        recente = dict(P, ultimo_resumo_em="2026-11-25T01:00:00Z")
        self.assertEqual(rodar([op(1)], recente)[0]["enviados"], 0)

    def test_urgente_sai_na_hora_mesmo_no_resumo(self):
        P = dict(P0, frequencia="semanal", urgente_imediato=True, ultimo_resumo_em="2026-11-24T10:00:00Z")
        urgente = op(1, data_encerramento_proposta="2026-11-27T10:00:00")
        normal = op(2)
        r, smtp, grav = rodar([urgente, normal], P)
        self.assertEqual(r["enviados"], 1)
        self.assertEqual([g["oportunidade_id"] for g in grav], ["ID-1"])

    def test_prazo_de_favorita_3_dias_e_1_dia(self):
        f = [{"oportunidade_id": "ID-9", "etapa": "preparando"}]
        velha = op(9, primeiro_visto="2026-10-01T00:00:00Z", data_encerramento_proposta="2026-11-28T10:00:00")
        r, smtp, grav = rodar([velha], P0, favoritas=f)
        self.assertEqual(r["enviados"], 1)
        self.assertEqual([g["oportunidade_id"] for g in grav], ["prazo3:ID-9"])
        self.assertIn("Prazo", smtp.msgs[0]["Subject"])
        amanha = op(9, primeiro_visto="2026-10-01T00:00:00Z", data_encerramento_proposta="2026-11-26T10:00:00")
        r, smtp, grav = rodar([amanha], P0, favoritas=f, ja=["prazo3:ID-9"])
        self.assertEqual([g["oportunidade_id"] for g in grav], ["prazo1:ID-9"])
        r, _, _ = rodar([amanha], P0, favoritas=f, ja=["prazo1:ID-9"])
        self.assertEqual(r["enviados"], 0)
        enviada = [{"oportunidade_id": "ID-9", "etapa": "enviada"}]
        self.assertEqual(rodar([amanha], P0, favoritas=enviada)[0]["enviados"], 0)    # já enviou proposta: sem aviso de prazo

    def test_alteracao_de_edital_favorito(self):
        f = [{"oportunidade_id": "ID-9", "etapa": "interesse"}]
        alt = {"em": "2026-11-25T08:00:00Z", "id": "abc123", "textos": ["Prazo mudou de 01/12/2026 10:00 para 10/12/2026 10:00"]}
        o = op(9, primeiro_visto="2026-10-01T00:00:00Z", data_encerramento_proposta="2026-12-10T10:00:00", alteracao=alt)
        r, smtp, grav = rodar([o], P0, favoritas=f)
        self.assertEqual(r["enviados"], 1)
        self.assertIn("mudou", smtp.msgs[0]["Subject"])
        self.assertIn("alt:ID-9:abc123", [g["oportunidade_id"] for g in grav])
        r, _, _ = rodar([o], P0, favoritas=f, ja=["alt:ID-9:abc123"])
        self.assertEqual(r["enviados"], 0)

if __name__ == "__main__":
    unittest.main()
