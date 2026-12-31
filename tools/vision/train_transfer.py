"""Train a shared V2 network while preserving the original whole-ship predictions."""
from train_unified import (np, hashlib, json, base64, out, model_dir, load_data,
                           dataset, classes, softmax, continuous, time, Path)
import train_unified


def train():
    start = time.monotonic()
    gallery, rows = load_data('all')
    key = hashlib.sha256(Path(train_unified.__file__).read_bytes()+json.dumps(rows,default=str).encode()).hexdigest()
    with np.load(out/'features-all.npz') as packed:
        assert str(packed['key']) == key, 'Run the standard V2 training first'
        f = {k:packed[k] for k in packed.files if k!='key'}
    model = json.loads((model_dir/'vision-mlp.json').read_text())
    assert model['classes']==classes and model['digest']==train_unified.index['digest']
    h, c, m = model['hidden'], model['context'], continuous.stop
    weights = np.frombuffer(base64.b64decode(model['weights']),'<f4')
    start_w = 2*384+c*len(classes['card'])+2*len(model['reg'])
    a,b,d = start_w+(384+c)*h, start_w+(384+c)*h+h, start_w+(384+c)*h+h+h*m
    w, bias, u, base = weights[start_w:a].reshape(-1,h), weights[a:b], weights[b:d].reshape(h,m), weights[d:]
    assert len(base)==m
    _, region, _, _, mask, _, sim, norms = dataset(gallery,rows,f)
    props = weights[768:start_w-2*len(model['reg'])].reshape(-1,c)
    top = np.argsort(-sim,axis=1,kind='stable')[:,:3]
    context = (props[top]*softmax(np.take_along_axis(sim,top,1)*55)[:,:,None]).sum(1)
    owner, labels = f['owner'], f['labels']
    train, val = [np.flatnonzero(mask[owner]==flag) for flag in (True,False)]
    # Keep the inherited input rows, bias and scene columns fixed. The shared
    # hidden layer combines them with the new patch rows on each mast query.
    # Precompute only the constant contribution to the pre-activation.
    region[:,:384] = .24*((f['cls']-weights[:384])/weights[384:768])[owner]
    region[:,384:384+c] = .24*context[owner]
    constant = region[:,:384+c]@w+bias
    x = region[:,384+c:]
    rng = np.random.default_rng(449)
    def init(i,j):
        return rng.normal(0,(1.5/i)**.5,(i,j)).astype('f')
    params = [init(x.shape[1],h),init(h,len(classes['sail0'])),np.zeros(len(classes['sail0']),'f')]
    opt = [(np.zeros_like(p),np.zeros_like(p)) for p in params]
    step, best = 0, float('inf')
    for epoch in range(46):
        order = rng.permutation(train)
        lr = .00175*(1+np.cos(epoch*np.pi/46))/2+.0001
        for start_i in range(0,len(order),192):
            step+=1
            ix = order[start_i:start_i+192]
            z = constant[ix]+x[ix]@params[0]
            dropout = (rng.random(z.shape)>.24).astype('f')/.76
            act = np.maximum(.05*z,z)*dropout
            g = softmax(act@params[1]+params[2])
            g[np.arange(len(ix)),labels[ix]]-=1
            g*=f['importance'][ix,None]/len(ix)
            dh = (g@params[1].T)*dropout
            dh[z<0]*=.05
            for p,(mo,var),grad in zip(params,opt,[x[ix].T@dh,act.T@g,g.sum(0)]):
                mo*=.9
                mo+=.1*grad
                var*=.999
                var+=.001*grad*grad
                p-=lr*((1-.999**step)**.5/(1-.9**step))*mo/(np.sqrt(var)+1e-8)
        z = constant[val]+x[val]@params[0]
        logits = np.maximum(.05*z,z)@params[1]+params[2]
        score,temp = min((-np.log(softmax(logits/t)[np.arange(len(val)),labels[val]]+1e-10).mean(),t)
                         for t in [.55,.7,.85,1,1.2,1.5,1.8,2.2,2.8,3.6,5])
        if score<best:
            best,selected,scale,saved = score,epoch+1,temp,[p.copy() for p in params]
    model['temps']['region']=scale
    full = [weights[:start_w],*norms[5:],np.vstack([w,saved[0]]),bias,
            np.column_stack([u,saved[1]]),base,saved[2]]
    packed = np.concatenate([a.ravel() for a in full]).astype('<f2')
    assert np.isfinite(packed).all()
    model.update(version=2,grid=16,inheritScene=True,weights=base64.b64encode(packed.tobytes()).decode('ascii'))
    path = out/'transfer.json'
    path.write_text(json.dumps(model,separators=(',',':'),allow_nan=False)+'\n',encoding='utf8')
    print(path, 'train',len(train),'val',len(val),'epoch',selected,'loss',best,'seconds',round(time.monotonic()-start,1))

if __name__=='__main__':
    train()
