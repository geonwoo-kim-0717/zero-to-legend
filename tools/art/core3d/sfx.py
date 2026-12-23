"""코어 보스 효과음. usage: sfx.py <VARCO wav 폴더> <public/audio/sfx>. 중력장 흡입·EMP·스캔 절단은 VARCO Sound 생성물을 잘라 쓰고, 나머지는 합성"""
import sys,subprocess,numpy as np
from scipy.signal import butter,sosfilt
I,O=sys.argv[1:3]; SR=44100; rng=np.random.default_rng(7)
def load(f,a,b): r=subprocess.run(['ffmpeg','-v','error','-ss',str(a),'-t',str(b-a),'-i',f'{I}/{f}','-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout; return np.frombuffer(r,np.float32).copy()
T=lambda d:np.arange(int(d*SR))/SR
def bp(x,lo,hi): return sosfilt(butter(2,[lo,hi],'band',fs=SR,output='sos'),x)
def sweep(d,f0,f1,p=1.): t=T(d); f=f1+(f0-f1)*np.exp(-t*p); return np.sin(2*np.pi*np.cumsum(f)/SR)
def nz(d): return rng.standard_normal(int(d*SR))
def fade(x,a=.004,b=.08): n,m=int(a*SR),int(b*SR); x=x.copy(); x[:n]*=np.linspace(0,1,n); x[-m:]*=np.linspace(1,0,m)**2; return x
def ech(x,taps,tail): y=np.concatenate([x,np.zeros(int(tail*SR))]); o=y.copy(); [o.__iadd__(np.concatenate([np.zeros(int(d*SR)),y])[:len(y)]*g) for d,g in taps]; return o
def save(n,x,b=.08): x=fade(x,b=b); x=np.tanh(x/np.abs(x).max()*1.3)*.86; subprocess.run(['ffmpeg','-y','-v','error','-f','f32le','-ar',str(SR),'-ac','1','-i','-','-b:a','96k',f'{O}/{n}.mp3'],input=x.astype(np.float32).tobytes(),check=True); print(n,round(len(x)/SR,2))
save('coregrav',load('gravity_implosion_4.wav',0,1.0)/.5+.5*np.sin(2*np.pi*np.cumsum(60-25*T(1.0))/SR)[:int(SR)]*T(1.0),.2)
t=T(.8); save('corecrush',sweep(.8,130,34,11)*np.exp(-t*5)*1.4+bp(nz(.8),60,900)*np.exp(-t*9)*.5+bp(nz(.8),1200,4000)*np.exp(-t*30)*.25,.2)
save('coreemp',load('emp_burst_4.wav',0,1.5),.3)
save('corescan',load('laser_slice_4.wav',.08,.85),.15)
t=T(.75); e=np.exp(-((t-.2)/.1)**2); save('corecut',bp(nz(.75),250,1400)*e*1.1+bp(nz(.75),2500,9000)*np.exp(-np.maximum(0,t-.2)*7)*(t>.12)*.22*(rng.random(len(t))<.5)+np.sign(np.sin(2*np.pi*np.cumsum(70+130*np.minimum(1,t/.25))/SR))*np.exp(-((t-.12)/.12)**2)*.13,.2)
t=T(.35); save('coreneedle',ech(bp(nz(.35),900,9000)*np.exp(-t*45)*1.2+sweep(.35,3800,120,24)*np.exp(-t*14)*.8+sweep(.35,180,45,14)*np.exp(-t*9)*.9,[(.09,.3),(.19,.18),(.31,.1)],.45),.3)
t=T(.4); g=np.repeat(rng.random(80)<.55,int(.4*SR/80)+1)[:len(t)]; save('corezap',bp(nz(.4),1500,9000)*g*np.exp(-t*4)+np.sign(np.sin(2*np.pi*115*t))*g*.35*np.exp(-t*3),.1)
t=T(.45); save('corestep',sweep(.45,105,42,16)*np.exp(-t*11)*1.2+sum(np.sin(2*np.pi*f*t)*np.exp(-t*d)*a for f,d,a in ((317,18,.16),(531,24,.12),(842,30,.08),(1290,40,.05)))+bp(nz(.45),200,1800)*np.exp(-t*28)*.4,.12)
