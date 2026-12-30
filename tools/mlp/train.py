"""Fit the local text-to-ship head. Run at repository root after generate.mjs."""
import os
os.environ['OPENBLAS_NUM_THREADS'] = '2'
os.environ['OMP_NUM_THREADS'] = '2'

import json
import time
from base64 import b64encode
from hashlib import sha256
from collections import Counter
import numpy as np
from encode import OUT, MODEL_ID, embeddings

SEED, HIDDEN, EPOCHS, BATCH = 1427, 192, 52, 128
RNG = np.random.default_rng(SEED)
F = np.float32
HULL = 'peak stern entry waist mid bow tail draft round tuck rake rocker'.split()
DECK = 'aft raised fore forward sprit ports walk crest wings battery stacks tender'.split()


def targets(p):
    d, r, a = p['deck'], p['rig'], p['paint']
    m = r['masts']
    # Direct geometric outputs. Continuous values with no structural meaning
    # for this example are masked rather than taught to the net as zero.
    y = dict(length=p['length'], aspect=p['length']/p['beam'])
    y.update({'mix'+str(i):x for i,x in enumerate(p['hullMix'])})
    y.update({'hull.'+k:p['hull'][k] for k in HULL})
    y.update({'deck.'+k:d.get(k) for k in DECK})
    y['deck.oars'] = d['oars'] or None
    for key in ['ram','relief','bulwark','sweepSpan','neck']:
        y['deck.'+key] = d.get(key) or None
    y.update({'rig.'+k:r.get(k) if m else None for k in ['puff','yaw','sweep']})
    c = dict(count=len(m), rowing=int(d['oars']>0), ram=int(bool(d.get('ram'))),
             bulwark=int(bool(d.get('bulwark'))), neck=int(bool(d.get('neck'))),
             lattice=d.get('lattice',0), thwarts=d.get('thwarts',0))
    c.update({'deck.'+k:d[k] for k in ['outfit','guns','gallery','cargo','decor','beak','cabin','shields']})
    c.update({'rig.'+k:r[k] if m else None for k in ['jib','sprit','flags']})
    c['paint.trim'] = a['trim']
    c['paint.wood'] = a['wood']
    for k in ['sail','emblem','border']:
        c['paint.'+k] = a[k] if m else None
    for i in range(5):
        mast = m[i] if i<len(m) else None
        for key in ('x','h','w','rake'):
            value = mast[key] if mast else None
            if mast and key=='x':
                # Learn the deviation from equal spacing. A count change can
                # then be applied without sorting or swapping sail assignments.
                value -= 50 if len(m)==1 else 17 + 64*i/(len(m)-1)
            y['m'+str(i)+'.'+key] = value
        c['sail'+str(i)] = mast['sail'] if mast else None
    return y,c


def data(*, include_table=False):
    rows = [json.loads(line) for line in (OUT/'dataset.jsonl').read_text(encoding='utf8').splitlines()]
    train_bases = {r['base'] for r in rows if r['split']=='train'}
    test_bases = {r['base'] for r in rows if r['split']=='test'}
    assert train_bases and test_bases and not train_bases & test_bases
    assert all(r['split'] in ('train','test') and (r['split']!='train' or r.get('donor') not in test_bases) for r in rows)
    texts = sorted({t for r in rows for t in r['texts']})
    ids = {t:i for i,t in enumerate(texts)}
    indices = np.array([ids[t] for r in rows for t in r['texts']])
    source = np.array([i for i,r in enumerate(rows) for t in r['texts']])
    is_train = np.array([r['split']=='train' for r in rows])
    tr = np.unique(indices[is_train[source]])
    keep = ~is_train[source] & ~np.isin(indices,tr)
    ts = indices[keep]
    ref = source[keep]
    assert len(ts)>0
    print(len(rows), 'plans;',len(indices),'labels;',len(tr),'train prompts;',len(set(ts)),'unseen prompts',flush=True)
    raw = embeddings(texts)
    mu = raw[tr].mean(axis=0)
    sd = np.maximum(raw[tr].std(axis=0),1e-4)
    x = (raw-mu)/sd
    y,c = zip(*(targets(r['plan']) for r in rows))
    # The split is by base ship, before fitting any statistics or label vocab.
    # Unknown test classes count as misses.
    reg = [k for k in y[0] if any(a[k]!=None for a,b in zip(y,is_train) if b)]
    cats = {k:sorted({a[k] for a,b in zip(c,is_train) if b and a[k]!=None}) for k in c[0]}
    cats = {k:v for k,v in cats.items() if v}
    values = np.array([[a[k] for k in reg] for a in y],dtype=F)
    ym = np.nanmean(values[is_train],axis=0)
    ys = np.maximum(np.nanstd(values[is_train],axis=0),.01)
    labels = np.nan_to_num((values-ym)/ys)
    valid = np.isfinite(values).astype(F)
    sizes = [len(v) for v in cats.values()]
    number = len(reg)+sum(sizes)
    z = np.zeros((len(rows),number),dtype=F)
    z[:,:len(reg)] = labels
    start = len(reg)
    for key,v in cats.items():
        lookup = {v0:i for i,v0 in enumerate(v)}
        for j,a in enumerate(c):
            if a[key] in lookup:
                z[j,start+lookup[a[key]]] = 1
        start += len(v)
    # Repeated captions have identical inputs. Average label distributions
    # within each distinct text, using the conditional mean for masked MSE.
    total = np.zeros((len(texts),number),dtype=F)
    mask = np.zeros((len(texts),len(reg)),dtype=F)
    freq = np.bincount(indices, minlength=len(texts))
    np.add.at(total,indices,z[source])
    np.add.at(mask,indices,valid[source])
    total[:,:len(reg)] /= np.maximum(mask,1)
    total[:,len(reg):] /= freq[:,None]
    mask /= freq[:,None]
    schema = dict(version=1,encoder=MODEL_ID,hidden=HIDDEN,inputs=512,outputs=number,reg=reg,classes=cats)
    stats = dict(trainBases=len(train_bases),heldOutBases=sorted(test_bases),plans=len(rows),
                 trainPlans=int(is_train.sum()),pairs=len(indices),uniqueTexts=len(texts),trainTexts=len(tr),
                 testTexts=len(set(ts)),testPairs=len(ts),excludedTestPairs=int((~is_train[source]).sum()-len(ts)),
                 scenarios=dict(Counter(r['scenario'] for r in rows)))
    if include_table:
        return dict(texts=texts, raw=raw, x=x, tr=tr, ts=ts, ref=ref, rows=rows,
                    y=total[tr], mask=mask[tr], norm=(mu,sd,ym,ys), schema=schema, stats=stats,
                    labels=c, values=values, train_bases=train_bases,
                    train_targets=z[is_train],train_valid=valid[is_train])
    def evaluate(params):
        w,b,u,d=params
        unique, reverse = np.unique(ts, return_inverse=True)
        pred = (activate(x[unique]@w+b)@u+d)[reverse]
        errors,base = {},{}
        for j,k in enumerate(reg):
            truth = values[ref,j]
            if not np.isfinite(truth).any(): continue
            errors[k] = round(float(np.nanmean(abs(pred[:,j]*ys[j]+ym[j]-truth))),3)
            base[k] = round(float(np.nanmean(abs(ym[j]-truth))),3)
        acc,majority = {},{}
        pos=len(reg)
        for k,v in cats.items():
            common=v[z[is_train,pos:pos+len(v)].sum(axis=0).argmax()]
            guessed=pred[:,pos:pos+len(v)].argmax(axis=1)
            truth=[(v[j],c[idx][k]) for idx,j in zip(ref,guessed) if c[idx][k]!=None]
            if truth:
                acc[k]=round(sum(a==b for a,b in truth)/len(truth),4)
                majority[k]=round(sum(common==b for _,b in truth)/len(truth),4)
            pos+=len(v)
        stats.update(mae=errors,meanBaselineMAE=base,accuracy=acc,majorityAccuracy=majority)
        # A few held-out vector fixtures for independent JS inference checks.
        fixtures=[]
        for j,i in enumerate(unique[::max(1,len(unique)//12)][:12]):
            fixtures.append(dict(text=texts[i],vector=raw[i].tolist(),scores=(activate(x[i]@w+b)@u+d).tolist()))
        (OUT/'fixtures.json').write_text(json.dumps(fixtures,ensure_ascii=False),encoding='utf8')
    return x[tr], total[tr], mask[tr], (mu,sd,ym,ys), schema, stats, evaluate


def activate(a):
    return np.maximum(a,.05*a)


def fit(x,y,mask,schema,*,augment=None,initial=None):
    dim,width = schema['outputs'],schema['hidden']
    def weights(n,k,scale):
        return (RNG.standard_normal((n,k))*scale/np.sqrt(n)).astype(F)
    params = [weights(x.shape[1],width,1.4),np.zeros(width,F),weights(width,dim,.5),np.zeros(dim,F)]
    if initial is not None:
        # Warm-start the text features. The wider hidden layer learns both
        # modalities and all parameters remain trainable.
        w0,b0,u0,d0=initial
        params[0][:len(w0),:len(b0)]=w0
        params[1][:len(b0)]=b0
        params[2][:len(b0)]=u0
        params[3][:]=d0
    m = [np.zeros_like(v) for v in params]
    v = [np.zeros_like(v) for v in params]
    reg = schema['reg']
    nr = len(reg)
    importance = np.array([.72 if k in ('length','aspect','hull.mid','hull.draft','deck.raised') else .25 for k in reg],F)
    cats = schema['classes']
    sizes = [len(a) for a in cats.values()]
    starts = np.cumsum([0]+sizes[:-1])
    index = np.repeat(np.arange(len(sizes)),sizes)
    class_weights = np.array([2.4 if k in ('count','rowing','deck.guns','deck.outfit','sail0') else 1 for k in cats],F)[index]
    # One softmax per categorical property, no loss for a missing mast.
    support = np.add.reduceat(y[:,nr:],starts,axis=1)
    step=0
    for epoch in range(EPOCHS):
        lr=.00015+.00105*(1+np.cos(epoch*np.pi/EPOCHS))
        order = RNG.permutation(len(x))
        for offset in range(0,len(x),BATCH):
            ids = order[offset:offset+BATCH]
            w,b,u,d=params
            feat=x[ids]
            if augment is not None:
                augment(feat,RNG)
            hidden=feat@w+b
            drop=(RNG.random(hidden.shape,dtype=F)>.12).astype(F)/.88
            h=activate(hidden)*drop
            scores=h@u+d
            grad=scores-y[ids]
            grad[:,:nr]*=mask[ids]*importance
            logits=scores[:,nr:]
            logits-=np.maximum.reduceat(logits,starts,axis=1)[:,index]
            exp=np.exp(logits)
            prob=exp/np.add.reduceat(exp,starts,axis=1)[:,index]
            grad[:,nr:]=(prob*support[ids][:,index]-y[ids,nr:])*class_weights
            grad/=len(ids)
            dh=(grad@u.T)*drop*np.where(hidden>0,F(1),F(.05))
            step+=1
            for p,a,q,g in zip(params,m,v,[feat.T@dh,dh.sum(0),h.T@grad,grad.sum(0)]):
                a*=.9
                a+=.1*g
                q*=.999
                q+=.001*g*g
                p*=1-lr*.012
                p-=lr*(a/(1-.9**step))/(np.sqrt(q/(1-.999**step))+1e-8)
        if epoch%10==0 or epoch==EPOCHS-1:
            print('epoch',epoch+1,'/',EPOCHS,flush=True)
    return params


def main():
    start=time.perf_counter()
    x,y,mask,norm,schema,stats,evaluate=data()
    t=time.perf_counter()
    params=fit(x,y,mask,schema)
    stats.update(seed=SEED,epochs=EPOCHS,regressions=len(schema['reg']),categories=len(schema['classes']),
                 neurons=[512,HIDDEN,schema['outputs']],parameters=sum(a.size for a in params),
                 preprocessingSeconds=round(t-start,2),trainingSeconds=round(time.perf_counter()-t,2))
    evaluate(params)
    tensors=[*norm,*params]
    assert all(np.isfinite(t).all() for t in tensors)
    schema['weights']=b64encode(b''.join(a.astype('<f4').tobytes() for a in tensors)).decode()
    model=json.dumps(schema,separators=(',',':')).encode()
    stats.update(modelBytes=len(model),modelSHA256=sha256(model).hexdigest(),
                 datasetSHA256=sha256((OUT/'dataset.jsonl').read_bytes()).hexdigest())
    (OUT/'ship-mlp.json').write_bytes(model)
    (OUT/'training.json').write_text(json.dumps(stats,indent=2,ensure_ascii=False),encoding='utf8')
    print(stats['neurons'], stats['modelBytes'], 'bytes', stats['trainingSeconds'], 'seconds')
    print('Test MAE (m)',stats['mae']['length'],'accuracy',stats['accuracy'])


if __name__=='__main__':
    main()
