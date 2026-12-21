import tempfile,shutil,subprocess,sys,json,unittest
from pathlib import Path
class IntegrationTests(unittest.TestCase):
 def test_intake_review_and_gate(self):
  with tempfile.TemporaryDirectory() as td:
   p=Path(td);base=Path(__file__).resolve().parent
   for n in ('rights.py','intake.py','groups.json'):shutil.copyfile(base/n,p/n)
   (p/'rights-register.jsonl').write_text('',encoding='utf8')
   (p/'decisions.jsonl').write_text('',encoding='utf8')
   (p/'pending-intake.jsonl').write_text('',encoding='utf8')
   sample={'id':'new:synthetic','kind':'image','content_sha256':'a'*64,'original_source':'synthetic owner',
    'rights_holder':None,'license':None,'license_evidence':None,'verified_on':None,
    'rights':{'redistribution':None,'commercial':None,'derivatives':None},'proposed_use':'display','alternative':'own image','legal_review':True}
   (p/'input.json').write_text(json.dumps(sample),encoding='utf8')
   def run(*args):return subprocess.run([sys.executable,'-B',*args],cwd=p,capture_output=True,text=True)
   self.assertEqual(run('intake.py','input.json').returncode,0)
   self.assertNotEqual(run('intake.py','input.json').returncode,0)
   check=('rights.py','check','new:synthetic','display','--purpose','commercial','--territory','LB')
   self.assertEqual(run(*check).returncode,2)
   args=('rights.py','record','new:synthetic','--outcome','approve','--actions','display','--commercial','yes',
    '--territory','worldwide','--expires','none','--conditions','none','--attribution','none',
    '--evidence','input.json','--reviewer','synthetic-test','--attest')
   self.assertEqual(run(*args).returncode,0)
   self.assertEqual(run(*check).returncode,0)
   self.assertEqual(run('rights.py','validate').returncode,0)
if __name__=='__main__':unittest.main()
