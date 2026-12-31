"""Linear readout of visible canvas, mast association and rig type on the frozen DINO grid."""
import os
os.environ['OPENBLAS_NUM_THREADS']='3'
import base64, hashlib, json, time
from pathlib import Path
import numpy as np
from train_rig import root, frames, features, locations, centres

kinds=['lateen','gaff','lug','square1','square2','square3','square4']
out=root/'contour'
rng=np.random.default_rng(91472)
start=time.monotonic()

def rows():
    for group in ['unified/pairs','rig','style']:
        for f in frames(root/group):
            if f['split']=='train':
                yield group,f

def labels(f,path):
    # Each 14px DINO cell supervises four 7px subcells. ID zero includes
    # the hull, yard, stays, sea and any foreground occluders.
    ids=np.fromfile(path,dtype=np.uint8).reshape(16,2,7,16,2,7).transpose(0,3,1,4,2,5).reshape(256,4,49)
    masts=f['plan']['rig']['masts']
    assert ids.max()<=len(masts)<=5
    y=np.zeros((256,13),'f')
    y[:,:4]=(ids>0).mean(-1)
    for j,m in enumerate(masts):
        frac=(ids==j+1).mean((1,2)).astype('f')
        y[:,4+kinds.index(m['sail'])]+=frac
        y[:,11:]+=(locations(f)[j]-centres)*frac[:,None]/.15
    return y

def dataset():
    examples=list(rows())
    assert len(examples)==5496
    masks=[out/'masks'/(Path(f['file']).name+'.bin') for _,f in examples]
    assert len(set(masks))==len(masks)
    # Keep all boundary/foreground cells plus an unbiased background sample.
    # Inverse sampling probabilities preserve the true area prevalence.
    n=64
    x=np.empty((len(examples),n,384),'f')
    y=np.empty((len(examples),n,13),'f')
    a=np.empty((len(examples),n,1),'f')
    for i,((group,f),mask) in enumerate(zip(examples,masks)):
        t=features(root/group,f)
        target=labels(f,mask)
        active=target[:,:4].sum(-1)>0
        fg=np.flatnonzero(active)
        bg=np.flatnonzero(~active)
        count=min(n-16,len(fg))
        k=np.r_[rng.choice(fg,count,replace=False),rng.choice(bg,n-count,replace=False)]
        x[i]=t[1:][k]*np.sqrt(384.)
        y[i]=target[k]
        a[i,:count]=len(fg)/max(count,1)/4
        a[i,count:]=len(bg)/(n-count)/4
        if i%1000==0:print('train frames',i,round(time.monotonic()-start,2))
    return x.reshape(-1,384),y.reshape(-1,13),a.reshape(-1,1)

def train(x,y,a):
    # One affine projection. Area uses fractional binary cross entropy,
    # type uses a soft label when several sails intersect the same patch.
    # The remaining two outputs regress the vector back to the mast.
    w=np.zeros((385,13),'f')
    m=np.zeros_like(w)
    v=np.zeros_like(w)
    step=0
    batch=2048
    for epoch in range(19):
        order=rng.permutation(len(x))
        loss=np.zeros(3)
        rate=.006*(.07+.93*np.cos(epoch/19*np.pi/2)**2)
        for off in range(0,len(order),batch):
            k=order[off:off+batch]
            z=x[k]
            t=y[k]
            p=z@w[:-1]+w[-1]
            p[:,:4]=1/(1+np.exp(-p[:,:4].clip(-30,30)))
            s=p[:,4:11]
            s[:]=np.exp(s-s.max(1,keepdims=True))
            s/=s.sum(1,keepdims=True)
            mass=t[:,4:11].sum(1,keepdims=True)
            p[:,4:]*=mass
            err=p-t
            loss+=[np.abs(err[:,:4]).mean(),np.abs(err[:,4:11]).sum()/mass.sum(),np.abs(err[:,11:]).sum()/mass.sum()]
            err*=a[k]
            err[:,4:]*=5
            g=np.vstack([z.T@err,err.sum(0)])/len(k)
            g[:-1]+=.001*w[:-1]
            m=.9*m+.1*g
            v=.999*v+.001*g*g
            step+=1
            w-=rate*np.sqrt(1-.999**step)/(1-.9**step)*m/(np.sqrt(v)+1e-8)
        if epoch%3==0:print('epoch',epoch,np.round(loss/(1+len(x)//batch),4),round(time.monotonic()-start,1))
    assert np.isfinite(w).all()
    return w

if __name__=='__main__':
    w=train(*dataset())
    style=Path('models/vision-style.json').read_bytes()
    fmt=json.loads(style)
    model={k:fmt[k] for k in ('grid','dimensions','digest','encoder','ids')}
    model.update(version=1,classes=kinds,frames=5496,style=hashlib.sha256(style).hexdigest(),
                 weights=base64.b64encode(w.astype('<f2').tobytes()).decode())
    (out/'readout.json').write_text(json.dumps(model,separators=(',',':')),encoding='utf8')
    print('readout complete',round(time.monotonic()-start,1))
