"""Queue new material for review. Does not publish or approve content."""
import argparse,json,re,hashlib
from pathlib import Path
from datetime import datetime,timezone,date
ROOT=Path(__file__).resolve().parent
def validate_item(x):
 required=('id','kind','content_sha256','original_source','rights_holder','license','license_evidence','verified_on','rights','proposed_use','alternative','legal_review')
 if not isinstance(x,dict) or any(k not in x for k in required):raise ValueError('Missing required fields')
 if not isinstance(x['id'],str) or not re.fullmatch(r'new:[A-Za-z0-9._-]+',x['id']):raise ValueError('Use a unique new: ID')
 if not re.fullmatch(r'[0-9a-f]{64}',str(x['content_sha256'])):raise ValueError('A SHA-256 is required')
 if not isinstance(x['original_source'],str) or not x['original_source'].strip():raise ValueError('Record the source or documented acquisition')
 if not x['kind'] or not x['proposed_use'] or not x['alternative']:raise ValueError('Describe kind, proposed use and alternative')
 if not isinstance(x['rights'],dict):raise ValueError('Rights must be an object')
 for k in ('redistribution','commercial','derivatives'):
  if k not in x['rights'] or x['rights'][k] is not None and type(x['rights'][k]) is not bool:raise ValueError('Rights must be true, false or null')
 if x['verified_on'] is not None:date.fromisoformat(x['verified_on'])
 return dict(x,group_id='g-intake',status='needs_evidence',decision='hold_until_review',queued_utc=datetime.now(timezone.utc).isoformat(timespec='seconds'))
def main():
 p=argparse.ArgumentParser();p.add_argument('file');a=p.parse_args()
 item=validate_item(json.loads(Path(a.file).read_text(encoding='utf-8-sig')))
 from rights import load
 existing,_=load()
 if item['id'] in existing:raise ValueError('Duplicate ID')
 with (ROOT/'pending-intake.jsonl').open('a',encoding='utf8',newline='\n') as f:f.write(json.dumps(item,ensure_ascii=False,separators=(',',':'))+'\n')
 print('Queued locally; review is required before any use.')
if __name__=='__main__':
 try:main()
 except (ValueError,OSError,TypeError) as e:raise SystemExit(str(e))
