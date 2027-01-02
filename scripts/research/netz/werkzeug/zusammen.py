import json,re,os,glob,collections as C
H=os.path.expanduser('~/.cache/');S='/tmp/claude-0/s/826460634426/scratchpad/'
if os.path.exists(H+'vu-breit/auswahl.json'):F={f['ticker']:f for f in json.load(open(H+'vu-breit/auswahl.json'))['firmen']}
else:  # Wochenlauf ohne großen Lauf: Firmen mit Aktie aus den Netzdaten
  import gzip;F={t:{'ticker':t,'name':v,'berichte':[]} for t,v in json.load(gzip.open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../belege/daten.json.gz')))['n'].items() if not t.startswith('x:')}
def pf(a):
  for d in('vu-breit/text/','vu-berichte/text/'):
    p=H+d+a+'.txt'
    if os.path.exists(p):return p
fl=lambda s:re.sub(r'\s+',' ',s.replace('’',"'").replace('“','"').replace('”','"')).strip().lower()
W=r'\b(inc|incorporated|corp|corporation|co|company|companies|ltd|limited|plc|holdings?|group|the|de|com|platforms|llc|lp|nv|sa|ag|se|new|stores|international|services|technologies)\b'
def key(s):return ' '.join(re.sub(W,' ',re.sub(r'[^a-z0-9& ]',' ',re.sub(r"'s\b|\(.*?\)|/[a-z]{2}/?$",'',s.lower()).replace('.',''))).split())
NAM={key(f['name']):t for t,f in F.items()}
ALIAS={'amazon':'AMZN','aws':'AMZN','amazon web':'AMZN','google':'GOOGL','alphabet':'GOOGL','google cloud':'GOOGL','microsoft azure':'MSFT','azure':'MSFT','meta':'META','facebook':'META','instagram':'META','att':'T','at&t':'T','tmobile':'TMUS','t mobile':'TMUS','t mobile us':'TMUS','hp':'HPQ','hewlett packard enterprise':'HPE','hpe':'HPE','ge aerospace':'GE','ge vernova':'GEV','rtx':'RTX','raytheon':'RTX','pratt & whitney':'RTX','home depot':'HD','walmart':'WMT',"sam club":'WMT','target':'TGT','amerisourcebergen':'COR','cencora':'COR','mckesson':'MCK','cardinal health':'CAH','express scripts':'CI','cigna':'CI','optum':'UNH','optumrx':'UNH','optum rx':'UNH','unitedhealth':'UNH','unitedhealthcare':'UNH','united healthcare':'UNH','cvs':'CVS','cvs health':'CVS','cvs caremark':'CVS','caremark':'CVS','aetna':'CVS','amd':'AMD','ups':'UPS','united parcel':'UPS','fedex':'FDX','gm':'GM','lowes':'LOW','lowe':'LOW','southwest':'LUV','southwest airlines':'LUV','united airlines':'UAL','delta':'DAL','delta air lines':'DAL','american airlines':'AAL','eli lilly':'LLY','lilly':'LLY','merck':'MRK','exxonmobil':'XOM','exxon mobil':'XOM','dell':'DELL','sysco':'SYY','us foods':'USFD','kroger':'KR','best buy':'BBY','costco':'COST','costco wholesale':'COST','disney':'DIS','walt disney':'DIS','ford':'F','ford motor':'F','johnson & johnson':'JNJ','coca cola':'KO','pepsico':'PEP','coreweave':'CRWV','micron':'MU','pfizer':'PFE','jpmorgan chase':'JPM','jpmorgan':'JPM','chase':'JPM','burlington':'BURL','tj maxx':'TJX','dollar general':'DG','dollar tree':'DLTR','td synnex':'SNX','ingram micro':'INGM','lam':'LRCX','lam research':'LRCX','applied materials':'AMAT','lockheed martin':'LMT','northrop grumman':'NOC','general dynamics':'GD','boeing':'BA','salesforce':'CRM','duke energy':'DUK','comcast':'CMCSA','charter':'CHTR','verizon':'VZ','elevance':'ELV','humana':'HUM','albertsons':'ACI','tractor supply':'TSCO','ross':'ROST','ross stores':'ROST','oracle':'ORCL','globalfoundries':'GFS','chevron':'CVX','stryker':'SYK','quanta':'PWR'}
ALIAS.update({'cisco':'CSCO','cisco systems':'CSCO','wal mart':'WMT','walmart us':'WMT','amazoncom':'AMZN','amazon com':'AMZN','amazon web services':'AMZN','google cloud platform':'GOOGL','gcp':'GOOGL','oracle cloud':'ORCL','global foundries':'GFS','super micro computer':'SMCI','supermicro':'SMCI','ferguson enterprises':'FERG','ferguson':'FERG','optum specialty pharmacy':'UNH','sams club':'WMT','l3harris':'LHX','occidental':'OXY','sherwin williams':'SHW','jabil':'JBL','flex':'FLEX','sanmina':'SANM','arrow electronics':'ARW','arrow':'ARW','avnet':'AVT','fabrinet':'FN','celestica':'CLS','intel':'INTC','nvidia':'NVDA','apple':'AAPL','tesla':'TSLA','paypal':'PYPL','netflix':'NFLX','starbucks':'SBUX','mcdonalds':'MCD','mclane':'BRK-B','wells fargo':'WFC','henry schein':'HSIC','patterson':None,'gilead':'GILD','abbvie':'ABBV','amgen':'AMGN','regeneron':'REGN','bristol myers squibb':'BMY','netapp':'NTAP','texas instruments':'TXN','qualcomm':'QCOM','broadcom':'AVGO','paramount':'PSKY','caterpillar':'CAT','deere':'DE','conocophillips':'COP','amkor':'AMKR','cdw':'CDW','openai':None})
ALIAS={k:v for k,v in ALIAS.items() if v in F}
def tick(n):
  k=key(n)
  return ALIAS.get(k) or NAM.get(k)
if __name__=='__main__':
  E=[];X=C.Counter();un=C.Counter();T={}
  for p in sorted(glob.glob(S+'netz/aus-*.json')):
    for e in json.load(open(p)):
      t=e['t'];a=F[t]['berichte'][0] if t in F else None
      if not a:X['ticker']+=1;continue
      if t not in T:T[t]=fl(open(pf(a['accn'])).read())
      z=fl(e['zitat']);kn=[w for w in re.findall(r"[a-z0-9&]+",fl(e['partner'])) if len(w)>1]
      if len(z)<15 or z not in T[t]:X['zitat']+=1;print('ZITAT',t,e['partner'],e['zitat'][:90]);continue
      if not any(w in z for w in kn):X['name']+=1;print('NAME',t,e['partner'],z[:90]);continue
      v=e.get('anteil')
      if v is not None:
        s=str(v).rstrip('0').rstrip('.') if '.' in str(v) else str(v)
        if not re.search(r'(?<![\d.])'+re.escape(s)+r'(?:\.0+)?(?!\d|\.\d)',z):X['anteil']+=1;print('ANTEIL',t,e['partner'],v,z[:120]);e['anteil']=None
      e['p']=tick(e['partner']);
      if e['p']==t:X['selbst']+=1;continue
      if not e['p']:un[e['partner']]+=1
      e.update(accn=a['accn'],url=a['url'],eingereicht=a['eingereicht']);E.append(e)
  json.dump(E,open(S+'netz/netz.json','w'),ensure_ascii=False)
  print(len(E),'gültig, verworfen/gekürzt',dict(X),'| mit Aktie',sum(1 for e in E if e['p']),'| mit Anteil',sum(1 for e in E if e['anteil'] is not None))
  print('ohne Aktie:',un.most_common(45))
  print('ALIAS ohne Firma', [a for a in ('GOOGL','GFS','SMCI','FERG','PSKY','FLEX') if a not in F])
  for q in('AAPL','NVDA','WMT'):
    print('==',q);[print('  <-' if e['p']==q else '  ->',e['t'],e['art'],e['partner'],e['anteil'],e['wovon'],e['jahr'],'|',e['satz'],'|',e['zitat'][:170]) for e in E if q in(e['p'],e['t'])]
  print('meist genannt:',C.Counter(e['p'] for e in E if e['p']).most_common(20))
