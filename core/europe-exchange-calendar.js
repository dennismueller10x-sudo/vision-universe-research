/* Rule-based exact-MIC trading calendar for the Europe Discover venues (ten
 * reviewed venues of October 2026 plus XHEL, XOSL, XLIS and XLON since 20.12.2026).
 * Sessions are derived for any date range from a weekday rule plus the
 * exchanges' published recurring holiday and early-close rules, so a calendar
 * built from it never expires because of a hard-coded end date. The rules
 * reproduce the reviewed exchange_calendars 4.13.2 schedules that bound the
 * October 2026 publication (see core/tests/europe-discover-refresh.test.mjs). Historical closures that no
 * longer recur are year-bounded rules ("KEY@FROM-TO"), checked against the published series
 * (core/tests/europe-exchange-calendar-history.test.mjs).
 * Unscheduled one-off closures cannot be predicted; they surface as missing
 * provider sessions and are never filled with prices. */
(function(root,factory){'use strict';var api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.VUCore=root.VUCore||{};root.VUCore.EuropeExchangeCalendar=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 var VERSION='vu-europe-exchange-calendar-1';
 // Holiday keys: fixed "MM-DD" dates or Easter-relative / computed names.
 // close: regular local close; early: local close of shortened sessions.
 var RULES=Object.freeze({
  // Historische Schliessungen (Nachtrag 20.12.2026): nur Tage, an denen KEINE veroeffentlichte Reihe einen Schluss hat
  // (core/tests/europe-exchange-calendar-history.test.mjs): Tag der Deutschen Einheit 2010 bis 2016, 2018, 2019 und
  // Pfingstmontag 2015, 2016, 2019 bis 2021. 03.10.2017, 31.10.2017, 05.06.2017 und 21.05.2018 tragen bei rund 20 Titeln
  // einen Schluss und bleiben deshalb Sitzungen (ein Feiertag mit veroeffentlichtem Schluss wuerde die Reihe ungueltig machen).
  XETR:{timeZone:'Europe/Berlin',close:'17:30',holidays:['01-01','GOOD_FRIDAY','EASTER_MONDAY','05-01','12-24','12-25','12-26','12-31','10-03@-2016','10-03@2018-2019','WHIT_MONDAY@2015-2016','WHIT_MONDAY@2019-2021'],early:{}},
  XPAR:{timeZone:'Europe/Paris',close:'17:30',holidays:['01-01','GOOD_FRIDAY','EASTER_MONDAY','05-01','12-25','12-26'],early:{'12-24':'14:05','12-31':'14:05'}},
  XAMS:{timeZone:'Europe/Amsterdam',close:'17:30',holidays:['01-01','GOOD_FRIDAY','EASTER_MONDAY','05-01','12-25','12-26'],early:{'12-24':'14:05','12-31':'14:05'}},
  XBRU:{timeZone:'Europe/Brussels',close:'17:30',holidays:['01-01','GOOD_FRIDAY','EASTER_MONDAY','05-01','12-25','12-26'],early:{'12-24':'14:05','12-31':'14:05'}},
  XMIL:{timeZone:'Europe/Rome',close:'17:30',holidays:['01-01','GOOD_FRIDAY','EASTER_MONDAY','05-01','08-15','12-24','12-25','12-26','12-31'],early:{}},
  XMAD:{timeZone:'Europe/Madrid',close:'17:30',holidays:['01-01','GOOD_FRIDAY','EASTER_MONDAY','05-01','12-25','12-26'],early:{'12-24':'14:00','12-31':'14:00'}},
  XSWX:{timeZone:'Europe/Zurich',close:'17:30',holidays:['01-01','01-02','GOOD_FRIDAY','EASTER_MONDAY','05-01','ASCENSION','WHIT_MONDAY','08-01','12-24','12-25','12-26','12-31'],early:{}},
  XSTO:{timeZone:'Europe/Stockholm',close:'17:30',holidays:['01-01','01-06','GOOD_FRIDAY','EASTER_MONDAY','05-01','ASCENSION','06-06','MIDSUMMER_EVE','12-24','12-25','12-26','12-31'],early:{'01-05':'13:00','MAUNDY_THURSDAY':'13:00','04-30':'13:00','ASCENSION_EVE':'13:00','ALL_SAINTS_EVE':'13:00'}},
  XCSE:{timeZone:'Europe/Copenhagen',close:'17:00',holidays:['01-01','MAUNDY_THURSDAY','GOOD_FRIDAY','EASTER_MONDAY','GREAT_PRAYER_DAY_UNTIL_2023','ASCENSION','ASCENSION_FRIDAY','WHIT_MONDAY','06-05','12-24','12-25','12-26','12-31'],early:{}},
  // Wiener Boerse historisch (Nachtrag 20.12.2026, belegt an den veroeffentlichten Reihen): Christi Himmelfahrt, Fronleichnam,
  // Allerheiligen und Mariae Empfaengnis bis 2016 (2017/2018 tragen 7 der 19 Wiener Reihen Schlusskurse), Dreikoenig bis 2018,
  // Mariae Himmelfahrt bis 2019, Pfingstmontag bis 2017 und 2020-2022 (2018/2019 mit Schlusskursen), Freitag 30.12. bis 2018,
  // wenn Silvester auf einen Samstag faellt. Kein Tag wird geschlossen, an dem eine veroeffentlichte Reihe einen Schluss hat.
  XWBO:{timeZone:'Europe/Vienna',close:'17:30',holidays:['01-01','GOOD_FRIDAY','EASTER_MONDAY','05-01','10-26','12-24','12-25','12-26','12-31','01-06@-2018','ASCENSION@-2016','WHIT_MONDAY@-2017','WHIT_MONDAY@2020-2022','CORPUS_CHRISTI@-2016','08-15@-2019','11-01@-2016','12-08@-2016','NYE_SATURDAY_FRIDAY@-2018'],early:{}},
  // Erweiterung 20.12.2026 (Leitindizes Europa): Nasdaq Helsinki, Euronext Oslo, Euronext Lisbon, London Stock Exchange.
  // Regelwerk wie exchange_calendars (XHEL, XOSL, XLIS, XLON); einmalige Sonderschliessungen sind nicht vorhersagbar.
  XHEL:{timeZone:'Europe/Helsinki',close:'18:30',holidays:['01-01','01-06','GOOD_FRIDAY','EASTER_MONDAY','05-01','ASCENSION','MIDSUMMER_EVE','12-06','12-24','12-25','12-26','12-31'],early:{}},
  XOSL:{timeZone:'Europe/Oslo',close:'16:20',holidays:['01-01','MAUNDY_THURSDAY','GOOD_FRIDAY','EASTER_MONDAY','05-01','05-17','ASCENSION','WHIT_MONDAY','12-24','12-25','12-26','12-31'],early:{}},
  XLIS:{timeZone:'Europe/Lisbon',close:'16:30',holidays:['01-01','GOOD_FRIDAY','EASTER_MONDAY','05-01','12-25','12-26'],early:{'12-24':'13:05','12-31':'13:05'}},
  XLON:{timeZone:'Europe/London',close:'16:30',holidays:['UK_NEW_YEAR','GOOD_FRIDAY','EASTER_MONDAY','UK_EARLY_MAY','UK_SPRING','UK_SUMMER','UK_CHRISTMAS','UK_BOXING_DAY'],early:{'UK_CHRISTMAS_EVE':'12:30','UK_NEW_YEARS_EVE':'12:30'}}
 });
 var DAY=86400000;
 function iso(ms){return new Date(ms).toISOString().slice(0,10);}
 function utc(y,m,d){return Date.UTC(y,m-1,d);}
 function easter(y){var a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),month=Math.floor((h+l-7*m+114)/31),day=(h+l-7*m+114)%31+1;return utc(y,month,day);}
 function weekday(y,m,wd,nth){var t=utc(y,m,1);while(new Date(t).getUTCDay()!==wd)t+=DAY;return t+(nth-1)*7*DAY;}
 function lastWeekday(y,m,wd){var t=utc(y,m+1,1)-DAY;while(new Date(t).getUTCDay()!==wd)t-=DAY;return t;}
 function named(key,y){
  var e=easter(y);
  // Zeitlich begrenzte Regel "SCHLUESSEL@VON-BIS" (Jahre, eine Seite darf fehlen).
  var bounded=/^(.+)@(\d{4})?-(\d{4})?$/.exec(key);
  if(bounded)return (bounded[2]&&y<+bounded[2])||(bounded[3]&&y>+bounded[3])?null:named(bounded[1],y);
  if(/^\d{2}-\d{2}$/.test(key))return iso(utc(y,+key.slice(0,2),+key.slice(3)));
  switch(key){
   case 'MAUNDY_THURSDAY':return iso(e-3*DAY);
   case 'GOOD_FRIDAY':return iso(e-2*DAY);
   case 'EASTER_MONDAY':return iso(e+DAY);
   case 'ASCENSION_EVE':return iso(e+38*DAY);
   case 'ASCENSION':return iso(e+39*DAY);
   case 'ASCENSION_FRIDAY':return iso(e+40*DAY);
   case 'WHIT_MONDAY':return iso(e+50*DAY);
   case 'CORPUS_CHRISTI':return iso(e+60*DAY);
   case 'NYE_SATURDAY_FRIDAY':return new Date(utc(y,12,31)).getUTCDay()===6?iso(utc(y,12,30)):null;
   case 'GREAT_PRAYER_DAY_UNTIL_2023':return y<=2023?iso(e+26*DAY):null;
   case 'MIDSUMMER_EVE':{for(var d=19;d<=25;d++){var t=utc(y,6,d);if(new Date(t).getUTCDay()===5)return iso(t);}return null;}
   // Britische Bankfeiertage: Ersatztag am folgenden Werktag, wenn der Feiertag auf ein Wochenende faellt.
   case 'UK_NEW_YEAR':{var n=utc(y,1,1),w=new Date(n).getUTCDay();return iso(n+(w===6?2:w===0?1:0)*DAY);}
   case 'UK_EARLY_MAY':return iso(weekday(y,5,1,1));
   case 'UK_SPRING':return iso(lastWeekday(y,5,1));
   case 'UK_SUMMER':return iso(lastWeekday(y,8,1));
   case 'UK_CHRISTMAS':{var c=utc(y,12,25),cw=new Date(c).getUTCDay();return iso(c+(cw===6||cw===0?2:0)*DAY);}
   case 'UK_BOXING_DAY':{var b=utc(y,12,26),bw=new Date(b).getUTCDay();return iso(b+(bw===6||bw===0?2:0)*DAY);}
   // Verkuerzte Sitzung am letzten Werktag vor Weihnachten bzw. Neujahr (nur wenn dieser kein Feiertag ist).
   case 'UK_CHRISTMAS_EVE':{var e1=utc(y,12,24),ew=new Date(e1).getUTCDay();return ew===0||ew===6?iso(e1-(ew===0?2:1)*DAY):iso(e1);}
   case 'UK_NEW_YEARS_EVE':{var e2=utc(y,12,31),nw=new Date(e2).getUTCDay();return nw===0||nw===6?iso(e2-(nw===0?2:1)*DAY):iso(e2);}
   case 'ALL_SAINTS_EVE':{for(var s=31;s<=37;s++){var u=utc(y,10,1)+(s-1)*DAY;if(new Date(u).getUTCDay()===6)return iso(u-DAY);}return null;}
  }
  throw Error('UNKNOWN_CALENDAR_RULE:'+key);
 }
 var formatters={};
 function offsetMinutes(timeZone,ms){
  var parts={},f=formatters[timeZone]||(formatters[timeZone]=new Intl.DateTimeFormat('en-US',{timeZone:timeZone,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'}));
  f.formatToParts(new Date(ms)).forEach(function(p){parts[p.type]=p.value;});
  return (Date.UTC(+parts.year,+parts.month-1,+parts.day,+parts.hour,+parts.minute,+parts.second)-ms)/60000;
 }
 function localToIso(date,time,timeZone){
  var guess=Date.parse(date+'T'+time+':00Z'),ms=guess-offsetMinutes(timeZone,guess)*60000;ms=guess-offsetMinutes(timeZone,ms)*60000;
  return new Date(ms).toISOString().replace('.000Z','+00:00');
 }
 function yearRules(rule,y){
  var closed=new Set(),early=new Map();
  rule.holidays.forEach(function(k){var d=named(k,y);if(d)closed.add(d);});
  Object.keys(rule.early).forEach(function(k){var d=named(k,y);if(d)early.set(d,rule.early[k]);});
  return {closed:closed,early:early};
 }
 function day(value){return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&iso(Date.parse(value))===value;}
 /** Sessions with UTC close timestamps for an exact MIC, inclusive range. */
 function sessions(mic,from,to){
  var rule=RULES[mic];if(!rule)throw Error('UNSUPPORTED_EXACT_MIC:'+mic);
  if(!day(from)||!day(to)||from>to)throw Error('INVALID_CALENDAR_RANGE');
  var out=[],cache={};
  for(var t=Date.parse(from);t<=Date.parse(to);t+=DAY){
   var wd=new Date(t).getUTCDay();if(wd===0||wd===6)continue;
   var date=iso(t),y=+date.slice(0,4),r=cache[y]||(cache[y]=yearRules(rule,y));
   if(r.closed.has(date))continue;
   out.push({date:date,close:localToIso(date,r.early.get(date)||rule.close,rule.timeZone)});
  }
  return out;
 }
 function shiftDays(date,n){return iso(Date.parse(date)+n*DAY);}
 /** The publication window is derived from the data and the run date, never
  * from a fixed end date: it starts before the oldest last observation and
  * ends a fixed horizon after the run date. */
 var WINDOW=Object.freeze({leadDays:35,horizonDays:120});
 function publicationWindow(dataDates,runDate){
  if(!Array.isArray(dataDates)||!dataDates.length||dataDates.some(function(d){return !day(d);})||!day(runDate))throw Error('DATA_AND_RUN_DATE_REQUIRED');
  var oldest=dataDates.slice().sort()[0];
  return {coverageFrom:shiftDays(oldest<runDate?oldest:runDate,-WINDOW.leadDays),coverageTo:shiftDays(runDate,WINDOW.horizonDays)};
 }
 return {VERSION:VERSION,RULES:RULES,WINDOW:WINDOW,sessions:sessions,publicationWindow:publicationWindow,easter:function(y){return iso(easter(y));}};
});
