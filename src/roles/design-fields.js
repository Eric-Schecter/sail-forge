// Pure data shared by browser inference, the local GLM bridge and the Worker.
export const emblemCodes='素星日锚翼月花盾冠弦'
export const decisions={
  size:['小中大巨','small medium large huge','size of the ship compared to its contemporaries'],
  beam:['细窄中宽','slender narrow regular broad','hull proportions, looking down on the deck'],
  balance:['后中前','aft center forward','position of the widest cross-section along the waterline'],
  bottom:['尖圆平','sharp round flat','shape of the underwater hull cross-section'],
  depth:['浅中深','shallow medium deep','draft required to float in its intended waters'],
  tumble:['张直收','flared upright inward','shape of the sides above the waterline, inward means tumblehome'],
  spread:['挤中开','close medium wide','longitudinal spacing of main masts along the deck'],
  tilt:['前直后','forward upright aft','direction in which masts lean near their tops'],
  stem:['尖直圆翘','pointed vertical round upturned','most distinctive shape of the prow'],
  free:['低中高','low medium high','sides above the water, amidships'],
  transom:['尖圆方','pointed rounded square','shape of the hull at the stern in plan view'],
  stern:['平低中高峻','none low medium high towering','height of the raised deck at the stern'],
  house:['露拱塔篷','open arched pagoda canopy','afterdeck structure, open if no cabin'],
  fore:['平中高','flat raised high','height of the forecastle at the bow'],
  use:['空战贸探','ordinary combat cargo exploration','primary function of this vessel'],
  guns:['无单双','none single double','broadside cannon decks, none if unarmed or before gunpowder'],
  oars:['无有密','none some many','banks of long rowing oars, none on purely sailing ships'],
  shields:['无有','no yes','round protective shields hung along the gunwales'],
  count:['一二三四五零','one two three four five zero','number of vertical masts, not number of sails or yards'],
  height:['矮中高','short medium tall','main mast height relative to ship length'],
  span:['窄中阔','narrow medium broad','width of the principal sails'],
  rig:['横角斜硬裸','square triangular gaff battened bare','sail type'],
  tiers:['一二三四','one two three four','number of square sails stacked on this mast, not on the ship'],
  jib:['无单双方','none single double square','headsails set ahead of the foremost mast'],
  spur:['无短长','none short long','projecting ram or solid extended prow, excluding the bowsprit'],
  beak:['短卷鹰龙神','plain scroll bird dragon statue','decoration on the bow'],
  detail:['简雅繁','plain elegant ornate','richness of gilding and carving'],
  cloth:['白米红蓝金绿黑紫灰','white cream red blue gold green black purple gray','dominant colour of the sails'],
  paint:['木红蓝绿黑紫白金','wood red blue green black purple white gold','hull paint colour'],
  symbol:[emblemCodes,'none compass sun anchor wings moon flower shield crown crescent','emblem actually printed on the cloth, none for unmarked sails'],
  edge:['素线菱条','plain gold diamond striped','pattern around the sails'],
  lights:['无单双','none single double','tiers of cabin windows across the stern'],
  lamps:['无一三','none one three','large ornamental lanterns above the stern'],
  walk:['无浅深','none shallow deep','projecting gallery around the stern'],
  crest:['低中高','low medium high','rise of the carved stern pediment'],
  wings:['平翘耸','flat curved raised','outer corners of the transom']
}
export const glmModel='glm-4.6v-flash'
export const fields='size beam balance bottom depth stem free tumble transom stern house fore use guns oars shields sails height span spread tilt jib spur beak detail cloth paint symbol edge lights lamps walk crest wings'.split(' ')
// Stream usable hull dimensions before the caption. The caption stays
// mandatory, outside the 34 design fields consumed by the live builder.
export const glmVocabulary=JSON.stringify({...Object.fromEntries(fields.map(k=>
  [k,k==='sails'?'每桅一字':[...decisions[k][0]].join('/')])),summary:'造型概括'})
