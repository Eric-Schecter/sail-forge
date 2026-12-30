"""Reuse the atlas' pinned tokenizer + BGE q8. All files are local."""
from pathlib import Path
from hashlib import sha256, sha512
from base64 import b64encode
import json
import tarfile
import subprocess
import time
import numpy as np

OUT = Path('research/mlp')
MODEL_ID = 'Xenova/bge-small-zh-v1.5'
MODEL = Path('.cache') / MODEL_ID
TOKEN = json.loads(Path('tools/roles/browser-runtime.json').read_text())['@huggingface/tokenizers']
PACKAGE = Path('.cache') / ('tokenizers-' + TOKEN['version'] + '.tgz')
ONNX = MODEL / 'onnx/model_quantized.onnx'


def tokenize(texts):
    if 'sha512-' + b64encode(sha512(PACKAGE.read_bytes()).digest()).decode() != TOKEN['integrity']:
        raise ValueError('Tokenizer cache mismatch')
    with tarfile.open(PACKAGE) as pkg:
        (OUT/'tokenizers.cjs').write_bytes(pkg.extractfile('package/dist/tokenizers.cjs').read())
    script = """
    const fs = require('node:fs')
    const {Tokenizer} = require('./research/mlp/tokenizers.cjs')
    const load = p => JSON.parse(fs.readFileSync(process.argv[1] + '/' + p + '.json', 'utf8'))
    const tok = new Tokenizer(load('tokenizer'),load('tokenizer_config'))
    const texts = JSON.parse(fs.readFileSync(0,'utf8'))
    process.stdout.write(JSON.stringify(texts.map(t=>tok.encode(t,{add_special_tokens:true}).ids)))
    """
    data = subprocess.run(['node', '-e', script, str(MODEL)], input=json.dumps(texts).encode(),
                          stdout=subprocess.PIPE, check=True).stdout
    sequences = json.loads(data)
    if any(not (2 <= len(s) <= 512 and s[0] == 101 and s[-1] == 102) for s in sequences):
        raise ValueError('Unexpected BERT tokenization or oversized caption')
    return sequences


def embeddings(texts,cache_file='vectors.npz'):
    import onnxruntime as ort
    OUT.mkdir(parents=True, exist_ok=True)
    cache = OUT/cache_file
    signature = sha256(json.dumps([MODEL_ID,TOKEN['integrity'],ort.__version__,texts,'cls-q8-v1']).encode())
    for file in [MODEL/'tokenizer.json', MODEL/'tokenizer_config.json', ONNX]:
        signature.update(file.read_bytes())
    if cache.exists():
        with np.load(cache, allow_pickle=False) as saved:
            if str(saved['signature']) == signature.hexdigest():
                return saved['vectors']
    start = time.perf_counter()
    sequences = tokenize(texts)
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 4
    opts.inter_op_num_threads = 1
    run = ort.InferenceSession(str(ONNX), sess_options=opts, providers=['CPUExecutionProvider'])
    vectors = np.empty((len(texts),512),dtype=np.float32)
    # Singleton runs avoid quantisation ranges leaking across examples and
    # mirror the actual single-query browser path (no batch padding).
    for i, seq in enumerate(sequences):
        ids = np.asarray([seq], dtype=np.int64)
        feeds = dict(input_ids=ids, attention_mask=np.ones_like(ids), token_type_ids=np.zeros_like(ids))
        values = run.run(None, feeds)[0][0,0]
        vectors[i] = values / np.linalg.norm(values)
        if (i+1)%1000==0 or i==len(sequences)-1:
            print('BGE',i+1,'/',len(sequences),round(time.perf_counter()-start,2),'s',flush=True)
    assert np.all(np.isfinite(vectors))
    np.savez(cache, signature=signature.hexdigest(), vectors=vectors)
    return vectors


def unique_texts():
    with (OUT/'dataset.jsonl').open(encoding='utf8') as src:
        return sorted({s for line in src for s in json.loads(line)['texts']})


if __name__=='__main__':
    embeddings(unique_texts())
