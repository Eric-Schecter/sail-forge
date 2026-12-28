// With an unfamiliar brief the model can infer operating requirements
// before designing the individual parts. Keep primary scores so these
// inferences can be inspected separately from the geometry decisions.
// We ask about the journey in two ways. A guess about the job or power
// source should not become a design constraint on a single weak vote.
export async function passage(prompt,ask,fixed){
  const votes={},signals={}
  const choose=async(key,request,prefix,options)=>{
    const scores=await ask(request,{prefix,options})
    const ranking=scores.map((s,i)=>i).sort((i,j)=>scores[j]-scores[i])
    const pick=ranking[0],margin=scores[pick]-scores[ranking[1]]
    votes[key]={options,scores,pick,margin}
    return pick
  }
  const zh=(key,task,list)=>choose(key,'船主要求：'+prompt+'\n'+task+'？只回答一个词：'+list.join('，'),'答案：',list)
  const en=(key,task,list)=>choose(key,'Owner: '+prompt+'\n'+task+'? Choose one word: '+list.join(', '),'Answer:',list.map(x=>' '+x))
  const abc=(key,task,count=3)=>choose(key,prompt+'\n'+task,key.endsWith('En')?'Answer:':'答案：',[' A',' B',' C',' D'].slice(0,count))

  if(!fixed.use){
    const a=await abc('use', '船只主要任务是什么？A 普通日用或载人 B 攻击作战 C 载货运输 D 勘探考察 只回答一个字母。',4)
    const b=await en('useEn','Primary purpose',['ordinary','freight','combat','exploration'])
    const use='空战贸探'[a]
    if(use==='空贸战探'[b]||votes.use.margin>=2.6)signals.use=use
  }
  if((signals.use||fixed.use)==='战'&&!fixed.guns){
    const means=await abc('weaponsEn','What should this historical wooden ship rely on for its mission? A artillery B boarding by hand C unarmed passage. Answer one letter.')
    if(means===0)signals.guns='单'
  }
  const coast=await zh('water','主要航行水域',['海洋','近海','浅水'])
  const area=await abc('waterEn','What kind of water will support this craft? A open ocean B normal coastal C shallow confined water Select one letter only.')
  const shallow=area===2&&coast===2
  const deep=area===0&&coast===0&&votes.waterEn.margin>1.4
  if(shallow)signals.depth='浅'
  if(coast===2||area===2){
    const clearance=await choose('clearance','You are planning a wooden boat. Owner: '+prompt+
      '\nIs overhead clearance explicitly restricted (e.g., by bridges or overhanging obstacles)? Answer Yes or No only.','Answer:',[' Yes',' No'])
    const gap=await choose('gap','Brief: '+prompt+'\nMust the craft pass through a low overhead gap? Answer Yes or No.','Answer:',[' Yes',' No'])
    if(!clearance||!gap){
      signals.height='矮';signals.stern='平';signals.free='低'
      if(!fixed.count&&!fixed.height&&fixed.oars!=='无'&&(!clearance&&!gap||!gap&&votes.clearance.margin<.65||!clearance&&votes.clearance.margin>1.5))
        signals.count='零'
    }
  }
  if(!fixed.oars){
    const a=await zh('drive','这艘船最主要的推进动力',['风力','人力','混合'])
    const b=await en('driveEn','Primary source of motion',['wind','rowing','both'])
    if(a===1&&(b===1||shallow)&&!deep)signals.oars='有'
    else if((a===0&&b===0||deep)&&!shallow)signals.oars='无'
  }
  if(shallow&&signals.use!=='战'&&signals.oars==='有'){
    signals.free='低'
    signals.height='矮'
    signals.guns='无'
    signals.size='小'
  }
  if(shallow&&signals.use==='贸'){
    signals.bottom='平'
    signals.beam='宽'
  }
  if(deep&&signals.use==='探')signals.guns='无'
  if(signals.count==='零'&&!fixed.oars)signals.oars='有'
  return {votes,signals}
}
