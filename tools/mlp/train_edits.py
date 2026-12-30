"""Learn sparse edits on top of the frozen V2 free generator."""
import train
from train import F, OUT, EPOCHS, SEED, activate
from encode import embeddings, MODEL_ID
import numpy as np
from base64 import b64encode
from hashlib import sha256
from collections import Counter
import json
import time
import subprocess

DIR = OUT/'v3'
REG = ['lengthDelta','beamDelta','heightDelta','pairs']
KEEP = 'keep'


def targets(r,base,ids):
    # Only outputs use the paired examples' answers. The two feature slots
    # are ordered by the retriever and contain no base or donor labels.
    if r['kind']=='free':
        return [None]*len(REG),dict(source=0)
    p = r['plan']
    d = p['deck']
    m = p['rig']['masts']
    before = base['rig']['masts']
    donor = r.get('donor')
    transfer = r['kind'] if donor else KEEP
    cat = dict(source=ids.index(r['base'])+1,transfer=transfer)
    def change(a,b):
        return a if a!=b else KEEP
    if not donor:
        cat['count']=change(len(m),len(before))
        cat['sail']=m[0]['sail'] if (m and len(m)==len(before) and
            len({a['sail'] for a in m})==1 and any(a['sail']!=m[0]['sail'] for a in before)) else KEEP
        cat['cloth']=change(p['paint']['sail'],base['paint']['sail'])
        cat['guns']=change(d['guns'],base['deck']['guns'])
        cat['outfit']=change(d['outfit'],base['deck']['outfit'])
        cat['rowing']=KEEP if d['oars']==base['deck']['oars'] else ('add' if d['oars'] else 'remove')
    nums=[None]*len(REG)
    if not donor:
        for i,k in enumerate(['length','beam','height']):
            if k=='height':
                delta=(sum(a['h'] for a in m)/sum(a['h'] for a in before)-1
                       if m and len(m)==len(before) and r['kind']=='shape' else 0.)
            else:
                delta=p[k]/base[k]-1
            cat[k]=KEEP if abs(delta)<.001 else ('more' if delta>0 else 'less')
            if cat[k]!=KEEP: nums[i]=abs(delta)
        if cat['rowing']=='add': nums[3]=d['oars']
    return nums,cat


def encode_rows(rows):
    subprocess.run(['node','tools/mlp/edit-features.mjs'],check=True)
    data=json.loads((DIR/'features.json').read_text(encoding='utf8'))
    items=data['info']
    indices=np.array([i for i,a in enumerate(items) if a['split']=='train'])
    test=np.array([i for i,a in enumerate(items) if a['split']=='test'])
    assert len(test)>0 and len(indices)>0
    sentences=sorted({r['sentence'] for r in items})
    vectors=embeddings(sentences,'v3/masked.npz')
    # Keep a separate cache of original (unmasked) held-out utterances for
    # comparing all three versions with the same text and actual index. A
    # clean checkout may have no browser-generated catalog index yet.
    docs=json.loads(subprocess.check_output(['node','tools/mlp/context.mjs','--documents']))
    if docs:
        index=embeddings(docs,'rag/documents.npz')
        (DIR/'eval-index.json').write_text(json.dumps(dict(documents=docs,vectors=index.tolist())),encoding='utf8')
    prompts=sorted(r['text'] for r in rows.values() if r['split']=='test')
    original=embeddings(prompts,'v3/eval.npz')
    (DIR/'eval-text.json').write_text(json.dumps(prompts,ensure_ascii=False),encoding='utf8')
    original.astype('<f4').tofile(DIR/'eval.f32')
    lookup=dict(zip(sentences,vectors))
    extra=np.fromfile(DIR/'extra.f32',dtype='<f4').reshape(len(items),-1)
    x=np.column_stack([np.array([lookup[r['sentence']] for r in items]),extra])
    mu=x[indices].mean(0)
    sd=np.maximum(x[indices].std(0),F(.003))
    sd[512:]=np.maximum(sd[512:],F(.20))
    x=(x-mu)/sd
    # The masked head is only evaluated where a named match was found.
    np.array([lookup[r['sentence']] for r in items if r['split']=='test'],dtype='<f4').tofile(DIR/'masked-test.f32')
    t=[targets(rows[a['text']],data['trainCards'][rows[a['text']]['base']],a['ids'])
       if a['kind']!='free' else targets(a,None,None) for a in (items[j] for j in indices)]
    nums,cats=zip(*t)
    classes={k:sorted({c[k] for c in cats if k in c},key=str) for k in sorted(set().union(*cats))}
    arr=np.array(nums,dtype=F)
    mask=np.isfinite(arr).astype(F)
    center=np.nanmean(arr,0)
    scale=np.maximum(np.nanstd(arr,0),.01)
    assert np.isfinite(center).all(), 'Missing training support for a continuous edit'
    y=[np.nan_to_num((arr-center)/scale)]
    for k,values in classes.items():
        y.append(np.array([[float(c.get(k)==v) for v in values] for c in cats],dtype=F))
    y=np.column_stack(y)
    schema=dict(version=3,features=data['inputRevision'],encoder=MODEL_ID,reg=REG,classes=classes,
                inputs=x.shape[1],hidden=128,outputs=y.shape[1])
    stats=dict(positiveTrain=sum(a['kind']!='free' and a['split']=='train' for a in items),
               train=len(indices),matchedTest=len(test),test=len(prompts),maskedTexts=len(sentences),
               missed=len(data['missed']),trainKinds=dict(Counter(items[i]['kind'] for i in indices)),
               trainCards=len(data['trainCards']))
    return x,indices,test,y,mask,[mu,sd,center,scale],schema,stats,items


def main():
    start=time.perf_counter()
    rows={a['text']:a for a in map(json.loads,(DIR/'edits.jsonl').read_text(encoding='utf8').splitlines())}
    x,indices,test,y,mask,norm,schema,stats,items=encode_rows(rows)
    tick=time.perf_counter()
    print('Train',stats,flush=True)
    params=train.fit(x[indices],y,mask,schema)
    w,b,u,d=params
    logits=activate(x[test]@w+b)@u+d
    fixtures=[dict(i=int(j),scores=logits[j].tolist()) for j in range(0,len(test),max(1,len(test)//24))]
    (DIR/'fixtures.json').write_text(json.dumps(fixtures),encoding='utf8')
    assert all(np.isfinite(a).all() for a in norm+params)
    schema['weights']=b64encode(b''.join(a.astype('<f4').tobytes() for a in norm+params)).decode()
    model=json.dumps(schema,separators=(',',':')).encode()
    stats.update(seed=SEED,epochs=EPOCHS,neurons=[schema[k] for k in ['inputs','hidden','outputs']],
                 parameters=sum(a.size for a in params),preprocessSeconds=round(tick-start,3),
                 seconds=round(time.perf_counter()-tick,3),modelBytes=len(model),
                 datasetSHA256=sha256((DIR/'edits.jsonl').read_bytes()).hexdigest(),
                 modelSHA256=sha256(model).hexdigest(),v2SHA256=sha256((OUT/'rag/ship-mlp-v2.json').read_bytes()).hexdigest())
    (DIR/'ship-mlp-v3.json').write_bytes(model)
    (DIR/'training.json').write_text(json.dumps(stats,indent=2,ensure_ascii=False),encoding='utf8')
    print(stats['neurons'],stats['seconds'],'seconds',len(model),'bytes')


if __name__=='__main__':
    main()
