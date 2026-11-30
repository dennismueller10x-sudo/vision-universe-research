"""Source-centric due queue, not universe discovery. One writer consumes it.

Registry health, HTTP cache and source progress survive the existing checkpoint.
Budget deferrals keep their old due time and therefore lead the following run.
"""
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from math import ceil
from statistics import median
from .consumer_usage import first_party, publisher
from .model import canonical_url
from .model import ACCESSION, timestamp
from .transport import BudgetExhausted
import re
import xml.etree.ElementTree as ET
from urllib.parse import urlsplit

CANARIES = {'iss_cik_0001318605','iss_cik_0000320193','iss_cik_0001045810','iss_cik_0001321655','iss_cik_0001788882','iss_cik_0000789019','iss_cik_0001652044'}

def effective_interval_hours(source, now):
    cid=source.get('companyId');kind=source.get('type');unchanged=int(source.get('consecutiveUnchanged') or 0)
    if kind=='IR_FEED':
        if cid in CANARIES:return 4,'NEWS_4H'
        if source.get('latestContentAt') and source['latestContentAt'][:10]<advance(now,-90*24)[:10]:return 120,'DORMANT_NEWS_5D'
        if unchanged>=12:return 120,'LOW_CHANGE_NEWS_5D'
        if unchanged>=6:return 72,'LOW_CHANGE_NEWS_72H'
        if unchanged>=2:return 24,'LOW_CHANGE_NEWS_24H'
        return 4,'NEWS_4H'
    if kind=='IR_EVENTS':
        return (24,'LOW_CHANGE_EVENTS_24H') if unchanged>=3 else (8,'EVENTS_8H')
    if kind=='IR_MATERIALS':
        if unchanged>=8:return 120,'LOW_CHANGE_MATERIALS_5D'
        if unchanged>=3:return 72,'LOW_CHANGE_MATERIALS_72H'
        return 24,'MATERIALS_24H'
    return 24,'MATERIALS_24H'

def sec_feed_entries(body, companies):
    if len(body)>2*1024*1024:raise ValueError('SEC_FEED_TOO_LARGE')
    root=ET.fromstring(body);ns={'a':'http://www.w3.org/2005/Atom'}
    if root.tag!='{http://www.w3.org/2005/Atom}feed':raise ValueError('INVALID_SEC_ATOM_FEED')
    rows=[]
    for e in root.findall('a:entry',ns):
        date=timestamp(e.findtext('a:updated',None,ns) or e.findtext('a:published',None,ns))
        link=next((l.attrib.get('href','') for l in e.findall('a:link',ns) if l.attrib.get('rel','alternate')=='alternate'),'')
        url=urlsplit(link)
        match=re.search(r'/Archives/edgar/data/(\d+)/(\d{18})/',url.path)
        if not date or not match or url.scheme!='https' or url.hostname not in ('www.sec.gov','sec.gov'):continue
        cik=match[1].zfill(10);cid='iss_cik_'+cik
        if cid not in companies:continue
        flat=match[2];accession=flat[:10]+'-'+flat[10:12]+'-'+flat[12:]
        if ACCESSION.fullmatch(accession):rows.append({'companyId':cid,'accession':accession,'updatedAt':date})
    dates=[timestamp(e.findtext('a:updated',None,ns) or e.findtext('a:published',None,ns)) for e in root.findall('a:entry',ns)]
    return rows,[d for d in dates if d],len(root.findall('a:entry',ns))

def poll_sec_hints(store,companies,pipeline,now,budget,max_pages=8):
    """One regulator-wide metadata source; exact-CIK hints, no filing bodies.
    Head is reread when resuming a truncated busy feed. Seen accessions and the
    paging watermark are private and survive R2 restoration.
    """
    old=store.state('universeSecFeed',{})
    if (old.get('nextCheck') or '')>now:return {'status':'COOLDOWN','pages':0,'newHints':0}
    floor=old.get('watermark') or advance(now,-4)
    pending=store.state('universeSecPending',{});seen=old.get('seen',{});pages=0;added=0;complete=False;cursor=old.get('resumeOffset',0)
    offsets=[0]+[cursor+100*i for i in range(0,max_pages-1)] if cursor else [100*i for i in range(max_pages)]
    try:
        client=pipeline.sec_client(budget)
        for offset in offsets:
            body=client.get_bytes('https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&owner=include&count=100&output=atom&start='+str(offset),use_cache=False)
            rows,dates,count=sec_feed_entries(body,companies);pages+=1
            for r in rows:
                if r['updatedAt']<floor or r['updatedAt']>now or r['accession'] in seen:continue
                pending[r['companyId']]=max(pending.get(r['companyId'],''),r['updatedAt']);seen[r['accession']]=r['updatedAt'];added+=1
            cursor=offset+100
            if count<100 or dates and min(dates)<floor:complete=True;break
        status='SUCCESS' if complete else 'BUDGET_DEFERRED'
        store.set_state('universeSecFeed',{'lastAttempt':now,'lastSuccess':now,'watermark':advance(now,-2) if complete else floor,
                        'resumeOffset':0 if complete else cursor,'status':status,'seen':dict(sorted(seen.items(),key=lambda x:x[1],reverse=True)[:10000])})
    except BudgetExhausted:
        status='BUDGET_DEFERRED';store.set_state('universeSecFeed',{**old,'lastAttempt':now,'status':status,'resumeOffset':cursor,'seen':seen})
    except Exception:
        status='TEMPORARY_FAILURE';store.set_state('universeSecFeed',{**old,'lastAttempt':now,'status':status,'nextCheck':advance(now,8)})
    store.set_state('universeSecPending',pending)
    return {'status':status,'pages':pages,'newHints':added,'pendingIssuers':len(pending),'resumeRequired':not complete}

def advance(value, hours):
    return (datetime.fromisoformat(value.replace('Z','+00:00'))+timedelta(hours=hours)).isoformat(timespec='seconds').replace('+00:00','Z')

def source_queue(sources, companies, now, blocked_issuers=()):
    owners=defaultdict(set)
    for s in sources:
        if s.get('companyId') in companies and first_party(s,s['companyId']):
            owners[canonical_url(s.get('url'))].add(s['companyId'])
    queued=[];excluded=Counter();tiers=Counter();due=Counter();ages=[];never_proven=0;source_tiers={}
    for s in sources:
        cid=s.get('companyId')
        if cid in blocked_issuers:
            excluded['CURRENT_OWNER_REVIEW_REQUIRED']+=1;continue
        if cid not in companies or not s.get('active') or not first_party(s,cid) or publisher(s.get('url')):
            excluded['UNAPPROVED_OR_INACTIVE']+=1;continue
        if len(owners[canonical_url(s.get('url'))])!=1:
            excluded['ENDPOINT_MULTI_OWNER_CONFLICT']+=1;continue
        # Dormant news feeds and unsupported index failures are repair lanes,
        # not a 4-hour full archive crawl. No domain/source discovery here.
        hours,tier=effective_interval_hours(s,now)
        tiers[tier]+=1;source_tiers[s['sourceId']]=tier
        checked=timestamp(s.get('lastSuccess'))
        if checked:
            ages.append(max(0, (datetime.fromisoformat(now.replace('Z','+00:00'))-datetime.fromisoformat(checked.replace('Z','+00:00'))).total_seconds()/3600))
        else:
            never_proven+=1
        due_at=(s.get('nextCheck') or '') if s.get('failureCount') else advance(s['lastSuccess'],hours) if s.get('lastSuccess') else ''
        if due_at>now:continue
        due[tier]+=1
        queued.append({**s,'intervalHours':hours,'refreshTier':tier,'dueAt':due_at})
    # A historical material backlog must not consume the entire current-news
    # deadline. Weighted fair scheduling still advances every nonempty tier.
    buckets=defaultdict(list)
    for s in queued:buckets[s['refreshTier']].append(s)
    for values in buckets.values():
        values.sort(key=lambda s:(s['companyId'] not in CANARIES,s['dueAt'],s.get('lastChecked') or '',s['sourceId']))
    due_over_7d=sum(1 for s in queued if timestamp(s.get('dueAt')) and
        (datetime.fromisoformat(now.replace('Z','+00:00'))-datetime.fromisoformat(s['dueAt'].replace('Z','+00:00'))).total_seconds()/3600>168)
    backlog_mode=due_over_7d>=100
    steady_pattern=(['NEWS_4H']*8+['EVENTS_8H']*3+['LOW_CHANGE_NEWS_24H']*4+
                    ['LOW_CHANGE_EVENTS_24H']*2+['LOW_CHANGE_NEWS_72H']*3+['LOW_CHANGE_MATERIALS_72H']*2+
                    ['LOW_CHANGE_NEWS_5D']*3+['DORMANT_NEWS_5D']*2+['LOW_CHANGE_MATERIALS_5D']*2+
                    ['MATERIALS_24H'])
    drain_pattern=(['NEWS_4H']*8+['EVENTS_8H']*3+['LOW_CHANGE_NEWS_24H']*4+
                   ['LOW_CHANGE_EVENTS_24H']*2+['LOW_CHANGE_NEWS_72H']*5+['LOW_CHANGE_MATERIALS_72H']*4+
                   ['LOW_CHANGE_NEWS_5D']*6+['DORMANT_NEWS_5D']*4+['LOW_CHANGE_MATERIALS_5D']*4+
                   ['MATERIALS_24H']*4)  # 29.11.2026 (Owner): 4 statt 1 Platz, die Spur wurde nur alle ~21 Tage besucht und hielt den Rueckstand
    pattern=drain_pattern if backlog_mode else steady_pattern
    queued=[];positions=defaultdict(int)
    while any(positions[k]<len(v) for k,v in buckets.items()):
        for k in pattern:
            i=positions[k]
            if i<len(buckets[k]):queued.append(buckets[k][i]);positions[k]+=1
    ages.sort()
    overdue=[max(0,(datetime.fromisoformat(now.replace('Z','+00:00'))-datetime.fromisoformat(s['dueAt'].replace('Z','+00:00'))).total_seconds()/3600) for s in queued if timestamp(s.get('dueAt'))]
    def percentile(values,p):
        return round(values[max(0,ceil(p*len(values))-1)],2) if values else None
    overdue_buckets={str(h)+'h':sum(v>h for v in overdue) for h in (4,8,24,72,168)}
    age_by_tier={}
    for tier in tiers:
        values=[]
        for s in sources:
            if source_tiers.get(s.get('sourceId'))==tier and s.get('lastSuccess'):
                values.append(max(0,(datetime.fromisoformat(now.replace('Z','+00:00'))-datetime.fromisoformat(s['lastSuccess'].replace('Z','+00:00'))).total_seconds()/3600))
        values.sort()
        age_by_tier[tier]={'sources':len(values),'p50Hours':percentile(values,.50),'p90Hours':percentile(values,.90),
                           'p95Hours':percentile(values,.95),'p99Hours':percentile(values,.99),'maxHours':round(max(values),2) if values else None}
    age_summary={'provenActiveSources':len(ages),'neverProvenActiveSources':never_proven,
                 'medianLastSuccessAgeHours':round(median(ages),2) if ages else None,
                 'p90LastSuccessAgeHours':percentile(ages,.90),'p95LastSuccessAgeHours':percentile(ages,.95),
                 'p99LastSuccessAgeHours':percentile(ages,.99),
                 'maximumLastSuccessAgeHours':round(max(ages),2) if ages else None,
                 'lastSuccessOlderThanSevenDays':sum(a>168 for a in ages),
                 'maximumKnownOverdueHours':round(max(overdue),2) if overdue else None,
                 'overdueBuckets':overdue_buckets,'ageByLane':age_by_tier,
                 'dueSourcesWithoutKnownDueTime':sum(not timestamp(s.get('dueAt')) for s in queued)}
    return queued, {'registeredSources':len(sources),'activeApprovedSources':sum(tiers.values()),'tiers':dict(tiers),'dueSources':len(queued),'dueByTier':dict(due),'excluded':dict(excluded),'mode':'BACKLOG_DRAIN' if backlog_mode else 'STEADY_STATE','dueOverSevenDays':due_over_7d,'fairQueuePattern':pattern,'sourceAge':age_summary}

def sec_queue(store, companies, now, limit=80):
    """Bounded metadata repair queue with permanent canaries; cursor is private.
    Global source hints can insert exact-CIK changed issuers at the front. No
    issuer is inferred from a company-name match.
    """
    pending=store.state('universeSecPending',{})
    ordered=[]
    for cid,c in companies.items():
        if not c.get('cik'):continue
        health=store.state('sec:'+cid,{})
        if (health.get('retryAfter') or '')>now:continue
        last=store.state('universeSecCheck:'+cid,{}).get('lastAttempt') or ''
        if last and advance(last,4)>now:continue
        priority=0 if cid in pending else 1 if cid in CANARIES else 2
        ordered.append((priority,last,cid,c))
    ordered.sort(key=lambda r:r[:3])
    return [(cid,c) for _,_,cid,c in ordered[:limit]], {'dueIssuers':len(ordered),'selectedIssuers':min(limit,len(ordered)),'deferredIssuers':max(0,len(ordered)-limit),'pendingHintIssuers':len(pending)}
