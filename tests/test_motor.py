import io, json, sys, unittest
from pathlib import Path
RAIZ = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(RAIZ), str(RAIZ / 'py')]
import Calculadora_ejecucion_penal as motor
import reglas, ficha
from docx import Document

CONTROL = '17/12/2026'


def base(**kw):
    d = json.loads((RAIZ / 'casos' / 'caso_ficticio.json').read_text())['datos']
    d.update(kw)
    return d


def flujo(d):
    a = reglas.analizar(d, CONTROL)
    c = reglas.calcular_escenarios(d, a['escenarios'], CONTROL)
    return a, c, ficha.preparar(d, a, c[0])


class Calculadora(unittest.TestCase):
    def test_autoprueba_original(self):
        motor.autoprueba()

    def test_original_sin_cambios(self):
        self.assertIn('versión 1.0 (17/12/2026)', (RAIZ / 'Calculadora_ejecucion_penal.py').read_text())


class Catalogos(unittest.TestCase):
    def ev(self, fam, fecha, **delito):
        v = reglas.versiones_en(fam, motor.fecha(fecha), motor.fecha(fecha))[0]
        return reglas.evaluar(reglas.delito_norm(delito), v)['resultado']

    def test_robo_arma_fuego_2017(self):
        self.assertEqual(self.ev('ley24660_56bis', '01/01/2020', art='166', inc='2', parr='segundo'), 'incluido')
        self.assertEqual(self.ev('ley24660_56bis', '01/01/2020', art='166', inc='2', parr='1'), 'no_incluido')
        self.assertEqual(self.ev('ley24660_56bis', '01/01/2020', art='166', inc='2'), 'revisar')

    def test_homicidio_simple_provincial_vs_nacional(self):
        self.assertEqual(self.ev('ley12256_100', '01/02/2021', art='79'), 'incluido')
        self.assertEqual(self.ev('ley24660_56bis', '01/02/2021', art='79'), 'no_incluido')

    def test_art80_inc1_excepcion_14296(self):
        self.assertEqual(self.ev('ley12256_100', '01/01/2015', art='80', inc='1'), 'no_incluido')
        self.assertEqual(self.ev('ley12256_100', '01/01/2015', art='80', inc='2'), 'incluido')
        self.assertEqual(self.ev('ley12256_100', '01/01/2015', art='80'), 'revisar')

    def test_estupefacientes_y_aduanero(self):
        self.assertEqual(self.ev('cp14', '01/01/2019', ley='23.737', art='5'), 'incluido')
        self.assertEqual(self.ev('cp14', '01/01/2016', ley='23737', art='5'), 'no_incluido')
        self.assertEqual(self.ev('cp14', '01/01/2019', ley='Código Aduanero', art='866'), 'incluido')

    def test_version_original_sin_catalogo(self):
        self.assertEqual(self.ev('ley24660_56bis', '01/01/2003', art='80', inc='7'), 'no_incluido')
        self.assertEqual(self.ev('cp14', '01/01/2003', art='80', inc='7'), 'revisar')

    def test_titulo_iii(self):
        self.assertEqual(self.ev('ley12256_100', '01/01/2008', art='119'), 'incluido')
        self.assertEqual(self.ev('ley12256_100', '01/01/2003', art='119'), 'revisar')


class Analisis(unittest.TestCase):
    def test_caso_ficticio(self):
        a, c, f = flujo(base())
        self.assertEqual(a['escenarios'][0]['regimen'], {'nacional': 'desde_2017', 'st_local': 'moderno', 'la_meses': 3, 'art56bis': False, 'lc_impedida': True})
        r = c[0]['resultado']
        self.assertEqual(r['vencimiento_control'], '13/01/2027')
        self.assertEqual(r['institutos']['la_agotamiento']['fecha'], '13/10/2026')
        self.assertTrue(f['institutos']['st_local']['pedido'])
        self.assertFalse(f['institutos']['lc']['pedido'])
        self.assertIn('teórica', f['institutos']['lc']['fecha'])
        self.assertEqual(len(f['institutos']), 6)
        self.assertIn('Salidas transitorias: 13/05/2026', f['campos']['pedidos'])

    def test_intervalo_cruza_reforma_dos_escenarios(self):
        a, c, _ = flujo(base(hecho_desde='01/07/2017', hecho_hasta='30/09/2017'))
        self.assertEqual(len(a['escenarios']), 2)
        self.assertEqual([e['regimen']['la_meses'] for e in a['escenarios']], [6, 3])
        self.assertTrue(any('cruza' in x for x in a['alertas']))

    def test_faltantes_no_se_convierten(self):
        d = base(creditos_modo='no_surge', reincidencia_declarada='no_surge')
        a, c, f = flujo(d)
        self.assertEqual(c[0]['resultado']['estado'], 'revision_requerida')
        self.assertIsNone(a['escenarios'][0]['regimen']['lc_impedida'])
        self.assertEqual(f['campos']['reincidencia'], 'No surge')
        self.assertFalse(ficha.auditar(f, d, c[0])['ok'])

    def test_art52_no_comprobada(self):
        p = dict(base()['pena'], accesoria_art52=None)
        _, c, _ = flujo(base(pena=p))
        self.assertEqual(c[0]['resultado']['estado'], 'revision_requerida')

    def test_juvenil_alerta(self):
        a, _, _ = flujo(base(nacimiento='01/01/2009'))
        self.assertTrue(any('juvenil' in x for x in a['alertas']))

    def test_hecho_anterior_2017_sin_preparatorio(self):
        a, c, f = flujo(base(hecho_desde='01/03/2016', hecho_hasta='01/03/2016', inicio='01/03/2016', vencimiento_judicial='01/07/2017'))
        self.assertEqual(f['institutos']['regimen_preparatorio']['fecha'], 'No corresponde')


class Revision(unittest.TestCase):
    def test_escenarios_lc_por_version(self):
        d = base(hecho_desde='01/07/2017', hecho_hasta='30/09/2017', reincidencia_declarada='no',
                 delitos=[{'ley': 'CP', 'art': '166', 'inc': '2', 'parr': '2'}])
        a = reglas.analizar(d, CONTROL)
        self.assertEqual([e['regimen']['lc_impedida'] for e in a['escenarios']], [False, True])

    def test_delito_sin_articulo_en_revision(self):
        d = base(reincidencia_declarada='no', delitos=[{'ley': 'CP', 'art': '164'}, {'ley': 'CP', 'texto': 'Delito sin artículo'}])
        a, _, f = flujo(d)
        self.assertEqual(a['catalogos']['ley12256_100']['resultado'], 'revisar')
        self.assertFalse(f['institutos']['st_local']['pedido'])

    def test_la_agotamiento_post_2017_catalogo_nacional(self):
        d = base(hecho_desde='01/02/2021', hecho_hasta='01/02/2021', delitos=[{'ley': 'CP', 'art': '79'}])
        a = reglas.analizar(d, CONTROL)
        self.assertIs(a['institutos']['la_agotamiento']['excluido'], False)

    def test_periodos_sin_filas_desconocido(self):
        _, c, _ = flujo(base(creditos_modo='periodos', creditos=[]))
        self.assertEqual(c[0]['resultado']['estado'], 'revision_requerida')

    def test_lc_no_anterior_al_agotamiento_no_se_pide(self):
        p = dict(base()['pena'], anos=0, meses=8)
        _, c, f = flujo(base(pena=p, reincidencia_declarada='no', vencimiento_judicial=None))
        self.assertIn('referencia', f['institutos']['lc']['fecha'])
        self.assertFalse(f['institutos']['lc']['pedido'])

    def test_auditoria_fecha_invalida(self):
        d = base(); _, c, f = flujo(d)
        f['institutos']['st_local']['fecha'] = '31/02/2026'
        f['campos']['pedidos'] = ficha.pedidos_texto(f)
        self.assertTrue(any('fecha válida' in e for e in ficha.auditar(f, d, c[0])['errores']))


class Word(unittest.TestCase):
    def test_render_y_auditoria(self):
        d = base()
        a, c, f = flujo(d)
        b = ficha.render(f, str(RAIZ / 'fuentes' / 'Formulario_ingreso.docx'), CONTROL)
        doc = Document(io.BytesIO(b))
        self.assertEqual(len(doc.tables[0].rows), 7)
        self.assertIn('CASO FICTICIO 1', doc.paragraphs[0].text)
        self.assertIn('13/05/2026', doc.paragraphs[1].text)
        self.assertEqual(doc.tables[0].cell(2, 2).text, f['institutos']['st_local']['fecha'])
        self.assertTrue(doc.tables[0].cell(2, 0).text.startswith('☒'))

    def test_pedido_con_fecha_teorica_bloquea(self):
        d = base(); a, c, f = flujo(d)
        f['institutos']['lc']['pedido'] = True
        f['campos']['pedidos'] = ficha.pedidos_texto(f)
        with self.assertRaises(ValueError):
            ficha.render(f, str(RAIZ / 'fuentes' / 'Formulario_ingreso.docx'), CONTROL)

    def test_plantilla_intacta(self):
        p = RAIZ / 'fuentes' / 'Formulario_ingreso.docx'
        antes = p.read_bytes(); d = base(); _, _, f = flujo(d)
        ficha.render(f, str(p), CONTROL)
        self.assertEqual(antes, p.read_bytes())


if __name__ == '__main__':
    unittest.main()
