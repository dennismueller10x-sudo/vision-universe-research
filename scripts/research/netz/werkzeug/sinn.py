# schreibt kompakte Pakete zur inhaltlichen Prüfung: python3 sinn.py <n Teile> <von> <bis> <Präfix>
import json,glob,sys,re
n,a,b,pr=int(sys.argv[1]),int(sys.argv[2]),int(sys.argv[3]),sys.argv[4];L=[]
for p in sorted(glob.glob('alle/aus-*.json')):
  nr=re.search(r'aus-(\d+)',p)[1]
  if not a<=int(nr)<=b:continue
  for i,e in enumerate(json.load(open(p))):
    if e['sicher']:L.append('%s-%d | %s | %s%s | %s%s%s | %s | %s'%(nr,i,e['mitte'],e['firma'],' ['+e['ticker']+']' if e['ticker'] else '',e['art'],' %s%%'%e['anteil'] if e['anteil'] else '',' ANGEKUENDIGT' if e['angekuendigt'] else '',e['was'],e['zitat']+' ('+str(e['quelle'])+')'))
k=-(-len(L)//n)
for j in range(n):open('alle/sinn-%s%d.txt'%(pr,j+1),'w').write('\n'.join(L[j*k:(j+1)*k]))
print(len(L),k)
