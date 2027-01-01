import json,os,re,collections
C=os.path.expanduser('~/.cache/vu-breit/')
F=json.load(open(C+'auswahl.json'))['firmen']
P=set(sum(json.load(open('alle/plan.json')),[]))|set('NVDA AAPL MSFT AMZN GOOGL META TSLA AVGO TSM WMT'.split())
R=[f for f in F if f['ticker'] not in P]
R.sort(key=lambda f:(f['sektor'] or '',f['branche'] or ''))
d=json.load(open('../entwurf6/daten.json'));B=collections.defaultdict(set)
for e in d['e']:
  B[e[0]].add(d['n'].get(e[2],e[2]));B[e[2]].add(d['n'].get(e[0],e[0]))
W=re.compile(r"accounted for (approximately |more than |over |about )?\d|\d+(\.\d+)?% of (our|the company|total|consolidated|net) [a-z ]*(revenue|sales|rent|purchases)|(largest|major|significant|principal|key|sole|single|primary) (customer|supplier|tenant|vendor|manufactur|client|partner|distributor|licensee)|joint venture|equity method|(own|hold|held|owns|holds)s? (approximately |an? |about )?\d+(\.\d+)?%|(supply|purchase|license|offtake|management|franchise|service|services|manufacturing|distribution|collaboration|transportation|charter|cloud|commercial) agreement with|exclusive|contract with|rel(y|ies) on|depend(s|ent)? (up)?on|tenants? (include|are)|customers? (include|such as|are)|suppliers? (include|such as|are)|warrants? (to|issued)|strategic (investment|partnership|alliance)",re.I)
N=re.compile(r"\b(?!(?:The|Our|We|In|Item|Company|United|States|Note|For|As|At|If|This|These|Such|Our|Risk|Form|December|January|February|March|April|May|June|July|August|September|October|November|SEC|GAAP|U\.S|Board|Annual|Report)\b)[A-Z][A-Za-z&.\-]{2,}")
pl=[R[i:i+7] for i in range(0,len(R),7)]
os.makedirs('alle/hin',exist_ok=True)
for i,p in enumerate(pl):
  o=[]
  for f in p:
    b=f['berichte'][0];t=open(C+'text/'+b['accn']+'.txt').read()
    S=re.split(r'(?<=[.;])\s+(?=[A-Z])|\n+',t);H=[];seen=set()
    for s in S:
      s=re.sub(r'\s+',' ',s).strip()
      if not 40<len(s)<900 or s[:80] in seen or not W.search(s):continue
      nam=set(N.findall(s[1:]))
      pz=bool(re.search(r'\d%',s))
      if not nam:continue
      seen.add(s[:80]);H.append((len(nam)+(3 if pz else 0)+(2 if re.search('joint venture|equity method|accounted for|agreement with|customer|supplier|tenant',s,re.I) else 0),len(H),s[:420]))
    g=sorted(sorted(H,reverse=True)[:45],key=lambda x:x[1]);z=[];l=0
    for _,_,s in g:
      if l>11000:break
      z.append('- '+s);l+=len(s)
    o.append('## %s – %s (%s)\nEigener Jahresbericht (Text): %s\nLink: %s · eingereicht %s\nSchon belegt, NICHT wiederholen: %s\nFundstellen (automatisch vorgefiltert, unvollständig):\n%s\n'%(f['ticker'],f['name'],f['branche'],C+'text/'+b['accn']+'.txt',b['url'],b['eingereicht'],', '.join(sorted(B[f['ticker']])[:40]) or 'nichts','\n'.join(z)))
  open('alle/ein-%d.md'%(100+i),'w').write('\n'.join(o))
json.dump({str(100+i):[f['ticker'] for f in p] for i,p in enumerate(pl)},open('alle/plan2.json','w'))
print(len(R),len(pl),sum(os.path.getsize('alle/ein-%d.md'%(100+i)) for i in range(len(pl)))/len(pl))
