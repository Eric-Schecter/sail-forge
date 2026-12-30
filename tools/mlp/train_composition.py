"""Fit a second-stage composer on masked brief fragments and hull context."""
from base64 import b64encode
from hashlib import sha256
import json

import train
from train import F, OUT
from encode import embeddings
import numpy as np

DIR = OUT/'v4'


def fit_composition():
    data = (DIR/'compositions.json').read_bytes()
    meta = json.loads(data)
    rows,reg,classes = meta['rows'],meta['reg'],meta['classes']
    assert not set(meta['held']).intersection(r['card'] for r in rows)
    assert not any({'幽灵船','钢铁装甲'}.issubset(r['parts']) for r in rows)
    texts = sorted({s for r in rows for s in r['parts']})
    lookup = dict(zip(texts,embeddings(texts,'v4/compositions.npz')))
    pooled = np.array([np.mean([lookup[s] for s in r['parts']],axis=0) for r in rows],F)
    x = np.column_stack([pooled,np.array([r['context'] for r in rows],F)])
    mu = x.mean(0)
    sd = np.maximum(x.std(0),F(.003))
    # A few structural attributes must remain legible next to 512 BGE axes.
    sd[512:] = np.maximum(sd[512:],.28)/5
    labels = [r['labels'] for r in rows]
    nums = np.array([[l.get(k) for k in reg] for l in labels],F)
    mask = np.isfinite(nums).astype(F)
    center = np.nanmean(nums,0)
    scale = np.maximum(np.nanstd(nums,0),F(2))
    cats = np.array([[l[k]==v for k,opts in classes.items() for v in opts] for l in labels],F)
    y = np.column_stack([np.nan_to_num((nums-center)/scale),cats])
    schema = dict(features=meta['features'],reg=reg,classes=classes,inputs=x.shape[1],hidden=96,outputs=y.shape[1])
    params = train.fit((x-mu)/sd,y,mask,schema)
    raw = [mu,sd,center,scale]+params
    assert all(np.isfinite(a).all() for a in raw)
    schema['weights'] = b64encode(b''.join(a.astype('<f4').tobytes() for a in raw)).decode()
    return schema,dict(train=len(rows),phrases=len(texts),heldOut=meta['held'],
                       parameters=sum(a.size for a in params),datasetSHA256=sha256(data).hexdigest())
