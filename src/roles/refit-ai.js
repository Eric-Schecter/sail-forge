import {compose,reusesModel} from '../design/qwen.js'
import {forms,names} from './schema.js'

const alphabet='ABCDEFGHIJKL'
const argmax=scores=>scores.indexOf(Math.max(...scores))
// The model can rank legal values, never write a plan or a property path.
// Numeric constraints are resolved before the first token is requested.
export function decisions(){
  const rows=[]
  function ask(label,options){
    if(options.length===1)return ()=>options[0].value
    if(!options.length||options.length>alphabet.length)throw Error('未找到可行的局部调整。')
    const prior=options.map(o=>o.weight??0)
    const row={label,options,prior,selected:argmax(prior)}
    rows.push(row)
    return ()=>options[row.selected].value
  }
  async function solve(plan,text,{source='light',report=()=>{}}={}){
    const log={engine:'指定参数',choices:[],reused:false}
    if(!rows.length)return log
    if(rows.length>16)throw Error('这句话包含的修改过多，请分两次调整。')
    log.engine='轻量模型'
    if(source!=='light'){
      log.reused=reusesModel(source)
      const request=[
        '你是历史木帆船的改装设计师。原船不重造。严格按照船主的文字要求，只为需要设计的地方选值。沿用原来的风格，保持船体和甲板不变。',
        '原船是'+(plan.hullMix?'木质帆船':names[plan.type])+'，长'+plan.length+'米，宽'+plan.beam+'米。原有桅杆从船尾向船首依次为'+
          (plan.rig.masts.map(m=>forms[m.sail]+'，桅位'+m.x+'%，桅高'+m.h+'%').join('；')||'无桅')+'。',
        '船主要求：'+text,
        ...rows.map((r,i)=>(i+1)+'. '+r.label+'？ '+r.options.map((o,k)=>alphabet[k]+' '+o.label).join(' / ')),
        '每题只答一个大写英文字母，按编号依次填写。'
      ].join('\n')
      try{
        report(log.reused?'Qwen 正在调整…':'准备本机 Qwen…')
        const result=await compose({source,report,request,decoder(tokenizer){
          const encode=str=>tokenizer.encode(str,{add_special_tokens:false})
          const letters=Array.from(alphabet,c=>encode(c)[0])
          let k=0,prefix=encode('1.'),done=false
          return {
            next(_ids,logits){
              let token
              if(prefix.length)token=prefix.shift()
              else if(k===rows.length){
                done=true
                token=248046 // Qwen3.5 end of message, as in the main designer.
              }else{
                const row=rows[k]
                const scores=row.options.map((_,i)=>logits.data[letters[i]])
                if(!scores.every(Number.isFinite))throw Error('局部设计未返回有效分数。')
                const best=Math.max(...scores)
                const fused=scores.map((v,i)=>Math.max(-6,v-best)+row.prior[i])
                const selected=argmax(fused)
                log.choices.push({label:row.label,options:row.options.map(o=>o.label),scores,prior:row.prior,selected})
                token=letters[selected]
                k++
                if(k<rows.length)prefix=encode('\n'+(k+1)+'.')
              }
              logits.data.fill(-Infinity)
              logits.data[token]=0
              return logits
            },
            finish(){if(!done||k!==rows.length)throw Error('局部设计没有完成。');return {}}
          }
        }})
        log.engine='Qwen'
        for(const [i,row] of rows.entries())row.selected=log.choices[i].selected
        Object.assign(log,{loadMs:result.loadMs,ms:result.ms,tokens:result.words})
      }catch{
        log.fallback=true
        log.choices=[]
        log.engine='Qwen 不可用，已用轻量模型'
      }
    }
    if(!log.choices.length)log.choices=rows.map(r=>({label:r.label,options:r.options.map(o=>o.label),
      prior:r.prior,selected:r.selected}))
    return log
  }
  return {ask,solve}
}
