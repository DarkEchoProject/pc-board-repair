import unittest
from intake import validate_item
class IntakeTests(unittest.TestCase):
 def setUp(self):
  self.r={'id':'new:test','kind':'image','content_sha256':'a'*64,'original_source':'owner archive',
  'rights_holder':None,'license':None,'license_evidence':None,'verified_on':None,
  'rights':{'redistribution':None,'commercial':None,'derivatives':None},'proposed_use':'display','alternative':'own image','legal_review':True}
 def test_pending(self):
  self.assertEqual(validate_item(self.r)['status'],'needs_evidence')
 def test_missing_hash(self):
  self.r['content_sha256']=''
  with self.assertRaises(ValueError):validate_item(self.r)
 def test_invalid_right(self):
  self.r['rights']['commercial']='yes'
  with self.assertRaises(ValueError):validate_item(self.r)
 def test_no_source(self):
  self.r['original_source']=''
  with self.assertRaises(ValueError):validate_item(self.r)
if __name__=='__main__':unittest.main()
