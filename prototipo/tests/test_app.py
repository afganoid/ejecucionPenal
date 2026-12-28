import io, unittest, zipfile
from docx import Document
from app import extract, render, draft_schema, FIELDS, KEYS, compute_scenarios
from Calculadora_ejecucion_penal import ejemplo
import base64
class Tests(unittest.TestCase):
    def test_calculator_wrapper(self):
        e=ejemplo()
        self.assertEqual(compute_scenarios({'escenarios':[{'entrada':e}]})[0]['resultado']['credito_anterior_dias'],0)
    def test_unknown_credit(self):
        e=ejemplo(); e['creditos']=None
        self.assertEqual(compute_scenarios({'escenarios':[{'entrada':e}]})[0]['resultado']['estado'],'revision_requerida')
    def test_document(self):
        d=draft_schema();d['campos']={k:'No surge' for k in FIELDS}
        d['campos']['identidad']='CASO SIMULADO'
        d['fecha_hecho']='01/01/2023'
        for k in KEYS:d['institutos'][k]={'pedido':False,'fecha':'No corresponde','catalogo':'No surge','ley_obstaculo':'No surge'}
        d['institutos']['st_local'].update(pedido=True,fecha='01/01/2025')
        doc=Document(io.BytesIO(render(d)))
        self.assertEqual(len(doc.tables[0].rows),7)
        self.assertIn('01/01/2025',doc.paragraphs[1].text)
        self.assertEqual(doc.tables[0].cell(2,2).text,'01/01/2025')
        self.assertIn('CASO SIMULADO',doc.paragraphs[0].text)
    def test_txt(self):
        result=extract([{'name':'prueba.txt','data':base64.b64encode(b'dato de prueba').decode()}])
        self.assertEqual(result[0]['texto'],'dato de prueba')
    def test_zip_path(self):
        b=io.BytesIO()
        with zipfile.ZipFile(b,'w') as z:z.writestr('../mal.txt','dato')
        with self.assertRaises(ValueError):extract([{'name':'p.zip','data':base64.b64encode(b.getvalue()).decode()}])
