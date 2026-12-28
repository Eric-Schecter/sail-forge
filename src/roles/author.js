import {compose} from '../design/qwen.js'
import {fields,condition,available,pick,intentWords,combineScores} from './planning.js'
import {predictor} from './structure.js'

const rigText={一:'单层横帆',二:'双层横帆',三:'三层横帆',四:'四层横帆',硬:'硬帆',角:'三角帆',斜:'斜桁纵帆',裸:'裸桅'}

// Qwen writes a variable-length, typed rig from stern to bow. Labels are
// supplied by the grammar. All open fields sample the real next-token scores.
export async function author(job,source,report,prior=[]){
  const state=condition(job),priorModel=predictor(job)
  const tags=Array.from('型宽艏舷尾长舱台炮桅高幅甲乙丙丁戊辅像雕帆漆徽边窗廊冠肩')
  if(tags.length!==fields.length)throw Error('造船工序与模型词表不匹配')
  const options=fields.map(([k,label,values],i)=>/^s\d$/.test(k)?'':tags[i]+'='+label+'('+values+')').filter(Boolean).join(' ')
  const request=[
    '你是为航海游戏设计原创木帆船的造船师。按要求自由构思一艘独特的盖伦'+(intentWords[job.role]??'帆船')+'。先起一个简短、富有画面感的中文船名，然后依次确定船体比例、楼层、火力、帆装和纹饰。船名不带号。保持结构和风格协调。',
    '各项选一个字。'+options,
    '按桅数从船尾向船首分别填甲乙丙丁戊。每桅写一个字：角为三角帆，斜为斜桁纵帆，硬为硬帆，横为横帆，只有横帆再填层数一到四。艏帆方表示斜桅横帆。舱指露天、拱顶、飞檐塔楼、布篷。',
    '用户要求：'+job.prompt
  ].join('\n')
  return compose({source,report,request,flush:job.flush,decoder(tokenizer,offset){
    const encode=s=>tokenizer.encode(s,{add_special_tokens:false})
    const single=s=>{
      const ids=encode(s)
      if(ids.length!==1)throw Error('非独立词元 '+s)
      return ids[0]
    }
    const pending=encode('船名：')
    const previous=prior.map(p=>p.program)
    const program={},choices=[]
    let field=0,naming=true,name='',last=offset-1,done=false,layers=false
    const nextName=scores=>{
      let best=-Infinity
      for(const v of scores)if(v>best)best=v
      const ids=[]
      for(let i=0;i<scores.length;i++)if(scores[i]>=best-8)ids.push(i)
      ids.sort((i,j)=>scores[j]-scores[i])
      let sum=0
      const names=[]
      for(const id of ids.slice(0,120)){
        const s=tokenizer.decode([id],{skip_special_tokens:true})
        if(!/^[一-鿿]{1,4}$/.test(s)||name.length+s.length>4||/[号名船为的型桅帆这之与战]/.test(s)||name.includes(s)||job.prompt.includes(name+s))continue
        const duplicate=prior.some(p=>p.name?.includes(s))
        sum+=Math.exp((scores[id]-best)/1.23-(duplicate?3:0))
        names.push({id,s,sum})
      }
      const u=state.rng()*sum
      return names.find(o=>o.sum>=u)
    }
    function emit(scores){
      if(pending.length)return pending.shift()
      if(naming){
        const token=nextName(scores)
        if(token&&name.length<4){
          name+=token.s
          if(name.length>=2)naming=false
          return token.id
        }
        naming=false
      }
      while(field<fields.length){
        const def=fields[field], [key]=def
        const all=available(def,program,state)
        const isRig=/^s\d$/.test(key)
        const selectable=isRig&&/[一二三四]/.test(all)
        const alphabet=!selectable?all:layers?all.replace(/[^一二三四]/g,''):all.replace(/[一二三四]+/,'横')
        if(!alphabet){priorModel.accept(def);field++;continue}
        if(!(key in program)){
          if(key==='size'&&name.length>=2)job.onName?.(name)
          program[key]=null
          pending.push(...encode(tags[field]))
          if(['size','count','cloth'].includes(key))report(({size:'构思船体和甲板',count:'分配各桅帆装',cloth:'设计帆色和纹章'})[key])
          return pending.shift()
        }
        const ids=Array.from(alphabet,single)
        const values=ids.map(i=>scores[i])
        if(!values.every(Number.isFinite))throw Error('图文模型未能给出有效分数')
        // The small language model sometimes repeats the last numeral on
        // every mast. Fuse the local learned conditional log-scores, while
        // preserving the raw scores for reproducible inspection.
        const full=priorModel.score(def,all)
        const structural=Array.from(alphabet,c=>c==='横'
          ?Math.log(full.reduce((sum,s,j)=>sum+(/[一二三四]/.test(all[j])?Math.exp(s):0),0))
          :full[all.indexOf(c)])
        const combined=combineScores(key,values,structural)
        const neighbours=selectable&&!layers?previous.map(p=>({[key]:/[一二三四]/.test(p[key])?'横':p[key]})):previous
        const val=pick(key,alphabet,combined,state,neighbours,job.wide?1.62:1.15,
          {scores:values,structural,signal:state.observe?priorModel.signal(all):undefined})
        choices.push({key,alphabet,scores:values,structural,value:val})
        if(val==='横'){layers=true;return ids[alphabet.indexOf(val)]}
        layers=false
        priorModel.accept(def,val)
        program[key]=val
        // The observe callback already sent this choice to the live loft.
        if(key==='count')report(val+'桅 · '+({无:'无炮',单:'单层炮',双:'双层炮'})[program.guns])
        if(isRig)report('船尾起第 '+(1+Number(key[1]))+' 桅 · '+rigText[val])
        if(key==='lights')report('设计尾廊 · '+val+'层窗')
        field++
        return ids[alphabet.indexOf(val)]
      }
      done=true
      return 248046
    }
    return {
      next(ids,logits){
        const position=ids[0].length
        if(position!==last+1)throw Error('模型的解码位置不连续')
        last=position
        const chosen=emit(logits.data)
        logits.data.fill(-Infinity)
        logits.data[chosen]=0
        return logits
      },
      finish(){
        if(!done)throw Error('没有完成结构设计')
        const answer=fields.filter(([k])=>program[k]).map(([k,l])=>l+program[k]).join(' ')
        return {name:name.length>=2?name:'',answer,program,choices}
      }
    }
  }})
}
