# Putzt <ziel>/fertig vor dem Bau: Balken vereinheitlichen (Verlustbalken weg, Einheit am Wert, Renminbi als CNY),
# risiko_neu/risiko_weg nur bei zwei Berichten, und Aktien ohne neueren Bericht als den veroeffentlichten weglassen.
# Aufruf: nachputz.py <ziel> [--schreiben]
import json,glob,os,re,sys
REPO=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../..')
W=os.path.join(sys.argv[1],'');v=c=r=0;one={f['ticker'] for f in json.load(open(W+'auswahl.json'))['firmen'] if len(f['berichte'])==1};y=set();u=[]
for p in sorted(glob.glob(W+'fertig/*.json')):
  d=json.load(open(p));neu=False
  for x in d:
    txt=None
    for a in x['aussagen']:
      if a.get('bereich') in('risiko_neu','risiko_weg') and x['id'] in one:a['bereich']='abhaengigkeit' if x['id'] in('XZO','BXDC','MWH','CIB','MSLE') else 'finanzlage';r+=1;neu=True
      b=a.get('balken')
      if not b:continue
      m=re.search(r'\s*(?:,| in|\()\s*((?:Mio|Mrd|Tsd)\.\s*(?:Dollar|\$|RMB|€|Euro|A\$|C\$|CAD|CNY))\)?\s*$',b['was'])
      if all(not re.search(r'[A-Za-z%€$£¥]',str(b[k][1])) for k in('alt','neu')) and re.search(r'verlust',b['was'],re.I) is None:
        for k in('alt','neu'):
          z=b[k][1]
          if isinstance(z,str) and re.fullmatch(r'-?\d+(\.\d{1,2})?',z.strip()):z=float(z)
          if isinstance(z,(int,float)):
            t=('%.2f'%z).rstrip('0').rstrip('.');g,_,n=t.partition('.');g='{:,}'.format(int(g)).replace(',','.') if abs(z)>=1000 else g;z=g+(','+n if n else '')
          b[k][1]=z+((' '+m[1].replace('Dollar','$').replace('CAD','C$').replace('Euro','€')) if m else '')
        if m:b['was']=b['was'][:m.start()].rstrip(' ,(')
        u.append((x['id'],b['was'],b['alt'],b['neu']));neu=True
      w=[str(b['alt'][1]),str(b['neu'][1])]
      if re.search(r'(jahres|netto|betriebs|quartals)verlust|verlust im|verlust je|fehlbetrag|^verlust\b',b['was'],re.I) or any(re.match(r'\s*[-−–]',z) for z in w):
        print('VERLUST',x['id'],b['was'],w);a.pop('balken');v+=1;neu=True;continue
      if any(re.search(r'¥|RMB|Yuan|Renminbi',z) for z in w):
        if txt is None:
          q=W+'lesen/%s.md'%x['id'];txt=open(q).read() if os.path.exists(q) else ''
        cn=len(re.findall(r'RMB|Renminbi',txt));jp=len(re.findall(r'\bJPY\b|Japanese yen|\byen\b',txt,re.I))
        if cn>jp:
          for k in('alt','neu'):b[k][1]=re.sub(r'¥|RMB|Yuan|Renminbi','CNY',str(b[k][1]))
          c+=1;neu=True
        else:y.add((x['id'],cn,jp))
  if neu and '--schreiben' in sys.argv:json.dump(d,open(p,'w'),ensure_ascii=False,indent=1)
print('bereich',r,'verlust',v,'cny',c,'bleibt Yen',sorted(y))

for z in u:print(*z)

A={f['ticker']:max(b['eingereicht'] for b in f['berichte']) for f in json.load(open(W+'auswahl.json'))['firmen']};alt=[]
for p in sorted(glob.glob(W+'fertig/*.json')):
  d=json.load(open(p));n=[]
  for x in d:
    q=os.path.join(REPO,'aktie/berichte/%s.json'%x['id'])
    if os.path.exists(q) and max(b['eingereicht'] for b in json.load(open(q))['berichte'].values())>=A[x['id']]:alt.append(x['id'])
    else:n.append(x)
  if len(n)<len(d) and '--schreiben' in sys.argv:json.dump(n,open(p,'w'),ensure_ascii=False,indent=1)
print('ohne neueren Bericht',len(alt),*alt)
