"""Offline rights review ledger. Never publishes or changes site files."""
import argparse, hashlib, json, sys
from pathlib import Path
from datetime import date, datetime, timezone
ROOT=Path(__file__).resolve().parent
ACTIONS=('link','display','host','download','adapt')
def load_lines(p):
    if not p.exists(): return []
    with p.open(encoding='utf-8-sig') as f: return [json.loads(s) for s in f if s.strip()]
def binding(r):
    return hashlib.sha256(json.dumps(r,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode('utf8')).hexdigest()
def load(root=ROOT):
    rows=load_lines(root/'rights-register.jsonl') + load_lines(root/'pending-intake.jsonl')
    records={r['id']:r for r in rows}
    if len(records)!=len(rows): raise ValueError('Duplicate record IDs')
    decisions=load_lines(root/'decisions.jsonl')
    latest={d['id']:d for d in decisions}
    return records,latest
def evaluate(rid, action, purpose, territory, records, decisions, conditions=False, attribution=False, today=None, visited=None):
    today=today or date.today()
    visited=set() if visited is None else visited
    if rid in visited: return False,'dependency cycle'
    if rid not in records: return False,'unknown record'
    d=decisions.get(rid); r=records[rid]
    rights=r.get('rights') or {}
    if purpose=='commercial' and rights.get('commercial') is False: return False,'record forbids commercial use'
    if action in ('host','download') and rights.get('redistribution') is False: return False,'record forbids redistribution'
    if action=='adapt' and rights.get('derivatives') is False: return False,'record forbids derivatives'
    if not d or d.get('outcome')!='approve': return False,'no current approval'
    if d.get('binding')!=binding(r): return False,'record changed since review'
    if action not in d.get('actions',[]): return False,'action outside scope'
    if purpose=='commercial' and d.get('commercial') is not True: return False,'commercial use not approved'
    if d.get('territory') not in ('worldwide',territory): return False,'territory outside scope'
    try:
        if d.get('expires')!='none' and date.fromisoformat(d['expires'])<today: return False,'approval expired'
    except (ValueError,KeyError,TypeError): return False,'invalid expiry'
    if d.get('conditions')!='none' and not conditions: return False,'conditions not confirmed for this use'
    if d.get('attribution')!='none' and not attribution: return False,'attribution not confirmed for this use'
    if r['kind'] in ('generated_preview','extracted_detail') and action!='link':
        parents=r.get('linked_records',[])
        if not parents: return False,'missing source dependency'
        for parent in parents:
            for required in ('adapt','display'):
                ok,why=evaluate(parent,required,purpose,territory,records,decisions,conditions,attribution,today,visited|{rid})
                if not ok: return False,'source '+parent+': '+why
    return True,'reviewed scope matches; verify live source and conditions before use'
def main():
    parser=argparse.ArgumentParser(description=__doc__)
    sub=parser.add_subparsers(dest='cmd',required=True)
    sub.add_parser('validate')
    c=sub.add_parser('check');c.add_argument('id');c.add_argument('action',choices=ACTIONS)
    c.add_argument('--purpose',choices=('commercial','noncommercial'),required=True)
    c.add_argument('--territory',required=True);c.add_argument('--conditions-met',action='store_true');c.add_argument('--attribution-met',action='store_true')
    a=sub.add_parser('record');a.add_argument('id');a.add_argument('--outcome',choices=('approve','deny'),required=True)
    a.add_argument('--actions',nargs='+',choices=ACTIONS,required=True)
    a.add_argument('--commercial',choices=('yes','no'),required=True);a.add_argument('--territory',required=True)
    a.add_argument('--expires',required=True,help='ISO date or none');a.add_argument('--conditions',required=True)
    a.add_argument('--attribution',required=True);a.add_argument('--evidence',required=True,help='Local evidence file or official URL')
    a.add_argument('--reviewer',required=True);a.add_argument('--attest',action='store_true',required=True,help='Human has reviewed the grant and scope')
    args=parser.parse_args(); records,decisions=load()
    if args.cmd=='validate':
        groups=json.loads((ROOT/'groups.json').read_text(encoding='utf8'))
        errors=[]
        for rid,r in records.items():
            if r.get('group_id') not in groups: errors.append(rid+': missing group')
            h=r.get('content_sha256')
            if h and (len(h)!=64 or any(c not in '0123456789abcdef' for c in h)): errors.append(rid+': invalid sha256')
            for dep in r.get('linked_records',[]) if r['kind'] in ('generated_preview','extracted_detail') else []:
                if dep not in records: errors.append(rid+': missing dependency '+dep)
        for rid,d in decisions.items():
            if rid not in records or d.get('binding')!=binding(records[rid]): errors.append(rid+': stale decision')
        print(json.dumps({'records':len(records),'decisions':len(decisions),'errors':errors[:30],'error_count':len(errors)},ensure_ascii=False))
        return int(bool(errors))
    if args.cmd=='check':
        ok,reason=evaluate(args.id,args.action,args.purpose,args.territory,records,decisions,args.conditions_met,args.attribution_met)
        print(json.dumps({'allowed':ok,'reason':reason},ensure_ascii=False));return 0 if ok else 2
    if args.id not in records: parser.error('Unknown record ID')
    if args.expires!='none':
        try: date.fromisoformat(args.expires)
        except ValueError: parser.error('Expiry must be an ISO date or none')
    if any(not str(v).strip() for v in (args.territory,args.conditions,args.attribution,args.evidence,args.reviewer)):
        parser.error('Scope, evidence and reviewer must be explicit')
    if not (args.evidence.startswith(('https://',)) or Path(args.evidence).is_file()):
        parser.error('Evidence must be an existing file or an HTTPS URL')
    d={'id':args.id,'binding':binding(records[args.id]),'outcome':args.outcome,'actions':sorted(set(args.actions)),
       'commercial':args.commercial=='yes','territory':args.territory,'expires':args.expires,'conditions':args.conditions,
       'attribution':args.attribution,'evidence':args.evidence,'reviewer':args.reviewer,'reviewed_utc':datetime.now(timezone.utc).isoformat(timespec='seconds')}
    with (ROOT/'decisions.jsonl').open('a',encoding='utf8',newline='\n') as f: f.write(json.dumps(d,ensure_ascii=False,separators=(',',':'))+'\n')
    print('Decision recorded locally; no site files changed.');return 0
if __name__=='__main__':
    try: sys.exit(main())
    except (ValueError,KeyError,OSError,json.JSONDecodeError) as e: print(str(e),file=sys.stderr);sys.exit(1)
