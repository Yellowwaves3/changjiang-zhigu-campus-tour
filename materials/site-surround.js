// A recessed grass verge outside the existing road slab, in campus metres.
export function makeSurroundGeometry(THREE,edge) {
  const boundary=new THREE.Shape();
  boundary.moveTo(-1750,-1750);boundary.lineTo(-1750,1750);
  boundary.lineTo(1750,1750);boundary.lineTo(1750,-1750);boundary.closePath();
  const opening=new THREE.Path();
  edge.forEach(([x,z],i)=>i?opening.lineTo(x,-z):opening.moveTo(x,-z));
  opening.closePath();boundary.holes.push(opening);
  const surface=new THREE.ShapeGeometry(boundary);
  const pos=surface.attributes.position,uv=surface.attributes.uv;
  for(let i=0;i<pos.count;i++)uv.setXY(i,pos.getX(i)/5.2,pos.getY(i)/5.2);
  return surface;
}
