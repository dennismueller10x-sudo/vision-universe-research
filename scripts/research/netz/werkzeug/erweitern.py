# Verbindungen der übrigen Firmen (Feld "netz" aus dem Berichtelesen, ~/.cache/vu-rest) prüfbar machen und in daten.json übernehmen.
#   erweitern.py pakete <von> <bis>   schreibt netz/sinn-<Gruppe>.txt (Auftrag: SINN.md), Ergebnis netz/sinn-aus-<Gruppe>.json
#   erweitern.py bauen <daten.json> <aus.json>   übernimmt nur Gruppen mit Prüfergebnis
import json,re,os,sys,glob,collections as C
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import zusammen as Z
R=os.environ.get('VU_NETZ') or os.path.expanduser('~/.cache/vu-rest/');REPO=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../../..')
AW={f['ticker']:f for f in json.load(open(R+'auswahl.json'))['firmen']}
GL={x['ticker']:x['n'] for x in json.load(open(REPO+'/discover/data/search/GLOBAL.json'))['entries'] if x.get('ticker')}
def schoen(s):return re.sub(r"\s+(Class|Cl\.?|Series) [A-Z]\b.*|\s+(ADR|ADS)\b.*",'',s).replace('`',"'")
def nenne(t,fi=''):  # Anzeigename; amtliche Großschreibung nur, wenn der Bericht nichts Besseres nennt
  a=schoen(GL.get(t) or (AW[t]['name'].title() if t in AW else ''))
  return re.sub(r'\s*\(.*','',fi) if fi and (not a or (a.isupper() and len(a)>5) or 'Aktiengesellschaft' in a) else a or t
ART={'kunde':0,'lieferant':1,'beteiligung':2,'gehalten':2,'gemeinsam':3}
GATT={'BRK.B':'BRK-B','BF.B':'BF-B','GOOG':'GOOGL','FOX':'FOXA','NWSA':'NWS','2330.TW':'TSM','UA':'UAA','LEN':'LEN-B','BRK.A':'BRK-B'}
def gruppen():
  for p in sorted(glob.glob(R+'auswertung/*.json')):
    yield os.path.basename(p)[:3],json.load(open(p))
def eintraege(L):
  for f in L:
    for i,e in enumerate(f.get('netz') or []):yield '%s-%d'%(f['id'],i),f['id'],e
def pakete(a,b):
  n=0
  for nr,L in gruppen():
    if not a<=int(nr)<=b:continue
    z=['%s | %s (%s) | %s%s | %s%s%s | %s | %s (Jahresbericht der Mitte)'%(k,t,AW[t]['name'],e['firma'],' ['+e['ticker']+']' if e.get('ticker') else '',e['art'],' %s%%'%e['anteil'] if e.get('anteil') else '',' ANGEKUENDIGT' if e.get('angekuendigt') else '',e['was'],e['zitat']) for k,t,e in eintraege(L)]
    open(R+'netz/sinn-%s.txt'%nr,'w').write('\n'.join(z));n+=len(z)
  print(n)
def zahl(v):  # Anteile kommen als Zahl oder als Text ("24 %"); Spannen und Umschreibungen zählen nicht
  m=re.fullmatch(r'\s*(\d+(?:[.,]\d+)?)\s*(?:%|Prozent)?\s*',str(v)) if v is not None else None
  return float(m[1].replace(',','.')) if m else None
def w1(s):return [w for w in Z.key(s or '').replace('&',' ').split() if len(w)>1]
def passt(a,b):  # gleiche Firma? ein tragendes Wort oder die Anfangsbuchstaben gemeinsam
  x,y=w1(a),w1(b)
  if not x or not y:return False
  if x[0]==y[0] or x[0] in y or y[0] in x:return True
  ab=''.join(x)[:4]==''.join(y)[:4];ini=''.join(w[0] for w in y);return ab or (len(ini)>1 and ini==''.join(x)[:len(ini)]) or (len(x)>1 and ''.join(w[0] for w in x)==y[0])
def basis(e):
  s=e['was']+' '+e['zitat']
  if re.search(r'Miet|\brent|\bABR\b|\bABMR\b|lease',s,re.I) and not re.search(r'Umsatz',e['was']):return 'Miete'
  if re.search(r'Forderung',e['was']):return 'Forderungen'
  if re.search(r'Umsatz|Umsätz|Erlös|Verk[aä]uf',e['was']) or re.search(r'\b(revenues?|net sales|sales)\b',e['zitat'],re.I):return 'Umsatz'
def bauen(ein,aus):
  D=json.load(open(ein));n,k=D['n'],D['k'];st=C.Counter();fremd=[]
  kan={Z.key(v):t for t,v in n.items() if t.startswith('x:')};nam={Z.key(v):t for t,v in n.items() if not t.startswith('x:')}
  nam={**{Z.key(v):t for t,v in GL.items() if Z.key(v)},**{Z.key(f['name']):t for t,f in AW.items() if Z.key(f['name'])},**nam}
  da={(x[0],x[1],x[2]) for x in D['e']}|{(x[2],1-x[1],x[0]) for x in D['e'] if x[1]<2}|{(x[2],3,x[0]) for x in D['e'] if x[1]==3}
  tid={};kz=C.defaultdict(C.Counter)
  def ziel(e):
    fi=re.sub(r'\s*\(.*','',e['firma']).strip();t=GATT.get(e.get('ticker'),e.get('ticker'));q=Z.key(fi)
    s=Z.tick(fi)
    if s:return s
    if t in GL or t in AW or t in n:
      if passt(fi,GL.get(t) or (AW.get(t) or {}).get('name') or n.get(t)) or passt(e['firma'],n.get(t)) or passt(e['firma'],GL.get(t)):return t
      fremd.append((e['firma'],t,GL.get(t) or n.get(t)))
      if re.search(r'\(',e['firma']):return t   # Tochter mit genannter Mutter, im Prüfpaket mit Kürzel gelesen
      return t if t in n or t in GL else 'x:'+fi
    if q in nam and len(q)>3:return nam[q]
    if t:return tid.setdefault(t,kan.get(q) or 'x:'+fi)
    return kan.setdefault(q,'x:'+fi) if q else 'x:'+fi
  for nr,L in gruppen():
    p=R+'netz/sinn-aus-%s.json'%nr
    if not os.path.exists(p):st['ohne Prüfung']+=1;continue
    B={z['id']:z for z in json.load(open(p))}
    for id,g,e in eintraege(L):
      z=B.get(id) or {}
      if z.get('urteil')=='raus':st['raus']+=1;continue
      if 'kuerzel_neu' in z:e['ticker']=z['kuerzel_neu'] or None
      if z.get('art_neu'):e['art']=z['art_neu'];e['anteil']=None if z['art_neu']!='kunde' else e.get('anteil');st['Art neu']+=1
      if z.get('satz_neu'):e['was']=z['satz_neu'];st['Satz neu']+=1
      if z.get('urteil')=='anteil' and not basis(e) in('Miete','Forderungen'):e['anteil']=None
      b=next((x for x in AW[g]['berichte'] if x['accn']==e['accn']),None)
      if not b or e['art'] not in ART or not e.get('was') or not e.get('zitat'):st['unvollständig']+=1;continue
      p2=ziel(e)
      if p2==g:st['selbst']+=1;continue
      v=zahl(e.get('anteil')) if e['art'] in('kunde','lieferant') else None
      if v and not re.search(r'(?<![\d.])'+re.escape('%g'%float(v))+r'0?(?!\d|\.\d)',e['zitat']):st['Zahl nicht im Zitat']+=1;v=None
      ba=basis(e) if v else None;v=float(v) if ba else None
      x=[g,ART[e['art']],p2,v,ba,e.get('jahr') if v else None,e['was'],e['zitat'],b['url'],b['eingereicht'],'Jahresbericht',1 if e.get('angekuendigt') else 0]
      if e['art']=='gehalten' or (v and e['art']=='lieferant'):x[0],x[2]=p2,g
      if v and e['art']=='lieferant':x[1]=0
      s=(x[0],x[1],x[2])
      if s in da:st['schon da']+=1;continue
      da.add(s);da.add((x[2],1-x[1],x[0]) if x[1]<2 else (x[2],3,x[0]) if x[1]==3 else s)
      D['e'].append(x);st['neu']+=1
      kz[p2][(e.get('kurz') or '')[:10]]+=1
      n.setdefault(g,nenne(g));n.setdefault(p2,re.sub(r'\s*\(.*','',e['firma']) if p2[1:2]==':' else nenne(p2,e['firma']))
  for t in n:
    if t not in k:
      w=re.sub(r'[,®™].*','',n[t]).split();s=[a for a,_ in kz[t].most_common() if a]
      k[t]=n[t] if len(n[t])<=10 else s[0] if s else w[0] if 3<len(w[0])<=10 and w[0].lower() not in('american','general','united','first','applied','advanced','national','global','pacific','western') else (t if t[1:2]!=':' else n[t][:9]+'…')
  json.dump(D,open(aus,'w'),ensure_ascii=False,separators=(',',':'))
  print(dict(st),'Verbindungen',len(D['e']),'Firmen',len(n));json.dump(fremd,open(R+'netz/kuerzel-pruefen.json','w'),ensure_ascii=False);print('Kürzel prüfen',len(fremd),fremd[:60])
if sys.argv[1]=='pakete':pakete(int(sys.argv[2]),int(sys.argv[3]))
else:bauen(sys.argv[2],sys.argv[3])
