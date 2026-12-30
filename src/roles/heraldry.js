// Original embroidered achievement. Every curve lives on the cloth in UV
// space. No image from a reference, screen overlay or remote texture.
export function royalArms(c,p,triangle,glow=0){
  c.save()
  if(triangle){c.translate(539,514);c.scale(.761,.806)}
  else{c.translate(384,363);c.scale(1.21,1.25)}
  c.lineJoin='round';c.lineCap='round'
  // Retain the armorial drawing on a weathered sail, with a verdigris
  // thread palette matching the light beneath the deck.
  const cold=glow>=40
  const outline=cold?'#071b21':'#351e23',wine=cold?'#08453f':'#741727'
  const scarlet=cold?'#20aa80':'#bf2732',shadow=cold?'#66461c':'#844323'
  const light=cold?'#e5ffd6':'#fff1aa',gold=p.gilt,navy='#17243d'
  const ramp=(...colors)=>{
    const g=c.createLinearGradient(-82,-100,84,108)
    colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v))
    return g
  }
  const leaf=cold?ramp('#a58240',light,'#ac9560',gold,'#947033'):
    ramp('#bd7125',light,'#d38a26',gold,'#b4561c')
  function path(d,fill,stroke=outline,width=4){
    const curve=new Path2D(d)
    if(fill){c.fillStyle=fill;c.fill(curve)}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke(curve)}
  }
  function disc(x,y,r,fill,stroke=outline,w=2){
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=fill;c.fill()
    if(stroke){c.strokeStyle=stroke;c.lineWidth=w;c.stroke()}
  }
  function pair(f){
    for(const s of [1,-1]){c.save();c.scale(s,1);f();c.restore()}
  }
  function lily(x,y,k,fill,edge=outline){
    c.save();c.translate(x,y);c.scale(k,k)
    path('M0 -40 C-22 -21 -6 -14 -4 7 C-11 -14 -36 -16 -29 2 Q-26 10 -18 9 Q-17 1 -9 10 Q-10 22 -22 20 Q-18 32 -5 21 L0 33 L5 21 Q18 32 22 20 Q10 22 9 10 Q17 1 18 9 Q26 10 29 2 C36 -16 11 -14 4 7 C6 -14 22 -21 0 -40Z',fill,edge,2.4)
    path('M-14 8 H14 V15 H-14Z',fill,edge,1.5)
    c.restore()
  }
  pair(()=>{
    // Scroll, leaves and a rampant lion, seen in profile.
    path('M22 109 Q85 134 142 96 L142 119 L181 124 C136 163 93 140 22 117Z',wine)
    path('M19 116 Q64 124 110 121 Q133 120 128 107 Q104 121 120 135 Q133 147 162 132 Q151 157 109 148 Q62 138 19 137Z',leaf)
    path('M49 127 Q79 139 112 135',null,shadow,3)
    path('M125 45 C181 21 145 -45 179 -59 C205 -70 191 -16 171 -36 Q178 -47 187 -40 Q191 -65 176 -45 C166 -16 197 25 137 57Z',leaf)
    path('M164 -32 Q166 -70 198 -79 Q177 -54 199 -50 Q195 -36 179 -42 L188 -64 Q167 -51 164 -32Z',shadow)
    path('M114 -46 Q127 -50 137 -30 C148 -13 138 3 151 21 Q167 45 140 63 Q134 80 159 99 Q157 115 135 113 L113 109 Q116 99 131 100 L119 75 Q102 69 105 49 L78 84 Q70 92 60 84 Q51 79 65 72 L79 68 Q80 38 101 31 Q120 28 115 15 L87 2 L59 36 L48 27 L80 -17 Q90 -23 111 -10 L101 -30 L72 -41 L55 -72 L64 -78 L88 -56Z',ramp('#ffe183','#d08d37','#a65326','#f5bf50'))
    path('M107 -37 L101 -56 L94 -64 L95 -78 L106 -79 L115 -91 L130 -88 Q147 -100 144 -80 L159 -63 L150 -66 L164 -44 L152 -49 L159 -29 L143 -37 L141 -11 L124 -27 L111 -19 L115 -39Z',shadow)
    path('M110 -48 Q92 -33 91 -53 L104 -56 L89 -62 L86 -76 L105 -77 L115 -86 L128 -77 Q136 -61 124 -56 L131 -39 L116 -44 L111 -27Z',leaf)
    path('M119 -84 Q136 -104 134 -76Z',gold,outline,3)
    disc(111,-72,3,navy)
    path('M88 -74 L96 -73 L91 -67Z',outline,null)
    path('M103 -53 Q89 -62 81 -52 Q75 -43 66 -52',null,scarlet,4)
    path('M134 22 Q115 31 124 52 Q111 47 108 62 M136 58 Q151 50 144 34 M136 -75 L145 -58 M130 -50 L143 -34 M129 13 Q117 -5 127 -15',null,outline,3)
    path('M125 -85 L136 -104 L124 -103 L120 -117 L110 -104 L99 -110 L102 -91Z',leaf,outline,3)
    disc(121,-110,3,scarlet)
  })
  // Gilt shield, crimson bordure and the central lozenge.
  const escutcheon='M-83 -61 Q-32 -60 0 -77 Q32 -60 83 -61 L79 18 Q78 77 0 125 Q-78 77 -79 18Z'
  path(escutcheon,leaf,outline,8)
  c.save();c.scale(.901,.914)
  path(escutcheon,ramp(cold?'#79efbd':'#ed3e3e',scarlet,cold?'#147465':'#a21c25',wine),outline,3.5)
  path('M0 -68 L0 115 Q74 70 75 17 L77 -52 Q21 -56 0 -68Z','#560c1d45',null)
  path('M0 -53 L58 14 L0 98 L-58 14Z',leaf,outline,4)
  path('M0 -43 L50 14 L0 87 L-50 14Z',null,light,3)
  lily(0,16,1.02,navy,shadow)
  for(const side of [-1,1])lily(side*49,-33,.38,light)
  c.restore()
  // Velvet cap, arches and coronet.
  path('M-52 -88 Q-76 -119 -39 -134 Q0 -151 39 -134 Q76 -119 52 -88Z',wine,outline,6)
  pair(()=>{
    path('M3 -140 C42 -163 82 -128 53 -97 M2 -142 Q33 -131 24 -93',null,outline,12)
    path('M3 -140 C42 -163 82 -128 53 -97 M2 -142 Q33 -131 24 -93',null,leaf,6)
    for(let i=1;i<6;i++)disc(59*Math.sin(i*.26),-144+21*(1-Math.cos(i*.29)),3.8,light)
  })
  path('M-57 -72 L-70 -112 L-37 -93 L-31 -121 L-16 -95 L0 -126 L16 -95 L31 -121 L37 -93 L70 -112 L57 -72 Q0 -91 -57 -72Z',leaf,outline,5)
  path('M-56 -83 Q0 -99 56 -83',null,shadow,5)
  for(let i=-3;i<=3;i++)disc(i*17,-87+i*i*.94,i%2?3.5:5,i%2?light:navy)
  disc(0,-145,11,leaf,outline,4)
  lily(0,-167,.54,gold)
  disc(0,141,9,scarlet,outline,4)
  path('M0 149 L9 160 L0 177 L-9 160Z',gold,outline,3)
  c.restore()
}
