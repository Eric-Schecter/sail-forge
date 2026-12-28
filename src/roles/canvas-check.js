// A single yes/no question gave almost the same answer on unrelated
// engravings. Reverse the two options, and abstain on weak or inconsistent
// evidence. These are next-token scores, not calibrated probabilities.
export const canvasQuestion=[
  'Which best describes this drawing? A: large fabric sails are spread on the ship. B: the ship has no spread sails. Answer A or B.',
  'Which best describes this drawing? A: the ship has no spread sails. B: large fabric sails are spread on the ship. Answer A or B.'
]
export const drawingTask='Describe the visible structure of the vessel in this monochrome drawing. Count upright masts and oars if any. Say whether large sails are set, furled or absent. Ignore flags and background. 32 English words.'
export async function checkCloth(ask){
  const scores=[]
  for(const text of canvasQuestion)scores.push(await ask(text,{vision:true,prefix:'Answer:',options:[' A',' B']}))
  const [[a,b],[c,d]]=scores
  const margin=[a-b,d-c]
  const status=margin.every(x=>x<-.9)?'not-spread':margin.every(x=>x>.9)?'spread':'uncertain'
  return {scores,margin,status}
}
