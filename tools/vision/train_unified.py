"""Joint ship/region classifier on frozen DINO features. No test features used."""
import os
os.environ['OPENBLAS_NUM_THREADS'] = '3'
import argparse
import base64
import hashlib
import json
import time
from pathlib import Path
import numpy as np
from patches import root, frames, source, encoder
from train_rig import anchors, grid, interpolate, locations, centres

model_dir = Path('models')
out = root/'unified'
index = json.loads((model_dir/'vision-index.json').read_text())
ids = index['ids']
sails = ['gaff','lateen','lug','square1','square2','square3','square4']
classes = dict(card=ids,count=list(range(6)), **{'sail'+str(i):sails for i in range(5)},
               rowing=[0,1],guns=[0,1,2,3],color=['ivory','red','blue','gold','grey'],
               view=['side','oblique','end','high'])
reg = ['aspect','height','width','raised','forward']
tol = [.45,10,7,12,12]
palette = {'#a33930':'red','#a82c25':'red','#4c687a':'blue','#245682':'blue',
           '#d9af5e':'gold','#edc25b':'gold','#9d9c95':'grey'}
offsets = np.cumsum([0]+[len(c) for c in classes.values()])
groups = [slice(a,b) for a,b in zip(offsets,offsets[1:])]
continuous = slice(offsets[-1],offsets[-1]+len(reg))
focus = slice(continuous.stop,continuous.stop+len(sails))

def targets(f):
    p = f['plan']
    m = p['rig']['masts']
    az = abs((f['az']+90)%180-90)
    view = 'high' if f['el']>31 else 'side' if az<25 else 'end' if az>67 else 'oblique'
    values = [f['id'],len(m)]+[m[i]['sail'] if i<len(m) else None for i in range(5)]
    values += [int(p['deck']['oars']>0),p['deck']['guns'],palette.get(p['paint']['sail'],'ivory') if m else None,view]
    numbers = [p['length']/p['beam'],max((a['h'] for a in m),default=np.nan),
               max((a['w'] for a in m),default=np.nan),p['deck']['raised'],p['deck']['forward']]
    return [k.index(v) if v is not None else -1 for k,v in zip(classes.values(),values)],numbers

def softmax(x):
    e = np.exp(x-x.max(1,keepdims=True))
    return e/e.sum(1,keepdims=True)

def moments(x):
    return x.mean(0),x.std(0).clip(.001)

def load_data(dataset_name):
    # Read labels for the fixed retrieval gallery, but no gallery examples
    # contribute training rows or normalization statistics.
    data = frames(root)
    gallery = [f for f in data if f['split']=='gallery'][::index['views']]
    assert [f['id'] for f in gallery]==ids
    old = frames(root/'rig')
    assert len(data)==4352 and len(old)==2200
    buckets = [(root,data),(root/'rig',old)]
    extras = {'base':[], 'pairs':[('pairs',2640)], 'all':[('pairs',2640),('variants',1536)]}
    for group,size in extras[dataset_name]:
        extra = frames(out/group)
        assert len(extra)==size and all(f['split']=='train' for f in extra)
        assert {f['seed'] for f in extra}.isdisjoint(f['seed'] for _,records in buckets for f in records)
        buckets.append((out/group,extra))
    rows = [(folder,f) for folder,records in buckets for f in records if f['split'] in ('train','val')]
    train_seeds = {f['seed'] for _,f in rows if f['split']=='train'}
    assert not train_seeds.intersection({f['seed'] for f in data+old if f['split']!='train'}|{311,18131,39821})
    assert hashlib.sha256(encoder.read_bytes()).hexdigest()==index['digest']==(root/'tokens/encoder.sha256').read_text().strip()
    return gallery,rows

def patches(path):
    a = np.load(path).astype('f')
    return a/np.linalg.norm(a,axis=1,keepdims=True).clip(1e-8)

def descriptors(rows):
    # Only the small 4x4 projection grid is kept, not the full collection
    # of 16x16 tokens. The extra read fits comfortably on 16 GB machines.
    paths = [source(folder/f['file']) for folder,f in rows]
    assert all(p.exists() for p in paths), 'Missing patch cache. Run patches.py first.'
    training = np.array([f['split']=='train' for _,f in rows])
    assert {p for i,p in enumerate(paths) if training[i]}.isdisjoint(p for i,p in enumerate(paths) if not training[i])
    table = np.stack([grid(patches(p)) for p in paths])
    loc = [i for i,(_,f) in enumerate(rows) if training[i] and 'boxes' in f]
    x = table[loc]
    y = np.stack([anchors(rows[i][1]) for i in loc])
    # A linear projection predicts mast positions, never sail classes. Fit
    # the smaller of the primal and dual ridge problems in single precision.
    X = x-x.mean(0)
    gram = X@X.T
    gram.flat[::len(loc)+1] += .22
    w = X.T@np.linalg.solve(gram,y-y.mean(0))
    b = y.mean(0)-x.mean(0)@w
    coords = (table@w+b).clip(.05,.95)
    centre = table[:,1*384:].reshape(-1,16,384).mean(1)
    # Pool at estimated centres. Only training examples get box supervision.
    pooled,owner,labels,meta,importance = [],[],[],[],[]
    for i,(_,f) in enumerate(rows):
        m = f['plan']['rig']['masts']
        if not m:continue
        t = patches(paths[i])
        pred = interpolate(coords[i],len(m))
        if training[i] and 'boxes' in f:
            pred = locations(f)*.65+pred*.35
        d = (pred[:,None,:]-centres[None,:,:])/np.array([.066,.108],dtype='f')
        pooled.extend(softmax(-.5*(d*d).sum(2))@t[1:])
        for j,mast in enumerate(m):
            owner.append(i)
            labels.append(sails.index(mast['sail']))
            importance.append(1.8 if f.get('focus')==j else 1.)
            meta.append([1.,(2*j+1)/len(m)-1.,len(m)/5.,*pred[j]])
    return dict(cls=table[:,:384].copy(),whole=centre,patch=np.asarray(pooled,'f'),
                owner=np.array(owner),labels=np.array(labels),meta=np.array(meta,'f'),
                importance=np.array(importance,'f'),loc=w,bias=b)

def dataset(gallery,rows,features):
    y,nums = map(np.array,zip(*(targets(f) for _,f in rows)))
    nums = nums.astype('f')
    tr = np.array([f['split']=='train' for _,f in rows])
    pair = np.array(['boxes' in f for _,f in rows])
    original = tr & ~pair
    avg = np.nanmean(nums[original],0)
    std = np.nanstd(nums[original],0).clip(1)
    centers,scalars = map(np.array,zip(*(targets(f) for f in gallery)))
    parts = []
    for j,c in enumerate(list(classes.values())[1:-1],1):
        a = np.zeros((len(ids),len(c)),'f')
        active = centers[:,j]>=0
        a[active,centers[active,j]]=5
        parts.append(a)
    props = np.column_stack([*parts,np.nan_to_num((scalars-avg)/std)*2]).astype('f')
    vectors = features['cls']
    table = np.frombuffer(base64.b64decode(index['rows']),'i1').astype('f').reshape(-1,384)
    table /= np.linalg.norm(table,axis=1,keepdims=True)
    sim = (vectors@table.T).reshape(len(rows),len(ids),index['views']).max(2)
    top = np.argsort(-sim,axis=1,kind='stable')[:,:3]
    scores = np.take_along_axis(sim,top,1)
    context = (props[top]*softmax(scores*55)[:,:,None]).sum(1)
    mu,scale = moments(vectors[original])
    global_input = np.column_stack([(vectors-mu)/scale,context])
    patch,whole,owner = (features[k] for k in ['patch','whole','owner'])
    pm,ps = moments(patch[tr[owner]])
    wm,ws = moments(whole[original])
    # Every query uses the same input layout, hidden matrix and output
    # matrix. A scene query sees the entire grid; mast queries retain the
    # CLS token and retrieval context but emphasize a compact neighborhood.
    x = np.column_stack([global_input,.42*(whole-wm)/ws,np.zeros((len(rows),5),'f')])
    region = np.column_stack([.24*global_input[owner],(patch-pm)/ps,features['meta']*4])
    normalizers = [mu,scale,props,avg,std,features['loc'],features['bias'],wm,ws,pm,ps]
    return x,region,y,(nums-avg)/std,tr,pair,sim,normalizers

def train(data,f,hidden,epochs,seed):
    rng = np.random.default_rng(seed)
    x,region,y,numeric,tr,pair,sim,norms = data
    owner,local = f['owner'],f['labels']
    rows = np.vstack([x,region]).astype('f')
    train = np.flatnonzero(np.concatenate([tr,tr[owner]]))
    va,vr = np.flatnonzero(~tr),np.flatnonzero(~tr[owner])
    print('images',tr.sum(),'mast queries',tr[owner].sum(),'validation',len(va),len(vr),flush=True)
    def init(a,b):
        return rng.normal(0,(1.5/a)**.5,(a,b)).astype('f')
    params = [init(x.shape[1],hidden),np.zeros(hidden,'f'),init(hidden,focus.stop),np.zeros(focus.stop,'f')]
    opt = [(np.zeros_like(p),np.zeros_like(p)) for p in params]
    step = 0
    def predict(xx):
        h = xx@params[0]+params[1]
        return np.maximum(h,.05*h)@params[2]+params[3]
    def nll(z,label):
        valid = np.flatnonzero(label>=0)
        return -np.log(softmax(z[valid])[np.arange(len(valid)),label[valid]]+1e-10).mean()
    weights = np.array([1.7,1.7,1,1,1,1,1,.85,.85,1,.55],'f')
    best = float('inf')
    for epoch in range(epochs):
        order = rng.permutation(train)
        lr = .00175*(1+np.cos(epoch*np.pi/epochs))/2+.00010
        for start in range(0,len(order),192):
            step+=1
            batch = order[start:start+192]
            scene = batch<len(x)
            si,ri = batch[scene],batch[~scene]-len(x)
            xx = rows[batch].copy()
            xx[rng.random(len(xx))<.25,384:384+norms[2].shape[1]]=0
            h = xx@params[0]+params[1]
            dropout = (rng.random(h.shape)>.24).astype('f')/.76
            act = np.maximum(h,.05*h)*dropout
            logits = act@params[2]+params[3]
            grad = np.zeros_like(logits)
            # Extra rig pairs must not swamp the original count edits.
            scale = np.where(pair[si],.36,1.).astype('f')[:,None]
            for j,sl in enumerate(groups):
                g = softmax(logits[scene,sl])
                label = y[si,j]
                g[np.arange(len(si)),label]-=1
                g[label<0]=0
                grad[scene,sl] = g*weights[j]*scale
            grad[scene,continuous] = np.nan_to_num(logits[scene,continuous]-numeric[si]).clip(-1,1)*.34*scale
            g = softmax(logits[~scene,focus])
            g[np.arange(len(ri)),local[ri]]-=1
            grad[~scene,focus] = g*f['importance'][ri,None]*1.05
            grad/=len(batch)
            dh = (grad@params[2].T)*dropout
            dh[h<0]*=.05
            for p,(m,v),g in zip(params,opt,[xx.T@dh,dh.sum(0),act.T@grad,grad.sum(0)]):
                m*=.9
                m+=.1*g
                v*=.999
                v+=.001*g*g
                p-=lr*((1-.999**step)**.5/(1-.9**step))*m/(np.sqrt(v)+1e-8)
        z = predict(x[va])
        region_logits = predict(region[vr])[:,focus]
        # Select on held-out views of both standard and single-sail edits.
        losses = [nll(z[:,sl],y[va,j]) for j,sl in enumerate(groups)]
        score = sum(losses[:2])+sum(losses[2:7])*.22+sum(losses[7:])*.45+3*nll(region_logits,local[vr])
        if score<best:
            best,best_epoch,saved = score,epoch,[p.copy() for p in params]
        if epoch%10==0:
            print('epoch',epoch+1,round(float(score),3),'local',round(float((region_logits.argmax(1)==local[vr]).mean()),4),flush=True)
    params = saved
    temps = {}
    z = predict(x[va])
    def calibrate(z,y,card=False):
        return min((nll(z/t+sim[va]*gain if card else z/t,y),t,gain)
                   for t in [.55,.7,.85,1,1.2,1.5,1.8,2.2,2.8,3.6,5]
                   for gain in ([0,10,20,40,60,80] if card else [0]))
    for j,(key,sl) in enumerate(zip(classes,groups)):
        _,temps[key],gain = calibrate(z[:,sl],y[va,j],j==0)
        if j==0:prior=gain
    _,temps['region'],_ = calibrate(predict(region[vr])[:,focus],local[vr])
    error = abs(z[:,continuous]-numeric[va])*norms[4]
    conf = [float(np.mean(col[np.isfinite(col)]<t)) for col,t in zip(error.T,tol)]
    print('selected epoch',best_epoch+1,'validation loss',round(float(best),4),'temps',temps,'prior',prior)
    vals = np.concatenate([a.ravel() for a in [*norms,*params]]).astype('<f2')
    assert np.isfinite(vals).all()
    return dict(version=2,encoder=index['encoder'],digest=index['digest'],ids=ids,classes=classes,reg=reg,
                hidden=hidden,context=norms[2].shape[1],grid=16,dimensions=384,temps=temps,
                quality=float(np.quantile(sim[va[~pair[va]]].max(1),.05)),prior=prior,
                reliability=conf,tolerances=tol,weights=base64.b64encode(vals.tobytes()).decode('ascii'))

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--data',choices=['base','pairs','all'],default='all')
    parser.add_argument('--output',type=Path,default=model_dir/'vision-unified.json')
    parser.add_argument('--epochs',type=int,default=46)
    parser.add_argument('--hidden',type=int,default=224)
    parser.add_argument('--reuse',action='store_true',help='reuse unchanged training feature cache')
    args=parser.parse_args()
    start=time.monotonic()
    out.mkdir(exist_ok=True,parents=True)
    gallery,rows=load_data(args.data)
    cache=out/('features-'+args.data+'.npz')
    key=hashlib.sha256(Path(__file__).read_bytes()+json.dumps(rows,default=str).encode()).hexdigest()
    if args.reuse and cache.exists():
        with np.load(cache) as packed:
            assert str(packed['key'])==key,'feature cache has changed; omit --reuse'
            f={k:packed[k] for k in packed.files if k!='key'}
    else:
        f=descriptors(rows)
        np.savez(cache,key=key,**f)
    print('feature preparation',round(time.monotonic()-start,1),'s',flush=True)
    model=train(dataset(gallery,rows,f),f,args.hidden,args.epochs,449)
    args.output.write_text(json.dumps(model,separators=(',',':'),allow_nan=False)+'\n',encoding='utf8')
    print('saved',args.output,'bytes',args.output.stat().st_size,'elapsed',round(time.monotonic()-start,1),'s')

if __name__=='__main__':
    main()
