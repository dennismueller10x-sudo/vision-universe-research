import json,re,sys,html,subprocess,io,concurrent.futures as C
import zusammen as Z
n=lambda s:re.sub(r'[^a-z0-9$%.]+',' ',html.unescape(re.sub(r'(?s)<(script|style).*?</\1>|<[^>]+>',' ',s)).lower().replace('’',"'")).strip()
def g(u):
  if 'sec.gov' in u:return 'SEC',''
  r=subprocess.run(['curl','-sL','--max-time','25','-A','Mozilla/5.0',u],capture_output=True).stdout
  if r[:4]==b'%PDF':
    x=[subprocess.run(['pdftotext',*o,'-','-'],input=r,capture_output=True).stdout.decode('utf8','ignore') for o in([],['-layout'])];return 'PDF',n(x[0])+' ## '+n(x[1])
  return 'web',n(r.decode('utf8','ignore'))
for m in sys.argv[1:]:
  A=json.load(open('gross/%s.json'%m));U=sorted({e['url'] for e in A})
  with C.ThreadPoolExecutor(10) as p:T=dict(zip(U,p.map(g,U)))
  for e in A:
    q=n(e['zitat']);c,t=T[e['url']];e['nach']='quelle' if q and (q in t or (c=='PDF' and q.replace(' ','')[1:] in t.replace(' ',''))) else None
    if not e['nach']:
      for k in(e['ticker'],m):
        for b in (Z.F.get(k) or {}).get('berichte',[]):
          f=Z.pf(b['accn'])
          if f and q in n(open(f).read()):e['nach']='bericht '+b['eingereicht'];break
        if e['nach']:break
    e['weg']=c
  json.dump(A,open('gross/%s.gep.json'%m,'w'),ensure_ascii=False,indent=0)
  print('==',m,len(A),'bestätigt',sum(bool(e['nach']) for e in A),'unsicher',sum(not e['sicher'] for e in A))
  for e in A:
    if not e['nach'] or not e['sicher']:print('  ','ok' if e['nach'] else 'OFFEN',e['weg'],e['ticker'],e['firma'],e['art'],e['anteil'],e['jahr'],e['sicher'],'im Bestand' if e['ticker'] in Z.F else '','|',e['zitat'][:150])
