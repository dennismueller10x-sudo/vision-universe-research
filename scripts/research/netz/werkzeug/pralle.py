# prüft alle Paket-Zitate gegen Quelle, PDF oder lokale Berichte; Seiten werden in seiten/ zwischengespeichert
import json,re,sys,html,subprocess,hashlib,os,glob,concurrent.futures as C
import zusammen as Z
n=lambda s:re.sub(r'[^a-z0-9$%.]+',' ',html.unescape(re.sub(r'(?s)<(script|style).*?</\1>|<[^>]+>',' ',s)).lower().replace('’',"'")).strip()
E=lambda s:re.sub(r'[^a-z0-9$%]+','',s)
def g(u):
  if 'sec.gov' in u:return 'SEC',''
  f='seiten/'+hashlib.sha1(u.encode()).hexdigest()
  if not os.path.exists(f):
    r=subprocess.run(['curl','-sL','--max-time','25','--max-filesize','40000000','-A','Mozilla/5.0',u],capture_output=True).stdout
    if r[:4]==b'%PDF':
      x=[subprocess.run(['pdftotext',*o,'-','-'],input=r,capture_output=True).stdout.decode('utf8','ignore') for o in([],['-layout'])];t='PDF\n'+n(x[0])+' ## '+n(x[1])
    else:t='web\n'+n(r.decode('utf8','ignore'))
    open(f,'w').write(t)
  return tuple(open(f).read().split('\n',1))
P=['alle/aus-%s.json'%a for a in sys.argv[1:]] or sorted(glob.glob('alle/aus-*.json'))
D={p:json.load(open(p)) for p in P}
U=sorted({e['url'] for A in D.values() for e in A if e['url']})
with C.ThreadPoolExecutor(16) as p:T=dict(zip(U,p.map(g,U)))
R={}
def rep(k):
  if k not in R:
    R[k]=[]
    for b in (Z.F.get(k) or {}).get('berichte',[]):
      f=Z.pf(b['accn'])
      if f:R[k].append((b['eingereicht'],E(n(open(f).read()))))
  return R[k]
AC={}
for _k,_f in Z.F.items():
  for _b in _f.get('berichte',[]):AC[_b['accn'].replace('-','')]=(_k,_b['eingereicht'])
def url_bericht(u,q):  # Zitat aus dem Jahresbericht einer dritten Firma
  m=re.search(r'/(\d{18})/',u or '')
  if not m or m[1] not in AC:return None
  k,d=AC[m[1]];return k+' '+d if any(q in x for _,x in rep(k)) else None
S={};off=[]
for p,A in D.items():
  gp=p.replace('alle/','alle/gep/')
  alt={(e['mitte'],e['firma'],e['art'],e['zitat']):e.get('nach') for e in json.load(open(gp))} if os.path.exists(gp) else {}
  for e in A:
    q=E(n(e['zitat']));c,t=T.get(e['url'],('',''))
    e['weg']=c;e['nach']=alt.get((e['mitte'],e['firma'],e['art'],e['zitat']))
    if not e['nach'] and len(q)>14:
      if q in E(t):e['nach']='quelle'
      elif url_bericht(e['url'],q):e['nach']='bericht '+url_bericht(e['url'],q)
      else:
        for k in(e['mitte'],e['ticker']):
          for d,x in rep(k):
            if q in x:e['nach']='bericht '+k+' '+d;break
          if e['nach']:break
    if not e['nach']:off.append(e)
  json.dump(A,open(gp,'w'),ensure_ascii=False,indent=0)
import collections
N=sum(map(len,D.values()));print('Pakete',len(D),'Einträge',N,'bestätigt',N-len(off),'offen',len(off),dict(collections.Counter(e['weg'] for e in off)))

if len(sys.argv)>1:
  for e in off:print('NICHT GEFUNDEN',e['mitte'],e['firma'],e['weg'],'|',e['zitat'][:120])
