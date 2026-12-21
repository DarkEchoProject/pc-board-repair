import unittest
from datetime import date
from rights import evaluate,binding
class RightsTests(unittest.TestCase):
 def setUp(self):
  self.r={'x':{'id':'x','kind':'bios_file','content_sha256':'a'*64},'p':{'id':'p','kind':'generated_preview','linked_records':['x']}}
  self.d={}
 def grant(self,id,actions):
  self.d[id]={'binding':binding(self.r[id]),'outcome':'approve','actions':actions,'commercial':True,'territory':'worldwide','expires':'none','conditions':'none','attribution':'none'}
 def check(self,id,action='display',purpose='commercial',**kw):
  return evaluate(id,action,purpose,'LB',self.r,self.d,**kw)[0]
 def test_unknown_and_missing(self):
  self.assertFalse(self.check('z'));self.assertFalse(self.check('x'))
 def test_scope(self):
  self.grant('x',['display']);self.assertTrue(self.check('x'));self.assertFalse(self.check('x','download'))
 def test_stale(self):
  self.grant('x',['display']);self.r['x']['content_sha256']='b'*64;self.assertFalse(self.check('x'))
 def test_commercial_and_territory(self):
  self.grant('x',['display']);self.d['x']['commercial']=False;self.assertFalse(self.check('x'))
  self.assertTrue(self.check('x',purpose='noncommercial'));self.d['x']['territory']='US';self.assertFalse(self.check('x',purpose='noncommercial'))
 def test_expiry(self):
  self.grant('x',['display']);self.d['x']['expires']='2020-01-01';self.assertFalse(self.check('x',today=date(2026,1,1)))
 def test_conditions(self):
  self.grant('x',['display']);self.d['x']['conditions']='credit';self.d['x']['attribution']='creator'
  self.assertFalse(self.check('x'));self.assertFalse(self.check('x',conditions=True));self.assertTrue(self.check('x',conditions=True,attribution=True))
 def test_derived(self):
  self.grant('p',['display']);self.assertFalse(self.check('p'))
  self.grant('x',['display']);self.assertFalse(self.check('p'));self.grant('x',['display','adapt']);self.assertTrue(self.check('p'))
 def test_explicit_restrictions(self):
  self.grant('x',['display','download','adapt'])
  self.r['x']['rights']={'commercial':False,'redistribution':False,'derivatives':False}
  self.assertFalse(self.check('x'));self.assertFalse(self.check('x','download',purpose='noncommercial'))
  self.assertFalse(self.check('x','adapt',purpose='noncommercial'))
 def test_deny(self):
  self.grant('x',['display']);self.d['x']['outcome']='deny';self.assertFalse(self.check('x'))
if __name__=='__main__': unittest.main()
