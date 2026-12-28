// Painted on the actual linen UVs. The same ornamental vocabulary is used
// for a topsail, a broad course and the much narrower lateen device.
const tau=Math.PI*2
const dark='#233928',shadow='#693a25'
function moon(c,x,y,size,a,green,gold){
  c.save()
  c.translate(x,y);c.rotate(a);c.scale(size,size)
  // Two intersecting arcs. Keep the cut-out transparent, including on
  // dark cloth, so that the grain, seams and wind deformation show through.
  c.beginPath()
  c.arc(0,0,1,-.993,.993,true)
  c.arc(.535,0,.838,1.558,-1.558)
  c.closePath()
  c.fillStyle=green;c.fill()
  c.strokeStyle=gold;c.lineWidth=.021;c.stroke()
  c.restore()
}
function rosette(c,p,green){
  const gold=p.gilt,field='#0d573b',red='#923b27',light='#f6dda0'
  function paint(path,fill,edge,w=3){
    if(fill){c.fillStyle=fill;c.fill(path)}
    if(edge){c.strokeStyle=edge;c.lineWidth=w;c.stroke(path)}
  }
  function disc(r,fill,edge,w){
    const a=new Path2D()
    a.arc(0,0,r,0,tau)
    paint(a,fill,edge,w)
  }
  const ornament=(n,fn)=>{
    c.save()
    for(let i=0;i<n;i++){fn(i);c.rotate(tau/n)}
    c.restore()
  }
  for(const s of [-1,1]){
    c.save();c.scale(s,1)
    paint(new Path2D('M10 130 Q136 155 179 68 Q154 181 59 177 L96 226 L49 201 L27 226 L4 151 Z'),red,shadow,6)
    paint(new Path2D('M13 155 Q106 179 152 115 M27 175 L56 204'),null,gold,6)
    paint(new Path2D('M112 48 Q245 23 181 -107 Q166 -133 186 -165 Q134 -149 161 -65 Q205 -26 147 -5 Q185 -62 123 -92 L90 -52Z'),field,dark,4)
    paint(new Path2D('M122 27 C211 14 134 -81 176 -143 M156 4 Q132 -16 156 -49'),null,gold,6)
    c.restore()
  }
  ornament(12,i=>{
    paint(new Path2D('M-36 -124 Q-36 -156 0 -193 Q36 -156 36 -124Z'),i%2?red:green,shadow,5)
    paint(new Path2D('M-15 -148 L0 -178 L15 -148 L0 -134Z'),gold,light,2)
  })
  disc(145,shadow,gold,9);disc(129,field,light,3)
  ornament(24,i=>{
    paint(new Path2D('M0 -139 L8 -114 L0 -103 L-8 -114Z'),i%2?gold:light,shadow,2)
  })
  disc(105,green,gold,6);disc(94,field,gold,2)
  const star=new Path2D()
  for(let j=0;j<16;j++){
    const a=j*tau/16,r=j%2?42:89
    star.lineTo(r*Math.cos(a),r*Math.sin(a))
  }
  star.closePath();paint(star,gold,light,3)
  disc(34,red,shadow,4);disc(17,light,gold,4)
}

export function crescent(c,p,course,triangle=false){
  const [a,b,d]=[1,3,5].map(i=>parseInt(p.sail.slice(i,i+2),16))
  const green=a*.29+b*.6+d*.11<119?'#f3d396':'#19603a'
  c.save();c.lineJoin='round';c.lineCap='round'
  if(!triangle){
    // Align lunules with the diagonal of the cloth. Keep the broad
    // lower corners open around the medallion as the sail fills.
    const repeat=course?
      [[139,151,87],[636,142,96],[138,606,89],[621,590,106]]:
      [[165,170,102],[599,210,122],[223,547,143],[586,608,96]]
    for(const [x,y,r] of repeat)moon(c,x,y,r,-.61,green,p.gilt)
    if(!course&&p.border){
      // A narrow embroidered star on the central seam.
      c.save()
      c.translate(384,376)
      c.fillStyle=p.gilt;c.strokeStyle='#976328';c.lineWidth=1.65
      c.beginPath()
      for(let i=0;i<16;i++){
        const a=i*tau/16,r=i%2?14:i%4===0?47:28
        c.lineTo(r*Math.cos(a),r*Math.sin(a))
      }
      c.closePath();c.fill();c.stroke();c.restore()
    }
    if(p.border){
      c.strokeStyle=green;c.lineWidth=9;c.strokeRect(6,6,756,756)
      c.strokeStyle=p.gilt;c.lineWidth=4;c.strokeRect(15,15,738,738)
    }
  }
  if(course){
    if(triangle){
      moon(c,686,240,65,-.72,green,p.gilt)
      moon(c,235,668,60,-.72,green,p.gilt)
      c.translate(524,523);c.scale(.63,.755)
    }
    else{c.translate(384,378);c.scale(.881,1.087)}
    rosette(c,p,green)
  }
  c.restore()
}
