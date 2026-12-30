"""Train and evaluate a reference-conditioned head with the frozen V1 split."""
import train
from train import F, OUT, SEED, HIDDEN, EPOCHS, activate
from encode import embeddings
from hashlib import sha256
from base64 import b64decode,b64encode
from collections import Counter
import json
import subprocess
import time
import numpy as np

DIR=OUT/'rag'
BGE=512


def context(t):
    path=['node','tools/mlp/context.mjs']
    docs=json.loads(subprocess.check_output(path+['--documents']))
    index=embeddings(docs,'rag/documents.npz').tolist() if docs else None
    t['raw'].astype('<f4').tofile(DIR/'queries.f32')
    test=np.unique(t['ts'])
    payload=dict(texts=t['texts'],test=test.tolist(),trainBases=sorted(t['train_bases']),
                 schema=t['schema'],mean=t['norm'][2].tolist(),scale=t['norm'][3].tolist(),documents=index)
    result=subprocess.run(path,input=json.dumps(payload,ensure_ascii=False).encode(),stdout=subprocess.PIPE,check=True)
    meta=json.loads(result.stdout)
    vectors=np.fromfile(DIR/'context.f32',dtype='<f4').reshape(-1,meta['size'])
    assert vectors.shape[0]==len(t['texts'])+len(test) and np.isfinite(vectors).all()
    assert not any(r['id'] in t['stats']['heldOutBases'] for i in t['tr'] for r in meta['trace'][i])
    return vectors[:len(t['texts'])],vectors[len(t['texts']):],meta


def augment(feat,rng):
    # Reference dropout keeps one shared MLP usable with an empty index.
    aux=feat[:,BGE+1]>1
    feat[aux,BGE+1]=1
    feat[(rng.random(len(feat))<.18)&~aux,BGE:]=0
    feat[aux,:BGE]=rng.standard_normal((aux.sum(),BGE),dtype=F)
    prepare(feat)


def prepare(feat):
    # Only a bare, exact name has no extra request to interpret.
    feat[feat[:,BGE+1]==1,:BGE]*=.20
    return feat


def training_set(t,X):
    # Auxiliary denoising task: learn to read the input format. Otherwise the
    # 54 exact names are easily memorised. Use ONE synthetic prototype per
    # family variant from train only. No target is inserted into the context
    # of any real prompt, and this task is absent at test/inference time.
    tr=t['tr']
    y=t['train_targets'][::8]
    mask=t['train_valid'][::8]
    nr=len(t['schema']['reg'])
    # Also teach the encoder to distinguish each property independently.
    # These permutations are feature reconstruction exercises only. They
    # need not be physically buildable and are never used as ship labels.
    rng=np.random.default_rng(SEED+1)
    shuffled=y.copy()
    valid=mask.copy()
    i=0
    for width in [1]*nr+[len(v) for v in t['schema']['classes'].values()]:
        order=rng.permutation(len(y))
        shuffled[:,i:i+width]=y[order,i:i+width]
        if i<nr: valid[:,i]=mask[order,i]
        i+=width
    y=np.vstack([y,shuffled])
    mask=np.vstack([mask,valid])
    aux=np.zeros((len(y),X.shape[1]),dtype=F)
    aux[:,BGE:BGE+2]=[1,2]  # training-only flag erased in augment
    aux[:,BGE+4:BGE+4+nr]=np.clip(y[:,:nr],-3,3)*2
    aux[:,BGE+4+nr:BGE+4+y.shape[1]]=y[:,nr:]*4
    t['stats']['reconstructionExamples']=len(y)
    t['stats']['permutedExamples']=len(shuffled)
    return np.vstack([X[tr],aux]),np.vstack([t['y'],y]),np.vstack([t['mask'],mask])


def load_v1(t):
    base=json.loads((OUT/'ship-mlp.json').read_bytes())
    assert all(base[k]==v for k,v in t['schema'].items())
    buf=np.frombuffer(b64decode(base['weights']),dtype='<f4')
    for a in t['norm']:
        assert np.array_equal(buf[:len(a)],a)
        buf=buf[len(a):]
    w,b,u,d=np.split(buf,np.cumsum([BGE*HIDDEN,HIDDEN,HIDDEN*base['outputs']]))
    return w.reshape(BGE,HIDDEN),b,u.reshape(HIDDEN,-1),d


def forward(x,params):
    w,b,u,d=params
    return activate(x@w+b)@u+d


def evaluate(t,ids,scores):
    """No geometry repair or instruction overrides enter any score."""
    schema=t['schema']
    reg,cats=schema['reg'],schema['classes']
    labels=t['labels']
    _,_,center,scale=t['norm']
    ref=t['ref']
    y=t['values'][ref]
    pos=len(reg)
    err=abs(scores[:,:pos]*scale+center-y)
    hit={}
    rig=np.ones(len(scores),dtype=bool)
    for name,opts in cats.items():
        guessed=scores[:,pos:pos+len(opts)].argmax(axis=1)
        actual=[labels[i][name] for i in ref]
        hit[name]=np.array([np.nan if v is None else float(opts[j]==v) for j,v in zip(guessed,actual)])
        if name=='count' or name.startswith('sail'):
            rig &= hit[name]!=0
        pos+=len(opts)
    hit['fullRig']=rig
    def subset(which):
        result=dict(pairs=int(which.sum()),prompts=len(set(t['ts'][which])))
        if not which.any():return result
        result['mae']={k:round(float(np.nanmean(err[which,j])),3) for j,k in enumerate(reg)
                       if np.isfinite(err[which,j]).any()}
        result['accuracy']={k:round(float(np.nanmean(v[which])),4) for k,v in hit.items()
                            if np.isfinite(v[which]).any()}
        return result
    return {key:subset(mask) for key,mask in ids.items()}


def main():
    start=time.perf_counter()
    DIR.mkdir(exist_ok=True)
    t=train.data(include_table=True)
    base=load_v1(t)
    trace,blind,meta=context(t)
    schema=dict(t['schema'],version=2,inputs=BGE+meta['size'],hidden=320,features=meta['featureVersion'])
    X=np.concatenate([t['x'],trace],axis=1)
    tr=t['tr']
    test,reverse=np.unique(t['ts'],return_inverse=True)
    def kind(i):
        refs=meta['trace'][i]
        return 'multiple' if len(refs)>1 else refs[0]['kind'] if refs else 'empty'
    coverage={k:dict(Counter(map(kind,indices))) for k,indices in [('train',tr),('test',test)]}
    print('Retrieval:',coverage,flush=True)
    tick=time.perf_counter()
    params=train.fit(*training_set(t,X),schema,augment=augment,initial=base)
    elapsed=time.perf_counter()-tick
    evaluation={
        'v1':forward(t['x'][test],base),
        'v2':forward(prepare(X[test]),params),
        'v2NoReference':forward(np.concatenate([t['x'][test],np.zeros_like(blind)],axis=1),params),
        'v2RestrictedIndex':forward(prepare(np.concatenate([t['x'][test],blind],axis=1)),params)
    }
    groups={'all':np.ones(len(t['ts']),dtype=bool)}
    for k in ['exact','alias','multiple','semantic','empty']:
        groups[k]=np.array([kind(i)==k for i in t['ts']])
    groups['hybrid']=np.array([t['rows'][r]['scenario']=='hybrid' for r in t['ref']])
    reports={key:evaluate(t,groups,val[reverse]) for key,val in evaluation.items()}
    stats=dict(t['stats'],seed=SEED,epochs=EPOCHS,referenceDropout=.18,
               features=schema['features'],neurons=[schema['inputs'],schema['hidden'],schema['outputs']],
               parameters=sum(p.size for p in params),coverage=coverage,reports=reports,
               preprocessingSeconds=round(tick-start,3),trainingSeconds=round(elapsed,3))
    fixtures=[]
    for k in ['exact','alias','multiple','semantic','empty']:
        for j in [j for j,i in enumerate(test) if kind(i)==k][:6]:
            i=test[j]
            fixtures.append(dict(text=t['texts'][i],vector=t['raw'][i].tolist(),refs=meta['trace'][i],
                scores=evaluation['v2'][j].tolist(),without=evaluation['v2NoReference'][j].tolist()))
    (DIR/'fixtures.json').write_text(json.dumps(fixtures,ensure_ascii=False),encoding='utf8')
    mu,sd,ym,ys=t['norm']
    tensors=[mu,sd,ym,ys,*params]
    assert all(np.isfinite(a).all() for a in tensors)
    schema['weights']=b64encode(b''.join(a.astype('<f4').tobytes() for a in tensors)).decode()
    model=json.dumps(schema,separators=(',',':')).encode()
    stats.update(modelBytes=len(model),modelSHA256=sha256(model).hexdigest(),
                 v1SHA256=sha256((OUT/'ship-mlp.json').read_bytes()).hexdigest(),
                 datasetSHA256=sha256((OUT/'dataset.jsonl').read_bytes()).hexdigest())
    (DIR/'ship-mlp-v2.json').write_bytes(model)
    (DIR/'training.json').write_text(json.dumps(stats,indent=2,ensure_ascii=False),encoding='utf8')
    print(stats['neurons'],stats['modelBytes'],'bytes',stats['trainingSeconds'],'s')
    for k,v in reports.items():
        print(k, 'length MAE',v['all']['mae']['length'],'mast', v['all']['accuracy']['count'],
              'rig',v['all']['accuracy']['fullRig'],'name rig',v['exact']['accuracy']['fullRig'])


if __name__=='__main__':
    main()
