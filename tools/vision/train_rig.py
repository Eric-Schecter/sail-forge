"""Local rig refinement using projected mast centres and patch tokens from frozen DINOv2."""
import os
os.environ['OPENBLAS_NUM_THREADS']='3'
import base64, hashlib, json
from pathlib import Path
import numpy as np
from patches import root, source, frames, encoder

rng=np.random.default_rng(741)
kinds=['lateen','square1','square2','square3','square4','gaff','lug']
coords=(np.arange(16,dtype='f')+.5)/16
xx,yy=np.meshgrid(coords,coords)
centres=np.stack([xx.ravel(),yy.ravel()],axis=1)
def features(folder,f):
    a=np.load(source(folder/f['file'])).astype('f')
    return a/np.maximum(np.linalg.norm(a,axis=1,keepdims=True),1e-8)

def grid(t):
    # 16 local regions plus the global descriptor. Rows are y-major.
    blocks=t[1:].reshape(4,4,4,4,384).mean(axis=(1,3))
    return np.concatenate([t[0],blocks.ravel()])

def locations(f):
    targets=[]
    for l,t,r,b in f['boxes']:
        targets.append([.5*(l+r),t+.38*(b-t)])
    return np.array(targets,dtype='f')

def anchors(f):
    a=locations(f)
    return np.concatenate([a[0],a[-1],.5*(a[(len(a)-1)//2]+a[len(a)//2])])

def interpolate(points,n):
    left,right,mid=points.reshape(3,2)
    if n==1:return np.array([mid])
    return np.array([left*(1-2*t)+mid*(2*t) if t<=.5 else right*(2*t-1)+mid*(2-2*t)
                     for t in np.linspace(0,1,n)],dtype='f')

def pool(t,where):
    delta=(where[:,None,:]-centres[None,:,:])/np.float32([.085,.115])
    weight=np.exp(-.5*(delta**2).sum(-1))
    return (weight/weight.sum(axis=1,keepdims=True))@t[1:]

def fit_locator(records):
    train=[f for f in records if f['split']=='train']
    x=np.stack([grid(features(root/'rig',f)) for f in train])
    y=np.stack([anchors(f) for f in train])
    X=x-x.mean(0)
    Y=y-y.mean(0)
    gram=X@X.T
    gram.flat[::len(train)+1]+=.16
    w=X.T@np.linalg.solve(gram,Y)
    return w,y.mean(0)-x.mean(0)@w

def dataset(records,loc):
    w,b=loc
    patches=[]
    labels=[]
    weight=[]
    split=[]
    for folder,rows in [(root/'rig',records),(root,frames(root))]:
        errors=[]
        for f in rows:
            masts=f['plan']['rig']['masts']
            if f['split'] not in ('train','val') or not masts:continue
            t=features(folder,f)
            pred=interpolate((grid(t)@w+b).clip(.05,.95),len(masts))
            paired='boxes' in f
            if paired and f['split']=='val':
                errors.extend(np.abs(pred-locations(f)))
            points=pred
            if paired and f['split']=='train':
                # Jitter the projected labels to emulate localization error.
                points=locations(f)+rng.normal(0,[.037,.043],pred.shape).astype('f')
            patches.extend(pool(t,points))
            labels.extend(kinds.index(m['sail']) for m in masts)
            weight.extend(2.0 if f.get('focus')==i else 1 for i in range(len(masts)))
            split.extend([f['split']]*len(masts))
        if errors:print('validation centre MAE x,y',np.mean(errors,0))
    return np.array(patches,'f'),np.array(labels),np.array(weight,'f'),np.array(split)

def softmax(x):
    exp=np.exp(x-x.max(axis=1,keepdims=True))
    return exp/exp.sum(1,keepdims=True)

def fit_classifier(data):
    x,y,weight,split=data
    tr=np.flatnonzero(split=='train')
    va=np.flatnonzero(split=='val')
    print('mast samples',len(tr),'train',len(va),'validation')
    mu=x[tr].mean(0)
    scale=x[tr].std(0).clip(.001)
    x=(x-mu)/scale
    width=64
    params=[rng.normal(0,.06,(384,width)).astype('f'),np.zeros(width,'f'),
            rng.normal(0,.12,(width,len(kinds))).astype('f'),np.zeros(len(kinds),'f')]
    def predict(idx):
        z=x[idx]@params[0]+params[1]
        return np.maximum(z,.05*z)@params[2]+params[3]
    opt=[(np.zeros_like(p),np.zeros_like(p)) for p in params]
    step=0
    best=float('inf')
    def loss(z):
        return -np.log(softmax(z)[np.arange(len(va)),y[va]]+1e-10).mean()
    for epoch in range(46):
        order=rng.permutation(tr)
        for start in range(0,len(order),128):
            step+=1
            idx=order[start:start+128]
            h=x[idx]@params[0]+params[1]
            mask=(rng.random(h.shape)>.24).astype('f')/.76
            a=np.maximum(h,.05*h)*mask
            grad=softmax(a@params[2]+params[3])
            grad[np.arange(len(idx)),y[idx]]-=1
            grad*=weight[idx,None]/len(idx)
            dh=(grad@params[2].T)*mask
            dh[h<0]*=.05
            for p,(m,v),g in zip(params,opt,[x[idx].T@dh,dh.sum(0),a.T@grad,grad.sum(0)]):
                m*=.9
                m+=.1*g
                v*=.999
                v+=.001*g*g
                p-=.0018*((1-.999**step)**.5/(1-.9**step))*m/(np.sqrt(v)+1e-8)
        score=loss(predict(va))
        if score<best:
            best=score
            saved=[p.copy() for p in params]
    params=saved
    logits=predict(va)
    temp=min([.7,.85,1,1.15,1.3,1.5,1.75,2],key=lambda t:loss(logits/t))
    print('validation per-mast accuracy',round(float((logits.argmax(1)==y[va]).mean()),4),'temperature',temp)
    return [mu,scale,*params],temp

def main():
    records=sorted(frames(root/'rig'),key=lambda f:f['file'])
    assert len(records)==2200
    assert len({f['seed'] for f in records})==5
    assert len({(f['split'],f['seed']) for f in records})==5
    assert not set(f['seed'] for f in records).intersection(f['seed'] for f in frames(root))
    loc=fit_locator(records)
    network,temp=fit_classifier(dataset(records,loc))
    weights=np.concatenate([p.ravel() for p in (*loc,*network)]).astype('<f4')
    assert np.isfinite(weights).all()
    model=dict(version=1,encoder='Xenova/dinov2-small',digest=hashlib.sha256(encoder.read_bytes()).hexdigest(),
               grid=16,dimensions=384,hidden=64,classes=kinds,temp=temp,
               weights=base64.b64encode(weights.tobytes()).decode('ascii'))
    Path('models/vision-rig.json').write_text(json.dumps(model,separators=(',',':'))+'\n',encoding='utf8')

if __name__=='__main__':
    main()
