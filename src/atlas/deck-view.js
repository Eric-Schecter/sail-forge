// Shared with the GLB comparison camera. Keep the real ship intact for
// export, including the original nodes bound to the cloth and oar animation.
export const riggingParts=new Set(['Masts','Pennants','Standing rigging','Yards','Square sails','Lateen',
  'Stays','Spritsail','Headsails','Battened sails','Gaff sails','Naval ensign'])

const originals=new WeakMap()
export function deckView(ship){
  const view=ship.clone(false)
  for(const child of ship.children){
    if(!riggingParts.has(child.name.split(' / ')[0]))view.add(child.clone())
  }
  originals.set(view,ship)
  return view
}
export const exportSource=view=>originals.get(view)??view
