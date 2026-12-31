"""Train the local image heads. No screenshots, prompts or user uploads are used."""
import os
os.environ['OPENBLAS_NUM_THREADS'] = '2'
import base64, json, hashlib, sys
from pathlib import Path
from collections import Counter
import numpy as np
from embed import root, load_frames, vectors, encoder

rng = np.random.default_rng(279)
data = load_frames()
if '--base' in sys.argv:
    data = [f for f in data if f['seed']<8000]
assert len(data)==(2816 if '--base' in sys.argv else 4352), 'missing training renders'
splits = {key: np.array([i for i,f in enumerate(data) if f['split']==key])
          for key in ['gallery','train','val','test']}
g,tr,va,te = splits.values()
assert all(len(i)>0 for i in splits.values())
assert len({(f['seed'],f['split']) for f in data}) == len({f['seed'] for f in data})
assert all(f['seed']!=311 for f in data)
ids = list(dict.fromkeys(data[i]['id'] for i in g))
views = len(g)//len(ids)
assert [data[i]['id'] for i in g] == [key for key in ids for _ in range(views)]
print('splits',Counter(f['split'] for f in data),len(ids),'cards')
vec = vectors(data)
assert np.isfinite(vec).all()
meta = dict(version=1,encoder='Xenova/dinov2-small',ids=ids,dimensions=384,
            digest=hashlib.sha256(encoder.read_bytes()).hexdigest())
def b64(a):
    return base64.b64encode(a.tobytes()).decode('ascii')
def save(name,content):
    Path('models/'+name+'.json').write_text(json.dumps({**meta,**content},separators=(',',':'),allow_nan=False)+'\n',encoding='utf8')

# A card gets one vote, independently of how many camera views resemble the query.
def unit(v):
    return v / np.linalg.norm(v,axis=1,keepdims=True)
def softmax(v):
    s=np.exp(v-v.max(1,keepdims=True))
    return s/s.sum(1,keepdims=True)
gallery = np.round(vec[g]*127/abs(vec[g]).max(1,keepdims=True)).astype('i1')
sim = (vec @ unit(gallery.astype('f')).T).reshape(len(data),len(ids),views).max(2)
top = np.argsort(-sim,axis=1,kind='stable')[:,:3]
s = np.take_along_axis(sim,top,1)
w = softmax((s-s[:,:1])*55)

sails=['gaff','lateen','lug','square1','square2','square3','square4']
classes = {'card':ids,'count':list(range(6)), **{'sail'+str(i):sails for i in range(5)},
           'rowing':[0,1],'guns':[0,1,2,3],'color':['ivory','red','blue','gold','grey'],
           'view':['side','oblique','end','high']}
palette = {'#a33930':'red','#a82c25':'red','#4c687a':'blue','#245682':'blue',
           '#d9af5e':'gold','#edc25b':'gold','#9d9c95':'grey'}
# Regress proportions, not absolute metres. Hidden dimensions are left to the builder.
reg = ['aspect','height','width','raised','forward']
tolerances = [.45,10,7,12,12]
def target(f):
    p=f['plan']
    m=p['rig']['masts']
    view='high' if f['el']>31 else 'side' if abs(f['az'])<25 else 'end' if abs(f['az'])>67 else 'oblique'
    labs = [f['id'],len(m)]+[m[i]['sail'] if i<len(m) else None for i in range(5)]
    labs.extend([int(p['deck']['oars']>0),p['deck']['guns'],palette.get(p['paint']['sail'],'ivory') if m else None,view])
    nums=[p['length']/p['beam'],max((a['h'] for a in m),default=np.nan),
          max((a['w'] for a in m),default=np.nan),p['deck']['raised'],p['deck']['forward']]
    return [k.index(v) if v is not None else -1 for k,v in zip(classes.values(),labs)], nums
labels,nums=map(np.array,zip(*(target(f) for f in data)))
avg=np.nanmean(nums[tr],0)
std=np.maximum(1,np.nanstd(nums[tr],0))
yreg=(nums-avg)/std
sizes=list(map(len,classes.values()))
offsets=np.cumsum([0]+sizes)
groups=[slice(a,b) for a,b in zip(offsets,offsets[1:])]
yclass=np.zeros((len(data),offsets[-1]),'f')
for j,sl in enumerate(groups):
    mask=labels[:,j]>=0
    yclass[mask,sl]=np.eye(sizes[j])[labels[mask,j]]

# Top-three weighted card properties. Neither filenames nor the correct ID are inputs.
centres=g[::views]
props=np.column_stack([yclass[centres,offsets[1]:offsets[-2]]*5,
                       np.nan_to_num(yreg[centres])*2]).astype('f')
context=(props[top]*w[:,:,None]).sum(1)
mean=vec[tr].mean(0)
scale=vec[tr].std(0).clip(.002)
x=np.column_stack([(vec-mean)/scale,context]).astype('f')
hidden=224
outputs=offsets[-1]+len(reg)
def init(a,b):
    return rng.normal(0,(1.5/a)**.5,(a,b)).astype('f')
params=[init(x.shape[1],hidden),np.zeros(hidden,'f'),init(hidden,outputs),np.zeros(outputs,'f')]
opt=[(np.zeros_like(p),np.zeros_like(p)) for p in params]
step=0
def forward(inp):
    h=inp@params[0]+params[1]
    return np.maximum(h,.05*h), h>0
def predict(t):
    return forward(x[t])[0]@params[2]+params[3]
def train(indices,lr):
    global step
    step+=1
    xx=x[indices].copy()
    xx[rng.random(len(xx))<.25,384:]=0
    h,pos=forward(xx)
    mask=(rng.random(h.shape)>.22).astype('f')/.78
    act=h*mask
    logits=act@params[2]+params[3]
    dl=np.empty_like(logits)
    for j,sl in enumerate(groups):
        grad=softmax(logits[:,sl])-yclass[indices,sl]
        grad[labels[indices,j]<0]=0
        dl[:,sl]=grad*[1.7,1.4,1,1,1,1,1,.85,.8,1,.65][j]
    dl[:,offsets[-1]:]=np.nan_to_num(logits[:,offsets[-1]:]-yreg[indices]).clip(-1,1)*.34
    dl/=len(indices)
    dh=(dl@params[2].T)*mask
    dh[~pos]*=.05
    grads=[xx.T@dh,dh.sum(0),act.T@dl,dl.sum(0)]
    for p,(m,v),a in zip(params,opt,grads):
        m*=.9
        m+=a*.1
        v*=.999
        v+=a*a*.001
        p-=lr*((1-.999**step)**.5/(1-.9**step))*m/(np.sqrt(v)+1e-8)

best=np.inf
for epoch in range(56):
    order=rng.permutation(tr)
    for batch in range(0,len(order),64):
        train(order[batch:batch+64],.0025*(1+np.cos(epoch*np.pi/56))/2+.00012)
    logits=predict(va)
    loss=-sum((np.log(softmax(logits[:,sl])+1e-9)*yclass[va,sl]).sum()/len(va) for sl in groups)
    if loss<best:
        best,best_epoch,weights=loss,epoch,[p.copy() for p in params]
params=weights
print('epoch',best_epoch+1,'validation loss',round(float(best),3))

# Select temperature on validation only. Card posterior is a product of visual and MLP evidence.
def nll(p,y):
    return -np.log(p[np.arange(len(y)),y]+1e-10).mean()
temperatures={}
for j,(key,sl) in enumerate(zip(classes,groups)):
    active=va[labels[va,j]>=0]
    y=labels[active,j]
    z=predict(active)[:,sl]
    gains=[0,20,40,60,80,100] if j==0 else [0]
    best,t,extra=min((nll(softmax(z/temp+sim[active]*gain) if j==0 else softmax(z/temp),y),temp,gain)
                     for temp in [.55,.7,.85,1,1.2,1.5,1.8,2.2,2.8,3.6,5] for gain in gains)
    if j==0: prior=extra
    temperatures[key]=t
z=predict(va)[:,offsets[-1]:]*std+avg
reg_conf=[float(np.mean(abs(z[:,i]-nums[va,i])[np.isfinite(nums[va,i])]<tol)) for i,tol in enumerate(tolerances)]
print('calibration',temperatures,prior,'regression',np.round(reg_conf,2))
save('vision-index',dict(views=views,rows=b64(gallery)))
save('vision-mlp',dict(hidden=hidden,classes=classes,reg=reg,context=props.shape[1],temps=temperatures,
     prior=prior,quality=float(np.quantile(s[va,0],.05)),tolerances=tolerances,reliability=reg_conf,
     weights=b64(np.concatenate([a.ravel() for a in [mean,scale,props,avg,std,*params]]).astype('<f4'))))
# Save only held-out vectors for replay through the actual JS decoder and builder.
test_logits=predict(te)
report=[]
for i,k in enumerate(te):
    pred={key:int(test_logits[i,sl].argmax()) for key,sl in zip(classes,groups)}
    report.append(dict(file=data[k]['file'],vector=b64(vec[k].astype('<f4')),retrieved=ids[top[k,0]],raw=pred))
(root/'test.json').write_text(json.dumps(report),encoding='utf8')
