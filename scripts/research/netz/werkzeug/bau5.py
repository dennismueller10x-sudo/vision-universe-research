import json,re,os,sys
S='/tmp/claude-0/s/826460634426/scratchpad/';sys.path.insert(0,S+'netz')
import zusammen as Z
E=json.load(open(S+'netz/netz.json'));bd=json.load(open(os.path.expanduser('~/.cache/vu-breit/breit-2026-12.json')));bd=bd if isinstance(bd,list) else bd['firmen']
NAME={}
def kurz(n):
  n=re.sub(r'\s*\(.*?\)|,? (Inc|Corp|Corporation|Incorporated|Company|Co|Ltd|Limited|plc|PLC|N\.V|S\.A|Holdings|Holding|Group|LLC|L\.P)\b\.?','',n).strip(' ,.&');return n if len(n)<27 else n[:26]+'…'
for f in bd:NAME[f['id']]=kurz(f.get('name') or f['id'])
NAME.update({'PG':'Procter & Gamble','WMT':'Walmart','AAPL':'Apple','NVDA':'Nvidia','GOOGL':'Alphabet','META':'Meta','LLY':'Eli Lilly','COKE':'Coca-Cola Consolidated'})
da={(e['t'],e['p'],e['art']) for e in E if e['p']}
F=Z.F;T={}
for f in bd:
  for a in f['aussagen']:
    if a['bereich'] not in('kunde','lieferant'):continue
    for p in a.get('partner') if isinstance(a.get('partner'),list) else []:
      k=Z.tick(p)
      if not k or k==f['id'] or (f['id'],k,a['bereich']) in da:continue
      for b in a['belege']:
        q=next((x for x in F.get(f['id'],{}).get('berichte',[]) if x['accn']==b['accn']),None)
        if q and q is F[f['id']]['berichte'][0] and re.search(r'\b'+re.escape(p.split()[0])+r'\b',b['zitat']):
          if k in('AAPL','NVDA','WMT') or f['id'] in('AAPL','NVDA','WMT'):print('ZUSATZ?',f['id'],k,a['bereich'],a['titel'],'|',b['zitat'][:200])
          break
for t,v,w,j,sz,q in[('AMKR',29.8,'Umsatz',2025,'Apple stand 2025 mit Direktverkäufen für 29,8 % des Nettoumsatzes von Amkor.','Direct sales to Apple and Qualcomm accounted for 29.8% and 11.1% of our net sales, respectively, for the year ended December 31, 2025.'),('IDCC',None,None,None,'Apple gehört zu den drei Kunden, die 2025 jeweils mindestens 10 % des Umsatzes ausmachten.','In fiscal 2025, revenue (in descending order) from Samsung, Apple, and vivo each comprised 10% or more of our consolidated revenue.')]:
  b=F[t]['berichte'][0];assert Z.fl(q) in Z.fl(open(Z.pf(b['accn'])).read()),t
  E.append(dict(t=t,art='kunde',partner='Apple',p='AAPL',anteil=v,wovon=w,jahr=j,satz=sz,zitat=q,url=b['url'],eingereicht=b['eingereicht']))
D=[];nm={}
for e in E:
  p=e['p'] or ('x:'+Z.key(e['partner']));
  if not e['p']:
    q={'taiwan semiconductor manufacturing':'TSMC','tsmc':'TSMC','taiwan semiconductor':'TSMC','samsung electronics':'Samsung','samsung':'Samsung','hon hai precision industry':'Foxconn','foxconn':'Foxconn','us government':'US-Regierung','us federal government':'US-Regierung','federal government':'US-Regierung','dod':'US-Regierung'}.get(Z.key(e['partner']),e['partner']);p='x:'+q;nm[p]=q
  D.append([e['t'],0 if e['art']=='kunde' else 1,p,e['anteil'] if e['anteil'] is None else float(e['anteil']),e['wovon'],e['jahr'],e['satz'],e['zitat'],e['url'],e['eingereicht']])
NV=json.load(open(S+'netz/nv-alle.json'));bn=F['NVDA']['berichte'][0];nt=Z.fl(open(Z.pf(bn['accn'])).read())
D=[x for x in D if x[0]!='NVDA'];KURZ={}
ID={'TSM':('x:TSMC','TSMC'),'000660.KS':('x:SK hynix','SK Hynix'),'005930.KS':('x:Samsung','Samsung'),'2317.TW':('x:Foxconn','Foxconn'),'3231.TW':('x:Wistron','Wistron'),'ASX':('x:ASE','ASE'),'4062.T':('x:Ibiden','Ibiden'),'3037.TW':('x:Unimicron','Unimicron'),'009150.KS':('x:Samsung Electro-Mechanics','SEMCO'),'2449.TW':('x:KYEC','KYEC'),'300308.SZ':('x:Zhongji Innolight','Innolight'),'6857.T':('x:Advantest','Advantest'),'0992.HK':('x:Lenovo','Lenovo'),'2382.TW':('x:Quanta Computer','Quanta'),'SKM':('x:SK Telecom','SK Tel.'),'005380.KS':('x:Hyundai Motor','Hyundai'),'035420.KS':('x:NAVER','Naver'),'DTE.DE':('x:Deutsche Telekom','Telekom'),'TM':('x:Toyota','Toyota'),'MBG.DE':('x:Mercedes-Benz','Mercedes'),'1211.HK':('x:BYD','BYD'),'NBIS':('x:Nebius','Nebius'),'NOK':('x:Nokia','Nokia'),'IREN':('x:IREN','IREN'),'SPCX':('x:SpaceX','SpaceX')}
LAB=dict(MU='Micron',FN='Fabrinet',AMKR='Amkor',LITE='Lumentum',COHR='Coherent',GLW='Corning',ROK='Rockwell',MSFT='Microsoft',AMZN='Amazon',META='Meta',GOOGL='Alphabet',ORCL='Oracle',INTC='Intel',CRWV='CoreWeave',SNPS='Synopsys',MRVL='Marvell',DELL='Dell',SMCI='Supermicro',HPE='HPE',CSCO='Cisco',UBER='Uber',HPQ='HP')
for e in NV:
  if not e['sicher']:continue
  k=e['ticker'];a=e['art'];q=e['zitat'];qn=e['quelle'];u=e['url'];d=e['datum'];w=e['was']
  if k=='FN':continue
  if k=='MU':q='We purchase memory from SK Hynix Inc., Micron Technology, Inc., and Samsung.';w='Micron liefert Speicher an Nvidia.'
  if k in('TSM','005930.KS','2317.TW','MU') and a=='lieferant':
    assert Z.fl(q) in nt,(k,q);u=bn['url'];d=bn['eingereicht'];qn='Jahresbericht von Nvidia'
  elif not e['nach'] and 'sec.gov' not in u:raise SystemExit(k)
  if 'Vera Rubin.' in w and a=='kunde' and 'baut Server' in w:w='Nvidia nennt %s als Hersteller von Servern mit Nvidia-Chips der neuen Generation Vera Rubin.'%e['firma']
  w=w.replace('NVIDIA','Nvidia').replace('Milliarden Dollar','Mrd. US-Dollar')
  if k in ID:p,l=ID[k]
  elif k:p,l=k,LAB[k]
  else:p,l='x:'+e['firma'],e['firma']
  if p.startswith('x:'):nm[p]=p[2:]
  KURZ[p]=l;D.append(['NVDA',{'kunde':0,'lieferant':1,'beteiligung':2}[a],p,None,None,None,w,q,u,d,qn.split(' (')[0] if 'SEC' not in qn else 'SEC-Meldung',1 if k in('SKM','UBER','BYD','1211.HK','MBG.DE','TM') or e['firma']=='Anthropic' else 0])
GR=['NVDA','AAPL','MSFT','AMZN','GOOGL','META','TSLA','AVGO','TSM','WMT'];MN=dict(NVDA='Nvidia',AAPL='Apple',MSFT='Microsoft',AMZN='Amazon',GOOGL='Alphabet',META='Meta',TSLA='Tesla',AVGO='Broadcom',TSM='TSMC',WMT='Walmart')
ID['TSM']=('TSM','TSMC');nm.update(MN);KURZ.update(MN);nm.pop('x:TSMC',None);KURZ.pop('x:TSMC',None)
for x in D:
  if x[2]=='x:TSMC':x[2]='TSM'
import glob
offen=[]
for g in GR[1:]:
  p=S+'netz/gross/%s.gep.json'%g
  if not os.path.exists(p):print('FEHLT',g);continue
  zw={}
  zp=S+'netz/gross/%s.zweit.json'%g
  if os.path.exists(zp):zw={z['nr']:z['status'] for z in json.load(open(zp))}
  n=0
  for i,e in enumerate(json.load(open(p))):
    if not e['sicher']:continue
    if not(e['nach'] or zw.get(i)=='bestaetigt'):offen.append((g,e['firma']));continue
    t=e['ticker'];k=Z.tick(e['firma']) or (t if t in F else None)
    if t=='TSM' or e['firma'].startswith('TSMC'):p2='TSM'
    elif k:p2=k
    elif t in ID:p2=ID[t][0]
    else:p2='x:'+{'Panasonic Holdings':'Panasonic'}.get(re.sub(r' \(.*','',e['firma']),re.sub(r' \(.*','',e['firma']))
    if p2==g:continue
    if p2.startswith('x:'):nm.setdefault(p2,p2[2:])
    KURZ.setdefault(p2,e['kurz'][:10])
    q='SEC-Meldung' if 'sec.gov' in e['url'] and not (e['nach'] or '').startswith('bericht') else re.split(r' \(| /',e['quelle'])[0][:40]
    art={'kunde':0,'lieferant':1,'beteiligung':2}[e['art']]
    if g=='AAPL' and 'CleanMax' in e['firma']:continue
    if g=='META' and e['ticker'] in('MS','JPM'):continue  # nur einmalige Berater
    v=e['anteil']
    if v and not re.search(r'(?<![\d.])'+re.escape(('%g'%float(v)))+r'(?!\d|\.\d)',e['zitat']):print('ohne Zahl im Zitat',g,e['firma'],v);v=None
    D.append([g,art,p2,float(v) if v else None,'Umsatz' if v else None,e.get('jahr'),e['was'].replace('NVIDIA','Nvidia'),e['zitat'],e['url'],e['datum'] or '',q,1 if e['angekuendigt'] else 0]);n+=1
    if v and art==1:x=D[-1];x[0],x[1],x[2]=p2,0,g
  print(g,n)
print('nicht bestätigt, draußen:',len(offen),offen)
KURZ.update(FN='Fabrinet',HPQ='HP')
for x in D:
  for t in(x[0],x[2]):
    if not t.startswith('x:'):nm[t]=MN.get(t) or NAME.get(t) or nm.get(t) or t
for t,x in list(nm.items()):
  if x.isupper() and len(x)>5:nm[t]=x.title().replace(' Corp','').replace(' Inc','')
for x in D:
  for t in(x[0],x[2]):
    if t not in KURZ:
      w=re.sub(r"[,®™].*",'',nm[t]).split();c=nm[t] if len(nm[t])<=10 else (w[0] if 3<len(w[0])<=10 and w[0].lower() not in('american','general','united','first','applied','advanced','international','national','silicon','world','public','texas','take-two','green') else None)
      KURZ[t]=c or (t if not t.startswith('x:') else nm[t][:9]+'…')
KURZ.update({'WMG':'Warner M.','AMAT':'Appl. Mat.','TTWO':'Take-Two','SNX':'Synnex','NWS':'News Corp','CRWV':'CoreWeave'})
json.dump({'n':nm,'e':D,'k':KURZ},open(S+'entwurf5/daten.json','w'),ensure_ascii=False,separators=(',',':'))
js=open(S+'netz5.js').read().replace('/*DATEN*/',json.dumps({'n':nm,'e':D,'k':KURZ},ensure_ascii=False,separators=(',',':')).replace('</','<\\/'))
h=open(S+'netz5.html').read().replace('/*JS*/',js);open(S+'entwurf5/index.html','w').write(h);print(len(D),len(nm),len(h))
