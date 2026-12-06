/* AUREN v27: motor orgânico em WebAssembly (C sem bibliotecas).
   Avalia um campo de distância (SDF) de várias partes (esfera, elipsoide, caixa, cápsula, cilindro, cone, toro)
   com união/recorte/interseção suaves, ruído e torção, e gera a malha por marching tetrahedra (variante do
   marching cubes com 6 tetraedros por cubo: a malha sai fechada, sem buracos). Só avalia os blocos perto da
   superfície (faixa estreita): gasta pouca memória no celular.
   Compilar: clang --target=wasm32 -O3 -nostdlib -Wl,--no-entry -Wl,--export-dynamic -o sdf27.wasm sdf27.c */
typedef unsigned int u32;
#define EXPORT __attribute__((visibility("default")))
#define ST 32
extern unsigned char __heap_base;
static u32 heap_top=0;
static float *PRG;static int NP;static float LIP=1.6f;
static float *VX;static u32 *TR;static u32 *HK;static u32 *HV;static u32 HCAP,MAXV,MAXT,NV,NT;
static float OX,OY,OZ,H;static int NX,NY,NZ;
static float BV[9*9*9];
EXPORT u32 mem_alloc(u32 bytes){if(!heap_top)heap_top=(u32)&__heap_base;heap_top=(heap_top+15)&~15u;u32 p=heap_top;heap_top+=bytes;
  u32 need=(heap_top+65535)/65536,have=__builtin_wasm_memory_size(0);if(need>have){if(__builtin_wasm_memory_grow(0,need-have)==(u32)-1)return 0;}return p;}
EXPORT void mem_reset(void){heap_top=(u32)&__heap_base;}
static inline float fmn(float a,float b){return a<b?a:b;}
static inline float fmx(float a,float b){return a>b?a:b;}
static inline float fab(float a){return a<0?-a:a;}
static inline float sq(float a){return __builtin_sqrtf(a);}
static inline float clampf(float x,float a,float b){return x<a?a:x>b?b:x;}
static float sinp(float x){/* seno com redução de faixa */const float TP=6.28318530718f;x=x-TP*__builtin_floorf(x/TP+0.5f);
  const float B=1.27323954474f,C=-0.40528473456f;float y=B*x+C*x*fab(x);return 0.225f*(y*fab(y)-y)+y;}
static inline float cosp(float x){return sinp(x+1.57079632679f);}
static float hash3(int x,int y,int z){u32 h=(u32)x*374761393u+(u32)y*668265263u+(u32)z*2147483647u;h=(h^(h>>13))*1274126177u;h^=h>>16;return (float)(h&0xffffff)/16777215.0f*2.0f-1.0f;}
static float vnoise(float x,float y,float z){int ix=(int)__builtin_floorf(x),iy=(int)__builtin_floorf(y),iz=(int)__builtin_floorf(z);float fx=x-ix,fy=y-iy,fz=z-iz;
  fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);fz=fz*fz*(3-2*fz);
  float a=hash3(ix,iy,iz),b=hash3(ix+1,iy,iz),c=hash3(ix,iy+1,iz),d=hash3(ix+1,iy+1,iz),e=hash3(ix,iy,iz+1),f=hash3(ix+1,iy,iz+1),g=hash3(ix,iy+1,iz+1),h=hash3(ix+1,iy+1,iz+1);
  float x1=a+(b-a)*fx,x2=c+(d-c)*fx,x3=e+(f-e)*fx,x4=g+(h-g)*fx;float y1=x1+(x2-x1)*fy,y2=x3+(x4-x3)*fy;return y1+(y2-y1)*fz;}
static float prim(const float *P,float x,float y,float z){
  int t=(int)P[0];const float *M=P+3;
  float lx=M[0]*x+M[1]*y+M[2]*z+M[3],ly=M[4]*x+M[5]*y+M[6]*z+M[7],lz=M[8]*x+M[9]*y+M[10]*z+M[11];
  if(P[24]!=0){float a=P[24]*lz,c=cosp(a),s=sinp(a);float nx=c*lx-s*ly,ny=s*lx+c*ly;lx=nx;ly=ny;}
  const float *q=P+16;float d;
  if(t==1){d=sq(lx*lx+ly*ly+lz*lz)-q[0];}
  else if(t==2){float ax=lx/q[0],ay=ly/q[1],az=lz/q[2],bx=lx/(q[0]*q[0]),by=ly/(q[1]*q[1]),bz=lz/(q[2]*q[2]);float k0=sq(ax*ax+ay*ay+az*az),k1=sq(bx*bx+by*by+bz*bz);d=k1>1e-9f?k0*(k0-1)/k1:-fmn(q[0],fmn(q[1],q[2]));}
  else if(t==3){float r=q[3];float qx=fab(lx)-q[0]+r,qy=fab(ly)-q[1]+r,qz=fab(lz)-q[2]+r;float mx=fmx(qx,0),my=fmx(qy,0),mz=fmx(qz,0);d=sq(mx*mx+my*my+mz*mz)+fmn(fmx(qx,fmx(qy,qz)),0)-r;}
  else if(t==4){float r1=q[0],r2=q[1],h=q[2];float qx=sq(lx*lx+ly*ly),qy=lz;if(h<1e-4f){d=sq(qx*qx+qy*qy)-fmx(r1,r2);}
    else{float b=(r1-r2)/h;if(b>0.999f)b=0.999f;if(b<-0.999f)b=-0.999f;float a=sq(1-b*b),k=-b*qx+a*qy;
      if(k<0)d=sq(qx*qx+qy*qy)-r1;else if(k>a*h)d=sq(qx*qx+(qy-h)*(qy-h))-r2;else d=a*qx+b*qy-r1;}}
  else if(t==5){float r=q[0],hh=q[1]*0.5f,rr=q[2];float dx=sq(lx*lx+ly*ly)-r+rr,dy=fab(lz)-hh+rr;float mx=fmx(dx,0),my=fmx(dy,0);d=fmn(fmx(dx,dy),0)+sq(mx*mx+my*my)-rr;}
  else if(t==6){float r1=q[0],r2=q[1],hh=q[2]*0.5f;float qx=sq(lx*lx+ly*ly),qy=lz;float k1x=r2,k1y=hh,k2x=r2-r1,k2y=2*hh;
    float cax=qx-fmn(qx,qy<0?r1:r2),cay=fab(qy)-hh;float tt=((k1x-qx)*k2x+(k1y-qy)*k2y)/(k2x*k2x+k2y*k2y);tt=clampf(tt,0,1);
    float cbx=qx-k1x+k2x*tt,cby=qy-k1y+k2y*tt;float s=(cbx<0&&cay<0)?-1.f:1.f;d=s*sq(fmn(cax*cax+cay*cay,cbx*cbx+cby*cby));}
  else if(t==7){float a=sq(lx*lx+ly*ly)-q[0];d=sq(a*a+lz*lz)-q[1];}
  else d=1e9f;
  d*=P[15];
  if(P[27]>0)d=fab(d)-P[27];
  if(P[25]!=0)d+=P[25]*vnoise(x*P[26],y*P[26],z*P[26]);
  return d;}
static float sdf(float x,float y,float z){
  float d=1e9f;
  for(int i=0;i<NP;i++){const float *P=PRG+i*ST;float b=prim(P,x,y,z);int op=(int)P[1];float k=P[2];
    if(i==0){d=b;continue;}
    if(op==0){if(k>0){float h=fmx(k-fab(d-b),0)/k;d=fmn(d,b)-h*h*k*0.25f;}else d=fmn(d,b);}
    else if(op==1){if(k>0){float h=fmx(k-fab(-d-b),0)/k;d=-(fmn(-d,b)-h*h*k*0.25f);}else d=fmx(d,-b);}
    else{if(k>0){float h=fmx(k-fab(-d+b),0)/k;d=-(fmn(-d,-b)-h*h*k*0.25f);}else d=fmx(d,b);}}
  return d;}
EXPORT float sdf_at(float x,float y,float z){return sdf(x,y,z);}
EXPORT void set_prog(float *p,int n,float lip){PRG=p;NP=n;LIP=lip;}
EXPORT void set_out(float *vx,u32 *tr,u32 *hk,u32 *hv,u32 maxv,u32 maxt,u32 hcap){VX=vx;TR=tr;HK=hk;HV=hv;MAXV=maxv;MAXT=maxt;HCAP=hcap;}
EXPORT u32 nverts(void){return NV;}
static int over;
static u32 vert(u32 key,float ax,float ay,float az,float va,float bx,float by,float bz,float vb){
  u32 h=(key*2654435761u)&(HCAP-1);for(;;){u32 k=HK[h];if(k==0)break;if(k==key+1)return HV[h];h=(h+1)&(HCAP-1);}
  if(NV>=MAXV){over=1;return 0;}float t=va/(va-vb);if(t<0)t=0;if(t>1)t=1;
  VX[NV*3]=ax+(bx-ax)*t;VX[NV*3+1]=ay+(by-ay)*t;VX[NV*3+2]=az+(bz-az)*t;HK[h]=key+1;HV[h]=NV;return NV++;}
static const int PERM[6][3]={{0,1,2},{0,2,1},{1,0,2},{1,2,0},{2,0,1},{2,1,0}};
static void tri(u32 a,u32 b,u32 c,float cix,float ciy,float ciz,float cox,float coy,float coz){
  if(NT>=MAXT){over=1;return;}if(a==b||b==c||a==c)return;
  float *A=VX+a*3,*B=VX+b*3,*C=VX+c*3;float ux=B[0]-A[0],uy=B[1]-A[1],uz=B[2]-A[2],vx=C[0]-A[0],vy=C[1]-A[1],vz=C[2]-A[2];
  float nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;float dd=nx*(cox-cix)+ny*(coy-ciy)+nz*(coz-ciz);
  if(dd<0){u32 t=b;b=c;c=t;}TR[NT*3]=a;TR[NT*3+1]=b;TR[NT*3+2]=c;NT++;}
/* um tetraedro: p (posições), v (valores), g (índice global do ponto) */
static void tet(float P[4][3],float v[4],u32 g[4],int dir[4]){
  int in=0,m=0;for(int i=0;i<4;i++)if(v[i]<0){in++;m|=1<<i;}if(in==0||in==4)return;
  float cix=0,ciy=0,ciz=0,cox=0,coy=0,coz=0;int ni=0,no=0;
  for(int i=0;i<4;i++){if(v[i]<0){cix+=P[i][0];ciy+=P[i][1];ciz+=P[i][2];ni++;}else{cox+=P[i][0];coy+=P[i][1];coz+=P[i][2];no++;}}
  cix/=ni;ciy/=ni;ciz/=ni;cox/=no;coy/=no;coz/=no;
  u32 e[6];int ne=0;int I[4],O[4],nI=0,nO=0;for(int i=0;i<4;i++){if(m>>i&1)I[nI++]=i;else O[nO++]=i;}
  #define EV(i,j) ({int _i=(i),_j=(j);if(_i>_j){int _t=_i;_i=_j;_j=_t;} u32 key=g[_i]*8u+(u32)(dir[_j]^dir[_i]); vert(key,P[_i][0],P[_i][1],P[_i][2],v[_i],P[_j][0],P[_j][1],P[_j][2],v[_j]);})
  if(nI==1){u32 a=EV(I[0],O[0]),b=EV(I[0],O[1]),c=EV(I[0],O[2]);tri(a,b,c,cix,ciy,ciz,cox,coy,coz);}
  else if(nO==1){u32 a=EV(O[0],I[0]),b=EV(O[0],I[1]),c=EV(O[0],I[2]);tri(a,b,c,cix,ciy,ciz,cox,coy,coz);}
  else{u32 a=EV(I[0],O[0]),b=EV(I[0],O[1]),c=EV(I[1],O[1]),d=EV(I[1],O[0]);tri(a,b,c,cix,ciy,ciz,cox,coy,coz);tri(a,c,d,cix,ciy,ciz,cox,coy,coz);}
  (void)e;(void)ne;}
EXPORT int mesh(float ox,float oy,float oz,float h,int nx,int ny,int nz){
  OX=ox;OY=oy;OZ=oz;H=h;NX=nx;NY=ny;NZ=nz;NV=0;NT=0;over=0;for(u32 i=0;i<HCAP;i++)HK[i]=0;
  const int B=8;int bx=(nx+B-1)/B,by=(ny+B-1)/B,bz=(nz+B-1)/B;float hd=0.8660254f*B*h;
  u32 W=(u32)nx+1,WH=W*((u32)ny+1);
  for(int kz=0;kz<bz;kz++)for(int ky=0;ky<by;ky++)for(int kx=0;kx<bx;kx++){
    int x0=kx*B,y0=ky*B,z0=kz*B,x1=x0+B,y1=y0+B,z1=z0+B;if(x1>nx)x1=nx;if(y1>ny)y1=ny;if(z1>nz)z1=nz;
    float cx=OX+(x0+x1)*0.5f*h,cy=OY+(y0+y1)*0.5f*h,cz=OZ+(z0+z1)*0.5f*h;float dc=sdf(cx,cy,cz);if(fab(dc)>hd*LIP+h)continue;
    int sx=x1-x0+1,sy=y1-y0+1,sz=z1-z0+1;
    for(int k=0;k<sz;k++)for(int j=0;j<sy;j++)for(int i=0;i<sx;i++)BV[(k*9+j)*9+i]=sdf(OX+(x0+i)*h,OY+(y0+j)*h,OZ+(z0+k)*h);
    for(int k=0;k<sz-1;k++)for(int j=0;j<sy-1;j++)for(int i=0;i<sx-1;i++){
      float cv[8];int pos=0,neg=0;for(int c=0;c<8;c++){float q=BV[((k+(c>>2&1))*9+j+(c>>1&1))*9+i+(c&1)];if(q==0)q=1e-7f;cv[c]=q;if(q<0)neg++;else pos++;}
      if(!neg||!pos)continue;
      int gx=x0+i,gy=y0+j,gz=z0+k;
      for(int t=0;t<6;t++){int c[4];c[0]=0;c[1]=1<<PERM[t][0];c[2]=c[1]|(1<<PERM[t][1]);c[3]=7;
        float P[4][3],v[4];u32 g[4];int dir[4];
        for(int q=0;q<4;q++){int b=c[q],dx=b&1,dy=b>>1&1,dz=b>>2&1;P[q][0]=OX+(gx+dx)*h;P[q][1]=OY+(gy+dy)*h;P[q][2]=OZ+(gz+dz)*h;v[q]=cv[b];
          g[q]=(u32)(gz+dz)*WH+(u32)(gy+dy)*W+(u32)(gx+dx);dir[q]=b;}
        /* a chave da aresta usa o ponto de menor índice e a direção (bits) até o outro: como no caminho de Kuhn os
           cantos estão encaixados (c0⊂c1⊂c2⊂c3), o "menor" é sempre o de índice menor do par */
        tet(P,v,g,dir);if(over)return -1;}
    }
  }
  return (int)NT;}
