from pathlib import Path
import json, subprocess
import numpy as np
import soundfile as sf
from render import SR, lines
from pitch import contours, curve
from scipy.signal import butter, sosfilt
from concurrent.futures import ThreadPoolExecutor

def ff(*args):
    return subprocess.run(["ffmpeg","-nostdin","-y","-hide_banner","-nostats",*map(str,args)], capture_output=True,check=True).stderr.decode('utf8','replace')

def measure(f):
    stats=ff('-i',f,'-af','loudnorm=I=-17:TP=-1.5:LRA=7:print_format=json','-f','null','-')
    d=json.loads(stats[stats.rfind('{'):stats.rfind('}')+1])
    return float(d['input_i']),float(d['input_tp'])

def master(k):
    path=Path('stems')
    y,_=sf.read(path/(k+'.wav'))
    times=np.arange(len(y))/24
    if k in ('double','triple','quadra','shutdown','legendary','execute'):
        cut=dict(double=124,triple=153,quadra=205,shutdown=123,legendary=108,execute=106)[k]
        # Suppress the stray vocal sound before initial consonants.
        noise=sosfilt(butter(5,2200,'highpass',fs=SR,output='sos'),y)
        f=np.clip((times-cut+8)/14,0,1)
        y=noise*(1-f)*1.45+y*f
        y=y[round(24*dict(double=26,triple=52,quadra=132,shutdown=89,legendary=46,execute=49)[k]):]
    y[:288]*=np.linspace(0,1,288)
    y[-1200:]*=np.linspace(1,0,1200)
    tempo=dict(ally=1.06,rampage=1.045,spree=1.045,penta=.96,first=1).get(k,1)
    pitch=dict(first=.97,double=.97,triple=.98,quadra=.97,penta=.99,legendary=.985,kill=.975,ally=1).get(k,.96)
    sf.write(path/(k+'-raw.wav'),y,SR)
    chain=(f'asetrate={round(pitch*SR)},aresample=24000,atempo={tempo},highpass=f=100,'
           'equalizer=f=273:t=q:w=1.2:g=1.3,equalizer=f=3000:t=q:w=1.4:g=1.4,'
           'acompressor=threshold=0.10:ratio=2.6:knee=3.4:attack=5:release=80')
    pre=path/(k+'-pre.wav')
    ff('-loglevel','error','-i',path/(k+'-raw.wav'),'-af',chain,pre)
    if k in contours:
        y,_=sf.read(pre)
        sf.write(pre,curve(y,contours[k]),SR)
    lufs,peak=measure(pre)
    out=Path('clips')/(k+'.mp3')
    gain=-17-lufs
    limit=-2.0
    for n in range(3):
        ff('-i',pre,'-af',f'volume={gain:.2f}dB,alimiter=limit={10**(limit/20)}:level=0:latency=1:attack=5:release=50','-ac','1','-c:a','libmp3lame','-b:a','64k','-map_metadata','-1',out)
        lufs,peak=measure(out)
        if abs(lufs+17)<.15 and peak<=-1.5: break
        if peak>-1.5: limit-=peak+1.6
        gain+=-17-lufs
    sig,_=sf.read(out)
    (path/(k+'-raw.wav')).unlink()
    pre.unlink()
    return sig, f'{k:<10} {len(sig)/SR:.3f}s  {lufs:.2f} LUFS  {peak:.2f} dBTP  {lines[k][0]}'

def master_all():
    Path('clips').mkdir(exist_ok=True)
    mix=[]
    log=[]
    with ThreadPoolExecutor(4) as pool:
        for wave,report in pool.map(master,lines):
            print(report)
            mix.extend([wave,np.zeros(5300)])
            log.append(report)
    sf.write('preview.wav',np.concatenate(mix),SR)
    Path('levels.txt').write_text('\n'.join(log)+'\n',encoding='utf8')

if __name__=='__main__':
    master_all()



