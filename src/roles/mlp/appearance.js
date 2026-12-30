import {finishPlan,expressStyle} from './style-plan.js'

// Explicit surface requests are separate from the learned ship layout.
// Apply these to both free designs and inherited plans, before measurements,
// fabric colours, badges and "keep" directives take precedence.
// Limit material words to the shell, so "iron cannon" and "钢铁色的帆"
// do not plate the whole vessel. A bare material is valid as its own clause.
const plating=new RegExp([
  /(?:钢铁|钢|铁|金属|合金)(?:制|质|板|材质?)?的?(?:装甲(?!板)|护甲|甲(?!板)|船体|舰体|船壳|外壳|战舰|船身|船|舰)/,
  /(?:船体|船壳|船身|舰体)(?:改成|换成|采用|用|为|是)(?:钢铁|钢|铁)(?:制|质|材质)?/,
  /[包覆][钢铁]|装甲(?!板)|铁皮(?:包覆|船)|钢铁(?=\s*(?:[,、。;！]|$))/,
  /\b(?:ironclads?|iron[- ]clad|(?:steel|iron)[- ](?:plated|clad|hull(?:ed)?|plating|armou?r(?:ed)?)|armou?r(?:ed)?)\b/
].map(r=>r.source).join('|'),'giu')
const strong=/霸气|威武|威猛|威风凛凛|威严|气势磅礴|有气势|压迫感|凶悍|凶猛|重装|威慑力|imposing|intimidating|menacing|formidable/giu
const negate=/(?:无|不要|不用|没有|不带|不配|不加|不装|去掉|撤掉|拆掉|卸下|去除|别|别加|取消|移除|并非|不是|不想要|不需要|不|避免|拒绝|without |no |not |remove )(?:再|任何|这么|那么|太|一层|厚重|厚|重|的|全身|the |any |\s)*$/iu
function lastDirective(s,re){
  let found
  for(const match of s.matchAll(re)){
    const before=s.slice(0,match.index)
    const after=s.slice(match.index+match[0].length)
    found=negate.test(before)||/^(?:都|也)?(?:去掉|不要|取消|拆掉|移除|卸下)/.test(after)?null:match[0]
  }
  return found
}

export function appearance(p,text,f,e,art,inherited=false){
  if(!text)return
  const s=text.normalize('NFKC').replaceAll('鐵','铁').replaceAll('鋼','钢').replaceAll('裝','装').replaceAll('氣','气')
  const metal=lastDirective(s,plating)
  const force=lastDirective(s,strong)
  if(!art&&!metal&&!force)return
  const {paint:a,hull:h,rig:r,deck:d}=p
  const style=art&&finishPlan(p,s,art,metal,force,f,e)
  if(!art&&metal){
    p.armor=/铁|iron/i.test(metal)&&!metal.includes('钢')?'iron':'steel'
    // Recessed enamel on cabins and rails, bare metal on the outer belt.
    if(!e.trim&&!e.wood)a.trim=p.armor==='iron'?'#383838':'#203550'
    a.wood=p.armor==='iron'?'#626466':'#526983'
  }
  if(!force&&!style)return
  const heavy=/重装|压迫感|凶猛|menacing/i.test(force)
  const slight=/略微|稍微|稍显|一点点/.test(s)
  const strength=style?Math.max(.25,art.strength*.01)*(slight?.55:1):heavy?1:slight?.48:.84
  // Raise the visible flank, broaden the shoulders and make the forefoot
  // fuller without changing vessel family, propulsion or weapon count.
  const keepShape=/(?:保持|保留|别改|不要改)(?:原有|原来|原本|原)?(?:的)?(?:船型|船体|尺寸|比例)|(?:船身|船体|船型|尺寸|比例)(?:保持)?不变/.test(s)
  const keepColour=f.cloth||e.stripe||/(?:帆色|配色|颜色)(?:保持)?不变|保留(?:原有|原)?配色/.test(s)
  if(!force&&style!=='mighty')return expressStyle(p,style,strength,f,e,
    keepShape||inherited&&art.patina==='ashen',keepColour)
  if(!keepShape){
    if(!f.beam&&!e.beam)p.beam*=1+strength*(p.length/p.beam>4.8?.275:.11)
    if(!f.free)h.mid+=Math.max(0,79-h.mid)*strength
    if(!f.stem){
      h.entry+=Math.max(0,-28-h.entry)*strength
      h.bow+=Math.max(0,68-h.bow)*strength
    }
    h.waist+=Math.max(0,32-h.waist)*strength
    if(!f.stern&&d.raised)d.raised+=Math.max(0,43-d.raised)*strength
    if(!f.spur&&d.ram)d.ram+=Math.min(5,d.ram*.17)*strength
    if(!f.detail&&d.decor){
      d.relief=Math.max(92,d.relief||0)
      if(d.crest!=null)d.wings=Math.max(79,d.wings||0)
    }
  }
  if(!keepColour){
    a.sail='#98182a'
    a.ink='#b7182e'
    a.gilt='#ffda78'
  }
  if(!f.symbol&&a.emblem===7&&d.decor===2)a.emblem=8
  if(!f.edge&&d.decor===2&&a.emblem)a.border=2
  if(!f.height&&!/桅高不变/.test(s))for(const m of r.masts)if(m.sail!=='bare')m.h*=1+.088*strength
  if(!f.span&&r.masts.length<=2)for(const m of r.masts)if(m.sail!=='bare')m.w*=1+.15*strength
  r.puff=Math.max(r.puff,128)
  if(r.flags)r.standard=Math.round(100+strength*72)
}
