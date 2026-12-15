# 云阙之战 · 击杀播报

`clips` 里是 15 段游戏用配音。按 `levels.txt` 顺序试听 `preview.wav`。成品是 24 kHz 单声道、64 kbps MP3，干声保留在 `stems`。未加混响。

## 音源

使用 [Kokoro-82M v1.1-zh](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh) 的 [ONNX 权重](https://huggingface.co/onnx-community/Kokoro-82M-v1.1-zh-ONNX/tree/6cc0f0d2ebe369a68b0df87c2b65c1af8c0ac3e3)，两个模型仓库均标注 Apache-2.0。使用普通话女声 zf_002 和 zf_001 的风格向量按 8 比 2 混合，逐句手工指定音素、变调和语速，在本机 CPU 推理。未克隆指定人物的声音或采样其他游戏。

## 复现

在本目录使用 Python 3.13，已验证环境提供 NumPy、SciPy、SoundFile、praat-parselmouth 0.4.7、ONNX Runtime 1.27 和 FFmpeg。

1. 如果需要重新合成，从上述 ONNX 仓库取 `onnx/model.onnx`、`tokenizer.json`、`voices/zf_001.bin`、`voices/zf_002.bin`，四个文件平铺到本目录，执行 `python -X utf8 render.py`。权重不随游戏分发。
2. 仅调整后期时直接运行 `python -X utf8 master.py`。脚本从干声修整字头，用 Praat 修正双杀、三杀、五杀的声调，微调音色和动态，按编码后的测量值校准到约 −17 LUFS，真峰值低于 −1.5 dBTP。换词或换声后需重新试听和调整各句字头裁切。

