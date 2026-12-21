import hashlib, tempfile, unittest
from pathlib import Path
from check_publication import verify_plan
from rights import binding

class PublicationTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        (self.root/"public").mkdir()
        (self.root/"public"/"page.html").write_bytes(b"synthetic")
        self.r = {"new:test":{"id":"new:test","kind":"original_text","path":"public/page.html","content_sha256":hashlib.sha256(b"synthetic").hexdigest()}}
        self.d = {"new:test":{"outcome":"approve","binding":binding(self.r["new:test"]),"actions":["display"],"commercial":True,"territory":"worldwide","expires":"none","conditions":"none","attribution":"none"}}
        self.plan = [{"id":"new:test","path":"public/page.html","action":"display","purpose":"commercial","territory":"LB","conditions_met":False,"attribution_met":False}]
    def check(self): return verify_plan(self.root,self.plan,self.r,self.d)
    def test_approved_exact_file(self): self.assertEqual(self.check(),[])
    def test_no_approval(self): self.d.clear(); self.assertTrue(self.check())
    def test_changed_file(self):
        (self.root/"public"/"page.html").write_bytes(b"changed")
        self.assertTrue(self.check())
    def test_path_traversal(self):
        self.plan[0]["path"]="public/../page.html"; self.assertTrue(self.check())
    def test_unapproved_library_types(self):
        self.r["new:test"]["kind"]="generated_preview"; self.assertTrue(self.check())
    def test_duplicate_and_invalid_scope(self):
        self.plan.append(dict(self.plan[0])); self.assertTrue(self.check())
        self.plan.pop(); self.plan[0]["action"]="download"; self.assertTrue(self.check())
    def test_text_hash_is_stable_across_line_endings(self):
        import hashlib
        data = b"one\ntwo\n"
        self.r["new:test"]["hash_mode"] = "utf8-lf"
        self.r["new:test"]["content_sha256"] = hashlib.sha256(data).hexdigest()
        self.d["new:test"]["binding"] = binding(self.r["new:test"])
        (self.root/"public"/"page.html").write_bytes(b"one\r\ntwo\r\n")
        self.assertEqual(self.check(), [])
    def test_unknown_hash_mode(self):
        self.r["new:test"]["hash_mode"] = "unknown"
        self.assertTrue(self.check())
    def test_empty_plan(self):
        self.assertEqual(verify_plan(self.root,[],{},{}),[])
        self.assertTrue(verify_plan(self.root,{}, {}, {}))
if __name__=="__main__": unittest.main()
