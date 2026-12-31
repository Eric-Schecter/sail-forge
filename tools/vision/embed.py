"""Cache each render's DINOv2 CLS embedding. Can run while render.mjs appends frames."""
import argparse, base64, hashlib, json, time
from pathlib import Path
import numpy as np
import onnxruntime as ort
from PIL import Image, ImageOps

root = Path('research/vision')
encoder = Path('.cache/vision/model_quantized.onnx')
size = 224

def tensor(path):
    with Image.open(path) as raw:
        im = ImageOps.pad(ImageOps.exif_transpose(raw).convert('RGB'), (size, size),
                          method=Image.Resampling.LANCZOS, color=(128, 128, 128))
    rgb = np.asarray(im, dtype=np.float32) / 255
    return ((rgb - np.float32([.485,.456,.406])) / np.float32([.229,.224,.225])).transpose(2,0,1).copy()[None]

def load_frames():
    with (root/'frames.jsonl').open(encoding='utf8') as f:
        return [json.loads(line) for line in f if line.endswith('\n') and line.strip()]

def embed(args):
    opt = ort.SessionOptions()
    opt.intra_op_num_threads = args.threads
    opt.inter_op_num_threads = 1
    session = ort.InferenceSession(str(encoder), opt, providers=['CPUExecutionProvider'])
    key = session.get_inputs()[0]
    out = session.get_outputs()[0]
    print(key.name, key.shape, out.name, out.shape, flush=True)
    assert out.name == 'last_hidden_state'
    cache = root/'embeddings'
    cache.mkdir(exist_ok=True, parents=True)
    revision = hashlib.sha256(encoder.read_bytes()).digest()
    start = time.perf_counter()
    counts, seen, idle = 0, set(), 0
    while True:
        batch = load_frames() if (root/'frames.jsonl').exists() else []
        for frame in batch:
            path = root/frame['file']
            if path in seen:
                continue
            seen.add(path)
            digest = hashlib.sha256(revision+path.read_bytes()).hexdigest()
            dst = cache/(digest+'.npy')
            if dst.is_file():
                continue
            x = tensor(path)
            cls = session.run([out.name], {key.name:x})[0][0,0]
            assert cls.shape == (384,) and np.all(np.isfinite(cls)) and np.linalg.norm(cls)>0
            np.save(dst, cls / np.linalg.norm(cls))
            counts += 1
            idle = 0
            if counts % 128 == 0 or counts == 1:
                print(counts, 'new,',len(seen),'total,',round(time.perf_counter()-start,2),'seconds',flush=True)
        if not args.watch or idle >= args.watch or (args.until and len(seen)>=args.until):
            break
        time.sleep(1)
        idle += 1
    print('done', len(seen), 'frames,',counts, 'new')

def vectors(frames):
    revision = hashlib.sha256(encoder.read_bytes()).digest()
    paths = [hashlib.sha256(revision+(root/f['file']).read_bytes()).hexdigest() for f in frames]
    assert len(set(paths)) == len(frames), 'duplicate frames'
    return np.stack([np.load(root/'embeddings'/(digest+'.npy')) for digest in paths])

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--threads',type=int,default=5)
    parser.add_argument('--watch',type=int,default=0,help='seconds to wait for more batches')
    parser.add_argument('--until',type=int,default=0)
    parser.add_argument('--blind', action='store_true', help='encode an independent test split only')
    args = parser.parse_args()
    if args.blind:
        root = root/'blind'
    embed(args)
    if args.blind:
        frames = load_frames()
        assert all(f['split']=='test' and f['seed']==18131 for f in frames)
        rows = [dict(file=f['file'],vector=base64.b64encode(v.astype('<f4')).decode('ascii'))
                for f,v in zip(frames,vectors(frames))]
        (root/'test.json').write_text(json.dumps(rows),encoding='utf8')
