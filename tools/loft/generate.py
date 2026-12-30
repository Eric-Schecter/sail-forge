"""Independent, proportional hull lines for CVAE 2. No mesh or decoder labels."""
from pathlib import Path
from hashlib import sha256
import json
import subprocess
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT/'research/loft/v2'
CHANNELS = ['width','rise','keel','belly','fullness']
SEED = 63483
# Greville positions of the open cubic basis used at display time.
T = np.array([0,1/24,1/8,2/8,3/8,4/8,5/8,6/8,7/8,23/24,1])
FEATURES = 'caravel galleon fluyt aspect length peak stern entry waist mid bow tail draft round tuck rake rocker'.split()


def conditions(rng,anchors,n,regime):
    c = anchors[rng.integers(len(anchors),size=n)].copy()
    if regime=='cross':
        b = anchors[rng.integers(len(anchors),size=n)]
        t = rng.uniform(.2,.8,(n,1))
        c = t*c+(1-t)*b
    if regime=='range':
        # Stratified marginals include very small, elongated, flat and
        # bluff forms not common in the catalogue. No extrapolated inputs.
        c[:,:3] = rng.dirichlet([.85,.85,.85],n)
        for j in range(3,c.shape[1]):
            c[:,j] = 2*(rng.permutation(n)+rng.random(n))/n-1
    else:
        c[:,3:] += rng.normal(0,.105,(n,c.shape[1]-3))
        c[:,3:] = np.clip(c[:,3:],-1,1)
        r = rng.uniform(0,.15,(n,1))
        c[:,:3] = (1-r)*c[:,:3]+r*rng.dirichlet([1,1,1],n)
    return c.astype('f')


def lines(c,rng):
    # Independently authored families of fair curves. Model the *base* loft
    # ahead of the shared station shift, local edits and rudder clearance.
    # Positions and half breadths are dimensionless. Depths use full beam.
    slim,heavy,roundship,aspect,size,peak,stern,entry,waist,mid,bow,tail,draft,section,tuck,rake,rocker = (
        v[:,None] for v in c.astype(float).T)
    run,shoulder,sheer,depth,roll,chine = (
        v[:,None] for v in np.tanh(rng.normal(0,.87,(len(c),6))).T)
    a = np.maximum(0,1-2*T)
    f = np.maximum(0,2*T-1)
    pointed = np.maximum(0,-stern)
    long = np.maximum(0,aspect)
    fine = np.maximum(0,-waist)
    broad = np.maximum(0,waist)
    flat = np.maximum(0,-rocker)
    canoe = pointed*long
    # A power curve at each shoulder, joined with zero slope. Offset a
    # negative stern control ahead of the later local transom adjustment.
    # Wide and tucked designs can have full bilges despite a narrow deck.
    floor = .047*(4.51+2.09*aspect)
    transom = .475+.049*heavy+.046*broad-.035*long+.085*run
    transom = np.maximum(transom,floor+.38*pointed+.047+.022*run)
    aft_power = np.clip(1.95+.40*waist-.26*aspect+.42*run+.25*flat-.15*peak,1.28,3.1)
    fore_power = np.clip(1.93+.48*waist-.20*aspect+.19*entry+.15*peak+.17*flat+.44*shoulder,1.32,3.08)
    belly = 1-(1-transom)*a**aft_power-.99*f**fore_power
    # Center the shoulders away from the limits of the downstream edits.
    # Fine entrances are allowed to taper gently into a very narrow forefoot.
    belly -= (.11*broad+.06*np.maximum(0,entry))*np.sin(np.pi*f)**2
    belly -= .095*broad*np.sin(np.pi*a)**2
    belly += (.16*fine+.21*np.maximum(0,-entry))*f**3*(1-f)
    belly += .028*np.sin(np.pi*T)**2
    belly[:,-1] = .01
    # Section roll is applied proportionally, including at the ends.
    inward = np.clip(.042+.084*roundship+.026*heavy+.105*tuck+.067*roll+.038*broad-.035*flat, .009,.246)
    width = belly*(1-inward*(1-f**2)-(.035+.037*roundship)*a**2)
    width[:,-1] = .01
    # Deck edge and keel use different exponents. Flat-bottomed cargo boats
    # carry a longer parallel floor. Raised ends grow faster on fine hulls.
    rail = .337+.040*mid-.021*aspect+.017*size+.014*heavy+.043*sheer
    rail = np.clip(rail,.285,.46)
    aft_lift = .115+.052*tail+.053*pointed+.035*canoe-.052*flat+.044*run
    front_lift = .092+.05*bow+.042*canoe+.018*rake-.036*flat+.046*shoulder
    # Keep some margin above the shared deck height constraint even for a
    # low quarter on the smallest designs. Blend the return over many stations.
    aft_lift = np.maximum(aft_lift,.17-rail-.134*mid-.22*tail)
    rise = rail + np.maximum(.046,aft_lift)*a**(2.29+.34*long-.23*tail)
    rise += np.maximum(.041,front_lift)*f**(2.28+.32*long+.23*rake)
    rise += .014*sheer*np.sin(2*np.pi*T)
    centre = .383+.047*draft+.043*heavy-.028*flat+.020*size+.062*depth
    aft_cut = np.clip(.38+.15*pointed+.12*rocker+.12*run-.13*flat,.14,.77)
    fore_cut = np.clip(.64+.09*rocker+.09*rake+.13*shoulder,.39,.82)
    keel = centre*(1-aft_cut*a**(2.36+1.75*flat)-fore_cut*f**(2.20+1.1*flat))
    fullness = .615+.082*section+.044*flat+.039*roundship-.037*slim-.023*aspect+.078*chine
    fullness = fullness-(.057+.027*roll)*a**2-(.065+.036*shoulder)*f**2
    y = np.stack([width,rise,keel,belly,fullness.clip(.46,.84)],axis=1).astype('f')
    assert np.isfinite(y).all() and y.min()>0 and (y[:,0]<=y[:,3]).all()
    assert (np.diff(y[:,3,:6])>=0).all() and (np.diff(y[:,3,5:])<=0).all()
    return y.reshape(len(c),-1)


def generate():
    OUT.mkdir(parents=True,exist_ok=True)
    data = json.loads(subprocess.check_output(['node','tools/loft/profiles.mjs'],cwd=ROOT))
    assert data['features']==FEATURES
    split = {k:[d for d in data['designs'] if d['split']==k] for k in ('train','test')}
    train,test = [np.array([row['x'] for row in split[k]]) for k in split]
    rng = np.random.default_rng(SEED)
    batches = dict(near=12288,cross=6144,range=6144)
    # Matched pairs force the decoder to use its latent variables, even
    # for designs with exactly the same dimensional and structural inputs.
    ct = np.repeat(np.vstack([conditions(rng,train,n//2,k) for k,n in batches.items()]),2,axis=0)
    xt = lines(ct,rng)
    assert (np.linalg.norm(xt[::2]-xt[1::2],axis=1)>0).all()
    # A separate stream keeps held-out target curves fixed across runs.
    val = np.random.default_rng(SEED+1)
    cv = np.vstack([conditions(val,test,2048,'near'),conditions(val,test,1024,'range')])
    xv = lines(cv,val)
    assert not set(map(bytes,ct)) & set(map(bytes,cv))
    source = OUT/'lofts.npz'
    np.savez(source,ct=ct,xt=xt,cv=cv,xv=xv)
    stats = dict(seed=SEED,channels=CHANNELS,features=FEATURES,controls=T.tolist(),train=len(ct),
                 trainDesigns=len(train),heldOut=[r['id'] for r in split['test']],validation=len(cv),
                 batches=batches,matchedPairs=len(ct)//2,heldOutLocal=2048,heldOutRange=1024,
                 beyondV1=int(np.sum((ct[:,4]*28+40<18)|(ct[:,4]*28+40>52)|(4.51+2.09*ct[:,3]>5.3))),
                 sha256=sha256(source.read_bytes()).hexdigest())
    (OUT/'data.json').write_text(json.dumps(stats,indent=2)+'\n',encoding='utf8')
    print('Designs',len(train),'held out',len(test),'train',len(ct),'validation',len(cv))
    print('Training beyond length 18..52 m or ratio 5.3:',int(np.sum(
        ((ct[:,4]*28+40)<18)|((ct[:,4]*28+40)>52)|(4.51+2.09*ct[:,3]>5.3))))


if __name__=='__main__':
    generate()
