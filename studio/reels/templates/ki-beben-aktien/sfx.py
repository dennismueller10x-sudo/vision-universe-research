#!/usr/bin/env python3 -I
"""Effekte zu Teil 2 (Einschlaege, Riser, Blockstapel, Umblaettern), selbst synthetisiert. Aufruf: sfx.py timing.json out.wav"""
import sys,json,wave,numpy as np
T=json.load(open(sys.argv[1])); TM=T["TM"]; SC=TM["sc"]; EV=TM["ev"]; TOTAL=T["TOTAL"]; sr=48000
n=int((TOTAL+1.0)*sr); rng=np.random.default_rng(7); fx=np.zeros(n)
def add(x,at,g=1.0):
    i=int(max(0,at)*sr); j=min(n,i+len(x))
    if i<n: fx[i:j]+=g*x[:j-i]
def impact(d=1.3):
    m=int(d*sr); tt=np.arange(m)/sr; b=np.sin(2*np.pi*(34+70*np.exp(-tt*9))*tt)*np.exp(-tt*2.8)
    x=rng.standard_normal(m); x=x-np.convolve(x,np.ones(6)/6,"same"); return b+x*np.exp(-tt*10)*.3
def riser(d):
    m=int(d*sr); tt=np.arange(m)/m; x=rng.standard_normal(m); y=np.zeros(m); a=0.0
    for i in range(m): c=.006+.5*tt[i]**3; a+=c*(x[i]-a); y[i]=a
    tone=np.sin(2*np.pi*np.cumsum(110*2**(tt*2.0))/sr)*.25
    return (y/np.max(np.abs(y))*.6+tone)*tt**2
def tick(f=1400):
    m=int(.03*sr); tt=np.arange(m)/sr; return np.sin(2*np.pi*f*tt)*np.exp(-tt*140)
def reverb(x,d=1.5):
    m=int(d*sr); ir=rng.standard_normal(m)*np.exp(-np.arange(m)/sr*3.4); ir[:int(.012*sr)]=0; L=len(x)+m
    y=np.fft.irfft(np.fft.rfft(x,L)*np.fft.rfft(ir,L),L); return y/np.max(np.abs(y))*np.max(np.abs(x))
I=np.zeros(n)
def hit(at,g=1.0):
    x=impact(); i=int(max(0,at)*sr); I[i:i+len(x)]+=g*x[:max(0,min(len(x),n-i))]
hit(0.0,1.0)
for k,g in (("nv",.5),("pl",1.0),("gleich",.6),("warum",1.0),("f0",.8),("f1",.6),("f2",.6),("f3",.7),("f4",.7),("war",.6),("wird",1.0),("frag",.7),("q1",.6),("q2",.6),("q3",.8),("app3",.9),("bald",1.0)): hit(EV[k],g)
hit(EV["url"]+.05,.8); hit(SC[6]-.05,.8)
R=reverb(I[:n]); fx[:len(R)]+=R[:n]*.8; fx+=I*.5
for e in (EV["pl"],EV["warum"],EV["f0"],EV["wird"],EV["app1"]): add(riser(.8),e-.8,.3)
def blatt():                                   # Umblaettern: kurzes, helles Rauschen
    m=int(.12*sr); tt=np.arange(m)/m; x=rng.standard_normal(m); x=x-np.convolve(x,np.ones(9)/9,"same"); return x*np.sin(np.pi*tt)**1.5*.5
# gleiche Stuetzpunkte wie PK in composition.html
for a,b,m in ((EV["rep"]+.35,EV["rep"]+1.9,8),(EV["url"]-.75,EV["url"]+.05,8)):
    for i in range(m): add(blatt(),a+(b-a)*(i+.3)/m,.6)
# Saeulen stapeln sich: je Dollar ein Tick, hoechstens 24 hoerbare
for k,off,v in (("nv",.25,9.4),("pl",.2,68.8),("f0",.5,59.5)):
    d=.35+v*.013; m=min(24,int(v))
    for i in range(m): add(tick(700+900*i/m),EV[k]+off+d*(1-(1-(i+.5)/m)**(1/3)),.28)
for k,d in (("wn",0),("wp",0),("f2z",0),("f3z",0),("q1",0),("q2",0),("q3",0),("url",.3),("app1",0)): add(tick(),EV[k]+d,.6)
fx*=.9/max(1e-6,np.max(np.abs(fx)))
w=wave.open(sys.argv[2],"w"); w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes((np.clip(fx,-1,1)*32767).astype(np.int16).tobytes()); w.close(); print("sfx",sys.argv[2])
