"""Summarize the spatial vote field via two regularized multinomial regressions."""
import os
os.environ['OPENBLAS_NUM_THREADS']='2'
import json
from pathlib import Path
import numpy as np

home=Path('research/vision/contour')
model=json.loads((home/'readout.json').read_bytes())
data=json.loads((home/'profiles.json').read_bytes())
def dataset(key,tiers):
    rows=data[key]
    if tiers:
        rows=[r for r in rows if r['truth'].startswith('square')]
    x=np.array([r['features'] for r in rows])
    y=[model['classes'].index(r['truth']) for r in rows]
    y=np.array(y)-3 if tiers else np.minimum(y,3)
    weights=np.array([(1+.6*r['focus'])*np.clip((r['area']*1024-1)/8,.05,1)*r['separation'] for r in rows])
    return x,y,weights/weights.sum()

def fit(tiers):
    x,y,a=dataset('train',tiers)
    mean=x.mean(0)
    sd=np.maximum(x.std(0),.02)
    def design(x):
        return np.column_stack([((x-mean)/sd).clip(-4,4),np.ones(len(x))])
    x=design(x)
    w=np.zeros((x.shape[1],4))
    m=v=0
    for step in range(1,401):
        z=x@w
        e=np.exp(z-z.max(1,keepdims=True))
        p=e/e.sum(1,keepdims=True)
        p[np.arange(len(x)),y]-=1
        g=x.T@(p*a[:,None])
        g[:-1]+=.003*w[:-1]
        m=.9*m+.1*g
        v=.999*v+.001*g*g
        w-=.04*m/(np.sqrt(v)+1e-8)
    xx,yy,_=dataset('val',tiers)
    z=design(xx)@w
    print('tiers' if tiers else 'shape',len(x),len(xx),'acc',round(np.mean(z.argmax(1)==yy),4))
    def loss(t):
        p=np.exp((z-z.max(1,keepdims=True))/t)
        return -np.log(p[np.arange(len(p)),yy]/p.sum(1)).mean()
    t=min(np.arange(.55,2.51,.05),key=loss)
    print('temperature',round(t,2),'NLL',round(loss(t),5))
    w/=t
    return dict(mean=mean.tolist(),scale=sd.tolist(),weights=w[:-1].tolist(),bias=w[-1].tolist())

model.update(shape=fit(False),tiers=fit(True))
Path('models/vision-contour.json').write_text(json.dumps(model,separators=(',',':'),allow_nan=False),encoding='utf8')
