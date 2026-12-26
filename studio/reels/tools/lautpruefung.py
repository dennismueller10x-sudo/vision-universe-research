"""Prueft die Aussprache mit einem Lautmodell (Whisper hoert z. B. Ka-Ih/Ka-Ei nicht). Aufruf: lautpruefung.py datei.wav@start@ende [...]
Soll: KI = k a iː. Braucht torch, transformers, huggingface_hub."""
import sys,subprocess,torch,numpy as np,json
from huggingface_hub import hf_hub_download
from transformers import Wav2Vec2ForCTC
R='facebook/wav2vec2-xlsr-53-espeak-cv-ft'
v={i:t for t,i in json.load(open(hf_hub_download(R,'vocab.json'))).items()}
m=Wav2Vec2ForCTC.from_pretrained(R).eval()
for a in sys.argv[1:]:
  f,s,e=a.split('@')
  x=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-ss',s,'-to',e,'-i',f,'-ac','1','-ar','16000','-f','f32le','-'],capture_output=True).stdout,np.float32).copy()
  x=(x-x.mean())/x.std()
  with torch.no_grad(): i=m(torch.tensor(x)[None]).logits.argmax(-1)[0].tolist()
  o=[];p=None
  for k in i:
    if k!=p and v[k] not in('<pad>','<s>','</s>','<unk>'): o.append(v[k])
    p=k
  print(a.split('/')[-2:],' '.join(o),flush=True)
