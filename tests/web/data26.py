# dados SIMULADOS para os testes da v26 (cidade sintética, cômodo sintético, drone original)
import math,random,json,struct
random.seed(7)
LAT0,LON0=-23.5614,-46.6559
KX=math.cos(math.radians(LAT0))*111320;KY=110574
def ll(x,y):return {'lat':LAT0+y/KY,'lon':LON0+x/KX}
def city():
  E=[];i=1
  def way(pts,tags):
    nonlocal i;i+=1;E.append({'type':'way','id':i,'geometry':[ll(*p) for p in pts],'tags':tags})
  def node(x,y,tags):
    nonlocal i;i+=1;d=ll(x,y);E.append({'type':'node','id':i,'lat':d['lat'],'lon':d['lon'],'tags':tags})
  G=110
  for k in range(-5,6):
    t='primary' if k==0 else 'residential'
    way([(k*G,-560),(k*G,560)],{'highway':t,'name':f'Rua {k+6}'})
    way([(-560,k*G-40),(560,k*G-40)],{'highway':'primary' if k==1 else 'residential','name':f'Avenida {k+6}'})
  way([(-560,-560),(560,560)],{'highway':'secondary','name':'Avenida Diagonal'})
  way([(-560,-470),(-300,-430),(-80,-500),(150,-440),(400,-480),(560,-450)],{'waterway':'river','name':'Rio Azul'})
  way([(-470,-330),(-380,-300),(-330,-360),(-380,-420),(-470,-400),(-470,-330)],{'natural':'water'})
  park=[(240,250),(420,250),(420,420),(240,420),(240,250)];way(park,{'leisure':'park','name':'Parque Central'})
  for bx in range(-5,5):
    for by in range(-5,5):
      cx=bx*G+G/2;cy=by*G-40+G/2
      if 240<=cx<=420 and 250<=cy<=420:continue
      d=math.hypot(cx,cy)
      if d>520:continue
      for q in range(random.randint(2,4)):
        w=random.uniform(16,38);h=random.uniform(16,38);ox=random.uniform(-G/2+14,G/2-14-w);oy=random.uniform(-G/2+14,G/2-14-h)
        x0=cx+ox;y0=cy+oy;pts=[(x0,y0),(x0+w,y0),(x0+w,y0+h),(x0,y0+h),(x0,y0)]
        lv=max(1,int(random.expovariate(1/(14 if d<200 else 5))))
        if d<160 and random.random()<0.35:lv=random.randint(25,50)
        tags={'building':'yes','building:levels':str(lv)}
        if bx==2 and by==-2 and q==0:tags={'building':'hospital','amenity':'hospital','name':'Hospital São Lucas','building:levels':'9'}
        if bx==-3 and by==1 and q==0:tags={'building':'retail','shop':'mall','name':'Shopping Aurora','building:levels':'4'}
        way(pts,tags)
  node(-160,90,{'amenity':'pharmacy','name':'Farmácia Vida'});node(70,-170,{'amenity':'school','name':'Escola Horizonte'})
  node(-260,-200,{'amenity':'fuel','name':'Posto Estrela'});node(130,130,{'amenity':'restaurant','name':'Cantina do Bairro'})
  node(-60,300,{'amenity':'police','name':'Delegacia 4'});node(330,-100,{'shop':'supermarket','name':'Mercado Bom Preço'})
  return {'elements':E}
def route_to(x1,y1):
  pts=[(0,0),(0,y1),(x1,y1)]
  return {'routes':[{'distance':abs(y1)+abs(x1),'duration':(abs(y1)+abs(x1))/7.5,'geometry':{'coordinates':[[ll(*p)['lon'],ll(*p)['lat']] for p in pts]}}],'code':'Ok'}
def room():
  P=[]
  def add(x,y,z,c=None):P.append((x+random.gauss(0,0.008),y+random.gauss(0,0.008),z+random.gauss(0,0.008),c or random.randint(2,14)))
  W,D,H=5.0,4.0,2.6
  for _ in range(1600):add(random.uniform(-W/2,W/2),0,random.uniform(-D/2,D/2))
  for _ in range(5200):
    s=random.randint(0,3);y=random.uniform(0,H)
    if s==0:add(-W/2,y,random.uniform(-D/2,D/2))
    elif s==1:add(W/2,y,random.uniform(-D/2,D/2))
    elif s==2:add(random.uniform(-W/2,W/2),y,-D/2)
    else:
      x=random.uniform(-W/2,W/2)
      if -0.4<x<0.5 and y<2.05:continue   # porta
      add(x,y,D/2)
  def box(x0,x1,y0,y1,z0,z1,n):
    for _ in range(n):
      f=random.randint(0,4)
      if f==0:add(random.uniform(x0,x1),y1,random.uniform(z0,z1))
      elif f==1:add(x0,random.uniform(y0,y1),random.uniform(z0,z1))
      elif f==2:add(x1,random.uniform(y0,y1),random.uniform(z0,z1))
      elif f==3:add(random.uniform(x0,x1),random.uniform(y0,y1),z0)
      else:add(random.uniform(x0,x1),random.uniform(y0,y1),z1)
  box(-0.6,0.6,0.70,0.76,-0.4,0.4,700)                 # mesa
  for lx,lz in [(-0.55,-0.35),(0.55,-0.35),(0.55,0.35),(-0.55,0.35)]:
    for _ in range(40):add(lx,random.uniform(0,0.7),lz)
  box(-2.05,-1.55,0.0,0.85,-1.6,0.4,900)               # sofá
  box(1.55,2.05,0.0,1.8,-1.7,-0.9,700)                 # armário
  box(-0.25,0.15,0.0,0.9,0.75,1.1,250)                 # cadeira
  B=b''.join(struct.pack('<4f',*p) for p in P)
  def rect_v(x0,z0,x1,z1):return [[x0,0.1,z0],[x1,0.1,z1],[x1,2.3,z1],[x0,2.3,z0]]
  planes=[{'t':'chao','c':[0,0,0],'ex':4.6,'ez':3.6,'q':[0,0,0,1],'poly':[[-2.3,0,-1.8],[2.3,0,-1.8],[2.3,0,1.8],[-2.3,0,1.8]]},
   {'t':'parede','c':[-2.5,1.2,0],'ex':3.6,'ez':2.2,'q':[0,0,0.7071,0.7071],'poly':rect_v(-2.5,-1.8,-2.5,1.8)},
   {'t':'parede','c':[2.5,1.2,0],'ex':3.6,'ez':2.2,'q':[0,0,0.7071,0.7071],'poly':rect_v(2.5,-1.8,2.5,1.8)},
   {'t':'parede','c':[0,1.2,-2],'ex':4.6,'ez':2.2,'q':[0.7071,0,0,0.7071],'poly':rect_v(-2.3,-2,2.3,-2)},
   {'t':'mesa','c':[0,0.76,0],'ex':1.2,'ez':0.8,'q':[0,0,0,1],'poly':[[-0.6,0.76,-0.4],[0.6,0.76,-0.4],[0.6,0.76,0.4],[-0.6,0.76,0.4]]}]
  path=[];a=0
  for k in range(160):
    a=k/160*math.pi*2;path.append([round(1.4*math.cos(a),3),1.4,round(1.1*math.sin(a),3)])
  info={'voxels':len(P),'marker':False,'cam':[1.2,1.4,0.6,0,0,0,1],'path':path,'planes':planes,'dist':8.4}
  return B,info
# drone original (desenho próprio) para o teste do holograma
DRONE={"nome":"drone de entrega","plano":"corpo central achatado, quatro braços em X, motores e hélices nas pontas, câmera embaixo e luzes ciano","partes":[
 {"t":"caixa","pos":[0,0,30],"tam":[70,50,18],"raio":8,"cor":"#3A4150"},
 {"t":"semiesfera","pos":[0,0,39],"r":20,"cor":"#5A6578"},
 {"t":"caixa","pos":[36,0,30],"tam":[4,30,6],"raio":2,"cor":"#22E0FF"},
 {"t":"caixa","pos":[-36,0,30],"tam":[4,30,6],"raio":2,"cor":"#22E0FF"},
 {"t":"tubo_curvo","pos":[0,0,30],"r":4,"caminho":[[0,0,0],[60,60,4]],"cor":"#2E3440"},
 {"t":"tubo_curvo","pos":[0,0,30],"r":4,"caminho":[[0,0,0],[-60,60,4]],"cor":"#2E3440"},
 {"t":"tubo_curvo","pos":[0,0,30],"r":4,"caminho":[[0,0,0],[60,-60,4]],"cor":"#2E3440"},
 {"t":"tubo_curvo","pos":[0,0,30],"r":4,"caminho":[[0,0,0],[-60,-60,4]],"cor":"#2E3440"},
 {"t":"cilindro","pos":[60,60,36],"r":9,"h":14,"cor":"#4B5566"},{"t":"cilindro","pos":[-60,60,36],"r":9,"h":14,"cor":"#4B5566"},
 {"t":"cilindro","pos":[60,-60,36],"r":9,"h":14,"cor":"#4B5566"},{"t":"cilindro","pos":[-60,-60,36],"r":9,"h":14,"cor":"#4B5566"},
 {"t":"cilindro","pos":[60,60,44],"r":34,"h":1.5,"ri":31,"cor":"#22E0FF"},{"t":"cilindro","pos":[-60,60,44],"r":34,"h":1.5,"ri":31,"cor":"#22E0FF"},
 {"t":"cilindro","pos":[60,-60,44],"r":34,"h":1.5,"ri":31,"cor":"#22E0FF"},{"t":"cilindro","pos":[-60,-60,44],"r":34,"h":1.5,"ri":31,"cor":"#22E0FF"},
 {"t":"caixa","pos":[60,60,44.5],"tam":[60,6,1.2],"raio":0.5,"cor":"#9AA5C0"},{"t":"caixa","pos":[-60,60,44.5],"tam":[6,60,1.2],"raio":0.5,"cor":"#9AA5C0"},
 {"t":"caixa","pos":[60,-60,44.5],"tam":[6,60,1.2],"raio":0.5,"cor":"#9AA5C0"},{"t":"caixa","pos":[-60,-60,44.5],"tam":[60,6,1.2],"raio":0.5,"cor":"#9AA5C0"},
 {"t":"esfera","pos":[22,0,18],"r":9,"cor":"#111820"},{"t":"cilindro","pos":[30,0,18],"r":4,"h":3,"eixo":"x","cor":"#E8FFFF"},
 {"t":"cilindro","pos":[25,22,8],"r":2,"h":22,"cor":"#2E3440"},{"t":"cilindro","pos":[25,-22,8],"r":2,"h":22,"cor":"#2E3440"},
 {"t":"cilindro","pos":[-25,22,8],"r":2,"h":22,"cor":"#2E3440"},{"t":"cilindro","pos":[-25,-22,8],"r":2,"h":22,"cor":"#2E3440"},
 {"t":"caixa","pos":[0,22,1.5],"tam":[70,4,3],"raio":1.5,"cor":"#5A6578"},{"t":"caixa","pos":[0,-22,1.5],"tam":[70,4,3],"raio":1.5,"cor":"#5A6578"},
 {"t":"caixa","pos":[0,0,21],"tam":[40,30,1],"raio":1,"cor":"#22E0FF"}]}
