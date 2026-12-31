// Generate deterministic counterfactuals against real catalog baselines.
// The only inputs to the trained head are derived from the requests and
// retrieved cards. The plan is the target; IDs and kind are audit metadata.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {cards} from '../../src/roles/archetypes/catalog.js'
import {normalize,forms,digest} from '../../src/roles/schema.js'
import {swatches} from '../../src/roles/orders.js'
import {random} from '../../src/mesh.js'
import {draftSections} from '../../src/loft/index.js'
import {reshape} from '../../src/design/shape.js'
import {setCount,setSail,setGuns,setOars,setOutfit,borrowHull,borrowRig,borrowPaint,applyConstraints} from '../../src/roles/mlp/retarget.js'

const held=new Set(['galliot','round-caravel','lorcha','bird-junk','skipjack','skuldelev-6'])
const rows=[],seen=new Set(),checks=new Set()
const names=['无桅','单桅','双桅','三桅','四桅','五桅']
const colors=[...'白米金红绿蓝黑紫灰']
const part={borrowHull:'船体',borrowRig:'帆装',borrowPaint:'配色'}
const transfer={borrowHull,borrowRig,borrowPaint}
const splitCards=blind=>cards.filter(c=>held.has(c.id)===blind).map(c=>({id:c.id,name:c.name,p:c.baseline}))
const signature=p=>p.rig.masts.map(m=>m.sail).join('/')
const twist=[.9,1.1,.8,1.2]
function testGeometry(p){
  const key=JSON.stringify(p)
  if(checks.has(key))return
  checks.add(key)
  assert.deepEqual(normalize(p),p)
  const d=p.deck,m=p.rig.masts
  assert(m.length||d.oars)
  assert(m.every((v,i)=>(!i||v.x>=m[i-1].x+14)&&(!v.sail.startsWith('square')||v.h>=15*Number(v.sail.at(-1)))))
  assert(d.oars<=16||d.bulwark)
  const sections=reshape(draftSections(p),p)
  assert(sections.length===65&&sections.every(s=>Object.values(s).every(x=>Number.isFinite(x)&&x>0)))
}
for(const blind of [false,true]){
  const pool=splitCards(blind),split=blind?'test':'train'
  for(const c of pool){
    const {name:A,id:base,p}=c,d=p.deck,n=p.rig.masts.length
    const rand=random(digest('edit-v3-1:'+base))
    const choose=xs=>xs[Math.floor(rand()*xs.length)]
    function shuffle(xs){
      const out=xs.slice()
      for(let i=out.length-1;i>0;i--){
        const j=Math.floor(rand()*(i+1))
        ;[out[i],out[j]]=[out[j],out[i]]
      }
      return out
    }
    function push(kind,text,fn=x=>x,donor=null){
      const next=applyConstraints(fn(structuredClone(p)))
      if(kind!=='keep'&&JSON.stringify(next)===JSON.stringify(p))return
      if(kind==='keep')assert.deepEqual(next,p)
      if((kind==='guns'||kind==='oars')&&next.deck.oars&&next.deck.guns)
        assert(next.deck.bulwark&&next.deck.battery===(next.deck.carapace?0:2))
      testGeometry(next)
      assert(text.includes(A)&&!text.includes('undefined')&&!seen.has(text),text)
      seen.add(text)
      rows.push({base,donor,text,split,kind,plan:next})
    }
    function edit(kind,what,fn){
      const texts=blind?[
        '保留'+A+'原有设计，仅需'+what,
        '请在'+A+'上'+what+'，不要动其他部件',
        A+'只要'+what+'就行',
        '对'+A+'我只有一个要求，'+what,
        '就选'+A+'，请'+what
      ]:[
        A+'，'+what,
        '把'+A+what+'，其余不动',
        '请给'+A+what,
        '以'+A+'为原型，'+what,
        A+'，只需'+what+'，其他都照旧',
        '帮我改一下'+A+'，'+what,
        '想要'+A+'，不过要'+what
      ]
      push(kind,choose(texts),fn)
    }
    for(const t of blind?['帮我复刻一条'+A,'按原型造一艘'+A,A+'，每处都按原样','保留'+A+'全部细节']:
      [A,'造艘原版'+A,'照着'+A+'原样做','复原一艘'+A,A+'，保持原样','就要标准的'+A])push('keep',t)
    // A finish-only order belongs to V4. Removing plate must not teach
    // the edit head to clear the battery, change propulsion or empty a deck.
    if(!blind){
      for(const what of ['去掉铁甲','换成木质外壳','加装黑铁护板','保持装甲','银色镶边','只改成钢壳'])
        push('keep',A+'，'+what)
      push('keep','我想造一艘'+A)
    }
    const counts=[1,2,3,4,5].filter(x=>x!==n&&p.length>=x*6)
    for(const k of counts){
      for(const cmd of blind?['改为'+names[k],'把桅杆调到'+k+'根']:['改成'+names[k],'换成'+names[k],'设为'+k+'根桅杆'])
        edit('count',cmd,q=>setCount(q,k))
      if(!blind){
        push('count',A+'其他都保留，桅杆总数换到'+k+'根',q=>setCount(q,k))
        push('count','能否让'+A+'有'+k+'根桅，其余沿用原设计',q=>setCount(q,k))
        push('count',A+'的桅杆数量调成'+k+'根，帆色保留',q=>setCount(q,k))
      }
    }
    const cloth=shuffle(colors.filter(x=>swatches[x]!==p.paint.sail))
    if(n){
      for(const color of cloth)edit('cloth',choose(blind?['帆布染为','帆面刷成']:['把帆染成','将帆布改成','换成'])+color+'色帆',q=>{
        q.paint.sail=swatches[color];return q
      })
      for(const sail of ['gaff','lug','lateen','square1','square2','square3','square4']){
        if(p.rig.masts.every(m=>m.sail===sail))continue
        edit('sail',choose(blind?['全部改挂','各桅都用']:['都换成','把帆型换成','全船改用'])+forms[sail],q=>setSail(q,sail))
        if(!blind){
          push('sail',A+'不改桅杆数量，每根桅挂'+forms[sail],q=>setSail(q,sail))
          push('sail','请保留'+A+'的船身，只把帆换作'+forms[sail],q=>setSail(q,sail))
        }
      }
    }
    for(const pairs of [0,4,6,8,10,12,14,16]){
      if(d.twin||d.guns===3||pairs===d.oars||(!pairs&&!n)||pairs>p.length*.69)continue
      edit('oars',pairs?choose(blind?['两舷换上','配齐']:['装上','配备','改为'])+pairs+'对桨':blind?'撤掉全部船桨':'取消划桨',q=>setOars(q,pairs))
      if(!blind){
        push('oars',A+'，'+(pairs?'沿舷安排'+pairs+'对长桨':'去掉船桨')+'，其余不变',q=>setOars(q,pairs))
        push('oars','重新布置'+A+'，'+(pairs?'每侧各有'+pairs+'支船桨':'不留桨'),q=>setOars(q,pairs))
      }
    }
    for(const k of [0,1,2]){
      if(d.twin||k===d.guns||k===2&&(p.length<30||d.carapace)||p.length<16)continue
      for(const cmd of (blind?[['卸下火炮','撤去舷炮'],['只列一层舷炮','配一层舰炮'],['配两层舰炮','火炮分两层']]:
        [['拆除火炮','改成无炮船','去掉所有舷炮'],['加一层舷炮','改成单层火炮','换成一层火炮'],['装双层舷炮','设置两层火炮','改成双层火炮']])[k])
        edit('guns',cmd,q=>setGuns(q,k))
    }
    for(const axis of ['length','beam','height']){
      for(const f of twist){
        const low=f<1,k=(Math.round(Math.abs(1-f)*10)),size=blind?(k===1?'一成':'两成'):k*10+'%'
        const verb=axis==='length'?low?'缩短':'加长':axis==='beam'?low?'收窄':'加宽':low?'降低':'升高'
        if(axis==='length'&&(p.length*f<12||p.length*f>68))continue
        if(axis==='beam'&&(p.length/p.beam/f<2.42||p.length/p.beam/f>6.6))continue
        if(axis==='height'&&(!n||p.rig.masts.some(m=>m.h*f>121||m.h*f<Math.max(31,15*(Number(m.sail.at(-1))||1)))))continue
        const noun={length:'船长',beam:'船宽',height:'全部桅杆'}[axis]
        function scale(q){
          if(axis==='length')q.length*=f
          if(axis!=='height')q.beam*=f
          else for(const m of q.rig.masts)m.h*=f
          return q
        }
        edit('shape',axis==='length'?'按比例将船身'+verb+size:'把'+noun+verb+size,scale)
        if(!blind){
          const change=axis==='length'?'船体等比'+verb:noun+verb
          push('shape',A+'，'+change+(k===1?'一':'两')+'成，外观不变',scale)
          push('shape','请将'+A+'的'+change+size,scale)
        }
      }
    }
    const roles=blind?{trade:['改作经商','改成运货用途'],scout:['用于探险考察','改为勘探用途'],none:['撤掉甲板设备','清空甲板装备']}:
      {trade:['改成商船','用于远洋贸易','改成运货船'],scout:['用于远洋探险','改成探险船','改作勘察船'],none:['改为空甲板','去掉甲板装备','清空载货装备']}
    const choices=d.carapace||d.twin?[]:Object.keys(roles).filter(x=>x!==d.outfit)
    for(const role of choices)for(const cmd of roles[role])edit('outfit',cmd,q=>setOutfit(q,role))
    for(const k of counts){
      for(const role of choices){
        const cmd=choose(roles[role])
        const what=blind?cmd+'，桅杆要'+k+'根':'换为'+names[k]+'，'+cmd
        push('multi',A+'，'+what,q=>setOutfit(setCount(q,k),role))
        if(!blind){
          const goal={trade:'拿来经商跑货',scout:'用来远洋勘探',none:'拆掉甲板上的装备'}[role]
          push('multi',A+'，'+goal+'，配'+k+'根桅杆',q=>setOutfit(setCount(q,k),role))
          push('multi',A+'，'+cmd+'，桅数定为'+k,q=>setOutfit(setCount(q,k),role))
          push('multi','请给'+A+cmd+'，设计成'+names[k],q=>setOutfit(setCount(q,k),role))
          push('multi',A+'，'+goal+'，把桅杆数量定在'+k+'根',q=>setOutfit(setCount(q,k),role))
        }
      }
      const color=choose(cloth)
      push('multi',blind?'请把'+A+'的帆染成'+color+'色，再换成'+names[k]:A+'改成'+names[k]+'，配'+color+'色船帆',q=>{
        q.paint.sail=swatches[color];return setCount(q,k)
      })
    }
    for(const kind of Object.keys(part)){
      const eligible=shuffle(pool.filter(b=>{
        if(b.id===base||A.includes(b.name)||b.name.includes(A))return false
        const other=b.p
        if(kind==='borrowRig')return other.rig.masts.length&&signature(p)!==signature(other)&&p.length>=6*other.rig.masts.length
        if(kind==='borrowHull')return !!d.twin===!!other.deck.twin&&other.length>=Math.max(n*6,d.oars,d.guns===3?45:d.guns*12)
        return p.paint.sail!==other.paint.sail||p.paint.trim!==other.paint.trim
      }))
      if(!eligible.length)continue
      const key=part[kind]
      for(const [i,b] of shuffle(eligible.slice(0,6)).entries()){
        const B=b.name
        const text=blind?[
          '需要'+A+'，但'+key+'要照搬'+B+'的',
          '把'+B+'的'+key+'直接移植给'+A,
          A+'仅替换'+key+'，样式取自'+B,
          '借用'+B+'的'+key+'来改造'+A
        ]:[
          A+'换成'+B+'的'+key,
          '把'+B+'的'+key+'移到'+A+'上',
          '在'+A+'上套用'+B+'的'+key,
          '用'+B+'的'+key+'替换'+A+'原有的'+key,
          '保留'+A+'，唯独'+key+'采用'+B+'的设计',
          '将'+B+'的'+key+'装到'+A+'上，其余不变'
        ]
        push(kind,text[i%text.length],q=>transfer[kind](q,b.p),b.id)
        if(!blind){
          const more=[
            '从'+B+'借一套'+key+'给'+A,
            A+'原样保留，'+key+'模仿'+B,
            '取'+B+'的'+key+'改装到'+A+'上',
            '让我看看'+A+'配上'+B+'的'+key+'会怎样',
            '把'+B+'那套'+key+'借给'+A+'使用',
            '以'+A+'为底，借用'+B+'的'+key
          ]
          push(kind,more[i],q=>transfer[kind](q,b.p),b.id)
        }
      }
    }
  }
}
assert(!seen.has('皇家加莱船，改成三桅，适合远洋探险'))
assert(!seen.has('皇家加莱船，改成三桅，其他不变'))
mkdirSync('research/mlp/v3',{recursive:true})
writeFileSync('research/mlp/v3/edits.jsonl',rows.map(x=>JSON.stringify(x)).join('\n')+'\n')
for(const split of ['train','test']){
  const sample=rows.filter(r=>r.split===split)
  console.log(split,sample.length,Object.fromEntries(Object.entries(Object.groupBy(sample,r=>r.kind)).map(([k,v])=>[k,v.length])))
}
console.log('Unique prompts',seen.size,'normalized ships checked',checks.size)
