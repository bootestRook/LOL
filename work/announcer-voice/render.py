"""Render and master original Chinese announcement clips. Run from this directory."""
import json, hashlib
from pathlib import Path
import numpy as np
import soundfile as sf

SR = 24000
# Pronunciations use Kokoro v1.1-zh's Mandarin phoneme vocabulary.
# Slash separates words. Supply tone sandhi explicitly.
lines = {
    "first": ("一血！", "ㄧ2ㄒ月4!"),
    "double": ("双杀！", "ㄕ王1ㄕㄚ1!"),
    "triple": ("三杀！", "ㄙㄢ1ㄕㄚ1!"),
    "quadra": ("四杀！", "ㄙㄭ4ㄕㄚ1!"),
    "penta": ("五杀！", "ㄨ3ㄕㄚ1!"),
    "shutdown": ("终结！", "ㄓ中1ㄐㄝ2!"),
    "ace": ("团灭！", "ㄊ万2ㄇㄝ4!"),
    "rampage": ("大杀特杀！", "ㄉㄚ4ㄕㄚ1/ㄊㄜ4ㄕㄚ1!"),
    "spree": ("势不可挡！", "ㄕ十4ㄅㄨ4/ㄎㄜ2ㄉㄤ3!"),
    "legendary": ("超神！", "ㄔㄠ1ㄕㄣ2!"),
    "kill": ("你击杀了敌人！", "ㄋㄧ3/ㄐㄧ1ㄕㄚ1ㄌㄜ5/ㄉㄧ2ㄖㄣ2!"),
    "death": ("你已阵亡！", "ㄋㄧ2ㄧ3/ㄓㄣ4王2!"),
    "ally": ("敌方英雄被击杀！", "ㄉㄧ2ㄈㄤ1/应1ㄒ用2/ㄅㄟ4/ㄐㄧ1ㄕㄚ1!"),
    "foe": ("我方英雄阵亡！", "我3ㄈㄤ1/应1ㄒ用2/ㄓㄣ4王2!"),
    "execute": ("处决！", "ㄔㄨ3ㄐ月2!"),
}

def init():
    import onnxruntime as ort
    global model, vocab
    hashes = {
        "model.onnx": "94b973941b1852754f979be5d5e20be666d5c81d9bb886b88ae1dc85c9b895ca",
        "tokenizer.json": "5715a60b09d5e4b9074435d68c6ccd5675b9d48b220e109fdea3cda681e23d15",
        "zf_001.bin": "0a89ec12bb93fb9c74077924daf02568baad64e1f869389f5aaee01a386035f8",
        "zf_002.bin": "452f96e1e3c20b14b228b5336a8d7e833b105f837d98ef53b4ddfce18eed39bf",
    }
    for path, sha in hashes.items():
        assert hashlib.sha256(Path(path).read_bytes()).hexdigest() == sha, path
    vocab = json.loads(Path('tokenizer.json').read_text(encoding='utf-8'))['model']['vocab']
    opt = ort.SessionOptions()
    opt.intra_op_num_threads = 4
    opt.inter_op_num_threads = 1
    opt.log_severity_level = 3
    model = ort.InferenceSession('model.onnx', sess_options=opt, providers=['CPUExecutionProvider'])
    print([(x.name,x.shape,x.type) for x in model.get_inputs()])

def style(n):
    return np.fromfile(f'zf_{n:03}.bin', '<f4').reshape(510,256)

def say(voice, text, speed=1.0):
    tokens = [0] + [vocab[c] for c in text] + [0]
    args = [np.array([tokens],np.int64),voice[[len(text)-1]],np.array([speed],np.float32)]
    y, *other = model.run(None, dict(zip([i.name for i in model.get_inputs()], args)))
    y = y.reshape(-1)
    assert np.isfinite(y).all()
    starts = np.flatnonzero(abs(y)>max(abs(y))*0.006)
    y = y[max(0,starts[0]-480):starts[-1]+1920]
    return y/np.max(np.abs(y))*.9

if __name__ == '__main__':
    init()
    voice=style(2)*.8+style(1)*.2
    Path('stems').mkdir(exist_ok=True)
    for key, (content, s) in lines.items():
        speed = dict(death=.95,kill=1.09,ally=1.24,foe=1.19,rampage=1.15,spree=1.10,penta=.84,first=.92,triple=.88,quadra=.86).get(key,.90)
        if key in ('double','death','rampage','spree','kill','foe'): s=s[:-1]
        y=say(voice,s,speed)
        sf.write(f'stems/{key}.wav',y,SR)
