"""Draws public/assets/sky/night-moon.webp: the near side of the moon as an etching, softened to sit in the night sky.

Source: the NASA / USGS Clementine map as shipped with three.js (examples/textures/planets/moon_1024.jpg).
Usage: python3 etch.py moon_1024.jpg night-moon.webp   (needs numpy, scipy, pillow)
"""
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as G, map_coordinates as mc, zoom
src,out=sys.argv[1:3]; N=2048; R=.985
rng=np.random.default_rng(7)
m=np.asarray(Image.open(src).convert('L'),float)/255
y,x=np.mgrid[0:N,0:N]; X=((x+.5)/N*2-1)/R; Y=-((y+.5)/N*2-1)/R; r2=X*X+Y*Y; inside=r2<1; Z=np.sqrt(np.clip(1-r2,0,1))
roll=np.radians(3); xr=X*np.cos(roll)-Y*np.sin(roll); yr=X*np.sin(roll)+Y*np.cos(roll)
b=np.radians(-2); yy=yr*np.cos(b)+Z*np.sin(b); zz=-yr*np.sin(b)+Z*np.cos(b)
lat=np.arcsin(np.clip(yy,-1,1)); lon=np.arctan2(xr,zz)
H,W=m.shape
def tex(img,o=1): return mc(img,[(.5-lat/np.pi)*H-.5,(.5+lon/2/np.pi)*W-.5],order=o,mode='nearest')
alb=tex(G(m,2.2)); rel=tex(m,3)-tex(G(m,1.6))
def noise(s,seed=0,oct=4):
    g=np.random.default_rng(seed);v=np.zeros((N,N));a=1
    for i in range(oct):
        n=max(4,int(N/s)); z=g.standard_normal((n+3,n+3)); z=zoom(z,(N+4)/n,order=3)[:N,:N]; v+=a*z; a*=.55; s=max(1.5,s/2.1)
    return v/v.std()
def P(la,lo):
    la,lo=np.radians(la),np.radians(lo); v=np.array([np.cos(la)*np.sin(lo),np.sin(la),np.cos(la)*np.cos(lo)])
    yv=v[1]*np.cos(b)-v[2]*np.sin(b); xv=v[0]; return xv*np.cos(-roll)-yv*np.sin(-roll), xv*np.sin(-roll)+yv*np.cos(-roll)
warp=noise(180,3)*.012
# strokes: noise smeared along a flow
def lic(ang,L,seed):
    n=np.random.default_rng(seed).standard_normal((N,N)); n=G(n,1.5); s=np.zeros((N,N))
    dx,dy=np.cos(ang),-np.sin(ang)
    for sg in(1,-1):
        px,py=x.astype(float),y.astype(float)
        for i in range(L):
            ix=np.clip(px,0,N-1).astype(int);iy=np.clip(py,0,N-1).astype(int); s+=n[iy,ix]; px+=sg*dx[iy,ix]*1.6;py+=sg*dy[iy,ix]*1.6
    return s/s.std()
tx,ty=P(-43.3,-11.2); cx,cy=P(9.6,-20); kx,ky=P(8.1,-38); ax,ay=P(23.7,-47.5); px_,py_=P(-9,61)
def pol(x0,y0): return np.hypot(X-x0,Y-y0),np.arctan2(Y-y0,X-x0)
rt,at=pol(tx,ty); limbAng=np.arctan2(Y,X)+np.pi/2
wt=np.exp(-(rt/.75)**2)
rc,ac=pol(cx,cy); wc=np.exp(-(rc/.2)**2)*2; rk,ak=pol(kx,ky); wk=np.exp(-(rk/.1)**2)*2; rl,al=pol(ax,ay); wl=np.exp(-(rl/.09)**2)*2
wm=.15+1.2*np.clip((np.sqrt(np.clip(r2,0,1))-.72)/.28,0,1)
turb=noise(120,5,3)*1.1
c=sum(w*np.cos(2*a) for w,a in((wt,at),(wc,ac),(wk,ak),(wl,al),(wm,limbAng+turb*.35))); s_=sum(w*np.sin(2*a) for w,a in((wt,at),(wc,ac),(wk,ak),(wl,al),(wm,limbAng+turb*.35)))
ang=np.arctan2(s_,c)/2; strokes=lic(ang,26,1); fine=lic(ang+turb*.5,9,2)
# rays of a young crater
wob=noise(150,41,3)*.13
def rays(rr,aa,n,size,seed,sharp):
    g=np.random.default_rng(seed); v=np.zeros((N,N))
    for i in range(n):
        a0=g.uniform(-np.pi,np.pi); l=size*g.uniform(.35,1)*(1.7 if i%5==0 else 1); w=g.uniform(.5,1)*sharp
        d=np.abs((aa+wob-a0+np.pi)%(2*np.pi)-np.pi)*np.maximum(rr,.01)+0
        v=np.maximum(v,np.exp(-(d/(w*(.35+rr/size)))**2)*np.clip(1-rr/l,0,1)**.7)
    return v
core=lambda rr,s:np.exp(-(rr/s)**2)
T=np.clip((alb-.462)/(.556-.462),0,1); T=T*T*(3-2*T)
line=strokes*.6+fine*.8            # the engraver's lines
sea=1-T
south=core(np.hypot((X-.10)/1.0,(Y+.36)/1.05),.55)
tray=rays(rt,at,70,1.0,11,.007)
# land: mid grey made of fine lines, lit up towards Tycho
land=.47+.30*south+.45*tray+.7*core(rt,.075)+.22*core(rt,.2)+rel*1.9+line*.10+noise(16,31,3)*.05
seas=.05+rel*1.2+line*.03+1.0*np.clip(noise(11,21,3)-1.9,0,.8)+.30*tray*np.clip(1-rt/.8,0,1)
g=land*T+seas*sea
def crater(rr,aa,n,size,seed,ring,sharp):
    r_=rays(rr,aa,n,size,seed,sharp); halo=core(rr,size*.42)
    return .42*r_*(1+.25*line)+halo*(.24+line*.17)+.75*core((rr-ring)/1.0,ring*.45)
g+=crater(rc,ac,110,.23,12,.020,.0036)+crater(rk,ak,50,.11,13,.010,.003)+crater(rl,al,40,.10,14,.012,.003)
g-=.6*core(rc,.009)+.5*core(rt,.012)-.35*core(rt-.026,.007)
shade=np.clip((X*-.72+Y*-.60)-.60,0,1)/.40; limb=np.clip((np.sqrt(np.clip(r2,0,1))-.86)/.14,0,1)
g+=limb*(line*.10-.10)-1.0*shade**1.3
hard=1/(1+np.exp(-(g-.45)/.045)); soft=np.clip(g*1.05-.02,0,1)**1.15
v=.42*hard+.58*soft
v=np.where(inside,v,0)
big=np.asarray(Image.fromarray((np.clip(v,0,1)*255).astype('uint8')).resize((1024,1024),Image.LANCZOS),float)/255
disc=np.asarray(Image.fromarray((inside*255).astype('uint8')).resize((1024,1024),Image.LANCZOS),float)/255
# Soften the lines and lift the seas: at full contrast the moon looked cut out of the sky
blur=lambda s:G(big,s)/np.clip(G(disc,s),.35,1)
v=np.clip((.15*G(big,1.2)+.40*blur(4)+.45*blur(9))/.8,0,1); v=.42+.58*v
Image.fromarray((v*255).astype('uint8')).save(out,quality=86)
