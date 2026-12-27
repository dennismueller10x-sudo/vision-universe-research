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

JV=re.compile(r'joint venture|jointly|gemeinsam|gemeinschafts|\bJV\b',re.I)
GB=[];ST={}
def jvteil(e):  # Beteiligung, die in Wahrheit eine gemeinsame Firma mit dem genannten Partner ist
  f=e['firma']
  m=re.match(r'(?:Gemeinschafts\w+|Joint Venture) mit ([^(]+)',f)
  if m:return m[1].strip()
  if e['ticker'] and JV.search(e['zitat']+e['was']):
    m=re.search(r'\(mit ([^)]+)\)',f);return m[1] if m else re.sub(r' \(.*','',f)
  if f.split(' (')[0] in('DMG Media','Aymium'):return f.split(' (')[0]
for x in D:  # Gemeinschaftsfirmen der zehn großen
  pass
PL=sum(json.load(open(S+'netz/alle/plan.json')),[]);G=set(F)|set(PL)|set(GR)
NAME.update({t:NAME.get(t) or t for t in PL})
NT=json.load(open(S+'netz/namen-extra.json')) if os.path.exists(S+'netz/namen-extra.json') else {}
NAME.update(NT);nm.update(NT)
TID={}
def ziel(e,fi):
  t=e['ticker'];t={'BRK.B':'BRK-B','BF.B':'BF-B','GOOG':'GOOGL','FOX':'FOXA','NWSA':'NWS','2330.TW':'TSM','UA':'UAA'}.get(t,t);fi=re.sub(r' \(.*','',fi).strip()
  if t=='TSM' or fi.startswith('TSMC'):return 'TSM'
  if t in G:return t
  if t in ID:return ID[t][0]
  if t:
    if t not in TID:TID[t]='x:'+fi
    return TID[t]
  k=Z.tick(fi)
  return k or 'x:'+fi
ZW={};ZD={}
for f in sorted(glob.glob(S+'netz/alle/zweit-aus-*.json')):
  for z in json.load(open(f)):ZW[z['id']]='bestaetigt' if z['status']=='bestaetigt' or z.get('zitat_neu') else z['status'];ZD[z['id']]=z
SI={}
for f in sorted(glob.glob(S+'netz/alle/sinn-aus-*.json')):
  for z in json.load(open(f)):SI[z['id']]=z
AUS=json.load(open(S+'netz/alle/raus.json')) if os.path.exists(S+'netz/alle/raus.json') else []
import collections
st=collections.Counter();of2=[]
for p in sorted(glob.glob(S+'netz/alle/gep/aus-*.json')):
  nr=re.search(r'aus-(\d+)',p)[1]
  for i,e in enumerate(json.load(open(p))):
    if not e['sicher']:st['unsicher']+=1;continue
    if any(e['mitte']==a and b in e['firma'] and (not c or c==e['art']) for a,b,c in AUS):st['raus']+=1;continue
    if not(e['nach'] or ZW.get(nr+'-'+str(i))=='bestaetigt'):st['offen']+=1;of2.append((nr,i,e['mitte'],e['firma']));continue
    z=ZD.get(nr+'-'+str(i)) or {}
    if z.get('zitat_neu'):e['zitat']=z['zitat_neu']
    if z.get('url_neu'):e['url']=z['url_neu']
    si=SI.get(nr+'-'+str(i)) or {}
    if si.get('urteil')=='raus' and not z.get('zitat_neu'):st['inhalt raus']+=1;continue
    if si.get('art_neu'):e['art']=si['art_neu'];st['art neu']+=1;e['anteil']=None if si['art_neu']!='kunde' else e['anteil']
    if si.get('satz_neu'):e['was']=si['satz_neu'];st['satz neu']+=1
    if z.get('satz_neu'):e['was']=z['satz_neu']
    ver={e['mitte'],e['ticker']}&{'STAG','ARE','SKT','MAC','EPRT','TRNO'}  # Tabellenkopf im Jahresbericht geprüft: Anteil an der Jahresmiete
    if si.get('urteil')=='anteil' and not('Miet' in e['was'] and e['art']=='kunde') and not ver:e['anteil']=None
    g=e['mitte'];art=e['art'];fi=e['firma']
    if art=='beteiligung':
      j=jvteil(e)
      if j:art='gemeinsam';fi=j;GB.append((g,e['firma'],e['ticker'],j))
    p2=ziel(e,fi)
    if p2==g:st['selbst']+=1;continue
    if p2.startswith('x:'):nm.setdefault(p2,p2[2:])
    ST.setdefault(p2,collections.Counter())[(e['kurz'] or '')[:10]]+=1
    q='SEC-Meldung' if 'sec.gov' in (e['url'] or '') and not (e['nach'] or '').startswith('bericht') else re.split(r' \(| /',e['quelle'] or '')[0][:40] or 'Firmenmitteilung'
    if re.search(r'10-?K|jahresbericht|annual report',e['quelle'] or '',re.I) or (e['nach'] or '').startswith('bericht'):q='Jahresbericht'
    v=e['anteil'] if art in('kunde','lieferant') else None
    if v and not re.search(r'(?<![\d.])'+re.escape('%g'%float(v))+r'(?!\d|\.\d)',e['zitat']):st['ohne Zahl']+=1;v=None
    q=q.replace('NVIDIA','Nvidia');w=e['was'].replace('NVIDIA','Nvidia');d=e['datum'] or ''
    x=[g,{'kunde':0,'lieferant':1,'beteiligung':2,'gehalten':2,'gemeinsam':3}[art],p2,float(v) if v else None,('Miete' if ver or re.search(r'\b(rent|ABR|ABMR|lease)',e['zitat']+e['was'].replace('Miet','rent'),re.I) else 'Umsatz') if v else None,e.get('jahr'),w,e['zitat'],e['url'],d,q,1 if e['angekuendigt'] else 0]
    if art=='gehalten' or (v and art=='lieferant'):x[0],x[2]=p2,g
    if v and art=='lieferant':x[1]=0
    D.append(x);st['drin']+=1
for g in GR[1:]:
  A=json.load(open(S+'netz/gross/%s.gep.json'%g))
  for e in A:
    if e['art']=='beteiligung' and e['sicher'] and jvteil(e):
      for x in D:
        if x[0]==g and x[1]==2 and x[7]==e['zitat']:
          j=jvteil(e);p2=ziel(e,j);x[1]=3;x[2]=p2;GB.append((g,e['firma'],e['ticker'],j));nm.setdefault(p2,p2[2:] if p2[1]==':' else p2);KURZ.setdefault(p2,e['kurz'][:10])
print('Pakete',dict(st));print('umgestellt auf gemeinsam',GB);json.dump(of2,open(S+'netz/alle/offen.json','w'))
# gleiche Firma unter ähnlichen Namen zusammenführen
kan={}
for t in sorted({t for x in D for t in(x[0],x[2]) if t.startswith('x:')},key=len):
  c=Z.key(t[2:]) or t
  kan.setdefault(c,t)
for x in D:
  for i in(0,2):
    if x[i].startswith('x:'):x[i]=kan[Z.key(x[i][2:]) or x[i]]
ZU={'Anthropic':'ANT','McKesson Drug':'MCK','Merck Sharp & Dohme':'MRK','Northrop Grumman Space Systems':'NOC','Amazon/Whole Foods Market':'AMZN','Amazon Fulfillment Services':'AMZN','Estée Lauder Companies':'EL','DTE Energy Trading':'DTE','Oracle Hospitality':'ORCL','CoreWeave':'CRWV','Coca-Cola Europacific Partners':'CCEP','Verizon Wireless':'VZ','Pepsi-Cola':'PEP','SpaceX':'SPCX'}
zu={'x:'+a:t for a,t in ZU.items()};zu|={v[0]:t for t,v in ID.items() if t in G and v[0].startswith('x:')}
for x in D:
  for i in(0,2):x[i]=zu.get(x[i],x[i])
# Aktiengattungen und zweite Schreibweisen derselben Firma; danach gleiche Verbindung nur einmal
GL={'MKC-V':'MKC','BF-A':'BF-B','CCZ':'CMCSA','x:ASML':'ASML','x:Sysco':'SYY',"x:McDonald's":'MCD','x:Booking Holdings':'BKNG','x:Arm Holdings':'ARM','x:Paramount Skydance':'SKYD',"x:Victoria's Secret":'VSXY','x:U-Haul':'UHAL-B',"x:Domino's Pizza Group":'DPZ','x:EchoStar':'ECHO',"x:Southern Glazer's Wine & Spirits":"x:Southern Glazer's"}
# Bristol Myers: Tabellenkopf nachgelesen („as a percentage of U.S. gross revenues“)
for x in D:
  if x[0]=='BMY' and x[2] in('MCK','CAH','COR') and x[3]:x[4]='US-Umsatz';x[6]='An den Großhändler '+{'MCK':'McKesson','CAH':'Cardinal Health','COR':'Cencora'}[x[2]]+' gingen %d Prozent des US-Bruttoumsatzes von Bristol Myers Squibb.'%x[3]
GN=set(GL)|set(GL.values());gs=set();D2=[]
for x in D:
  for i in(0,2):x[i]=GL.get(x[i],x[i])
  k=(x[0],x[1],x[2])
  if (x[0] in GN or x[2] in GN) and k in gs:continue
  gs.add(k);D2.append(x)
D=[x for x in D2 if x[0]!=x[2]]
nm['x:EQT']='EQT (Investmentfirma)';nm["x:Southern Glazer's"]="Southern Glazer's"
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
fest=set(MN)|set(LAB)|{'FN','HPQ','WMG','AMAT','TTWO','SNX','NWS','CRWV'}
for t,v in list(nm.items()):
  if v.startswith('The '):nm[t]=v[4:]
nl=lambda z:re.sub(r'[^a-z0-9]','',z.lower())
for t,c in ST.items():
  if t in fest:continue
  y=[k for k,_ in c.most_common() if k and (t.startswith('x:') or nl(k)[:3]==nl(nm.get(t,t))[:3] or nl(k)==nl(t))]
  if y:KURZ[t]=y[0]
  elif t in KURZ and t in G:
    w=nm[t].split();KURZ[t]=nm[t] if len(nm[t])<11 else w[0] if 3<len(w[0])<11 else t
KURZ.update({'COKE':'Coke Cons.','QSR':'RBI','CW':'Curtiss-W.','ANT':'Anthropic','HONA':'Honeyw. A.','BRK-B':'Berkshire','KO':'Coca-Cola','CMCSA':'Comcast','JNJ':'J&J','PG':'P&G'})
nm['EQT']='EQT Corporation';nm['OBDC']='Blue Owl Capital Corp (OBDC)'
ben={t for x in D for t in(x[0],x[2])};nm={t:v for t,v in nm.items() if t in ben};KURZ={t:v for t,v in KURZ.items() if t in ben}
print('ohne Namen',[t for t,v in nm.items() if v==t]);json.dump({'n':nm,'e':D,'k':KURZ},open(S+'entwurf6/daten.json','w'),ensure_ascii=False,separators=(',',':'))
js=open(S+'netz6.js').read().replace('/*DATEN*/',json.dumps({'n':nm,'e':D,'k':KURZ},ensure_ascii=False,separators=(',',':')).replace('</','<\\/'))
h=open(S+'netz6.html').read().replace('/*JS*/',js);open(S+'entwurf6/index.html','w').write(h);print(len(D),len(nm),len(h))
