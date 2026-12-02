#!/usr/bin/env python3
"""Open World Mayhem — TODOS os conversores num arquivo só.

Uso:
    python3 convert_all.py list                         lista os comandos
    python3 convert_all.py <comando> --help             mostra o "Uso" original daquele conversor
    python3 convert_all.py <comando> <argumentos...>    roda o conversor (mesmos argumentos do convert_<comando>.py antigo)
    python3 convert_all.py all <config.json>            roda vários em sequência (modelo: python3 convert_all.py all --exemplo)

Comandos (cada um é o convert_<nome>.py original, sem mudar a lógica):
    cacti      vegetação do pack "Poly Desert Free" -> cacti.js
    car        glTF "Broken Car" -> car.js
    cherry     "Cherry Blossom Trees" -> cherry.js
    dunes      mapa de altura "Dune - Arrakis" -> dunes.js
    hair       cabelos Spiky / SSJ5 -> hair-data.js + spiky_hair_1mb.glb
    idle       troca o clipe idle dentro do avatar.js
    joseph     Joseph.obj + Joseph.png -> joseph.js
    knife      faca de combate (.glb) -> knife.js
    mountains  montanhas (FBX) -> mountains.js
    ps1        "PS1 TREES AND BUSHES" -> ps1trees.js
    punches    retarget dos golpes (GLBs Quaternius) -> punch-clips.js
    shadowman  "Shadow Man" -> shadowman.js
    snake      cobra -> snake_pack.js
    stungun    stun gun (zip ou pasta) -> stungun.js
    sword      golpes de espada -> sword-clips.js
    zombie     zumbi -> zombie.js

Dependências do Python: numpy, scipy, pillow (matplotlib só nos --preview). Cada comando importa só o que usa.

Arquivos EXTERNOS que alguns comandos ainda esperam ao lado deste script (não faziam parte dos .py enviados):
    meshtools.py        usado por `cacti`   (simplificar, b64)
    fbxread.py          usado por `mountains` (malhas)
    qem_simplify.cpp    usado por `hair`    (compilado com g++ na primeira execução)
    zombie_code.js      usado por `zombie`  (só se o zombie.js de saída ainda não existir)
"""
import sys, os, json
from types import SimpleNamespace


# ====================================================================================================
# comando: punches   (origem: convert_punches.py)
# ====================================================================================================
def _punches_lib(argv=()):
    """OWM — retarget dos golpes (GLBs Quaternius UAL, 66 juntas) para o rig de 11 ossos do avatar.

Uso:  python3 convert_punches.py <pasta com os GLBs> [punch-clips.js]
Reescreve os blocos m1/m2/lmb de punch-clips.js (dur/frames/hit/source são mantidos; a mão de 1ª pessoa é preservada)
e cria/atualiza o bloco 'block' (Block_-_both_arms_high.glb). GLB ausente na pasta = clipe pulado.

Método (retarget em espaço de mundo, independente dos eixos locais de cada rig):
  Δ(f)  = R_pose_mundo(f) · R_bind_mundo⁻¹        rotação de mundo da junta UAL em relação ao bind (inverseBindMatrices)
  S     = menor rotação que leva a direção de repouso do osso do avatar (A-pose) à direção de bind da junta UAL (T-pose)
  R_av  = Δ(f) · S                                orientação de mundo do osso do avatar → mesma direção absoluta do GLB
  local = R_pai_av⁻¹ · R_av                       o que vai em bone.quaternion (identidade = bind do avatar)
Os quaternions são ABSOLUTOS em relação ao bind do avatar (frame 0 = postura de guarda, não identidade).
Posição do quadril: deslocamento do pelve relativo ao bind (inclui o agachado da guarda e o passo do M2), escalado pela altura do quadril do avatar.
"""
    import sys,os,re,base64,json,struct
    import numpy as np
    from scipy.spatial.transform import Rotation as R

    # ---- leitor mínimo de GLB ----
    def load(path):
        b=open(path,'rb').read()
        l=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+l])
        off=20+l; bl=struct.unpack('<I',b[off:off+4])[0]; bin_=b[off+8:off+8+bl]
        return j,bin_
    CT={5126:'<f4',5123:'<u2',5125:'<u4',5121:'u1',5122:'<i2',5120:'i1'}
    NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
    def acc(j,bin_,i):
        a=j['accessors'][i]; bv=j['bufferViews'][a['bufferView']]
        n=NC[a['type']]; dt=np.dtype(CT[a['componentType']])
        o=bv.get('byteOffset',0)+a.get('byteOffset',0)
        arr=np.frombuffer(bin_,dtype=dt,count=a['count']*n,offset=o).astype(float)
        return arr.reshape(a['count'],n) if n>1 else arr
    def local_mat(n):
        M=np.eye(4)
        if 'matrix' in n: return np.array(n['matrix']).reshape(4,4).T
        S=np.diag(list(n.get('scale',[1,1,1]))+[1])
        Rm=np.eye(4); Rm[:3,:3]=R.from_quat(n.get('rotation',[0,0,0,1])).as_matrix()
        T=np.eye(4); T[:3,3]=n.get('translation',[0,0,0])
        return T@Rm@S


    ORDER=['hip','upper','hm','LA','LE','RA','RE','LL','LK','RL','RK']
    PARENT={'hip':None,'upper':'hip','hm':'upper','LA':'upper','LE':'LA','RA':'upper','RE':'RA','LL':'hip','LK':'LL','RL':'hip','RK':'RL'}
    # osso do avatar -> (junta UAL que dá a orientação, junta filha p/ direção de bind | None = sem swing de bind)
    MAP={'hip':('pelvis',None),'upper':('spine_03',None),'hm':('Head',None),
         'LA':('upperarm_l','lowerarm_l'),'LE':('lowerarm_l','hand_l'),'RA':('upperarm_r','lowerarm_r'),'RE':('lowerarm_r','hand_r'),
         'LL':('thigh_l','calf_l'),'LK':('calf_l','foot_l'),'RL':('thigh_r','calf_r'),'RK':('calf_r','foot_r')}
    # direção de repouso (A-pose) de cada osso do avatar
    AVB={'bones':{"hip": [None, [0, 0.8451807228915663, 0]], "upper": ["hip", [0, 0, 0]], "hm": ["upper", [0, 0.6246987951807229, 0]], "LA": ["upper", [0.19292168674698795, 0.5879518072289157, 0]], "LE": ["LA", [0.14698795180722893, -0.3582831325301206, 0]], "LL": ["hip", [0.11024096385542168, -0.01837349397590363, 0]], "LK": ["LL", [0.02756024096385542, -0.3674698795180723, 0]], "RA": ["upper", [-0.19292168674698795, 0.5879518072289157, 0]], "RE": ["RA", [-0.14698795180722893, -0.3582831325301206, 0]], "RL": ["hip", [-0.11024096385542168, -0.01837349397590363, 0]], "RK": ["RL", [-0.02756024096385542, -0.3674698795180723, 0]]},'hipY':0.8451807228915663}   # esqueleto do avatar (lowpoly.js / avatar.js): pai e posição local de cada osso
    def avdir(b):
        v=lambda n:np.array(AVB['bones'][n][1],float)
        d={'LA':v('LE'),'RA':v('RE'),'LL':v('LK'),'RL':v('RK')}
        if b in d:return d[b]/np.linalg.norm(d[b])
        if b=='LE':return avdir('LA')   # antebraço continua a direção do braço
        if b=='RE':return avdir('RA')
        if b=='LK':return avdir('LL')
        if b=='RK':return avdir('RL')
        return None
    HIPY=AVB['hipY']
    FPS=30.0

    def swing(a,b):
        a=a/np.linalg.norm(a);b=b/np.linalg.norm(b);c=np.cross(a,b);s=np.linalg.norm(c);d=float(np.dot(a,b))
        if s<1e-9:return R.identity() if d>0 else R.from_rotvec(np.pi*np.array([0,0,1.0]))
        return R.from_rotvec(c/s*np.arctan2(s,d))

    def sample_channel(times,vals,t,quat):
        if t<=times[0]:return vals[0]
        if t>=times[-1]:return vals[-1]
        i=int(np.searchsorted(times,t,side='right')-1);u=(t-times[i])/(times[i+1]-times[i])
        if quat:
            a=vals[i];b=vals[i+1]
            if np.dot(a,b)<0:b=-b
            q=a*(1-u)+b*u;return q/np.linalg.norm(q)   # nlerp (30 fps, passos curtos)
        return vals[i]*(1-u)+vals[i+1]*u

    def convert(path,nframes):
        j,b=load(path);nodes=j['nodes'];sk=j['skins'][0];jn=sk['joints']
        names=[nodes[i].get('name') for i in jn];jidx={n:i for i,n in enumerate(jn)};byname={n:jn[k] for k,n in enumerate(names)}
        par={}
        for i,n in enumerate(nodes):
            for c in n.get('children',[]):par[c]=i
        ibm=acc(j,b,sk['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
        Wbind={n:np.linalg.inv(ibm[k]) for k,n in enumerate(names)}
        chans={}
        for ch in j['animations'][0]['channels']:
            s=j['animations'][0]['samplers'][ch['sampler']]
            chans[(ch['target']['node'],ch['target']['path'])]=(acc(j,b,s['input']),acc(j,b,s['output']))
        order=[]  # nós em ordem pai→filho
        def depth(i):
            d=0
            while i in par:i=par[i];d+=1
            return d
        allnodes=sorted(range(len(nodes)),key=depth)
        dur=max(c[0][-1] for c in chans.values())
        out_q=np.zeros((nframes,len(ORDER),4));out_p=np.zeros((nframes,3))
        pel0=None
        for f in range(nframes):
            t=min(f/FPS,dur);W={}
            for i in allnodes:
                n=nodes[i];tr=np.array(n.get('translation',[0,0,0]),float);ro=np.array(n.get('rotation',[0,0,0,1]),float);sc=np.array(n.get('scale',[1,1,1]),float)
                if (i,'translation') in chans:tt,vv=chans[(i,'translation')];tr=sample_channel(tt,vv,t,False)
                if (i,'rotation') in chans:tt,vv=chans[(i,'rotation')];ro=sample_channel(tt,vv,t,True)
                M=np.eye(4);M[:3,:3]=R.from_quat(ro).as_matrix()@np.diag(sc);M[:3,3]=tr
                W[i]=(W[par[i]]@M) if i in par else M
            Rw={}
            for bn in ORDER:
                u,ch=MAP[bn];ui=byname[u]
                Rpose=R.from_matrix(W[ui][:3,:3]/np.cbrt(abs(np.linalg.det(W[ui][:3,:3]))));Rb=R.from_matrix(Wbind[u][:3,:3]/np.cbrt(abs(np.linalg.det(Wbind[u][:3,:3]))))
                delta=Rpose*Rb.inv()
                S=R.identity()
                if ch:
                    ubind=Wbind[ch][:3,3]-Wbind[u][:3,3];S=swing(avdir(bn),ubind)
                Rw[bn]=delta*S
            for k,bn in enumerate(ORDER):
                p=PARENT[bn];loc=(Rw[p].inv()*Rw[bn]) if p else Rw[bn]
                q=loc.as_quat()
                if q[3]<0:q=-q
                out_q[f,k]=q
            pel=W[byname['pelvis']][:3,3].copy()
            out_p[f]=(pel-Wbind['pelvis'][:3,3])*(HIPY/Wbind['pelvis'][1,3])   # relativo ao bind: preserva o agachado da guarda
        return out_q,out_p,dur

    def encode(q,p,fp_old):
        n=q.shape[0];buf=np.zeros((n,53),dtype='<i2')
        buf[:,:3]=np.clip(np.round(p*10000),-32767,32767)
        buf[:,3:47]=np.clip(np.round(q.reshape(n,44)*32767),-32767,32767)
        buf[:,47:]=fp_old
        return base64.b64encode(buf.tobytes()).decode()

    # Block (segurar M2 no modo CHUTE/BLOCK): clipe novo, não existia em punch-clips.js. Raise 0,3–0,6 s · segura ~0,6–1,1 s · baixa 1,2–1,6 s.
    # A mão de 1ª pessoa não vem do GLB: sai da guarda (GUARD do avatar.js) até BLOCK_FP, na proporção do quanto os braços já subiram.
    GUARD_FP=np.array([.21,-.22,-.44,0,0,0]);BLOCK_FP=np.array([.09,-.06,-.42,0,0,0])
    def block_fp(q):
        ang=lambda a,b:np.degrees(2*np.arccos(min(1.0,abs(float(np.dot(a,b))))))
        n=q.shape[0];up=np.zeros(n)
        for f in range(n):up[f]=np.mean([ang(q[f,k],q[0,k]) for k in (3,5)])   # LA, RA relativos ao frame 0
        up=np.clip(up/np.percentile(up,90),0,1);up=up*up*(3-2*up)          # 0 = guarda, 1 = braços no alto
        fp=GUARD_FP[None,:]+(BLOCK_FP-GUARD_FP)[None,:]*up[:,None]
        return np.clip(np.round(fp*8000),-32767,32767).astype('<i2')

    def main():
        d=argv[1];js=argv[2] if len(argv)>2 else 'punch-clips.js'
        src=open(js,encoding='utf-8').read()
        files={'m1':'Punch_-_jab_left_2.glb','m2':'Punch_-_hook_right_2.glb','lmb':'Punch_-_cross_right_2.glb','block':'Block_-_both_arms_high.glb'}
        for cid,fn in files.items():
            path=os.path.join(d,fn)
            if not os.path.exists(path):print(cid,'->',fn,'não encontrado: pulado');continue
            m=re.search(cid+r':\{dur:([\d.]+),frames:(\d+),hit:([\d.]+),source:"[^"]*",data:decode\((.*?)\)\},',src,re.S)
            if cid=='block':
                j,b=load(path);gdur=float(max(acc(j,b,s['input'])[-1] for s in j['animations'][0]['samplers']))
                frames=int(round(gdur*FPS))+1;q,p,gdur=convert(path,frames)
                dur,hit=('%.8g'%gdur),'0'
                fp=block_fp(q)
            else:
                dur,frames,hit,body=m.group(1),int(m.group(2)),m.group(3),m.group(4)
                old=np.frombuffer(base64.b64decode(''.join(re.findall(r'"([^"]*)"',body))),dtype='<i2').reshape(frames,53)
                q,p,gdur=convert(path,frames)
                assert abs(gdur-float(dur))<0.01,(cid,gdur,dur)
                fp=old[:,47:]
            b64=encode(q,p,fp)
            lines=[b64[i:i+120] for i in range(0,len(b64),120)]
            newbody='\n'+' +\n'.join('"%s"'%l for l in lines)+'\n'
            new=f'{cid}:{{dur:{dur},frames:{frames},hit:{hit},source:"{fn}",data:decode({newbody})}},'
            if m:src=src[:m.start()]+new+src[m.end():]
            else:
                k=src.index('\n};\nconst qa=');src=src[:k+1]+new+src[k:]   # clipe novo: entra no fim do objeto clips
            print(cid,'frames',frames,'ok')
        open(js,'w',encoding='utf-8').write(src)
    return SimpleNamespace(**locals())


# ====================================================================================================
# comando: cacti   (origem: convert_cacti.py)
# ====================================================================================================
def cmd_cacti(argv):
    """Open World Mayhem — converte a vegetação do pack "Poly Desert Free v1.1" (Runemark Studio) em cacti.js.
Uso: python3 convert_cacti.py "<pasta OBJ>" "<atlas.png>" cacti.js [--preview pasta]
Mesma ideia das coníferas: o atlas do pack são só amostras de cor chapadas, então a cor vai GRAVADA NOS VÉRTICES (sem textura no jogo).
Os modelos têm milhares de triângulos (os espinhos são estrelinhas minúsculas): cada um ganha 2 LODs por simplificação de malha
(quadrics, de meshtools.py), com normais copiadas do vértice original mais próximo. Só precisa de numpy, scipy e pillow."""
    import sys,os,json,base64
    import numpy as np
    from PIL import Image
    from scipy.spatial import cKDTree
    sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
    from meshtools import simplificar,b64

    # nome -> (grupo, razão do LOD perto, razão do LOD longe)
    MODELOS=[('cactus01','pad',.45,.15),('cactus02','saguaro',.35,.11),('cactus03','barrel',.55,.2),('aloe','aloe',.5,.17)]

    def amostra(tex,uv):
        h,w=tex.shape[:2];x=np.clip(uv[:,0]*w-.5,0,w-1.001);y=np.clip((1-uv[:,1])*h-.5,0,h-1.001)   # OBJ: v de baixo pra cima
        x0=x.astype(int);y0=y.astype(int);fx=(x-x0)[:,None];fy=(y-y0)[:,None]
        return tex[y0,x0]*(1-fx)*(1-fy)+tex[y0,x0+1]*fx*(1-fy)+tex[y0+1,x0]*(1-fx)*fy+tex[y0+1,x0+1]*fx*fy

    def ler_obj(path,tex):
        V=[];VT=[];VN=[];cantos={};P=[];N=[];UV=[];F=[]
        for l in open(path,encoding='utf-8',errors='ignore'):
            t=l.split()
            if not t:continue
            if t[0]=='v':V.append([float(x) for x in t[1:4]])
            elif t[0]=='vt':VT.append([float(x) for x in t[1:3]])
            elif t[0]=='vn':VN.append([float(x) for x in t[1:4]])
            elif t[0]=='f':
                ids=[]
                for c in t[1:]:
                    a=c.split('/');vi=int(a[0])-1;ti=int(a[1])-1 if len(a)>1 and a[1] else -1;ni=int(a[2])-1 if len(a)>2 and a[2] else -1
                    k=(vi,ti,ni)
                    if k not in cantos:cantos[k]=len(P);P.append(V[vi]);UV.append(VT[ti] if ti>=0 else [0,0]);N.append(VN[ni] if ni>=0 else [0,1,0])
                    ids.append(cantos[k])
                for i in range(1,len(ids)-1):F.append([ids[0],ids[i],ids[i+1]])
        P=np.array(P);UV=np.array(UV);N=np.array(N);F=np.array(F)
        return P,N,F,amostra(tex,UV)

    def lod(P,N,F,C,razao):
        # solda por (posição, cor): a fronteira de cor (espinho/flor × corpo) vira borda e é protegida na simplificação
        chave={};remap=np.zeros(len(P),int);Pw=[];Cw=[]
        for i in range(len(P)):
            k=(tuple(np.round(P[i],4)),tuple(np.round(C[i]/4)))
            if k not in chave:chave[k]=len(Pw);Pw.append(P[i]);Cw.append(C[i])
            remap[i]=chave[k]
        Fw=np.array([f for f in (tuple(remap[t]) for t in F) if len(set(f))==3])
        alvo=max(80,int(len(Fw)*razao));Ps,Cs,Fs=simplificar(np.array(Pw),Fw,np.array(Cw),alvo)
        usados=np.unique(Fs);novo={v:i for i,v in enumerate(usados)};Fn=np.array([[novo[v] for v in f] for f in Fs])
        Pn=Ps[usados];Cn=Cs[usados];arv=cKDTree(P);_,j=arv.query(Pn);Nn=N[j]   # normal do vértice original mais próximo
        return Pn,Nn,Cn,Fn

    def pacote(P,N,C,F):
        C=np.clip(np.round(C),0,255)
        return {'p':b64(np.round(P*100),'<i2'),'n':b64(np.round(N*127),'i1'),'c':b64(C,'u1'),'l':b64(np.zeros(len(P)),'u1'),'i':b64(F.reshape(-1),'<u2')}

    def main():
        pasta,atlas,saida=argv[1],argv[2],argv[3];prev=argv[argv.index('--preview')+1] if '--preview' in argv else None
        tex=np.array(Image.open(atlas).convert('RGB')).astype(float);modelos=[]
        for nome,g,r0,r1 in MODELOS:
            P,N,F,C=ler_obj(os.path.join(pasta,nome+'.obj'),tex)
            P=P.copy();P[:,1]-=P[:,1].min();baixo=P[:,1]<.05;P[:,0]-=P[baixo,0].mean();P[:,2]-=P[baixo,2].mean()   # base em (0,0,0)
            ext=P.max(0)-P.min(0);hx=max(.05,ext[0]/2);hz=max(.05,ext[2]/2)
            L=[lod(P,N,F,C,r0),lod(P,N,F,C,r1)]
            modelos.append({'g':g,'h':round(float(P[:,1].max()),3),'hx':round(float(hx),3),'hz':round(float(hz),3),'lod':[pacote(*l) for l in L]})
            print('%s: %d -> LOD0 %d -> LOD1 %d tris | altura %.2f meia-largura %.2f'%(nome,len(F),len(L[0][3]),len(L[1][3]),P[:,1].max(),hx))
            if prev:
                import matplotlib;matplotlib.use('Agg');import matplotlib.pyplot as plt
                from matplotlib.collections import PolyCollection
                fig,ax=plt.subplots(1,3,figsize=(12,4.2))
                for a,(PP,FF,CC,tit) in zip(ax,((P,F,C,'original %d'%len(F)),(L[0][0],L[0][3],L[0][2],'LOD0 %d'%len(L[0][3])),(L[1][0],L[1][3],L[1][2],'LOD1 %d'%len(L[1][3])))):
                    tris=PP[FF];col=CC[FF].mean(1)/255;o=np.argsort(tris[:,:,2].mean(1))
                    a.add_collection(PolyCollection([t[:,[0,1]] for t in tris[o]],facecolors=col[o],edgecolors='none'))
                    a.set_xlim(P[:,0].min()-.2,P[:,0].max()+.2);a.set_ylim(-.05,P[:,1].max()+.1);a.set_aspect('equal');a.set_title(tit);a.axis('off')
                os.makedirs(prev,exist_ok=True);plt.tight_layout();plt.savefig('%s/%s.png'%(prev,nome),dpi=55);plt.close()
        cab='/* Open World Mayhem — vegetação do deserto: pack "Poly Desert Free v1.1" por Runemark Studio — modificado: convertido por convert_cacti.py, cor do atlas gravada nos vértices (sem textura), 2 LODs por simplificação de malha.\n   Posições em cm (int16), base em (0,0,0). p=pos n=normal c=cor sRGB l=peso de folha (0) i=índices. */\n'
        open(saida,'w',encoding='utf-8').write(cab+'OWM.cactusPack='+json.dumps({'models':modelos},separators=(',',':'))+';\n');print('gravado',saida)
    main()


# ====================================================================================================
# comando: car   (origem: convert_car.py)
# ====================================================================================================
def cmd_car(argv):
    """Open World Mayhem — converte o glTF "Broken Car" (maregajavier) em car.js para o minigame "Achar os tokens".
Uso: python3 convert_car.py <pasta com scene.gltf, f.bin e textures/> car.js [--preview arquivo.png]
O modelo original já vem com as 4 rodas soldadas na malha do carro. Aqui elas são SEPARADAS (componentes conexos de 46 triângulos):
o corpo fica sem rodas e cada roda vira uma malha própria, centrada na origem, com a posição do encaixe guardada em 's'.
Eixos finais (antes da escala do jogo): +x = frente do carro, +y = cima, +z = lado direito; origem no centro do carro, y=0 na base das rodas.
Só precisa de numpy e pillow."""
    import sys,os,json,base64,io
    import numpy as np
    from PIL import Image

    def b64(a,dt):return base64.b64encode(np.ascontiguousarray(a).astype(dt).tobytes()).decode()

    def ler(pasta):
        g=json.load(open(os.path.join(pasta,'scene.gltf')));buf=open(os.path.join(pasta,'f.bin'),'rb').read()
        def acc(i):
            a=g['accessors'][i];bv=g['bufferViews'][a['bufferView']];off=bv.get('byteOffset',0)+a.get('byteOffset',0)
            t={'VEC3':3,'VEC2':2,'SCALAR':1}[a['type']];dt={5126:'<f4',5125:'<u4'}[a['componentType']];st=bv.get('byteStride',t*4)
            return np.array([np.frombuffer(buf,dtype=dt,count=t,offset=off+k*st) for k in range(a['count'])])
        out=[]
        for m in g['meshes']:
            p=m['primitives'][0];at=p['attributes'];P=acc(at['POSITION']);N=acc(at['NORMAL']);U=acc(at['TEXCOORD_0']);I=acc(p['indices']).reshape(-1,3).astype(int)
            # o nó raiz do glTF gira o modelo (z-up → y-up): (x,y,z) → (x,z,-y)
            out.append((np.stack([P[:,0],P[:,2],-P[:,1]],1),np.stack([N[:,0],N[:,2],-N[:,1]],1),U,I))
        return out

    def componentes(P,I):
        chave={};rm=np.zeros(len(P),int)
        for i,p in enumerate(P):rm[i]=chave.setdefault(tuple(np.round(p,3)),len(chave))
        par=list(range(len(chave)))
        def f(a):
            while par[a]!=a:par[a]=par[par[a]];a=par[a]
            return a
        for t in I:
            a,b,c=[rm[v] for v in t]
            for x,y in((a,b),(b,c)):
                ra,rb=f(x),f(y)
                if ra!=rb:par[ra]=rb
        return np.array([f(rm[t[0]]) for t in I])

    def recorta(P,N,U,I):
        """pega só os vértices usados por I e reindexa"""
        u=np.unique(I);novo={v:i for i,v in enumerate(u)}
        return P[u],N[u],U[u],np.array([[novo[v] for v in t] for t in I])

    def pacote(P,N,U,I):
        return {'p':b64(P,'<f4'),'n':b64(np.round(N*127),'i1'),'u':b64(U,'<f4'),'i':b64(I.reshape(-1),'<u2'),'t':len(I)}

    def main():
        pasta,saida=argv[1],argv[2]
        (P0,N0,U0,I0),(P1,N1,U1,I1)=ler(pasta)
        comp=componentes(P0,I0)
        # rodas: componentes finos (≈0,5 de largura em z) e altos (≈1,6) — são 4 de 46 triângulos
        rodas=[]
        for c in np.unique(comp):
            pts=P0[np.unique(I0[comp==c])];ext=pts.max(0)-pts.min(0)
            if ext[2]<.7 and ext[1]>1.5 and ext[0]>1.2:rodas.append(c)
        assert len(rodas)==4,'esperava 4 rodas, achei %d'%len(rodas)
        corpo=I0[~np.isin(comp,rodas)]
        # centro do carro: x/z pelo corpo; y=0 na média da base das rodas
        bp=P0[np.unique(corpo)];cx=(bp[:,0].min()+bp[:,0].max())/2;cz=(bp[:,2].min()+bp[:,2].max())/2
        rp=[P0[np.unique(I0[comp==c])] for c in rodas];y0=np.mean([p[:,1].min() for p in rp])
        off=np.array([cx,y0,cz])
        wheels=[]
        # ordem dos encaixes: traseira-esquerda, traseira-direita, frente-esquerda, frente-direita (z<0 = esquerda)
        cen=[(p.min(0)+p.max(0))/2-off for p in rp]
        ordem=sorted(range(4),key=lambda k:(round(cen[k][0]),cen[k][2]))
        for k in ordem:
            c=rodas[k];tri=I0[comp==c];Pw,Nw,Uw,Iw=recorta(P0,N0,U0,tri)
            ce=(Pw.min(0)+Pw.max(0))/2
            wheels.append({'s':[round(float(v),4) for v in cen[k]],'g':pacote(Pw-ce,Nw,Uw,Iw)})
        Pb,Nb,Ub,Ib=recorta(P0,N0,U0,corpo);Pb=Pb-off
        Pl,Nl,Ul,Il=recorta(P1,N1,U1,I1);Pl=Pl-off   # peças sem textura (Part1Mtl): lanternas/espelho
        # textura: 512×512 → JPEG (o original em PNG tem 260 KB)
        im=Image.open(os.path.join(pasta,'textures','Meshpart1Mtl_baseColor.png')).convert('RGB');bio=io.BytesIO();im.save(bio,'JPEG',quality=86,optimize=True)
        tex='data:image/jpeg;base64,'+base64.b64encode(bio.getvalue()).decode()
        todos=np.vstack([Pb,Pl]);ext=todos.max(0)-todos.min(0)
        pack={'body':pacote(Pb,Nb,Ub,Ib),'lamps':pacote(Pl,Nl,Ul,Il),'wheels':wheels,'tex':tex,
              'len':round(float(ext[0]),3),'wid':round(float(ext[2]),3),'hgt':round(float(todos.max(0)[1]),3),
              'wr':round(float((rp[0].max(0)[1]-rp[0].min(0)[1])/2),3),   # raio da roda
              'drop':round(float(bp[:,1].min()-y0),3)}                    # quanto o corpo fica acima do chão com as rodas (sem elas o carro "senta" esse tanto)
        cab=('/* Open World Mayhem — carro quebrado do minigame. Modelo \"Broken Car\" por maregajavier (https://sketchfab.com/maregajavier), CC-BY-4.0 (ver CREDITS.txt) — modificado: as 4 rodas foram separadas do corpo\n'
             '   (convert_car.py), textura recomprimida em JPEG. body/lamps = malhas sem rodas; wheels[] = 4 rodas centradas na origem, s = posição do encaixe no carro.\n'
             '   p=pos (float32) n=normal (int8/127) u=uv (float32, glTF: flipY=false) i=índices (uint16). Eixos: +x frente, +y cima, +z direita; y=0 na base das rodas. */\n')
        open(saida,'w',encoding='utf-8').write(cab+'window.OWM=window.OWM||{};\nOWM.carPack='+json.dumps(pack,separators=(',',':'))+';\n')
        print('gravado %s (%d KB) | corpo %d tris, lamps %d tris, rodas %s | len %.2f wid %.2f hgt %.2f raio %.3f drop %.3f'%(saida,os.path.getsize(saida)//1024,len(Ib),len(Il),[w['g']['t'] for w in wheels],pack['len'],pack['wid'],pack['hgt'],pack['wr'],pack['drop']))
        for w in wheels:print('encaixe',w['s'])
        if '--preview' in argv:
            import matplotlib;matplotlib.use('Agg');import matplotlib.pyplot as plt
            from matplotlib.collections import PolyCollection
            tx=np.array(im).astype(float)/255
            def cor(U,I):
                h,w=tx.shape[:2];x=np.clip((U[:,0]%1)*w,0,w-1).astype(int);y=np.clip((U[:,1]%1)*h,0,h-1).astype(int);return tx[y,x][I].mean(1)
            fig,ax=plt.subplots(1,2,figsize=(14,4))
            for a,(i1,i2,tt) in zip(ax,((0,1,'lado'),(2,1,'frente'))):
                tr=Pb[Ib];o=np.argsort(tr[:,:,2 if i1==0 else 0].mean(1));c=cor(Ub,Ib)
                a.add_collection(PolyCollection([t[:,[i1,i2]] for t in tr[o]],facecolors=c[o],edgecolors='none'))
                for w in wheels:
                    g=w['g'];pw=np.frombuffer(base64.b64decode(g['p']),'<f4').reshape(-1,3)+np.array(w['s']);iw=np.frombuffer(base64.b64decode(g['i']),'<u2').reshape(-1,3);uw=np.frombuffer(base64.b64decode(g['u']),'<f4').reshape(-1,2)
                    t3=pw[iw];oo=np.argsort(t3[:,:,2 if i1==0 else 0].mean(1));cw=cor(uw,iw)
                    a.add_collection(PolyCollection([t[:,[i1,i2]] for t in t3[oo]],facecolors=cw[oo],edgecolors='k',linewidths=.2))
                a.set_xlim(-5.5,5.5) if i1==0 else a.set_xlim(-2.5,2.5);a.set_ylim(-.2,4.6);a.set_aspect('equal');a.set_title(tt)
            plt.tight_layout();plt.savefig(argv[argv.index('--preview')+1],dpi=60)
    main()


# ====================================================================================================
# comando: cherry   (origem: convert_cherry.py)
# ====================================================================================================
def cmd_cherry(argv):
    """Converte 'Cherry Blossom Trees' (Jagobo, CC-BY-4.0) em cherry.js para o Open World Mayhem.
Uso: python3 convert_cherry.py <pasta com scene.gltf> <saida cherry.js>
- 3 árvores; casca decimada por clustering (pos+uv), folhagem = cartões 6x6 originais (16 tris) -> 4 tris dobrados, LOD por fração.
- Texturas originais (cor) redimensionadas e em WebP. Posições int16 em cm, base y=0, tronco x=z=0."""
    import sys,json,base64,io
    import numpy as np
    from PIL import Image
    from scipy.ndimage import distance_transform_edt
    src=argv[1] if len(argv)>1 else '/home/claude/trees'; out=argv[2] if len(argv)>2 else 'cherry.js'
    g=json.load(open(src+'/scene.gltf')); buf=open(src+'/scene.bin','rb').read()
    def acc(i):
        a=g['accessors'][i]; bv=g['bufferViews'][a['bufferView']]
        ct={5126:('f',4),5125:('I',4)}[a['componentType']]; nc={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
        off=bv.get('byteOffset',0)+a.get('byteOffset',0); st=bv.get('byteStride',ct[1]*nc)
        o=np.zeros((a['count'],nc))
        for k in range(nc): o[:,k]=np.ndarray((a['count'],),dtype=np.dtype('<'+ct[0]),buffer=buf,offset=off+k*ct[1],strides=(st,))
        return o
    def mat(n): return np.array(n['matrix']).reshape(4,4).T if 'matrix' in n else np.eye(4)
    par={}
    for i,n in enumerate(g['nodes']):
        for c in n.get('children',[]): par[c]=i
    def world(i):
        m=mat(g['nodes'][i])
        while i in par: i=par[i]; m=mat(g['nodes'][i])@m
        return m
    def md(node):
        p=g['meshes'][g['nodes'][node]['mesh']]['primitives'][0]; a=p['attributes']
        P=acc(a['POSITION']);N=acc(a['NORMAL']);UV=acc(a['TEXCOORD_0']);I=acc(p['indices'])[:,0].astype(np.int64)
        W=world(node);P=(W[:3,:3]@P.T).T+W[:3,3];N=(W[:3,:3]@N.T).T;N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-12
        return P,N,UV,I
    K=.1   # unidades do modelo -> metros
    TREES=[(4,[6]),(8,[10,11]),(13,[15])]
    rng=np.random.default_rng(7)
    import heapq
    def qem(P,I,target):
        """Decimação por colapso de arestas (quádricas) numa malha soldada por posição."""
        _,first,inv=np.unique(np.round(P,3),axis=0,return_index=True,return_inverse=True); inv=inv.reshape(-1)
        V=P[first].copy(); F=inv[I].reshape(-1,3); ok=(F[:,0]!=F[:,1])&(F[:,1]!=F[:,2])&(F[:,0]!=F[:,2]); F=F[ok]
        nv=len(V); Q=np.zeros((nv,4,4))
        def plane(f):
            a,b,c=V[f[0]],V[f[1]],V[f[2]]; n=np.cross(b-a,c-a); ar=np.linalg.norm(n)
            if ar<1e-12: return None,0
            n/=ar; return np.array([*n,-n@a]),ar/2
        faces=[list(f) for f in F]; alive=[True]*len(faces); vf=[set() for _ in range(nv)]
        for i,f in enumerate(faces):
            for v in f: vf[v].add(i)
            p,ar=plane(f)
            if p is not None:
                m=ar*np.outer(p,p)
                for v in f: Q[v]+=m
        ver=[0]*nv; dead=[False]*nv; nf=len(faces)
        def cost(a,b):
            M=Q[a]+Q[b]; best=None
            for p in (V[a],V[b],(V[a]+V[b])/2):
                h=np.append(p,1.); c=h@M@h
                if best is None or c<best[0]: best=(c,p)
            return best
        heap=[]; seen=set()
        def push(a,b):
            if a>b: a,b=b,a
            c,p=cost(a,b); heapq.heappush(heap,(c,a,b,ver[a],ver[b],p))
        for f in faces:
            for k in range(3):
                a,b=f[k],f[(k+1)%3]
                e=(min(a,b),max(a,b))
                if e not in seen: seen.add(e); push(*e)
        while nf>target and heap:
            c,a,b,va,vb,p=heapq.heappop(heap)
            if dead[a] or dead[b] or va!=ver[a] or vb!=ver[b]: continue
            # rejeita se inverter faces vizinhas
            bad=False; shared=vf[a]&vf[b]
            for i in (vf[a]|vf[b])-shared:
                f=faces[i]; g=[a if v==b else v for v in f] if b in f else f
                old=[V[v] for v in f]; new=[p if v in (a,b) else V[v] for v in f]
                n0=np.cross(old[1]-old[0],old[2]-old[0]); n1=np.cross(new[1]-new[0],new[2]-new[0])
                l0=np.linalg.norm(n0);l1=np.linalg.norm(n1)
                if l1<1e-10 or (l0>0 and n0@n1/(l0*l1)<.3): bad=True;break
            if bad: continue
            V[a]=p; Q[a]=Q[a]+Q[b]; dead[b]=True; ver[a]+=1
            for i in list(vf[b]):
                f=faces[i]; faces[i]=[a if v==b else v for v in f]; vf[a].add(i)
            for i in list(vf[a]):
                f=faces[i]
                if len(set(f))<3:
                    if alive[i]: alive[i]=False; nf-=1
                    for v in f: vf[v].discard(i)
            vf[b]=set()
            nb=set()
            for i in vf[a]:
                for v in faces[i]:
                    if v!=a: nb.add(v)
            for v in nb: push(a,v)
        keep=[faces[i] for i in range(len(faces)) if alive[i]]
        return V,np.array(keep)
    # escala UV original (unidades de UV por metro) pra manter a densidade de textura da casca
    def uvscale(P,UV,I):
        t=I.reshape(-1,3); a=t[:,0];b=t[:,1]
        dp=np.linalg.norm(P[a]-P[b],axis=1);du=np.linalg.norm(UV[a]-UV[b],axis=1); m=(dp>1e-4)&(du>1e-6)&(du<.3)
        return float(np.median(du[m]/dp[m]))
    def bark_mesh(V,F,us):
        nv=len(V); N=np.zeros((nv,3))
        for f in F:
            n=np.cross(V[f[1]]-V[f[0]],V[f[2]]-V[f[0]])
            for v in f: N[v]+=n
        N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-12
        P=[];NN=[];UV=[];I=[]
        for f in F:   # UV planar por triângulo (eixo dominante da normal da face) -> textura da casca sem emendas visíveis
            fn=np.cross(V[f[1]]-V[f[0]],V[f[2]]-V[f[0]]); ax=np.argmax(np.abs(fn))
            for v in f:
                p=V[v]; uv=(p[0]+p[2],p[1]) if ax==0 else (p[0],p[1]) if ax==2 else (p[0],p[2]+p[1]*.3)
                if ax==0: uv=(p[2],p[1])
                I.append(len(P));P.append(p);NN.append(N[v]);UV.append((uv[0]*us,uv[1]*us))
        return np.array(P),np.array(NN),np.array(UV),np.array(I)
    def q16(a,s): return np.clip(np.round(a*s),-32767,32767).astype('<i2')
    def b64(a): return base64.b64encode(a.tobytes()).decode()
    def pack_mesh(P,N,UV,I,us=2048):
        return {'pos':b64(q16(P,100)),'nor':b64(np.clip(np.round(N*127),-127,127).astype('i1')),'uv':b64(q16(UV,us)),'idx':b64(I.astype('<u2'))}
    def cards(foliage):
        """lista de cartões: 6 vértices (u 0,.5,1 x v 0,1) + uv"""
        out=[]
        for node in foliage:
            P,N,UV,I=md(node); tri=I.reshape(-1,3)
            for c in range(len(tri)//16):
                t=tri[c*16:(c+1)*16].reshape(-1); d={}
                for v in t: d[(round(UV[v,0],2),round(UV[v,1],2))]=P[v]
                ks=[(0,0),(.5,0),(1,0),(0,1),(.5,1),(1,1)]
                if all(k in d for k in ks): out.append(np.array([d[k] for k in ks]))
        return np.array(out)
    UVc=np.array([(0,0),(.5,0),(1,0),(0,1),(.5,1),(1,1)],float)
    TRI=np.array([[0,1,3],[1,4,3],[1,2,4],[2,5,4]])
    def leaf_mesh(C,crown,sc):
        P=[];N=[];UV=[];I=[]
        for c in C:
            ctr=c.mean(0); c=ctr+(c-ctr)*sc
            out=(ctr-crown); out/=np.linalg.norm(out)+1e-9
            nrm=out*.75+np.array([0,.45,0]); nrm/=np.linalg.norm(nrm)
            base=len(P)
            # flip winding so the geometric normal faces outward
            gn=np.cross(c[2]-c[0],c[3]-c[0]); tri=TRI if np.dot(gn,out)>=0 else TRI[:,::-1]
            for k in range(6): P.append(c[k]);N.append(nrm);UV.append(UVc[k])
            for t in tri: I.extend(base+t)
        return np.array(P),np.array(N),np.array(UV),np.array(I)
    def prep(bn,fn):
        P,N,UV,I=md(bn)
        base=P[:,1]<1.5; cx,cz=P[base][:,0].mean(),P[base][:,2].mean(); y0=P[:,1].min()
        off=np.array([cx,y0,cz])
        P=(P-off)*K
        C=(cards(fn)-off)*K
        return P,N,UV,I,C
    res=[];tot=0
    for bn,fn in TREES:
        P,N,UV,I,C=prep(bn,fn)
        crown=C.reshape(-1,3).mean(0)*np.array([1,.6,1])+np.array([0,0,0]); crown[1]=C.reshape(-1,3)[:,1].min()*.4+C.reshape(-1,3)[:,1].max()*.2
        order=rng.permutation(len(C)); Cs=C[order]
        allp=np.vstack([P,C.reshape(-1,3)]); h=allp[:,1].max()
        hx=np.abs(P[P[:,1]<h*.25][:,0]).max(); hz=np.abs(P[P[:,1]<h*.25][:,2]).max()
        lods=[]; USC=uvscale(P,UV,I)
        for bt,nl,ucm in [(900,380,.01),(200,120,.05)]:
            Vq,Fq=qem(P,I,bt//1); bp=bark_mesh(Vq,Fq,USC)
            nl=min(nl,len(Cs)); sc=min(2.4,(len(Cs)/nl)**.42); lp=leaf_mesh(Cs[:nl],crown,sc)
            lods.append({'b':pack_mesh(*bp),'l':pack_mesh(*lp)}); print('tree',bn,'LOD',len(lods)-1,'bark tris',len(bp[3])//3,'cards',nl,'leaf tris',len(lp[3])//3)
        # bbox da copa (para colisor/raio/escala)
        res.append({'h':round(float(h),3),'hx':round(float(max(hx,.25)),3),'hz':round(float(max(hz,.25)),3),'w':round(float(max(np.abs(allp[:,0]).max(),np.abs(allp[:,2]).max())),2),'lod':lods})
    def webp(path,size,alpha=False,q=80):
        im=Image.open(path).convert('RGBA' if alpha else 'RGB').resize((size,size),Image.LANCZOS)
        if alpha:   # sangra a cor das bordas pra dentro da área transparente (mipmap sem halo escuro)
            a=np.array(im); m=a[...,3]>10; idx=distance_transform_edt(~m,return_distances=False,return_indices=True)
            a[...,:3]=a[idx[0],idx[1],:3]; im=Image.fromarray(a,'RGBA')
        b=io.BytesIO(); im.save(b,'WEBP',quality=q,method=6); return 'data:image/webp;base64,'+base64.b64encode(b.getvalue()).decode()
    tex={'bark':webp(src+'/textures/bark_baseColor.png',512,False,78),'leaf':webp(src+'/textures/foliage_baseColor.png',512,True,82)}
    js='/* Open World Mayhem — cerejeiras. "Cherry Blossom Trees" por Jagobo (https://sketchfab.com/Jagobo), CC-BY-4.0.\n   Gerado por convert_cherry.py. Mesma textura do original (cor), reduzida p/ 512 e WebP; casca decimada; folhas = cartões de 4 tris em 2 LODs.\n   Formato: tex{bark,leaf}; trees[]{h,hx,hz,w (m), lod[2]{b,l:{pos int16 cm, nor int8, uv int16/2048, idx uint16}}}. */\nOWM.cherryPack='+json.dumps({'tex':tex,'trees':res},separators=(',',':'))+';\n'
    open(out,'w').write(js); print('bytes',len(js),'trees',[(t['h'],t['hx'],t['w']) for t in res])


# ====================================================================================================
# comando: dunes   (origem: convert_dunes.py)
# ====================================================================================================
def cmd_dunes(argv):
    """Open World Mayhem — extrai o MAPA DE ALTURA do modelo "Dune - Arrakis (WIP)" (Rostenbach, CC-BY-4.0) para dunes.js.
Uso: python3 convert_dunes.py <pasta com scene.gltf e scene.bin> dunes.js
O modelo é um terreno de 160 mil triângulos (20×20 un, relevo 0,1–1,1 × escala 10 do nó = 0–10 m): vira uma grade 192×192 de 8 bits (1 texel ≈ 1 m),
levemente suavizada (tira picos de 1 vértice) e sem a borda (onde a interpolação do modelo falha). O jogo amostra essa grade espelhada como forma das dunas do deserto.
Só precisa de numpy, scipy e pillow."""
    import sys,json,base64
    import numpy as np
    from scipy.interpolate import griddata
    from scipy.ndimage import gaussian_filter,zoom

    def main():
        pasta,saida=argv[1].rstrip('/')+'/',argv[2]
        js=json.load(open(pasta+'scene.gltf'));binb=open(pasta+'scene.bin','rb').read();bv=js['bufferViews']
        def acc(i):
            a=js['accessors'][i];v=bv[a['bufferView']];ct={5126:np.float32,5123:np.uint16,5125:np.uint32}[a['componentType']];nc={'SCALAR':1,'VEC2':2,'VEC3':3}[a['type']]
            sz=nc*np.dtype(ct).itemsize;st=v.get('byteStride',sz);o=v.get('byteOffset',0)+a.get('byteOffset',0)
            if st==sz:return np.frombuffer(binb,ct,a['count']*nc,o).reshape(a['count'],nc).astype(float)
            return np.array([np.frombuffer(binb,ct,nc,o+k*st) for k in range(a['count'])]).astype(float)
        P=np.vstack([acc(m['primitives'][0]['attributes']['POSITION']) for m in js['meshes']])
        x,y,z=P[:,0],P[:,1],P[:,2]                  # x,y = plano; z = altura (o nó gira e escala ×10)
        N0=384;gx=np.linspace(x.min(),x.max(),N0);gy=np.linspace(y.min(),y.max(),N0);GX,GY=np.meshgrid(gx,gy)
        Z=griddata((x,y),z,(GX,GY),method='linear');bad=np.isnan(Z)
        if bad.any():Z[bad]=griddata((x,y),z,(GX[bad],GY[bad]),method='nearest')
        m=int(N0*.06);Z=Z[m:-m,m:-m]                 # corta 6% de cada borda
        Z=gaussian_filter(Z,1.6)                      # tira picos de 1 vértice (terreno de jogo tem vértices a cada 1 m)
        N=192;Z=zoom(Z,N/Z.shape[0],order=1)
        larg=(x.max()-x.min())*(1-.12)*10             # metros do trecho cortado (escala ×10 do nó)
        z0=(Z.min()-.1)*10;h=(Z.max()-Z.min())*10     # altura total em metros
        u8=np.uint8(np.round((Z-Z.min())/(Z.max()-Z.min())*255))
        gxm,gzm=np.gradient(Z*10,larg/N);sl=np.hypot(gxm,gzm)
        print('grade %dx%d, %.0f m de lado (%.2f m/texel), relevo %.1f m'%(N,N,larg,larg/N,h))
        print('inclinação 1:1 -> mediana %.2f p95 %.2f p99 %.2f máx %.2f'%(np.median(sl),np.percentile(sl,95),np.percentile(sl,99),sl.max()))
        cab='/* Open World Mayhem — forma das dunas do deserto: mapa de altura extraído de "Dune - Arrakis (WIP)" por Rostenbach (https://sketchfab.com/Rostenbach), CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)\n   https://sketchfab.com/3d-models/dune-arrakis-wip-58bd8be249944f1b892a52eb52e06024 — modificado: convertido por convert_dunes.py (grade 192x192, 8 bits, suavizada). m=metros por texel, h=relevo em metros. */\n'
        open(saida,'w',encoding='utf-8').write(cab+'OWM.dunePack='+json.dumps({'n':N,'m':round(larg/N,3),'h':round(h,2),'d':base64.b64encode(u8.tobytes()).decode()},separators=(',',':'))+';\n')
        print('gravado',saida)
        return Z
    main()


# ====================================================================================================
# comando: hair   (origem: convert_hair.py)
# ====================================================================================================
def cmd_hair(argv):
    """Open World Mayhem — converte os cabelos "Spiky Hair" e "SSJ5 Hair" (glTF) para o jogo.

  python3 convert_hair.py <pasta spiky_hair> <pasta ssj5_hair> [saída=.]

Gera:
  hair-data.js         dados embutidos (base64) lidos por hair.js
  spiky_hair_1mb.glb   spiky otimizado (<= 1 MB, com textura), já no tamanho/posição do Goku (+Y cima, +Z frente)
O spiky tem ~970 mil triângulos; é simplificado por colapso de arestas com métrica de quádricas (qem_simplify.cpp, compilado
com g++ na primeira execução) e a UV de cada canto é mantida pelo mapa afim da face. Texturas: spiky 512² JPEG (cor nativa);
ssj5 1024² em tons de cinza (luminância — recebe a cor escolhida no criador, como o cabelo do Goku).
Requer numpy + Pillow + g++.
"""
    import sys, os, json, struct, base64, io, subprocess
    import numpy as np
    from PIL import Image

    HERE = os.path.dirname(os.path.abspath(__file__))
    SPIKY_DIR, SSJ5_DIR = argv[1], argv[2]
    OUT = argv[3] if len(argv) > 3 else HERE
    GLB_LIMIT = 1_000_000          # bytes (incluindo a textura)
    TEX_PX, TEX_Q = 512, 84

    # ---- encaixe na cabeça do Goku (espaço do jogo: +Y cima, +Z frente, cabeça em (0,1.635,.04)) ----
    SPIKY_S, SPIKY_Y0, SPIKY_Z0 = 0.37, 1.603, 0.0075     # ajustado por raios do crânio do Goku contra a casca interna; modelo: frente = +X, cima = +Y
    SSJ5_S, SSJ5_D = 0.055, (0.0, 0.673, 0.126)          # idem; modelo: nó raiz gira -90° em X (Z do arquivo = cima, -Y = frente)


    def read_gltf(d):
        g = json.load(open(os.path.join(d, 'scene.gltf')))
        b = open(os.path.join(d, g['buffers'][0]['uri']), 'rb').read()
        bv = g['bufferViews']

        def acc(i):
            a = g['accessors'][i]; v = bv[a['bufferView']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
            n = {'VEC3': 3, 'VEC2': 2, 'SCALAR': 1}[a['type']]; dt = {5126: '<f4', 5125: '<u4', 5123: '<u2'}[a['componentType']]
            st = v.get('byteStride')
            if st and st != n * np.dtype(dt).itemsize:
                raw = np.frombuffer(b, np.uint8)[o:o + a['count'] * st].reshape(a['count'], st)
                return np.frombuffer(raw[:, :n * 4].tobytes(), dt).reshape(-1, n)
            r = np.frombuffer(b, dt, a['count'] * n, o)
            return r.reshape(-1, n) if n > 1 else r
        return g, acc


    def build_spiky_input(path):
        g, acc = read_gltf(SPIKY_DIR)
        P, U, I, off = [], [], [], 0
        for m in g['meshes']:
            p = m['primitives'][0]
            P.append(acc(p['attributes']['POSITION'])); U.append(acc(p['attributes']['TEXCOORD_0']))
            I.append(acc(p['indices']).ravel().astype(np.int64) + off); off += len(P[-1])
        P = np.concatenate(P).astype(np.float64); U = np.concatenate(U); I = np.concatenate(I).reshape(-1, 3)
        q = np.round(P * 32768).astype(np.int64)                                   # solda duplicatas (posições já vêm quantizadas)
        _, first, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
        V = P[first].astype(np.float32); T = inv.reshape(-1)[I]
        ok = (T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])
        T = T[ok]; UV = U[I[ok]].astype(np.float32)
        _, ui = np.unique(np.sort(T, axis=1), axis=0, return_index=True); ui = np.sort(ui); T, UV = T[ui], UV[ui]
        with open(path, 'wb') as f:
            np.array([len(V), len(T)], np.int32).tofile(f); V.tofile(f); T.astype(np.int32).tofile(f); UV.astype(np.float32).tofile(f)
        print('spiky: %d vértices soldados, %d triângulos' % (len(V), len(T)))


    def run_qem(inp, outp, target):
        exe = os.path.join(OUT, '.qem_simplify')
        if not os.path.exists(exe):
            subprocess.check_call(['g++', '-O2', '-o', exe, os.path.join(HERE, 'qem_simplify.cpp')])
        subprocess.check_call([exe, inp, outp, str(target)])
        b = open(outp, 'rb').read(); nv, nf = np.frombuffer(b[:8], np.int32); o = 8
        P = np.frombuffer(b, np.float32, nv * 3, o).reshape(-1, 3); o += nv * 12
        T = np.frombuffer(b, np.int32, nf * 3, o).reshape(-1, 3); o += nf * 12
        U = np.frombuffer(b, np.float32, nf * 6, o).reshape(-1, 3, 2)
        return P.copy(), T.copy(), U.copy()


    def smooth_normals(P, T):
        fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); N = np.zeros_like(P)
        for k in range(3): np.add.at(N, T[:, k], fn)
        return N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-12)


    def unique_corners(P, T, U, N, tol=128):
        """vértices únicos por (posição, uv): cantos com UV a menos de ~1 texel viram o mesmo vértice (a UV vira a média);
    emendas reais de UV ficam duplicadas, mas as normais continuam suaves"""
        uq = np.round(np.clip(U, 0, 1) * tol).astype(np.int64)
        key = np.concatenate([T.reshape(-1, 1).astype(np.int64), uq.reshape(-1, 2)], 1)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        inv = inv.reshape(-1); cnt = np.bincount(inv).astype(np.float64)
        Uf = np.clip(U, 0, 1).reshape(-1, 2).astype(np.float64)
        um = np.stack([np.bincount(inv, Uf[:, k]) / cnt for k in (0, 1)], 1)
        v = T.reshape(-1)[first]
        return P[v], N[v], np.round(um * 65535).astype(np.uint16), inv.reshape(-1, 3).astype(np.uint32)


    def quantize(P, N):
        mn, mx = P.min(0), P.max(0); c = (mn + mx) / 2; h = (mx - mn) / 2 * 1.0001
        qp = np.round((P - c) / h * 32767).astype(np.int16)
        qn = np.round(np.clip(N, -1, 1) * 127).astype(np.int8)
        return qp, qn, c.astype(np.float32), h.astype(np.float32)


    def jpeg(img, px, q):
        buf = io.BytesIO(); img.convert('RGB').resize((px, px), Image.LANCZOS).save(buf, 'JPEG', quality=q, optimize=True, progressive=True); return buf.getvalue()


    def write_glb(fn, qp, qn, qu, idx, c, h, tex):
        n = len(qp); pad4 = lambda b: b + b'\0' * (-len(b) % 4)
        pb = pad4(np.concatenate([qp, np.zeros((n, 1), np.int16)], 1).tobytes())          # 8 B por vértice
        nb = np.concatenate([qn, np.zeros((n, 1), np.int8)], 1).tobytes()                 # 4 B
        ub = qu.tobytes(); ib = pad4(idx.astype(np.uint16).tobytes()); tb = pad4(tex)
        parts = [ib, pb, nb, ub, tb]; offs = np.cumsum([0] + [len(p) for p in parts])
        bvs = [dict(buffer=0, byteOffset=int(offs[0]), byteLength=len(ib), target=34963),
               dict(buffer=0, byteOffset=int(offs[1]), byteLength=len(pb), byteStride=8, target=34962),
               dict(buffer=0, byteOffset=int(offs[2]), byteLength=len(nb), byteStride=4, target=34962),
               dict(buffer=0, byteOffset=int(offs[3]), byteLength=len(ub), byteStride=4, target=34962),
               dict(buffer=0, byteOffset=int(offs[4]), byteLength=len(tex))]
        j = {'asset': {'version': '2.0', 'generator': 'convert_hair.py (Open World Mayhem)',
                       'extras': {'title': 'Spiky Hair (otimizado)', 'license': 'ver license.txt do modelo original'}},
             'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'],
             'scene': 0, 'scenes': [{'nodes': [0]}],
             'nodes': [{'mesh': 0, 'name': 'spiky_hair', 'translation': [float(x) for x in c], 'scale': [float(x) for x in h]}],
             'meshes': [{'primitives': [{'attributes': {'POSITION': 1, 'NORMAL': 2, 'TEXCOORD_0': 3}, 'indices': 0, 'material': 0}]}],
             'materials': [{'name': 'spiky', 'doubleSided': True, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0.0, 'roughnessFactor': 0.9}}],
             'textures': [{'source': 0, 'sampler': 0}], 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}],
             'images': [{'bufferView': 4, 'mimeType': 'image/jpeg'}],
             'accessors': [dict(bufferView=0, componentType=5123, count=int(idx.size), type='SCALAR'),
                           dict(bufferView=1, componentType=5122, normalized=True, count=n, type='VEC3', min=[-1, -1, -1], max=[1, 1, 1]),
                           dict(bufferView=2, componentType=5120, normalized=True, count=n, type='VEC3'),
                           dict(bufferView=3, componentType=5123, normalized=True, count=n, type='VEC2')],
             'bufferViews': bvs, 'buffers': [{'byteLength': int(offs[-1])}]}
        js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
        body = b''.join(parts)
        glb = struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(js) + 8 + len(body)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(body), b'BIN\0') + body
        open(fn, 'wb').write(glb); return len(glb)


    def b64(a): return base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()


    def main():
        os.makedirs(OUT, exist_ok=True)
        tmp_in, tmp_out = os.path.join(OUT, '.spiky_in.bin'), os.path.join(OUT, '.spiky_out.bin')
        build_spiky_input(tmp_in)
        tex = jpeg(Image.open(os.path.join(SPIKY_DIR, 'textures', [f for f in os.listdir(os.path.join(SPIKY_DIR, 'textures'))][0])), TEX_PX, TEX_Q)
        target = 62000
        for _ in range(6):
            P, T, U = run_qem(tmp_in, tmp_out, target)
            # modelo (+X frente, +Y cima) → jogo (+Z frente, +Y cima): gira -90° em Y; escala e posiciona na cabeça
            G = np.stack([-P[:, 2] * SPIKY_S, SPIKY_Y0 + (P[:, 1] + .1) * SPIKY_S, SPIKY_Z0 + P[:, 0] * SPIKY_S], 1).astype(np.float32)
            N = smooth_normals(G, T)
            Pv, Nv, Uv, Iv = unique_corners(G, T, U, N)
            qp, qn, c, h = quantize(Pv, Nv)
            size = write_glb(os.path.join(OUT, 'spiky_hair_1mb.glb'), qp, qn, Uv, Iv, c, h, tex)
            print('alvo %d tris → %d vértices, %d tris, glb %d bytes' % (target, len(Pv), len(Iv), size))
            if size <= GLB_LIMIT and size > GLB_LIMIT * .93: break
            target = int(target * (GLB_LIMIT * .965 / size) ** .85)
        assert size <= GLB_LIMIT, 'glb acima do limite'
        spiky = dict(pos=b64(qp), pc=[float(x) for x in c], ph=[float(x) for x in h], nrm=b64(qn), uv=b64(Uv), idx=b64(Iv.astype(np.uint16)),
                     tex='data:image/jpeg;base64,' + base64.b64encode(tex).decode(), n=len(Pv), nt=len(Iv))

        # ---- ssj5 (925 vértices) ----
        g, acc = read_gltf(SSJ5_DIR); p = g['meshes'][0]['primitives'][0]
        P5, N5, U5, I5 = acc(p['attributes']['POSITION']), acc(p['attributes']['NORMAL']), acc(p['attributes']['TEXCOORD_0']), acc(p['indices']).ravel()
        R = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)                      # gira o nó raiz (-90° X) → +Y cima, +Z frente
        G5 = (R(P5) * SSJ5_S + np.array(SSJ5_D)).astype(np.float32); N5 = R(N5)
        qp5, qn5, c5, h5 = quantize(G5, N5)
        qu5 = np.round(np.clip(U5, 0, 1) * 65535).astype(np.uint16)
        timg = Image.open(os.path.join(SSJ5_DIR, 'textures', os.listdir(os.path.join(SSJ5_DIR, 'textures'))[0])).convert('L').resize((1024, 1024), Image.LANCZOS)
        bio = io.BytesIO(); timg.save(bio, 'PNG', optimize=True)
        ssj5 = dict(pos=b64(qp5), pc=[float(x) for x in c5], ph=[float(x) for x in h5], nrm=b64(qn5), uv=b64(qu5), idx=b64(I5.astype(np.uint16)),
                    tex='data:image/png;base64,' + base64.b64encode(bio.getvalue()).decode(), n=len(qp5), nt=len(I5) // 3)

        js = ('/* Open World Mayhem — dados dos cabelos novos (GERADO por convert_hair.py; não edite à mão).\n'
              '   Spiky Hair (autor/licença: ver CREDITS.txt) e SSJ5 Hair por Nemix (CC-BY-4.0). pos = int16 normalizado (centro pc, meia-extensão ph),\n'
              '   nrm = int8, uv = uint16 normalizado, idx = uint16. Já no espaço do personagem (+Y cima, +Z frente, cabeça em 0,1.635,.04). */\n'
              'window.OWM=window.OWM||{};OWM.hairData=' + json.dumps({'spiky': spiky, 'ssj5': ssj5}, separators=(',', ':')) + ';\n')
        open(os.path.join(OUT, 'hair-data.js'), 'w').write(js)
        print('hair-data.js: %d bytes' % len(js))
        for f in (tmp_in, tmp_out): os.remove(f)


    main()


# ====================================================================================================
# comando: idle   (origem: convert_idle.py)
# ====================================================================================================
def cmd_idle(argv):
    """OWM — troca o clipe 'idle' de OWM.ual (avatar.js) por um GLB Quaternius UAL (ex.: Idle_-_relaxed.glb).

Uso:  python3 convert_idle.py Idle_-_relaxed.glb [avatar.js]

Retarget em espaço de mundo (mesmo método de convert_punches.py para braços e pernas: Δ·S). A diferença é o TRONCO:
  hip   = Δ do pelve
  upper = rotação que leva a linha pelve→pescoço do bind à da pose (inclinação) + giro dos ombros em torno dela
(copiar só a vértebra spine_03 dava um tronco curvado: ela gira sozinha ~27° enquanto o corpo todo fica reto).
Formato do ualanim.js: Int16 por frame = [hip x,y,z mm] + 10 quaternions (sem 'hm'); o jogo faz q_final = UAREF·q, com
UAREF = inverso do frame 0 do idle ANTIGO. Para que a pose final seja exatamente a calculada aqui, grava-se q = F0·q_local,
e o frame 0 antigo vai para OWM.ual.ref (os outros clipes — walk/jog/sprint/pulo — continuam idênticos).
"""
    import sys, re, base64
    import numpy as np
    from scipy.spatial.transform import Rotation as R
    cp = _punches_lib()

    glb = argv[1]; js = argv[2] if len(argv) > 2 else 'avatar.js'
    src = open(js, encoding='utf-8').read()
    S = 3 + 10 * 4
    m = re.search(r'"idle":\{"dur":([\d.]+),"n":(\d+),"loop":true,"dist":0\.0,"d":"([^"]*)"\}', src)
    n_old, b64 = int(m.group(2)), m.group(3)
    old = np.frombuffer(base64.b64decode(b64), dtype='<i2').reshape(n_old, S)
    # se já foi trocado antes, a referência verdadeira está em OWM.ual.ref
    mr = re.search(r'const refB64="([^"]*)"', src)
    if mr: old = np.frombuffer(base64.b64decode(mr.group(1)), dtype='<i2').reshape(1, S)
    F0q = old[0, 3:].reshape(10, 4) / 32767.0
    F0p = old[0, :3].astype(int)
    REFB64 = base64.b64encode(old[0].tobytes()).decode()

    j, b = cp.load(glb)
    nodes = j['nodes']; sk = j['skins'][0]; jn = sk['joints']
    names = [nodes[i].get('name') for i in jn]; byname = {n: jn[k] for k, n in enumerate(names)}
    par = {}
    for i, nd in enumerate(nodes):
        for c in nd.get('children', []): par[c] = i
    ibm = cp.acc(j, b, sk['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
    Wb = {n: np.linalg.inv(ibm[k]) for k, n in enumerate(names)}
    chans = {}
    for ch in j['animations'][0]['channels']:
        s = j['animations'][0]['samplers'][ch['sampler']]
        chans[(ch['target']['node'], ch['target']['path'])] = (cp.acc(j, b, s['input']), cp.acc(j, b, s['output']))
    dep = lambda i: 0 if i not in par else 1 + dep(par[i])
    allnodes = sorted(range(len(nodes)), key=dep)
    dur = float(max(c[0][-1] for c in chans.values()))
    nf = int(round(dur * cp.FPS))
    norm = lambda M: M[:3, :3] / np.cbrt(abs(np.linalg.det(M[:3, :3])))

    def unit(v): return v / np.linalg.norm(v)
    def twist_about(axis, a, bb):  # rotação em torno de 'axis' que leva a (projetado) em bb (projetado)
        axis = unit(axis)
        pa = a - axis * (a @ axis); pb = bb - axis * (bb @ axis)
        if np.linalg.norm(pa) < 1e-9 or np.linalg.norm(pb) < 1e-9: return R.identity()
        pa, pb = unit(pa), unit(pb)
        ang = np.arctan2(axis @ np.cross(pa, pb), pa @ pb)
        return R.from_rotvec(axis * ang)

    bp = lambda n: Wb[n][:3, 3]
    out_q = np.zeros((nf, 10, 4)); out_p = np.zeros((nf, 3)); pel0 = None
    ORD10 = [k for k in cp.ORDER if k != 'hm']
    for f in range(nf):
        t = f / cp.FPS; W = {}
        for i in allnodes:
            nd = nodes[i]; tr = np.array(nd.get('translation', [0, 0, 0]), float); ro = np.array(nd.get('rotation', [0, 0, 0, 1]), float)
            sc = np.array(nd.get('scale', [1, 1, 1]), float)
            if (i, 'translation') in chans: tt, vv = chans[(i, 'translation')]; tr = cp.sample_channel(tt, vv, t, False)
            if (i, 'rotation') in chans: tt, vv = chans[(i, 'rotation')]; ro = cp.sample_channel(tt, vv, t, True)
            M = np.eye(4); M[:3, :3] = R.from_quat(ro).as_matrix() @ np.diag(sc); M[:3, 3] = tr
            W[i] = (W[par[i]] @ M) if i in par else M
        P = lambda n: W[byname[n]][:3, 3]
        Rw = {}
        for bn in cp.ORDER:
            u, chd = cp.MAP[bn]
            Rp = R.from_matrix(norm(W[byname[u]])); Rb = R.from_matrix(norm(Wb[u])); delta = Rp * Rb.inv()
            Sw = R.identity()
            if chd: Sw = cp.swing(cp.avdir(bn), bp(chd) - bp(u))
            Rw[bn] = delta * Sw
        # tronco: inclinação da linha pelve→pescoço + giro dos ombros em torno dela
        d_b = unit(bp('neck_01') - bp('pelvis')); d_p = unit(P('neck_01') - P('pelvis'))
        R1 = cp.swing(d_b, d_p)
        v_b = bp('upperarm_l') - bp('upperarm_r'); v_p = P('upperarm_l') - P('upperarm_r')
        Rw['upper'] = twist_about(d_p, R1.apply(v_b), v_p) * R1
        for k, bn in enumerate(cp.ORDER):
            if bn == 'hm': continue
            p = cp.PARENT[bn]; loc = (Rw[p].inv() * Rw[bn]) if p else Rw[bn]
            q = loc.as_quat()
            if q[3] < 0: q = -q
            out_q[f, ORD10.index(bn)] = q
        pel = P('pelvis')
        if pel0 is None: pel0 = Wb['pelvis'][:3, 3].copy()
        out_p[f] = (pel - pel0) * (cp.HIPY / pel0[1])

    if __name__ == '__main__' and '--dump' in argv:
        np.save('/tmp/idle_local.npy', out_q); sys.exit()
    out = np.zeros((nf, S), dtype='<i2')
    for f in range(nf):
        for k in range(10):
            qq = (R.from_quat(F0q[k]) * R.from_quat(out_q[f, k])).as_quat()   # UAREF·q = pose local
            if qq[3] < 0: qq = -qq
            out[f, 3 + k * 4:3 + k * 4 + 4] = np.clip(np.round(qq * 32767), -32767, 32767)
        out[f, :3] = np.clip(np.round(F0p + out_p[f] * 1000), -32767, 32767)
    new = '"idle":{"dur":%s,"n":%d,"loop":true,"dist":0.0,"d":"%s"}' % ('%.8g' % (nf / cp.FPS), nf, base64.b64encode(out.tobytes()).decode())
    src = src[:m.start()] + new + src[m.end():]
    if not mr:
        src = src.replace('OWM.ual={clips,ORDER,STRIDE,ref};', 'OWM.ual={clips,ORDER,STRIDE,ref};', 1)
    open(js, 'w', encoding='utf-8').write(src)
    print('idle: %d frames, %.4f s' % (nf, nf / cp.FPS))


# ====================================================================================================
# comando: joseph   (origem: convert_joseph.py)
# ====================================================================================================
def cmd_joseph(argv):
    """Converte Joseph.obj + Joseph.png (Joseph Joestar, JoJo's Bizarre Adventure: Diamond Records) em joseph.js.

SEM otimização: todos os vértices, faces, normais e UVs do OBJ são mantidos (os vértices só são expandidos por
combinação v/vt/vn, como qualquer carregador faz) e a textura PNG vai exatamente como veio.

O que o script faz para o modelo funcionar no esqueleto de 11 ossos do jogo (o mesmo do Goku):
  1. escala uniforme (SCALE) para a altura do esqueleto do jogo (quadril em y=0.845);
  2. T-pose -> pose em A (os braços do esqueleto do jogo descem 22,3° da vertical), girando só os braços em volta do ombro,
     com transição suave no ombro (as normais giram junto);
  3. pesos de skin (hip, upper, hm, LA, LE, RA, RE, LL, LK, RL, RK) por região, com transições suaves nas juntas.

Uso: python3 convert_joseph.py Joseph.obj Joseph.png joseph.js
"""
    import sys, re, json, base64
    import numpy as np

    SCALE = 0.885                       # altura 2.0 -> ~1.77 (ombro 1.62 -> 1.433, virilha 0.955 -> 0.845, joelho 0.519 -> 0.459)
    SH_RAW = np.array([0.218, 1.62])    # pivô do ombro (x>0 = esquerda do personagem) no modelo original
    EL_X_RAW = 0.655                    # cotovelo (x) no modelo original (T-pose)
    ARM_DEG = 90 - np.degrees(np.arctan2(0.14698795180722893, 0.3582831325301206))   # 67.7°: de horizontal para 22,3° da vertical

    ORDER = ["hip", "upper", "hm", "LA", "LE", "RA", "RE", "LL", "LK", "RL", "RK"]
    IX = {n: i for i, n in enumerate(ORDER)}


    def sstep(a, b, x):
        t = np.clip((x - a) / (b - a), 0, 1)
        return t * t * (3 - 2 * t)


    def load_obj(path):
        V, VT, VN, F = [], [], [], []
        for l in open(path):
            p = l.split()
            if not p:
                continue
            if p[0] == 'v': V.append([float(x) for x in p[1:4]])
            elif p[0] == 'vt': VT.append([float(x) for x in p[1:3]])
            elif p[0] == 'vn': VN.append([float(x) for x in p[1:4]])
            elif p[0] == 'f':
                F.append([tuple((int(x) if x else 0) for x in (t.split('/') + ['', ''])[:3]) for t in p[1:]])
        V, VT, VN = np.array(V), np.array(VT), np.array(VN)
        # expande por combinação (v, vt, vn)
        key = {}; pos = []; uv = []; nrm = []; idx = []
        for f in F:
            ids = []
            for a in f:
                if a not in key:
                    key[a] = len(pos)
                    pos.append(V[a[0] - 1]); uv.append(VT[a[1] - 1] if a[1] else [0, 0])
                    nrm.append(VN[a[2] - 1] if a[2] else [0, 1, 0])
                ids.append(key[a])
            for i in range(1, len(ids) - 1):
                idx.append([ids[0], ids[i], ids[i + 1]])
        return np.array(pos), np.array(uv), np.array(nrm), np.array(idx), V, F


    def components(n, idx, pos):
        par = list(range(n))
        def find(x):
            while par[x] != x:
                par[x] = par[par[x]]; x = par[x]
            return x
        # une vértices na MESMA posição (costuras de UV/normal) e pelas faces
        q = {}
        for i, p in enumerate(np.round(pos, 5)):
            k = tuple(p)
            if k in q: par[find(i)] = find(q[k])
            else: q[k] = i
        for a, b, c in idx:
            par[find(b)] = find(a); par[find(c)] = find(a)
        comp = np.array([find(i) for i in range(n)])
        return comp


    def main(obj, png, out):
        pos, uv, nrm, idx, V0, F0 = load_obj(obj)
        n = len(pos)
        x, y, z = pos[:, 0].copy(), pos[:, 1].copy(), pos[:, 2].copy()
        ax = np.abs(x)

        # ---- cachecol (componentes que vão bem pra trás): segue o torso, não o braço ----
        comp = components(n, idx, pos)
        scarf = np.zeros(n, bool)
        for c in np.unique(comp):
            m = comp == c
            if pos[m, 2].min() < -0.3:
                scarf |= m

        # ---- 1) T-pose -> pose em A (em volta do ombro, só os braços) ----
        wA = sstep(0.20, 0.30, ax) * sstep(1.42, 1.52, y) * (1 - sstep(1.76, 1.86, y))
        wA[scarf] = 0
        th = np.radians(ARM_DEG)
        P = pos.copy(); N = nrm.copy()
        for side in (1, -1):
            m = (np.sign(x) == side) & (wA > 0)
            a = -th * side                              # +x gira p/ baixo (ângulo negativo em z); -x espelhado
            c, s = np.cos(a), np.sin(a)
            dx = x[m] - side * SH_RAW[0]; dy = y[m] - SH_RAW[1]
            rx = side * SH_RAW[0] + dx * c - dy * s; ry = SH_RAW[1] + dx * s + dy * c
            w = wA[m]
            P[m, 0] = x[m] + (rx - x[m]) * w; P[m, 1] = y[m] + (ry - y[m]) * w
            nx, ny = N[m, 0], N[m, 1]
            N[m, 0] = nx + (nx * c - ny * s - nx) * w; N[m, 1] = ny + (nx * s + ny * c - ny) * w
        N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
        P *= SCALE
        px, py, pz = P[:, 0], P[:, 1], P[:, 2]

        # ---- 2) pesos de skin ----
        W = np.zeros((n, len(ORDER)))
        wE = sstep(EL_X_RAW - 0.055, EL_X_RAW + 0.055, ax)              # antebraço (cotovelo em diante)
        wH = sstep(1.50, 1.57, py) * (1 - sstep(0.10, 0.20, ax))        # cabeça (não pega ombros)
        wH[scarf] = 0
        a_tot = wA
        rest = np.clip(1 - a_tot - wH, 0, 1)
        left = sstep(-0.04, 0.04, x)                                   # perna esquerda (x>0) x direita
        wLeg = 1 - sstep(0.74, 0.88, py)                               # coxa começa na virilha
        wLeg[scarf] = 0
        wK = 1 - sstep(0.41, 0.51, py)                                 # joelho (pivô em y=0.459)
        wUp = sstep(0.84, 1.00, py)                                    # cintura: quadril abaixo, tronco acima
        tors = rest * (1 - wLeg); legs = rest * wLeg
        W[:, IX['upper']] = tors * wUp
        W[:, IX['hip']] = tors * (1 - wUp)
        W[:, IX['hm']] = wH
        W[:, IX['LA']] = a_tot * (1 - wE) * (x > 0) + a_tot * (1 - wE) * (x == 0) * .5
        W[:, IX['RA']] = a_tot * (1 - wE) * (x < 0) + a_tot * (1 - wE) * (x == 0) * .5
        W[:, IX['LE']] = a_tot * wE * (x > 0) + a_tot * wE * (x == 0) * .5
        W[:, IX['RE']] = a_tot * wE * (x < 0) + a_tot * wE * (x == 0) * .5
        W[:, IX['LL']] = legs * left * (1 - wK); W[:, IX['LK']] = legs * left * wK
        W[:, IX['RL']] = legs * (1 - left) * (1 - wK); W[:, IX['RK']] = legs * (1 - left) * wK
        # fatia final: os 4 maiores pesos, renormalizados
        si = np.zeros((n, 4), np.uint8); sw = np.zeros((n, 4), np.float64)
        for i in range(n):
            o = np.argsort(-W[i])[:4]; w = W[i][o]; s = w.sum()
            if s <= 1e-9: o = np.array([IX['hip'], 0, 0, 0]); w = np.array([1.0, 0, 0, 0]); s = 1
            si[i] = o; sw[i] = w / s
        sw8 = np.round(sw * 255).astype(np.int32)
        for i in range(n):           # garante soma 255
            sw8[i, int(np.argmax(sw8[i]))] += 255 - int(sw8[i].sum())
        sw8 = sw8.astype(np.uint8)

        # ---- física do cachecol: "liberdade" de cada vértice (0 = preso ao pescoço/ombro, 1 = ponta solta) ----
        clothFr = np.zeros(n)
        if scarf.any():
            top = scarf & (py >= py[scarf].max() - 0.03)
            att = P[top].mean(axis=0)                                   # onde as fitas saem do pescoço
            dist = np.linalg.norm(P[scarf] - att, axis=1)
            clothFr[scarf] = sstep(0.02, 0.95, dist / dist.max())
        # vértices na mesma posição (costuras de UV/normal) formam um grupo: a simulação os trata como um só
        gkey = {}; grp = np.zeros(n, np.uint16)
        for i, p in enumerate(np.round(pos, 5)):
            grp[i] = gkey.setdefault(tuple(p), len(gkey))

        # ---- 3) saída ----
        b64 = lambda a: base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()
        nrm8 = np.round(N * 127).astype(np.int8)
        assert n < 65536
        png_b64 = base64.b64encode(open(png, 'rb').read()).decode()
        data = {
            'name': 'Joseph Joestar', 'n': n,
            'pos': b64(P.astype('<f4')), 'nrm': b64(nrm8), 'uv': b64(uv.astype('<f4')),
            'idx': b64(idx.astype('<u2').ravel()), 'si': b64(si), 'sw': b64(sw8),
            'tex': 'data:image/png;base64,' + png_b64,
            'fr': b64(np.round(clothFr * 255).astype(np.uint8)), 'grp': b64(grp.astype('<u2')),
        }
        with open(out, 'w') as f:
            f.write("/* Joseph Joestar (JoJo's Bizarre Adventure: Diamond Records) — corpo extra do criador de personagem.\n"
                    "   Gerado por convert_joseph.py a partir de Joseph.obj + Joseph.png, SEM otimização da malha nem da textura.\n"
                    "   Modelo fornecido pelo dono do projeto; não incluído no CREDITS por licença conhecida. Carrega ANTES de avatar.js. */\n")
            f.write("window.OWM=window.OWM||{};OWM.bodyPacks=OWM.bodyPacks||{};OWM.bodyPacks.joseph=" + json.dumps(data) + ";\n")
        np.savez(out + '.debug.npz', P=P, N=N, uv=uv, idx=idx, si=si, sw=sw)
        print('ok', n, 'vértices', len(idx), 'triângulos; altura', P[:, 1].max().round(3), '; arquivo', out)


    main(*argv[1:4])


# ====================================================================================================
# comando: knife   (origem: convert_knife.py)
# ====================================================================================================
def cmd_knife(argv):
    """Converte "Low-poly Combat Knife" (maurisnosram123, CC-BY-4.0) em knife.js para o Open World Mayhem.
Uso: python3 convert_knife.py <arquivo.glb> <saida knife.js>
- aplica a transformação do nó raiz (modelo fica com a lâmina pra +Y, gume pra +X, faces planas em ±Z);
- origem = centro do cabo; comprimento total ~0,32 m;
- sem texturas (normal maps do cabo eram só detalhe fino): 5 partes com cor/brilho próprios;
- cada parte é soldada, decimada por colapso de arestas (quádricas) e as normais são recalculadas com quebra em arestas vivas;
- posições int16 em 0,1 mm, normais int8, índices uint16 (tudo em base64).
Peças: lamina, gume, pomo, cabo, empunhadura."""
    import sys, json, struct, base64, heapq
    import numpy as np

    src = argv[1]; out = argv[2] if len(argv) > 2 else 'knife.js'
    LENGTH = 0.32                      # comprimento final da faca em metros
    RATIO = {'BLAE': .34, 'SHARP_SIDE': .40, 'material': .45, 'HANDLE': .38, 'GRIP': .5}
    INFO = {  # nome do material no GLB -> (id, cor sRGB, especular 0..1, brilho)
        'BLAE': ('lamina', '#cdd1d8', .75, 90),
        'SHARP_SIDE': ('gume', '#a3a9b2', .8, 110),
        'material': ('pomo', '#b9bdc4', .6, 70),
        'HANDLE': ('cabo', '#2c2e35', .22, 28),
        'GRIP': ('empunhadura', '#1b1c20', .08, 14),
    }
    CREASE = np.cos(np.radians(38))

    f = open(src, 'rb').read()
    cl, ct = struct.unpack('<II', f[12:20]); j = json.loads(f[20:20 + cl])
    o = 20 + cl; bl, bt = struct.unpack('<II', f[o:o + 8]); buf = f[o + 8:o + 8 + bl]


    def acc(i):
        a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]
        t = {5126: ('f', 4), 5125: ('I', 4), 5123: ('H', 2)}[a['componentType']]
        nc = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        off = bv.get('byteOffset', 0) + a.get('byteOffset', 0); st = bv.get('byteStride', t[1] * nc)
        r = np.zeros((a['count'], nc))
        for k in range(nc):
            r[:, k] = np.ndarray((a['count'],), dtype=np.dtype('<' + t[0]), buffer=buf, offset=off + k * t[1], strides=(st,))
        return r


    S = 0.06428602337837219          # escala do nó raiz; (x,y,z) -> (x, z, -y)
    def bake(P): return np.stack([P[:, 0], P[:, 2], -P[:, 1]], 1) * S


    def qem(V, F, target):
        """Decimação por colapso de arestas (quádricas), com bordas protegidas por planos extras."""
        nv = len(V); Q = np.zeros((nv, 4, 4)); faces = [list(x) for x in F]; alive = [True] * len(faces)
        vf = [set() for _ in range(nv)]
        def plane(a, b, c):
            n = np.cross(b - a, c - a); ar = np.linalg.norm(n)
            if ar < 1e-14: return None, 0
            n /= ar; return np.array([*n, -n @ a]), ar / 2
        for i, fc in enumerate(faces):
            for v in fc: vf[v].add(i)
            p, ar = plane(V[fc[0]], V[fc[1]], V[fc[2]])
            if p is not None:
                m = ar * np.outer(p, p)
                for v in fc: Q[v] += m
        # arestas de borda (usadas por 1 face): plano perpendicular, impede encolher o contorno aberto
        ec = {}
        for i, fc in enumerate(faces):
            for k in range(3):
                a, b = fc[k], fc[(k + 1) % 3]; ec.setdefault((min(a, b), max(a, b)), []).append(i)
        for (a, b), fl in ec.items():
            if len(fl) == 1:
                fc = faces[fl[0]]; p, ar = plane(V[fc[0]], V[fc[1]], V[fc[2]])
                if p is None: continue
                e = V[b] - V[a]; n = np.cross(e, p[:3]); l = np.linalg.norm(n)
                if l < 1e-14: continue
                n /= l; pl = np.array([*n, -n @ V[a]]); m = 40 * np.linalg.norm(e) ** 2 * np.outer(pl, pl)
                Q[a] += m; Q[b] += m
        ver = [0] * nv; dead = [False] * nv; nf = len(faces)
        def cost(a, b):
            M = Q[a] + Q[b]; best = None
            for p in (V[a], V[b], (V[a] + V[b]) / 2):
                h = np.append(p, 1.); c = h @ M @ h
                if best is None or c < best[0]: best = (c, p)
            return best
        heap = []
        def push(a, b):
            if a > b: a, b = b, a
            c, p = cost(a, b); heapq.heappush(heap, (c, a, b, ver[a], ver[b], p))
        for (a, b) in ec: push(a, b)
        while nf > target and heap:
            c, a, b, va, vb, p = heapq.heappop(heap)
            if dead[a] or dead[b] or va != ver[a] or vb != ver[b]: continue
            bad = False; shared = vf[a] & vf[b]
            for i in (vf[a] | vf[b]) - shared:
                fc = faces[i]
                old = [V[v] for v in fc]; new = [p if v in (a, b) else V[v] for v in fc]
                n0 = np.cross(old[1] - old[0], old[2] - old[0]); n1 = np.cross(new[1] - new[0], new[2] - new[0])
                l0 = np.linalg.norm(n0); l1 = np.linalg.norm(n1)
                if l1 < 1e-16 or (l0 > 0 and n0 @ n1 / (l0 * l1) < .5): bad = True; break
            if bad: continue
            V[a] = p; Q[a] = Q[a] + Q[b]; dead[b] = True; ver[a] += 1
            for i in list(vf[b]):
                faces[i] = [a if v == b else v for v in faces[i]]; vf[a].add(i)
            for i in list(vf[a]):
                fc = faces[i]
                if len(set(fc)) < 3:
                    if alive[i]: alive[i] = False; nf -= 1
                    for v in fc: vf[v].discard(i)
            vf[b] = set()
            nb = set()
            for i in vf[a]:
                for v in faces[i]:
                    if v != a: nb.add(v)
            for v in nb: push(a, v)
        keep = np.array([faces[i] for i in range(len(faces)) if alive[i]])
        used = np.unique(keep); remap = -np.ones(nv, int); remap[used] = np.arange(len(used))
        return V[used], remap[keep]


    def shade(V, F):
        """normais suaves com quebra em arestas vivas (> ~38°): devolve vértices/normais/índices novos."""
        fa, fb, fc = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
        fn = np.cross(fb - fa, fc - fa); ar = np.linalg.norm(fn, axis=1); fn /= ar[:, None] + 1e-20
        vfl = [[] for _ in range(len(V))]
        for i, t in enumerate(F):
            for k in range(3): vfl[t[k]].append((i, k))
        P = []; N = []; I = np.zeros(F.shape, int)
        for v in range(len(V)):
            groups = []   # lista de (normal acumulada, [(face, k)])
            for (i, k) in vfl[v]:
                for g in groups:
                    gn = g[0] / (np.linalg.norm(g[0]) + 1e-20)
                    if gn @ fn[i] > CREASE: g[0] += fn[i] * ar[i]; g[1].append((i, k)); break
                else: groups.append([fn[i] * ar[i], [(i, k)]])
            for g in groups:
                n = g[0] / (np.linalg.norm(g[0]) + 1e-20); idx = len(P); P.append(V[v]); N.append(n)
                for (i, k) in g[1]: I[i, k] = idx
        return np.array(P), np.array(N), I


    parts = []
    for m in j['meshes']:
        p = m['primitives'][0]; a = p['attributes']; mat = j['materials'][p['material']]['name']
        P = bake(acc(a['POSITION'])); I = acc(p['indices'])[:, 0].astype(np.int64).reshape(-1, 3)
        parts.append((mat, P, I))

    allp = np.concatenate([p[1] for p in parts])
    # origem: centro do cabo (empunhadura), plano médio da espessura; lâmina pra +Y
    grip = [p for p in parts if p[0] == 'GRIP'][0][1]
    ctr = np.array([(allp[:, 0].min() + allp[:, 0].max()) / 2, (grip[:, 1].min() + grip[:, 1].max()) / 2, (allp[:, 2].min() + allp[:, 2].max()) / 2])
    length = allp[:, 1].max() - allp[:, 1].min(); K = LENGTH / length
    print('comprimento original %.3f m -> %.3f m' % (length, LENGTH))

    res = []; tot_t = tot_v = 0
    for mat, P, I in parts:
        P = (P - ctr) * K
        # solda por posição (0,02 mm)
        key = np.round(P * 5e4).astype(np.int64); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.reshape(-1)
        V = P[first].copy(); F = inv[I]; ok = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2]); F = F[ok]
        t0 = len(F); target = max(120, int(t0 * RATIO[mat]))
        V, F = qem(V, F, target)
        Pn, Nn, In = shade(V, F)
        print('%-11s %5d -> %5d tris, %5d verts' % (mat, t0, len(F), len(Pn)))
        tot_t += len(F); tot_v += len(Pn)
        pid, col, spec, shin = INFO[mat]
        pos = np.clip(np.round(Pn * 1e4), -32767, 32767).astype('<i2'); nor = np.clip(np.round(Nn * 127), -127, 127).astype('i1')
        b64 = lambda a: base64.b64encode(a.tobytes()).decode()
        res.append({'id': pid, 'col': col, 'spec': spec, 'shin': shin, 'nv': len(Pn), 'ni': int(In.size),
                    'pos': b64(pos), 'nor': b64(nor), 'idx': b64(In.reshape(-1).astype('<u2'))})
    print('total', tot_t, 'tris', tot_v, 'verts')
    ext = np.concatenate([(p[1] - ctr) * K for p in parts])
    hdr = '''/* Open World Mayhem — faca de combate (item "Faca", arma equipável).
   Modelo: "Low-poly Combat Knife" por maurisnosram123 — CC-BY-4.0
   https://sketchfab.com/3d-models/low-poly-combat-knife-9279c83fa97a4d1897fa0a6a2bcc0b8b
   Otimizado por convert_knife.py: sem texturas, 5 partes com cor própria, ~%d triângulos.
   Unidade: metros (posição int16 em 0,1 mm). Origem = centro do cabo, lâmina pra +Y, gume pra +X, faces planas em ±Z. */
''' % tot_t
    js = hdr + 'OWM.knifePack=' + json.dumps({'len': LENGTH, 'min': [round(float(x), 4) for x in ext.min(0)], 'max': [round(float(x), 4) for x in ext.max(0)], 'parts': res}, separators=(',', ':')) + ';\n'
    open(out, 'w').write(js)
    print('escrito', out, len(js) // 1024, 'KB')


# ====================================================================================================
# comando: mountains   (origem: convert_mountains.py)
# ====================================================================================================
def cmd_mountains(argv):
    """Open World Mayhem — converte as montanhas do pack "Free Desert Mountain 3D Low Poly Models" (CraftPix) em mountains.js.
Uso: python3 convert_mountains.py <pasta Fbx> mountains.js [--preview pasta]
Lê FBX binário (fbxread.py, sem dependências), centraliza em XZ, apoia a base em y=0 e confere o sentido das faces (normais pra fora).
Grava só posições (int16, cm) e índices (uint16): o jogo calcula normais de face (visual facetado), cores por altura/estrato e o mapa de altura da colisão.
O pack só tem UMA cor na textura (177,70,18), então não há textura nenhuma. Só precisa de numpy (e matplotlib pra --preview)."""
    import sys,os,glob,json,base64
    import numpy as np
    sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
    from fbxread import malhas

    def b64(a,dt):return base64.b64encode(np.ascontiguousarray(a).astype(dt).tobytes()).decode()

    def main():
        pasta,saida=argv[1],argv[2];prev=argv[argv.index('--preview')+1] if '--preview' in argv else None
        out=[];arqs=sorted(glob.glob(os.path.join(pasta,'*.fbx')))
        for f in arqs:
            nome=os.path.basename(f)[:-4];kind=nome.split('_')[0].lower()   # mountain / plateau / hill
            ms=malhas(f);P=np.vstack([m['P'] for m in ms]);off=0;F=[]
            for m in ms:F.append(m['F']+off);off+=len(m['P'])
            F=np.vstack(F);P=P.copy()
            P[:,1]-=P[:,1].min();cx=(P[:,0].max()+P[:,0].min())/2;cz=(P[:,2].max()+P[:,2].min())/2;P[:,0]-=cx;P[:,2]-=cz
            # remove triângulos degenerados
            a,b,c=P[F[:,0]],P[F[:,1]],P[F[:,2]];nr=np.cross(b-a,c-a);ar=np.linalg.norm(nr,axis=1);F=F[ar>1e-6];nr=nr[ar>1e-6];a=a[ar>1e-6];b=b[ar>1e-6];c=c[ar>1e-6]
            cen=(a+b+c)/3;ctr=np.array([0,P[:,1].mean(),0])
            # sentido das faces: normais devem apontar pra fora do centro (usa só a parte de cima da malha; o fundo é plano)
            up=cen[:,1]>P[:,1].max()*.15;fora=(nr[up]*(cen[up]-ctr)).sum(1);frac=(fora>0).mean()
            flip=frac<.5
            if flip:F=F[:,[0,2,1]]
            ymax=P[:,1].max()/100;rx=(P[:,0].max()-P[:,0].min())/200;rz=(P[:,2].max()-P[:,2].min())/200;r=float(np.hypot(P[:,0],P[:,2]).max()/100)
            out.append({'k':kind,'n':nome,'h':round(float(ymax),2),'rx':round(float(rx),2),'rz':round(float(rz),2),'r':round(r,2),'p':b64(np.round(P),'<i2'),'i':b64(F.reshape(-1),'<u2')})
            print('%-22s %-8s %5d tris  altura %5.1f m  meia-base %4.1f x %4.1f m  normais p/ fora: %3.0f%%%s'%(nome,kind,len(F),ymax,rx,rz,100*(1-frac if flip else frac),'  (invertido)' if flip else ''))
            if prev:
                import matplotlib;matplotlib.use('Agg');import matplotlib.pyplot as plt
                from matplotlib.collections import PolyCollection
                a,b,c=P[F[:,0]],P[F[:,1]],P[F[:,2]];n=np.cross(b-a,c-a);n/=np.linalg.norm(n,axis=1,keepdims=True)
                L=np.array([-.45,.8,.4]);L/=np.linalg.norm(L);sh=np.clip(n@L,0,1)*.75+.25;col=np.c_[sh*.88,sh*.5,sh*.28]
                tri=np.stack([a,b,c],1);o=np.argsort(tri[:,:,2].mean(1));fig,ax=plt.subplots(figsize=(5,3.4))
                ax.add_collection(PolyCollection([t[:,[0,1]] for t in tri[o]],facecolors=col[o],edgecolors='none'));ax.set_xlim(P[:,0].min(),P[:,0].max());ax.set_ylim(0,P[:,1].max()*1.05);ax.set_aspect('equal');ax.axis('off');ax.set_title(nome)
                os.makedirs(prev,exist_ok=True);plt.savefig('%s/%s.png'%(prev,nome),dpi=50);plt.close()
        cab='/* Open World Mayhem — montanhas, platôs e colinas do deserto: pack "Free Desert Mountain 3D Low Poly Models" (CraftPix, https://craftpix.net/file-licenses/) — modificado: convertido por convert_mountains.py (só geometria, base em y=0).\n   Posições em cm (int16), centro em XZ; i = índices de triângulos (uint16); k = montanha/platô/colina; h,rx,rz,r em metros. */\n'
        open(saida,'w',encoding='utf-8').write(cab+'OWM.mountainPack='+json.dumps({'models':out},separators=(',',':'))+';\n');print('gravado',saida,'(%d modelos)'%len(out))
    main()


# ====================================================================================================
# comando: ps1   (origem: convert_ps1.py)
# ====================================================================================================
def cmd_ps1(argv):
    """Open World Mayhem — converte o pack "PS1 TREES AND BUSHES" (12buuk12, CC-BY-4.0) em ps1trees.js.
Uso: python3 convert_ps1.py <pasta com scene.gltf, scene.bin e textures/> ps1trees.js [--preview pasta]

O pack tem 3 árvores (tronco + copa de planos cruzados "estilo PS1") e 3 arbustos (cartões). O script:
 - aplica as matrizes dos nós (Y para cima), põe a base de cada árvore em (0,0,0) e a escala numa altura de jogo;
 - recorta o fundo PRETO opaco das copas de abeto (flood-fill a partir das bordas) e dilata a cor pra dentro da área transparente (sem halo escuro);
 - monta UM atlas 1024x512 (copas, galho, arbustos) + a casca (tile 256, repete) em WebP: o jogo usa só 2 materiais (casca opaca + cartões com alphaTest);
 - grava posições (int16, cm), normais do tronco (int8), UVs (uint16 do atlas / int16 da casca) e índices (uint16).
Só precisa de numpy, scipy e pillow."""
    import sys,os,json,base64,io
    import numpy as np
    from PIL import Image
    from scipy.ndimage import distance_transform_edt,binary_dilation,label

    AW,AH=1024,512
    # nome -> (textura de origem, slot x, y, tamanho útil w,h)  — slot de 256 com 8 px de margem dilatada
    SLOTS={'cone1':('Material.003',0,0,240,240),'cone3':('Material.008',256,0,240,240),'ramo':('Material.004',512,0,240,240),'arb3':('Material.011',768,0,240,240),
           'arb1':('Material.009',0,256,240,120),'arb2':('Material.010',256,256,240,120)}
    # alturas finais (m, antes da escala PSC do jogo) e peças:  modelo -> (tipo, malha do tronco, malha da copa, slot da copa, altura alvo)
    MODELOS=[('tree1','tree',6,1,'cone1',7.5),('tree2','tree',7,0,'ramo',10.5),('tree3','tree',8,2,'cone3',7.0),
             ('bush1','bush',None,3,'arb1',2.2),('bush2','bush',None,4,'arb2',2.2),('bush3','bush',None,5,'arb3',2.2)]

    def b64(a,dt):return base64.b64encode(np.ascontiguousarray(a).astype(dt).tobytes()).decode()

    def ler(pasta):
        js=json.load(open(pasta+'scene.gltf'));binb=open(pasta+'scene.bin','rb').read();bv=js['bufferViews']
        def acc(i):
            a=js['accessors'][i];v=bv[a['bufferView']];ct={5126:np.float32,5123:np.uint16,5125:np.uint32}[a['componentType']];nc={'SCALAR':1,'VEC2':2,'VEC3':3}[a['type']]
            sz=nc*np.dtype(ct).itemsize;st=v.get('byteStride',sz);o=v.get('byteOffset',0)+a.get('byteOffset',0)
            return np.array([np.frombuffer(binb,ct,nc,o+k*st) for k in range(a['count'])]).astype(float)
        def nm(n):
            if 'matrix' in n:return np.array(n['matrix']).reshape(4,4).T
            return np.eye(4)
        mundo={}
        def andar(i,P):
            n=js['nodes'][i];M=P@nm(n)
            if 'mesh' in n:mundo[n['mesh']]=M
            for c in n.get('children',[]):andar(c,M)
        for r in js['scenes'][0]['nodes']:andar(r,np.eye(4))
        out={}
        for mi,m in enumerate(js['meshes']):
            p=m['primitives'][0];P=acc(p['attributes']['POSITION']);N=acc(p['attributes']['NORMAL']);UV=acc(p['attributes']['TEXCOORD_0']);I=acc(p['indices']).astype(int).reshape(-1,3)
            M=mundo[mi];Pw=(np.c_[P,np.ones(len(P))]@M.T)[:,:3];Nw=N@np.linalg.inv(M[:3,:3]).T;Nw/=np.linalg.norm(Nw,axis=1,keepdims=True)+1e-12
            out[mi]=dict(P=Pw,N=Nw,UV=UV,I=I)
        return out

    def dilatar(rgb,mask):   # copia a cor do pixel opaco mais próximo pra dentro da área transparente (evita halo escuro nos mipmaps/bilinear)
        idx=distance_transform_edt(~mask,return_distances=False,return_indices=True)
        return rgb[idx[0],idx[1]]

    def recortar_preto(rgba,limiar=16):   # fundo preto opaco -> transparente, só o preto conectado às bordas (preserva sombras escuras dentro da copa)
        a=np.array(rgba);mx=a[...,:3].max(2);esc=mx<=limiar;lab,n=label(esc)
        borda=set(np.unique(np.r_[lab[0],lab[-1],lab[:,0],lab[:,-1]]))-{0}
        fundo=np.isin(lab,list(borda));fundo=binary_dilation(fundo,iterations=1)&esc   # +1 px: tira a franja escura da borda
        a[...,3]=np.where(fundo,0,a[...,3]);return a

    def atlas(pasta):
        A=np.zeros((AH,AW,4),np.uint8);rects={}
        for nome,(tx,sx,sy,w,h) in SLOTS.items():
            im=Image.open('%stextures/%s_baseColor.png'%(pasta,tx)).convert('RGBA')
            a=np.array(im)
            if nome.startswith('cone'):a=recortar_preto(im)
            m=a[...,3]>127;rgb=dilatar(a[...,:3],m)                       # cor dilatada antes de reduzir
            r=Image.fromarray(rgb).resize((w,h),Image.LANCZOS);al=Image.fromarray(np.where(m,255,0).astype(np.uint8)).resize((w,h),Image.LANCZOS)
            slot=np.zeros((256 if nome[:3]!='arb' or nome=='arb3' else 128,256,4),np.uint8)
            sw=256;sh=slot.shape[0]
            # imagem centralizada no slot, margem preenchida com a cor da borda (alfa 0)
            rgbs=np.array(r);als=np.array(al)
            full=np.zeros((sh,sw,3),np.uint8);fa=np.zeros((sh,sw),np.uint8);ox=(sw-w)//2;oy=(sh-h)//2
            full[oy:oy+h,ox:ox+w]=rgbs;fa[oy:oy+h,ox:ox+w]=als
            mk=np.zeros((sh,sw),bool);mk[oy:oy+h,ox:ox+w]=True;full=dilatar(full,mk)
            A[sy:sy+sh,sx:sx+sw,:3]=full;A[sy:sy+sh,sx:sx+sw,3]=fa
            rects[nome]=((sx+ox)/AW,(sy+oy)/AH,w/AW,h/AH)
        return A,rects

    def webp(arr,q,alpha):
        b=io.BytesIO();Image.fromarray(arr).save(b,'WEBP',quality=q,method=6,alpha_quality=90 if alpha else 100);return b.getvalue()

    def main():
        pasta=argv[1].rstrip('/')+'/';saida=argv[2];prev=argv[argv.index('--preview')+1] if '--preview' in argv else None
        M=ler(pasta);A,rects=atlas(pasta)
        casca=np.array(Image.open(pasta+'textures/Material.002_baseColor.png').convert('RGB'))
        modelos=[]
        for nome,tipo,mt,mc,slot,alvo in MODELOS:
            copa=M[mc];tronco=M[mt] if mt is not None else None
            alt=(copa['P'][:,1].max() if tronco is None else max(tronco['P'][:,1].max(),copa['P'][:,1].max()))-(copa['P'][:,1].min() if tronco is None else tronco['P'][:,1].min())
            ref=tronco if tronco is not None else copa
            cx=(ref['P'][:,0].max()+ref['P'][:,0].min())/2;cz=(ref['P'][:,2].max()+ref['P'][:,2].min())/2
            y0=tronco['P'][:,1].min() if tronco is not None else copa['P'][:,1].min()+.12*(copa['P'][:,1].max()-copa['P'][:,1].min())   # arbusto: afunda 12% no chão
            k=alvo/alt
            def xf(P):
                Q=P.copy();Q[:,0]=(Q[:,0]-cx)*k;Q[:,1]=(Q[:,1]-y0)*k;Q[:,2]=(Q[:,2]-cz)*k;return Q
            d={'k':tipo,'n':nome,'h':round(float(alvo),2)}
            if tronco is not None:
                P=xf(tronco['P']);r=np.hypot(P[P[:,1]<alvo*.15][:,0],P[P[:,1]<alvo*.15][:,2]).max()
                d['hx']=d['hz']=round(float(max(.12,r)),3)
                d['b']={'p':b64(np.round(P*100),'<i2'),'n':b64(np.round(tronco['N']*127),'i1'),'u':b64(np.round(tronco['UV']*8192),'<i2'),'i':b64(tronco['I'].reshape(-1),'<u2')}
            else:d['hx']=d['hz']=.35
            P=xf(copa['P']);u0,v0,uw,vh=rects[slot];UV=copa['UV'];ua=np.clip(UV[:,0],0,1)*uw+u0;va=np.clip(UV[:,1],0,1)*vh+v0
            d['c']={'p':b64(np.round(P*100),'<i2'),'u':b64(np.round(np.c_[ua,va]*65535),'<u2'),'i':b64(copa['I'].reshape(-1),'<u2')}
            modelos.append(d)
            print('%-6s %-5s altura %5.2f m (escala %.2f)  tronco %s tris  copa %d tris'%(nome,tipo,alvo,k,len(tronco['I']) if tronco is not None else '-',len(copa['I'])))
            if prev:render(nome,tronco,copa,xf,A,casca,rects[slot],prev)
        tex={'atlas':'data:image/webp;base64,'+base64.b64encode(webp(A,82,True)).decode(),'bark':'data:image/webp;base64,'+base64.b64encode(webp(casca,78,False)).decode()}
        print('atlas %d KB, casca %d KB'%(len(tex['atlas'])*3//4//1024,len(tex['bark'])*3//4//1024))
        cab='/* Open World Mayhem — árvores e arbustos da floresta: pack "PS1 TREES AND BUSHES" por 12buuk12 (https://sketchfab.com/12buuk12), CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)\n   https://sketchfab.com/3d-models/ps1-trees-and-bushes-262d0c30b8df4782bc1dfbdadf76a1b9 — modificado: convertido por convert_ps1.py (fundo preto das copas recortado, texturas reduzidas e reunidas num atlas, árvores recentradas/escaladas).\n   b = tronco (p cm int16, n int8, u int16/8192 repete, i uint16) · c = copa/cartões (p, u uint16/65535 no atlas, i). */\n'
        open(saida,'w',encoding='utf-8').write(cab+'OWM.ps1Pack='+json.dumps({'models':modelos,'tex':tex},separators=(',',':'))+';\n');print('gravado',saida,os.path.getsize(saida)//1024,'KB')
        Image.fromarray(A).save('/tmp/ps1_atlas.png')

    def render(nome,tronco,copa,xf,A,casca,rect,prev):   # prévia: z-buffer simples, vista frontal, amostragem do atlas/casca com alpha test
        W,H=360,440;img=np.full((H,W,3),(214,226,236),np.uint8);zb=np.full((H,W),1e9)
        partes=[(copa,'c')]+([(tronco,'b')] if tronco is not None else [])
        allp=np.vstack([xf(p['P']) for p,_ in partes]);hmax=allp[:,1].max();esc=(H-30)/hmax
        for p,tipo in partes:
            P=xf(p['P']);UV=p['UV'];tex=A if tipo=='c' else None
            for tri in p['I']:
                q=P[tri];uv=UV[tri];xs=W/2+q[:,0]*esc;ys=H-10-q[:,1]*esc
                x0,x1=int(max(0,np.floor(xs.min()))),int(min(W-1,np.ceil(xs.max())));y0,y1=int(max(0,np.floor(ys.min()))),int(min(H-1,np.ceil(ys.max())))
                if x1<x0 or y1<y0:continue
                gx,gy=np.meshgrid(np.arange(x0,x1+1)+.5,np.arange(y0,y1+1)+.5)
                d=(ys[1]-ys[2])*(xs[0]-xs[2])+(xs[2]-xs[1])*(ys[0]-ys[2])
                if abs(d)<1e-9:continue
                l1=((ys[1]-ys[2])*(gx-xs[2])+(xs[2]-xs[1])*(gy-ys[2]))/d;l2=((ys[2]-ys[0])*(gx-xs[2])+(xs[0]-xs[2])*(gy-ys[2]))/d;l3=1-l1-l2
                ins=(l1>=0)&(l2>=0)&(l3>=0)
                if not ins.any():continue
                u=l1*uv[0,0]+l2*uv[1,0]+l3*uv[2,0];v=l1*uv[0,1]+l2*uv[1,1]+l3*uv[2,1];z=l1*q[0,2]+l2*q[1,2]+l3*q[2,2]
                if tipo=='c':
                    u0,v0,uw,vh=rect;px=((np.clip(u,0,1)*uw+u0)*AW).astype(int).clip(0,AW-1);py=((np.clip(v,0,1)*vh+v0)*AH).astype(int).clip(0,AH-1);t=A[py,px];ok=ins&(t[...,3]>127);col=t[...,:3]
                else:
                    px=((u%1)*255).astype(int);py=((v%1)*255).astype(int);col=casca[py,px];ok=ins
                for yy,xx in zip(*np.nonzero(ok)):
                    Y,X=y0+yy,x0+xx
                    if z[yy,xx]<zb[Y,X]:zb[Y,X]=z[yy,xx];img[Y,X]=col[yy,xx]
        os.makedirs(prev,exist_ok=True);Image.fromarray(img).save('%s/%s.png'%(prev,nome))

    main()


# ====================================================================================================
# comando: shadowman   (origem: convert_shadowman.py)
# ====================================================================================================
def cmd_shadowman(argv):
    """Open World Mayhem — converte o glTF "Shadow Man" (christopher, CC-BY-4.0) em shadowman.js para o minigame "Achar os tokens".
Uso: python3 convert_shadowman.py <pasta com scene.gltf, scene.bin e textures/> shadowman.js
- Só a malha do corpo é usada (o plano "pPlane1" é uma sombra falsa no chão, o jogo já tem a própria iluminação).
- Escala para 1,9 m de altura, pés em y=0, centrado em x/z. Frente do personagem = +z (olhos calculados pela textura emissiva).
- Textura: o modelo é preto; só os olhos são brancos (textura emissiva) → vira PNG pequeno em escala de cinza.
Só precisa de numpy e pillow."""
    import sys,os,json,base64,io
    import numpy as np
    from PIL import Image

    def b64(a,dt):return base64.b64encode(np.ascontiguousarray(a).astype(dt).tobytes()).decode()

    def main():
        pasta,saida=argv[1],argv[2]
        g=json.load(open(os.path.join(pasta,'scene.gltf')));buf=open(os.path.join(pasta,'scene.bin'),'rb').read()
        def acc(i):
            a=g['accessors'][i];bv=g['bufferViews'][a['bufferView']];off=bv.get('byteOffset',0)+a.get('byteOffset',0)
            t={'VEC3':3,'VEC2':2,'SCALAR':1}[a['type']];dt={5126:'<f4',5125:'<u4'}[a['componentType']];st=bv.get('byteStride',t*4)
            return np.array([np.frombuffer(buf,dtype=dt,count=t,offset=off+k*st) for k in range(a['count'])])
        p=g['meshes'][0]['primitives'][0];at=p['attributes']
        P=acc(at['POSITION']).astype(np.float64);N=acc(at['NORMAL']);U=acc(at['TEXCOORD_0']);I=acc(p['indices']).reshape(-1,3).astype(int)
        # os nós do glTF só escalam (0,01 × 0,066) e giram z-up↔y-up duas vezes (se anulam): y continua sendo "para cima"
        ymin,ymax=P[:,1].min(),P[:,1].max();k=1.9/(ymax-ymin)
        cx,cz=(P[:,0].min()+P[:,0].max())/2,(P[:,2].min()+P[:,2].max())/2
        P=np.stack([(P[:,0]-cx)*k,(P[:,1]-ymin)*k,(P[:,2]-cz)*k],1)
        # olhos: pixels brancos da textura emissiva → UV → posição 3D (baricêntrica)
        em=np.array(Image.open(os.path.join(pasta,'textures','HumanBodystandardSurface2_emissive.png')).convert('L'))
        H,W=em.shape;ys,xs=np.nonzero(em>128);assert len(xs)>0,'sem pixels brancos na textura emissiva'
        def uv_to_3d(u,v):
            A,B,C=U[I[:,0]],U[I[:,1]],U[I[:,2]];d=(B[:,1]-C[:,1])*(A[:,0]-C[:,0])+(C[:,0]-B[:,0])*(A[:,1]-C[:,1])
            with np.errstate(all='ignore'):
                l1=((B[:,1]-C[:,1])*(u-C[:,0])+(C[:,0]-B[:,0])*(v-C[:,1]))/d;l2=((C[:,1]-A[:,1])*(u-C[:,0])+(A[:,0]-C[:,0])*(v-C[:,1]))/d
            l3=1-l1-l2;ok=np.nonzero((l1>=-1e-3)&(l2>=-1e-3)&(l3>=-1e-3)&np.isfinite(l1))[0]
            if len(ok)==0:return None
            out=np.array([l1[t]*P[I[t,0]]+l2[t]*P[I[t,1]]+l3[t]*P[I[t,2]] for t in ok]);return out[np.argmax(out[:,1])]   # vários triângulos no mesmo UV: pega o mais alto
        # a textura emissiva tem 3 manchas brancas: 2 olhos + boca. Rotula as manchas (BFS) e pega as 2 mais altas na cabeça = olhos
        m=em>128;seen=np.zeros_like(m);comps=[]
        from collections import deque
        for y0,x0 in zip(ys,xs):
            if seen[y0,x0]:continue
            q=deque([(y0,x0)]);seen[y0,x0]=1;pts=[]
            while q:
                y,x=q.popleft();pts.append((y,x))
                for dy,dx in((1,0),(-1,0),(0,1),(0,-1)):
                    yy,xx=y+dy,x+dx
                    if 0<=yy<H and 0<=xx<W and m[yy,xx] and not seen[yy,xx]:seen[yy,xx]=1;q.append((yy,xx))
            if len(pts)>=100:pts=np.array(pts);comps.append((pts[:,1].mean(),pts[:,0].mean()))
        cand=[q for q in (uv_to_3d(cx_/W,cy_/H) for cx_,cy_ in comps) if q is not None]
        cand.sort(key=lambda q:-q[1]);eyes=cand[:2] if len(cand)>=2 else cand
        eyes=np.array(eyes);ey=eyes.mean(0)
        # frente = +z: se os olhos estão atrás do centro, gira 180° em y
        flip=ey[2]<0
        if flip:
            P[:,0]*=-1;P[:,2]*=-1;N=N*np.array([-1,1,-1]);eyes=eyes*np.array([-1,1,-1])
        # textura: em escala de cinza, 1024² (os olhos são manchas grandes) — PNG
        im=Image.open(os.path.join(pasta,'textures','HumanBodystandardSurface2_emissive.png')).convert('L').resize((1024,1024),Image.LANCZOS)
        bio=io.BytesIO();im.save(bio,'PNG',optimize=True);tex='data:image/png;base64,'+base64.b64encode(bio.getvalue()).decode()
        pack={'body':{'p':b64(P,'<f4'),'n':b64(np.round(N*127),'i1'),'u':b64(U,'<f4'),'i':b64(I.reshape(-1),'<u2'),'t':len(I)},
              'tex':tex,'eyes':[[round(float(v),4) for v in e] for e in eyes],'hgt':1.9,'wid':round(float(P[:,0].max()-P[:,0].min()),3)}
        head='''/* Open World Mayhem — Shadow Man do minigame "Achar os tokens". Modelo "Shadow Man" por christopher (https://sketchfab.com/christopher139139),
   CC-BY-4.0 (ver CREDITS.txt) — modificado: só a malha do corpo, escalada para 1,9 m, pés em y=0, frente = +z (convert_shadowman.py), textura emissiva (olhos) recomprimida.
   p=pos (float32) n=normal (int8/127) u=uv (float32, glTF: flipY=false) i=índices (uint16). eyes = posição dos olhos (já na escala final). */
window.OWM=window.OWM||{};
OWM.shadowPack='''
        open(saida,'w').write(head+json.dumps(pack,separators=(',',':'))+';\n')
        print('ok',len(P),'verts',len(I),'tris','olhos',eyes.tolist(),'flip',flip,'wid',pack['wid'],'bytes',os.path.getsize(saida))

    main()


# ====================================================================================================
# comando: snake   (origem: convert_snake.py)
# ====================================================================================================
def cmd_snake(argv):
    """Converte o modelo "Snake" (ChristineDesigns, CC-BY-4.0) em snake.js (OWM.snakePack).

Uso:  python3 convert_snake.py <pasta com scene.gltf/scene.bin/textures/> [saida=snake_pack.js]

Entrada: o glTF do Sketchfab (snake.zip descompactado).
Saída:   um arquivo JS com `OWM.snakePack={...}`; o snake.js do jogo é esse arquivo + o código de
         OWM.Snake (a parte depois do marcador "/* ===== CODIGO ===== */" é mantida ao regerar).

O que é gravado:
  mesh  : 485 vértices (pos int16/sc, nor int8/127, uv uint16/65535, jnt uint8x4, wgt uint8x4, idx uint16)
  skel  : 21 juntas (par, t, q, s, ibm — float32 em base64)
  clip  : o único clipe do modelo ("Take 001", 17,33 s, 30 fps, loop perfeito), amostrado quadro a quadro:
          q int16/32767 [n][junta][4] + translação int16/1000 só das juntas que se mexem (tj)
  tex   : textura base (JPEG 512) como data URL
"""
    import base64, io, json, struct, sys, os
    import numpy as np
    from PIL import Image

    src = argv[1] if len(argv) > 1 else 'snake_src'
    out = argv[2] if len(argv) > 2 else 'snake_pack.js'

    g = json.load(open(os.path.join(src, 'scene.gltf')))
    buf = open(os.path.join(src, 'scene.bin'), 'rb').read()
    N = g['nodes']


    def acc(i):
        a = g['accessors'][i]
        bv = g['bufferViews'][a['bufferView']]
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
        dt = {5126: '<f4', 5125: '<u4', 5123: '<u2'}[a['componentType']]
        off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        st = bv.get('byteStride', 0)
        sz = np.dtype(dt).itemsize * n
        if st and st != sz:
            arr = np.frombuffer(buf, dtype=np.uint8, count=a['count'] * st, offset=off).reshape(a['count'], st)[:, :sz].copy().view(dt)
        else:
            arr = np.frombuffer(buf, dtype=dt, count=a['count'] * n, offset=off)
        return arr.reshape(a['count'], n) if n > 1 else arr.copy()


    def b64(a):
        return base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()


    par_node = {}
    for i, n in enumerate(N):
        for c in n.get('children', []):
            par_node[c] = i

    sk = g['skins'][0]
    JN = sk['joints']
    NJ = len(JN)
    jpar = [JN.index(par_node[n]) if par_node.get(n) in JN else -1 for n in JN]


    def qmat(q):
        x, y, z, w = q
        return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                         [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                         [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


    def local(n):
        if 'matrix' in n:
            return np.array(n['matrix']).reshape(4, 4).T
        M = np.eye(4)
        if 'scale' in n:
            M[:3, :3] = np.diag(n['scale'])
        if 'rotation' in n:
            M[:3, :3] = qmat(n['rotation']) @ M[:3, :3]
        if 'translation' in n:
            M[:3, 3] = n['translation']
        return M


    def world(i):
        M = local(N[i])
        while i in par_node:
            i = par_node[i]
            M = local(N[i]) @ M
        return M


    # a raiz da cobra (_rootJoint) precisa ter mundo = identidade para o modelo ficar em pé, de frente pra +Z
    assert np.allclose(world(JN[0]), np.eye(4), atol=1e-6), 'raiz não é identidade: aplicar a matriz na junta 0'

    # ---- malha ----
    prim = g['meshes'][0]['primitives'][0]['attributes']
    P = acc(prim['POSITION'])
    Nn = acc(prim['NORMAL'])
    UV = acc(prim['TEXCOORD_0'])
    JI = acc(prim['JOINTS_0']).astype(np.uint8)
    W = acc(prim['WEIGHTS_0'])
    IDX = acc(g['meshes'][0]['primitives'][0]['indices']).astype(np.uint16)
    IBM = acc(sk['inverseBindMatrices'])  # (21,16) coluna-maior, como o three.js

    sc = float(32000.0 / np.abs(P).max())
    pos = np.round(P * sc).astype(np.int16)
    nor = np.round(np.clip(Nn, -1, 1) * 127).astype(np.int8)
    uv = np.round(np.clip(UV, 0, 1) * 65535).astype(np.uint16)
    Wn = W / np.maximum(W.sum(1, keepdims=True), 1e-9)
    wgt = np.round(Wn * 255).astype(np.int32)
    for v in range(len(wgt)):  # soma exatamente 255
        wgt[v, int(np.argmax(wgt[v]))] += 255 - wgt[v].sum()
    wgt = wgt.astype(np.uint8)

    # ---- esqueleto (pose de repouso) ----
    rt = np.array([N[n].get('translation', [0, 0, 0]) for n in JN], np.float32)
    rq = np.array([N[n].get('rotation', [0, 0, 0, 1]) for n in JN], np.float32)
    rs = np.array([N[n].get('scale', [1, 1, 1]) for n in JN], np.float32)

    # ---- clipe ----
    A = g['animations'][0]
    FPS = 30
    DUR = max(float(acc(s['input']).max()) for s in A['samplers'])
    NF = int(round(DUR * FPS)) + 1
    trk = {}
    for ch in A['channels']:
        s = A['samplers'][ch['sampler']]
        trk[(ch['target']['node'], ch['target']['path'])] = (acc(s['input']).reshape(-1), acc(s['output']))


    def slerp(a, b, t):
        d = float(np.dot(a, b))
        if d < 0:
            b = -b
            d = -d
        if d > 0.9995:
            r = a + (b - a) * t
        else:
            th = np.arccos(d)
            r = (np.sin((1 - t) * th) * a + np.sin(t * th) * b) / np.sin(th)
        return r / np.linalg.norm(r)


    def ev(node, path, t, rest):
        k = (node, path)
        if k not in trk:
            return np.array(rest, float)
        ts, vs = trk[k]
        if len(ts) == 1 or t <= ts[0]:
            return vs[0].astype(float)
        if t >= ts[-1]:
            return vs[-1].astype(float)
        i = int(np.searchsorted(ts, t)) - 1
        a = (t - ts[i]) / (ts[i + 1] - ts[i])
        if path == 'rotation':
            return slerp(vs[i].astype(float), vs[i + 1].astype(float), a)
        return vs[i] * (1 - a) + vs[i + 1] * a


    CQ = np.zeros((NF, NJ, 4))
    CT = np.zeros((NF, NJ, 3))
    for f in range(NF):
        t = f / FPS
        for j, n in enumerate(JN):
            CQ[f, j] = ev(n, 'rotation', t, N[n].get('rotation', [0, 0, 0, 1]))
            CT[f, j] = ev(n, 'translation', t, N[n].get('translation', [0, 0, 0]))
            sv = ev(n, 'scale', t, N[n].get('scale', [1, 1, 1]))
            assert np.allclose(sv, rs[j], atol=1e-3), 'escala animada: precisa gravar escala no clipe'

    # só as juntas cuja translação muda ao longo do clipe
    tj = [j for j in range(NJ) if (CT[:, j].max(0) - CT[:, j].min(0)).max() > 1e-3]
    for j in range(NJ):
        if j not in tj:
            assert np.allclose(CT[:, j], rt[j], atol=1e-3), 'translação divergente do repouso na junta %d' % j
    CTs = CT[:, tj, :]
    assert np.abs(CTs).max() * 1000 < 32760, 'translação estoura int16'
    # loop perfeito?
    loop_err = float(np.abs(np.abs((CQ[0] * CQ[-1]).sum(1)) - 1).max())
    print('quadros', NF, 'fps', FPS, 'dur', DUR, 'juntas c/ translação', tj, 'erro de loop', loop_err)

    q16 = np.round(CQ * 32767).astype(np.int16)
    t16 = np.round(CTs * 1000).astype(np.int16)

    # ---- textura ----
    im = Image.open(os.path.join(src, g['images'][0]['uri'])).convert('RGB')
    bio = io.BytesIO()
    im.save(bio, 'JPEG', quality=86, optimize=True)
    tex = 'data:image/jpeg;base64,' + base64.b64encode(bio.getvalue()).decode()

    bb = P.min(0).tolist() + P.max(0).tolist()
    pack = {
        'mesh': {'n': int(len(P)), 'sc': sc, 'pos': b64(pos), 'nor': b64(nor), 'uv': b64(uv), 'jnt': b64(JI), 'wgt': b64(wgt), 'idx': b64(IDX)},
        'skel': {'par': jpar, 't': b64(rt), 'q': b64(rq), 's': b64(rs), 'ibm': b64(IBM.astype(np.float32))},
        'clip': {'n': NF, 'fps': FPS, 'nb': NJ, 'tj': tj, 'q': b64(q16), 't': b64(t16)},
        'tex': tex,
        'bbox': [round(x, 3) for x in bb],
    }

    MARK = '/* ===== CODIGO ===== */'
    head = ('/* Open World Mayhem — cobra (SkinnedMesh).\n'
            '   Modelo "Snake" por ChristineDesigns (https://sketchfab.com/ChristineDesigns), CC-BY-4.0 — rig, textura e animação originais\n'
            '   (um único clipe de 17,33 s em loop perfeito; idle/andar/correr/bote usam trechos dele, ver OWM.Snake).\n'
            '   Gerado por convert_snake.py. Formato: mesh {pos int16/sc, nor int8/127, uv uint16/65535, jnt uint8x4, wgt uint8x4/255, idx uint16};\n'
            '   skel {par,t,q,s,ibm float32}; clip {n,fps,nb,tj, q int16/32767 [n][junta][4], t int16/1000 [n][tj][3]}; tex = data URL JPEG. */\n')
    body = 'OWM.snakePack=' + json.dumps(pack, separators=(',', ':')) + ';\n'
    code = ''
    if os.path.exists('snake.js'):
        old = open('snake.js', encoding='utf-8').read()
        if MARK in old:
            code = old[old.index(MARK):]
    open(out, 'w', encoding='utf-8').write(head + body + (code or MARK + '\n'))
    print('gravado', out, len(head + body) // 1024, 'KB')


# ====================================================================================================
# comando: stungun   (origem: convert_stungun.py)
# ====================================================================================================
def cmd_stungun(argv):
    """Converte stun_gun.zip (ou a pasta extraída) em stungun.js (window.STUNGUN_GLTF = string JSON do glTF com buffer e imagens embutidos).
Uso: python3 convert_stungun.py stun_gun.zip stungun.js [tamanho_max_textura=512]"""
    import sys, json, base64, io, zipfile, os
    from PIL import Image
    src = argv[1]; out = argv[2]; mx = int(argv[3]) if len(argv) > 3 else 512
    if os.path.isdir(src):
        rd = lambda p: open(os.path.join(src, p), 'rb').read()
    else:
        z = zipfile.ZipFile(src); rd = lambda p: z.read(p)
    g = json.loads(rd('scene.gltf').decode('utf8'))
    for b in g['buffers']:
        b['uri'] = 'data:application/octet-stream;base64,' + base64.b64encode(rd(b['uri'])).decode()
    for im in g.get('images', []):
        img = Image.open(io.BytesIO(rd(im['uri']))).convert('RGB')
        if max(img.size) > mx:
            r = mx / max(img.size); img = img.resize((max(1, round(img.width * r)), max(1, round(img.height * r))), Image.LANCZOS)
        bio = io.BytesIO(); img.save(bio, 'PNG', optimize=True)
        im['uri'] = 'data:image/png;base64,' + base64.b64encode(bio.getvalue()).decode()
    g.pop('extensionsUsed', None); g.pop('extensionsRequired', None)
    for m in g.get('materials', []): m.pop('extensions', None)   # KHR_materials_specular: o GLTFLoader r128 ignora; removido por segurança
    s = json.dumps(g, separators=(',', ':'))
    open(out, 'w', encoding='utf8').write('/* Stun Gun — "stun gun" por elite large cameraman (Sketchfab), CC-BY 4.0: https://sketchfab.com/3d-models/stun-gun-b9b2ebbc5af941f69e918d866823fa26\n   Gerado por convert_stungun.py. */\nwindow.STUNGUN_GLTF=' + json.dumps(s) + ';\n')
    print('ok', out, os.path.getsize(out), 'bytes')


# ====================================================================================================
# comando: sword   (origem: convert_sword.py)
# ====================================================================================================
def cmd_sword(argv):
    """OWM — golpes de espada/faca (GLBs Quaternius UAL, 66 juntas) -> rig de 11 ossos do avatar.

Uso:  python3 convert_sword.py <pasta com os 3 GLBs> [sword-clips.js]
      python3 convert_sword.py . sword-clips.js            (comando de regeneração usado no cabeçalho do .js)

Reaproveita por import o retarget de convert_punches.py (espaço de mundo: Δ·S, local = R_pai⁻¹·R) sem reescrever a
matemática; este arquivo só acrescenta o que é específico da espada:
  1. recorte da janela de frames de cada golpe;
  2. root motion XZ do pelve ZERADO em todos os frames (os GLBs andam até ~4 m; os golpes são in-place porque o jogo já
     aplica o avanço em comboPress). Fica só o Y relativo ao bind (agachado). A distância removida vai em `travel` (metros
     do GLB, só metadado);
  3. a trilha da mão de 1ª pessoa (6 valores/frame, espaço da câmera, -Z = frente), validada contra o envelope das
     trilhas `v` de KSW (avatar.js). Posição vem do GLB; a orientação vem da trilha KSW equivalente (híbrido, ver fp_track).
Formato idêntico ao punch-clips.js: 53 Int16/frame = 3 pos do quadril (/10000) + 44 quaternions (11 ossos × 4, /32767) +
6 da mão FP (/8000, ±4,09). dur=(frames-1)/30. Quaternions gravados com w>=0.
"""
    import sys, os, base64
    import numpy as np
    from scipy.spatial.transform import Rotation as R
    cp = _punches_lib()

    FPS = cp.FPS
    # janela [start,end] em frames do GLB, frame do acerto (pico de velocidade da mão, medido), corte equivalente do KSW (avatar.js)
    CLIPS = {
        'lmb': dict(file='Sword_-_slash.glb',      start=0, end=22, hit=11, ksw=0),   # 47 frames -> 23 (0,733 s)
        'm1':  dict(file='Sword_-_slash_B.glb',    start=0, end=16, hit=7,  ksw=5),   # 17 frames, sem recorte (0,533 s)
        'm2':  dict(file='Sword_-_dash_slash.glb', start=0, end=20, hit=9,  ksw=7),   # 48 frames -> 21 (0,667 s)
    }
    # Trilhas v de KSW em avatar.js (mão de 1ª pessoa: [u, x,y,z, rx,ry,rz], espaço da câmera). Só as 3 usadas como orientação do híbrido.
    KSW_V = {
        0: [[0,.21,-.22,-.44,0,0,0],[.2,.3,0,-.38,.15,0,-.55],[.42,.02,-.2,-.46,-.55,0,.5],[.6,-.12,-.28,-.42,-.8,0,1],[1,.21,-.22,-.44,0,0,0]],
        5: [[0,.21,-.22,-.44,0,0,0],[.22,-.02,.3,-.38,.2,0,.8],[.42,.3,-.22,-.5,-.6,0,-.45],[.6,.34,-.28,-.44,-.8,0,-.7],[1,.21,-.22,-.44,0,0,0]],
        7: [[0,.21,-.22,-.44,0,0,0],[.28,.3,-.3,-.2,.5,0,.5],[.5,-.04,-.14,-.72,-.4,0,-.25],[.68,-.02,-.16,-.66,-.4,0,-.2],[1,.21,-.22,-.44,0,0,0]],
    }
    KSW_HIT = {0: .4, 5: .4, 7: .5}      # fração do golpe em que o KSW acerta (campo `hit` de cada corte)
    ENV = np.array([[-.12, .34], [-.34, 0.0], [-.72, -.2]])   # envelope x,y,z das trilhas v de KSW
    FP_SHOULDER = np.array([.25, -.34, .22])                   # _S em avatar.js: ombro fixo da 1ª pessoa, no espaço da câmera
    FP_LIM = 32767 / 8000.0                                     # Int16/8000 só guarda ±4,0959


    def crn(Rr, u):
        """Catmull-Rom não uniforme, igual a crN() de avatar.js."""
        n = len(Rr); m = len(Rr[0])
        if u <= Rr[0][0]: return list(Rr[0][1:])
        if u >= Rr[n - 1][0]: return list(Rr[n - 1][1:])
        i = 0
        while i < n - 2 and u > Rr[i + 1][0]: i += 1
        a = Rr[i]; b = Rr[i + 1]; p = Rr[i - 1] if i > 0 else None; q = Rr[i + 2] if i + 2 < n else None
        h = b[0] - a[0]; t = (u - a[0]) / h; t2 = t * t; t3 = t2 * t
        h00 = 2 * t3 - 3 * t2 + 1; h10 = t3 - 2 * t2 + t; h01 = -2 * t3 + 3 * t2; h11 = t3 - t2
        o = []
        for k in range(1, m):
            m0 = (b[k] - p[k]) / (b[0] - p[0]) if p else (b[k] - a[k]) / h
            m1 = (q[k] - a[k]) / (q[0] - a[0]) if q else (b[k] - a[k]) / h
            o.append(h00 * a[k] + h10 * h * m0 + h01 * b[k] + h11 * h * m1)
        return o


    def world_points(path, nframes):
        """Cinemática direta (só posições/rotações de mundo p/ a trilha FP e o root motion). O retarget em si vem de cp.convert."""
        j, b = cp.load(path); nodes = j['nodes']; sk = j['skins'][0]; jn = sk['joints']
        names = [nodes[i].get('name') for i in jn]; byname = {n: jn[k] for k, n in enumerate(names)}
        par = {}
        for i, n in enumerate(nodes):
            for c in n.get('children', []): par[c] = i
        ibm = cp.acc(j, b, sk['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
        Wbind = {n: np.linalg.inv(ibm[k]) for k, n in enumerate(names)}
        chans = {}
        for ch in j['animations'][0]['channels']:
            s = j['animations'][0]['samplers'][ch['sampler']]
            chans[(ch['target']['node'], ch['target']['path'])] = (cp.acc(j, b, s['input']), cp.acc(j, b, s['output']))

        def depth(i):
            d = 0
            while i in par: i = par[i]; d += 1
            return d
        order = sorted(range(len(nodes)), key=depth)
        dur = max(c[0][-1] for c in chans.values())
        pts = {k: np.zeros((nframes, 3)) for k in ('pelvis', 'Head', 'hand_r')}
        fwd = np.zeros((nframes, 3))     # frente do pelve (Δ·+Z) em cada frame
        for f in range(nframes):
            t = min(f / FPS, dur); W = {}
            for i in order:
                n = nodes[i]; tr = np.array(n.get('translation', [0, 0, 0]), float); ro = np.array(n.get('rotation', [0, 0, 0, 1]), float); sc = np.array(n.get('scale', [1, 1, 1]), float)
                if (i, 'translation') in chans: tt, vv = chans[(i, 'translation')]; tr = cp.sample_channel(tt, vv, t, False)
                if (i, 'rotation') in chans: tt, vv = chans[(i, 'rotation')]; ro = cp.sample_channel(tt, vv, t, True)
                M = np.eye(4); M[:3, :3] = R.from_quat(ro).as_matrix() @ np.diag(sc); M[:3, 3] = tr
                W[i] = (W[par[i]] @ M) if i in par else M
            for k in pts: pts[k][f] = W[byname[k]][:3, 3]
            Wp = W[byname['pelvis']][:3, :3]; Wb = Wbind['pelvis'][:3, :3]
            rp = R.from_matrix(Wp / np.cbrt(abs(np.linalg.det(Wp)))); rb = R.from_matrix(Wb / np.cbrt(abs(np.linalg.det(Wb))))
            fwd[f] = (rp * rb.inv()).apply([0, 0, 1.0])
        return pts, fwd, Wbind['pelvis'][1, 3]


    def eye_offset():
        """Posição da câmera em relação ao osso hm, no referencial do corpo (x esquerda, y cima, z frente), deduzida do ombro fixo
    _S da 1ª pessoa: ombro(RA) - hm = (-.193,-.037,0) e o ombro está em _S no espaço da câmera -> câmera = RA - (-Sx, Sy, -Sz)."""
        bn = cp.AVB['bones']
        ra = np.array(bn['RA'][1], float); hm = np.array(bn['hm'][1], float)
        return (ra - hm) - np.array([-FP_SHOULDER[0], FP_SHOULDER[1], -FP_SHOULDER[2]])


    def fp_track(cid, spec, nframes):
        """Mão de 1ª pessoa, 6 valores/frame (x,y,z,rx,ry,rz no espaço da câmera, -Z = frente).
    Posição: (hand_r - Head) x HIPY/altura do pelve no bind, no referencial do corpo girado para o heading do frame do
    acerto, menos o offset da câmera (eye_offset); corpo -> câmera (x=-x, z=-z). O heading é o azimute da mão em relação à
    cabeça no acerto (para onde o golpe cai): com o heading do pelve a mão ficava ao lado/atrás da câmera (z>0) no acerto.
    O caminho da mão no GLB é bem maior que o envelope das trilhas v de KSW (a mão sai da tela), então ele é ajustado SEM
    achatar: escala por eixo só se não couber (ganho<=1), ancorado na posição de acerto do KSW equivalente, e deslocado o
    mínimo para caber (nada de clamp por amostra, que viraria patamar).
    Orientação: o mapa antebraço-GLB -> Euler da câmera (vmPose) não casa com a guarda do KSW em nenhuma das 24 orientações de
    eixos testadas (menor desvio ~40°); sem ver o braço renderizado não há convenção segura. Por isso o HÍBRIDO previsto no
    plano: posição do GLB + orientação da trilha KSW equivalente, com o tempo deformado para o acerto do KSW coincidir com
    o do clipe."""
        pts, fwd, pelH = world_points(os.path.join(spec['_dir'], spec['file']), spec['end'] + 1)
        scale = cp.HIPY / pelH
        s, e, hit = spec['start'], spec['end'], spec['hit']
        rel = (pts['hand_r'][s:e + 1] - pts['Head'][s:e + 1]) * scale
        yaw = float(np.arctan2(rel[hit - s][0], rel[hit - s][2]))
        body = R.from_euler('y', -yaw).apply(rel) - eye_offset()
        cam = np.stack([-body[:, 0], body[:, 1], -body[:, 2]], axis=1)
        out_of = int(np.sum(np.any((cam < ENV[:, 0] - 1e-9) | (cam > ENV[:, 1] + 1e-9), axis=1)))
        kid = spec['ksw']; tr = KSW_V[kid]; kh = KSW_HIT[kid]; uh = (hit - s) / float(e - s)
        anchor = np.array(crn(tr, kh)[0:3])                      # posição da mão do KSW no instante do acerto
        pos = np.zeros_like(cam); gains = []
        for k in range(3):
            lo, hi = ENV[k]; v = cam[:, k]; hv = v[hit - s]; rng = float(v.max() - v.min())
            g = min(1.0, (hi - lo) / rng) if rng > 1e-9 else 1.0
            w = anchor[k] + (v - hv) * g
            over = w.max() - hi; under = lo - w.min()
            if over > 0: w = w - over
            elif under > 0: w = w + under
            pos[:, k] = np.clip(w, lo, hi); gains.append(float(g))
        ori = np.zeros((nframes, 3))
        for f in range(nframes):
            u = f / float(nframes - 1)
            uk = u / uh * kh if u < uh else kh + (u - uh) / (1 - uh) * (1 - kh)    # acerto do KSW alinhado ao acerto do clipe
            ori[f] = crn(tr, uk)[3:6]
        ori = (ori + np.pi) % (2 * np.pi) - np.pi                                 # wrap: Int16/8000 só guarda ±4,09
        fp = np.concatenate([pos, ori], axis=1)
        assert np.all(np.abs(fp) < FP_LIM), (cid, np.abs(fp).max())
        travel = float(np.sum(np.linalg.norm(np.diff(pts['pelvis'][s:e + 1][:, [0, 2]], axis=0), axis=1)))
        # pico de velocidade da mão relativa ao pelve (verificação do frame de acerto)
        hr = pts['hand_r'] - pts['pelvis']; sp = np.zeros(len(hr)); sp[1:-1] = np.linalg.norm(hr[2:] - hr[:-2], axis=1) * FPS / 2
        return fp, travel, dict(yaw=float(np.degrees(yaw)), out_of=out_of, peak=int(np.argmax(sp[:e + 1])), gains=gains)


    def encode(q, p, fp):
        n = q.shape[0]; buf = np.zeros((n, 53), dtype='<i2')
        buf[:, :3] = np.clip(np.round(p * 10000), -32767, 32767)
        buf[:, 3:47] = np.clip(np.round(q.reshape(n, 44) * 32767), -32767, 32767)
        buf[:, 47:] = np.clip(np.round(fp * 8000), -32767, 32767)
        return base64.b64encode(buf.tobytes()).decode()


    JS_HEAD = '''/* OWM — golpes de espada/faca: LMB = Sword - slash, M1 = Sword - slash B, M2 = Sword - dash slash (GLBs Quaternius UAL,
   retargetados ao rig de 11 ossos do avatar por convert_sword.py, que reaproveita o retarget de convert_punches.py).
   Mesmo formato do punch-clips.js. Frame: translação do quadril (3, SEM root motion XZ: só o Y relativo ao bind) +
   11 quaternions locais absolutos em relação ao bind do avatar (44) + mão de 1ª pessoa (6).
   Cada clipe: frames, dur=(frames-1)/30, hit (s), travel (m do GLB removidos do root motion; só metadado), source.
   Regenerar:  python3 convert_sword.py . sword-clips.js     (precisa de numpy + scipy e dos 3 GLBs na pasta)
*/
(()=>{
'use strict';
const OWM=window.OWM||(window.OWM={}),STRIDE=53;
function decode(b64){const s=atob(b64),bytes=new Uint8Array(s.length);for(let i=0;i<s.length;i++)bytes[i]=s.charCodeAt(i);const src=new Int16Array(bytes.buffer),out=new Float32Array(src.length);for(let i=0;i<src.length;i++){const k=i%STRIDE;out[i]=k<3?src[i]/10000:k<47?src[i]/32767:src[i]/8000}return out}
const clips={
'''

    JS_TAIL = '''};
const qa=new THREE.Quaternion(),qb=new THREE.Quaternion();
const order=['hip','upper','hm','LA','LE','RA','RE','LL','LK','RL','RK'];
function sample(id,t,outQ,outPos,outFP){const c=clips[id];if(!c)return false;const f=Math.max(0,Math.min(c.frames-1,(+t||0)/c.dur*(c.frames-1))),i=Math.floor(f),j=Math.min(c.frames-1,i+1),u=f-i,a=i*STRIDE,b=j*STRIDE,d=c.data;if(outPos)outPos.set(d[a]+(d[b]-d[a])*u,d[a+1]+(d[b+1]-d[a+1])*u,d[a+2]+(d[b+2]-d[a+2])*u);if(outQ){
 const targetOrder=OWM.ual&&OWM.ual.ORDER;
 for(let k=0;k<outQ.length;k++){
  const sourceBone=targetOrder?order.indexOf(targetOrder[k]):k;
  if(sourceBone<0)continue;
  const x=a+3+sourceBone*4,y=b+3+sourceBone*4;
  qa.set(d[x],d[x+1],d[x+2],d[x+3]);
  qb.set(d[y],d[y+1],d[y+2],d[y+3]);
  outQ[k].copy(qa).slerp(qb,u).normalize();
 }
}if(outFP){const x=a+47,y=b+47;for(let k=0;k<6;k++)outFP[k]=d[x+k]+(d[y+k]-d[x+k])*u}return true}
OWM.swordClips={order,clips,sample};
})();
'''


    def main():
        d = argv[1] if len(argv) > 1 else '.'
        js = argv[2] if len(argv) > 2 else 'sword-clips.js'
        blocks = []; report = []
        for cid, spec in CLIPS.items():
            spec = dict(spec, _dir=d)
            path = os.path.join(d, spec['file']); s, e = spec['start'], spec['end']
            qa_, pa_, gdur = cp.convert(path, e + 1)                       # retarget do convert_punches (frames 0..end)
            q = qa_[s:e + 1].copy(); p = pa_[s:e + 1].copy(); n = q.shape[0]
            p[:, 0] = 0.0; p[:, 2] = 0.0                                   # sem root motion XZ; Y relativo ao bind
            fp, travel, info = fp_track(cid, spec, n)
            hit = (spec['hit'] - s) / FPS; dur = (n - 1) / FPS
            assert 0 < hit < dur, (cid, hit, dur)
            b64 = encode(q, p, fp)
            lines = [b64[i:i + 120] for i in range(0, len(b64), 120)]
            body = '\n' + ' +\n'.join('"%s"' % l for l in lines) + '\n'
            blocks.append('%s:{dur:%.8g,frames:%d,hit:%.8g,travel:%.2f,source:"%s",data:decode(%s)},\n' % (cid, dur, n, hit, travel, spec['file'], body))
            report.append((cid, n, dur, hit, travel, info, float(p[:, 1].min()), float(p[:, 1].max())))
        open(js, 'w', encoding='utf-8').write(JS_HEAD + ''.join(blocks) + JS_TAIL)
        for cid, n, dur, hit, travel, info, ymin, ymax in report:
            print('%-3s frames %2d dur %.4f hit %.4f travel %.2f m | hipY [%.3f, %.3f] | heading %.1f° | FP fora do envelope (antes do ajuste): %d/%d, ganhos xyz %s | pico da mão: frame %d' % (cid, n, dur, hit, travel, ymin, ymax, info['yaw'], info['out_of'], n, [round(g, 2) for g in info['gains']], info['peak']))
        print('gravado', js, os.path.getsize(js), 'bytes')


    main()


# ====================================================================================================
# comando: zombie   (origem: convert_zombie.py)
# ====================================================================================================
def cmd_zombie(argv):
    """Converte o modelo "Low Poly Zombie Game Animation" (Jerome Angeles, CC-BY-4.0) em zombie.js (OWM.zombiePack + OWM.Zombie).

Uso:  python3 convert_zombie.py <pasta com scene.gltf/scene.bin/textures/> [saida=zombie.js]

O que é gravado:
  mesh : só a malha do corpo (1723 vértices). Descartados: as 2 esferas dos olhos (no GLB ficam ~4 unidades ACIMA da cabeça),
         a casca preta de contorno (Skin_blinn1_0) e os mapas de normal/metal-rugosidade (pesados e inúteis no estilo PS1).
  skel : só as juntas que têm peso na pele + seus ancestrais (as juntas IK/FK de controle são descartadas)
  clips: os 4 clipes foram exportados com enormes trechos PARADOS (Walk só se mexe em 4,2–5,8 s, Attack em 5,9–7,5 s, Death em 7,5–9,2 s);
         aqui cada um é recortado só no trecho com movimento e reamostrado a 30 fps (keys originais: 40 fps)
  tex  : textura base reduzida para 512 px (JPEG)
O código de OWM.Zombie (depois do marcador /* ===== CODIGO ===== */) é mantido ao regerar.
"""
    import base64, io, json, os, sys
    import numpy as np
    from PIL import Image
    from scipy.spatial.transform import Rotation as R

    src = argv[1] if len(argv) > 1 else 'zombie_src'
    out = argv[2] if len(argv) > 2 else 'zombie.js'
    SC = 0.08          # metros por unidade do esqueleto (hunched idle ≈ 1,6 m; em pé, 1,9 m)
    FPS = 30
    # janelas (s do clipe original). loop=True: o último quadro NÃO é repetido
    WINDOWS = {'idle': (0.0, 125 / 30, True), 'walk': (4.1667, 5.8333, True), 'attack': (5.8333, 7.5, False), 'death': (7.5, 9.1667, False)}
    NAMES = {'idle': 'Idle', 'walk': 'Walk', 'attack': 'Attack', 'death': 'Death'}

    g = json.load(open(os.path.join(src, 'scene.gltf')))
    buf = open(os.path.join(src, 'scene.bin'), 'rb').read()
    N = g['nodes']
    CT = {5126: '<f4', 5125: '<u4', 5123: '<u2', 5121: 'u1'}
    NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


    def acc(i):
        a = g['accessors'][i]; bv = g['bufferViews'][a['bufferView']]; n = NC[a['type']]; dt = np.dtype(CT[a['componentType']])
        off = bv.get('byteOffset', 0) + a.get('byteOffset', 0); st = bv.get('byteStride', 0); sz = dt.itemsize * n
        if st and st != sz:
            arr = np.frombuffer(buf, dtype=np.uint8, count=a['count'] * st, offset=off).reshape(a['count'], st)[:, :sz].copy().view(dt)
        else:
            arr = np.frombuffer(buf, dtype=dt, count=a['count'] * n, offset=off)
        return arr.reshape(a['count'], n).astype(float) if n > 1 else arr.astype(float)


    def b64(a):
        return base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()


    par_node = {}
    for i, n in enumerate(N):
        for c in n.get('children', []):
            par_node[c] = i
    sk = g['skins'][0]; JN = sk['joints']; NJ = len(JN)
    jpar = [JN.index(par_node[n]) if par_node.get(n) in JN else -1 for n in JN]
    IBM = acc(sk['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)

    # ---- malha do corpo ----
    mesh = next(m for m in g['meshes'] if m['name'] == 'Skin_lambert1_0')['primitives'][0]
    at = mesh['attributes']
    P = acc(at['POSITION']); NR = acc(at['NORMAL']); UV = acc(at['TEXCOORD_0']); J = acc(at['JOINTS_0']).astype(int); W = acc(at['WEIGHTS_0']); I = acc(mesh['indices']).astype(int)

    # ---- juntas mantidas: com peso + ancestrais ----
    need = set(J[W > 0].ravel().tolist())
    for b in list(need):
        while jpar[b] >= 0:
            b = jpar[b]; need.add(b)
    keep = sorted(need)                     # mantém a ordem original (pai antes do filho)
    remap = {b: k for k, b in enumerate(keep)}
    NB = len(keep)
    kpar = [remap[jpar[b]] if jpar[b] >= 0 else -1 for b in keep]
    assert all(kpar[k] < k for k in range(NB)), 'pai depois do filho'
    # a raiz tem que ter mundo = identidade (o pai da raiz no glTF é só Sketchfab_model/…)
    anc = []; p = par_node.get(JN[keep[0]])
    M = np.eye(4)
    while p is not None:
        n = N[p]
        if 'matrix' in n: m = np.array(n['matrix']).reshape(4, 4).T
        else:
            m = np.eye(4); m[:3, :3] = R.from_quat(n.get('rotation', [0, 0, 0, 1])).as_matrix() @ np.diag(n.get('scale', [1, 1, 1])); m[:3, 3] = n.get('translation', [0, 0, 0])
        M = m @ M; p = par_node.get(p)
    assert np.allclose(M, np.eye(4), atol=1e-6), 'ancestrais da raiz não são identidade'

    Jn = np.vectorize(lambda b: remap.get(int(b), 0))(J)
    Jn = np.where(W > 0, Jn, 0)
    Wq = np.zeros(W.shape, dtype=int)
    for v in range(len(W)):   # pesos uint8 somando exatamente 255
        w = W[v] / max(W[v].sum(), 1e-9) * 255; f = np.floor(w).astype(int); r = 255 - f.sum()
        for k in np.argsort(-(w - f))[:r]: f[k] += 1
        Wq[v] = f
    SCP_ = 32767 / np.ceil(np.abs(P).max())      # int16: vértices em unidades da malha
    mesh_pack = {'sc': float(SCP_), 'pos': b64(np.round(P * SCP_).astype('<i2')), 'nor': b64(np.round(NR * 127).astype('i1')),
                 'uv': b64(np.round(UV * 65535).astype('<u2')), 'jnt': b64(Jn.astype('u1')), 'wgt': b64(Wq.astype('u1')), 'idx': b64(I.astype('<u2'))}

    # ---- esqueleto (repouso dos nós) ----
    T0 = np.array([N[JN[b]].get('translation', [0, 0, 0]) for b in keep], dtype='<f4')
    Q0 = np.array([N[JN[b]].get('rotation', [0, 0, 0, 1]) for b in keep], dtype='<f4')
    S0 = np.array([N[JN[b]].get('scale', [1, 1, 1]) for b in keep], dtype='<f4')
    assert np.allclose(S0, 1, atol=1e-4), 'escala nos nós das juntas'
    skel_pack = {'par': kpar, 't': b64(T0), 'q': b64(Q0), 's': b64(S0), 'ibm': b64(np.array([IBM[b].T for b in keep], dtype='<f4'))}

    # ---- animações ----
    def slerp(a, b, t):
        d = float(np.dot(a, b))
        if d < 0: b = -b; d = -d
        if d > 0.9995: r = a + (b - a) * t
        else:
            th = np.arccos(d); r = (np.sin((1 - t) * th) * a + np.sin(t * th) * b) / np.sin(th)
        return r / np.linalg.norm(r)

    anims = {}
    for a in g['animations']:
        trk = {}
        for ch in a['channels']:
            s = a['samplers'][ch['sampler']]
            trk[(ch['target']['node'], ch['target']['path'])] = (acc(s['input']).reshape(-1), acc(s['output']))
        anims[a['name']] = trk


    def sample(trk, node, path, t, rest):
        k = (node, path)
        if k not in trk: return np.array(rest, float)
        ts, vs = trk[k]
        if len(ts) == 1 or t <= ts[0]: return vs[0]
        if t >= ts[-1]: return vs[-1]
        i = int(np.searchsorted(ts, t)) - 1; a = (t - ts[i]) / (ts[i + 1] - ts[i])
        return slerp(vs[i], vs[i + 1], a) if path == 'rotation' else vs[i] * (1 - a) + vs[i + 1] * a


    def frames_of(name):
        a, b, loop = WINDOWS[name]
        n = int(round((b - a) * FPS)) + (0 if loop else 1)
        return [a + i / FPS for i in range(n)], loop

    # juntas cuja translação muda em algum clipe → tj
    tj = set()
    for name in WINDOWS:
        trk = anims[NAMES[name]]; ts, _ = frames_of(name)
        for k, b in enumerate(keep):
            key = (JN[b], 'translation')
            if key in trk:
                v = np.array([sample(trk, JN[b], 'translation', t, T0[k]) for t in ts])
                if np.ptp(v, axis=0).max() > 1e-3: tj.add(k)
    tj = sorted(tj)

    clips = {}; clipdat = {}
    for name in WINDOWS:
        trk = anims[NAMES[name]]; ts, loop = frames_of(name); n = len(ts)
        q = np.zeros((n, NB, 4)); t = np.zeros((n, len(tj), 3))
        for f, tt in enumerate(ts):
            for k, b in enumerate(keep):
                v = sample(trk, JN[b], 'rotation', tt, Q0[k]); v = v / np.linalg.norm(v)
                if f and np.dot(v, q[f - 1, k]) < 0: v = -v
                q[f, k] = v
            for m, k in enumerate(tj):
                t[f, m] = sample(trk, JN[keep[k]], 'translation', tt, T0[k])
        clipdat[name] = (q, t, loop)
        clips[name] = {'n': n, 'loop': 1 if loop else 0, 'q': b64(np.round(q * 32767).astype('<i2')), 't': b64(np.round(t * 1000).astype('<i2'))}
        assert np.abs(t).max() < 32.7, 'translação não cabe em int16/1000'

    # ---- pose mundial a partir dos dados quantizados (verificação e métricas) ----
    def local_m(k, qv, tv):
        m = np.eye(4); m[:3, :3] = R.from_quat(qv).as_matrix(); m[:3, 3] = tv; return m

    def world_pose(name, f):
        q, t, _ = clipdat[name]; Wd = []
        for k in range(NB):
            tv = T0[k].astype(float)
            if k in tj: tv = t[f, tj.index(k)]
            m = local_m(k, q[f, k], tv); Wd.append(Wd[kpar[k]] @ m if kpar[k] >= 0 else m)
        return Wd

    names_keep = [N[JN[b]]['name'] for b in keep]
    def jidx(sub, side):
        c = [k for k, nm in enumerate(names_keep) if sub in nm and nm.startswith(side)]
        return c[0] if c else None

    # momento do golpe: máxima extensão à frente (z) de qualquer mão
    hands = [k for k, nm in enumerate(names_keep) if 'Hand' in nm or 'Wrist' in nm]
    q_, t_, _ = clipdat['attack']; best = (-1e9, 0)
    for f in range(len(q_)):
        Wd = world_pose('attack', f); z = max(Wd[k][2, 3] for k in hands)
        if z > best[0]: best = (z, f)
    hit_f = best[1]; hit = hit_f / (len(q_) - 1)

    # velocidade natural do passo: velocidade (para trás) do pé em contato com o chão, em unidades/s
    feet = [k for k, nm in enumerate(names_keep) if 'Ball' in nm or 'Toe' in nm]
    nW = len(clipdat['walk'][0]); speeds = []
    for k in feet:
        ys = []; zs = []
        for f in range(nW):
            Wd = world_pose('walk', f); ys.append(Wd[k][1, 3]); zs.append(Wd[k][2, 3])
        ys = np.array(ys); zs = np.array(zs); ground = ys.min()
        vel = -(np.diff(zs) * FPS); cont = (ys[:-1] < ground + 0.35) & (ys[1:] < ground + 0.35) & (vel > 0.5)
        if cont.sum() > 3: speeds.append(float(np.median(vel[cont])))
    v0 = float(np.mean(speeds)) if speeds else float('nan')

    # altura / alcance (métricas para o jogo)
    def skinned_bbox(name, f):
        Wd = world_pose(name, f)
        mats = np.array([Wd[k] @ IBM[keep[k]] for k in range(NB)])
        Ph = np.c_[P, np.ones(len(P))]; o = np.zeros((len(P), 3))
        for c in range(4): o += W[:, c:c + 1] * np.einsum('vij,vj->vi', mats[Jn[:, c]], Ph)[:, :3]
        return o.min(0), o.max(0)
    bb_idle = skinned_bbox('idle', 0); bb_hit = skinned_bbox('attack', hit_f)

    # ---- textura ----
    im = Image.open(os.path.join(src, 'textures', 'lambert1_baseColor.jpeg')).convert('RGB').resize((512, 512), Image.LANCZOS)
    bio = io.BytesIO(); im.save(bio, 'JPEG', quality=82, optimize=True)
    tex = 'data:image/jpeg;base64,' + base64.b64encode(bio.getvalue()).decode()

    pack = {'fps': FPS, 'sc': SC, 'mesh': mesh_pack, 'skel': skel_pack, 'tj': tj, 'clips': clips, 'hit': round(hit, 4), 'tex': tex,
            'bbox': {'idle': [bb_idle[0].round(2).tolist(), bb_idle[1].round(2).tolist()], 'hit': [bb_hit[0].round(2).tolist(), bb_hit[1].round(2).tolist()]},
            'walkV0': round(v0 * SC, 3)}
    head = open(out, encoding='utf-8').read().split('/* ===== CODIGO ===== */')[1] if os.path.exists(out) and '/* ===== CODIGO ===== */' in open(out, encoding='utf-8').read() else None
    if head is None:
        head = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'zombie_code.js'), encoding='utf-8').read()
    hdr = ('/* ═══════════════════ [zombie.js] Zumbi (OWM.Zombie) ═══════════════════ */\n'
           '/* "Low Poly Zombie (Game Animation)" por Jerome Angeles — CC-BY-4.0 (https://sketchfab.com/3d-models/low-poly-zombie-game-animation-9f8f0885b2f94c6890c4debaceac9421). Gerado por convert_zombie.py; veja CREDITS.txt. */\n'
           'OWM.zombiePack=' + json.dumps(pack, separators=(',', ':')) + ';\n/* ===== CODIGO ===== */')
    open(out, 'w', encoding='utf-8').write(hdr + head)
    print('juntas', NB, 'de', NJ, '| tj', [names_keep[k] for k in tj])
    for nme in clips: print(' clipe', nme, 'quadros', clips[nme]['n'], 'loop', clips[nme]['loop'], 'dur(s)', round(clips[nme]['n'] / FPS if clips[nme]['loop'] else (clips[nme]['n'] - 1) / FPS, 3))
    print('momento do golpe: quadro', hit_f, '→ fração', round(hit, 3), '| v0 do passo (m/s a 1×):', round(v0 * SC, 3))
    print('bbox idle (un):', bb_idle[0].round(1), bb_idle[1].round(1), '| alcance no golpe z máx:', round(bb_hit[1][2], 1), '→ m:', round(bb_hit[1][2] * SC, 2))
    print('tamanho do pack (KB):', round(len(json.dumps(pack)) / 1024))


# ====================================================================================================
# despachante (linha de comando)
# ====================================================================================================
def cmd_punches(argv):
    return _punches_lib(argv).main()


COMANDOS = {   # nome: (função, nº mínimo de argumentos; abaixo disso mostra a ajuda)
    'cacti': (cmd_cacti, 3), 'car': (cmd_car, 2), 'cherry': (cmd_cherry, 0), 'dunes': (cmd_dunes, 2),
    'hair': (cmd_hair, 2), 'idle': (cmd_idle, 1), 'joseph': (cmd_joseph, 3), 'knife': (cmd_knife, 1),
    'mountains': (cmd_mountains, 2), 'ps1': (cmd_ps1, 2), 'punches': (cmd_punches, 1), 'shadowman': (cmd_shadowman, 2),
    'snake': (cmd_snake, 0), 'stungun': (cmd_stungun, 2), 'sword': (cmd_sword, 0), 'zombie': (cmd_zombie, 0),
}
EXTERNOS = {'meshtools': 'meshtools.py (usado pelo comando cacti)', 'fbxread': 'fbxread.py (usado pelo comando mountains)'}
CONFIG_EXEMPLO = {
    'cacti': ['pasta_obj', 'atlas.png', 'cacti.js'], 'car': ['pasta_car', 'car.js'], 'cherry': ['pasta_cherry', 'cherry.js'],
    'dunes': ['pasta_dunes', 'dunes.js'], 'hair': ['pasta_spiky_hair', 'pasta_ssj5_hair', 'saida'],
    'idle': ['Idle_-_relaxed.glb', 'avatar.js'], 'joseph': ['Joseph.obj', 'Joseph.png', 'joseph.js'],
    'knife': ['knife.glb', 'knife.js'], 'mountains': ['pasta_fbx', 'mountains.js'], 'ps1': ['pasta_ps1', 'ps1trees.js'],
    'punches': ['pasta_glbs', 'punch-clips.js'], 'shadowman': ['pasta_shadowman', 'shadowman.js'],
    'snake': ['pasta_snake', 'snake_pack.js'], 'stungun': ['stun_gun.zip', 'stungun.js'],
    'sword': ['pasta_glbs', 'sword-clips.js'], 'zombie': ['pasta_zombie', 'zombie.js'],
}
cmd_punches.__doc__ = _punches_lib.__doc__


def _ajuda(nome):
    print('=== %s ===' % nome)
    print((COMANDOS[nome][0].__doc__ or '(sem descrição)').strip())


def _listar():
    print('Comandos de convert_all.py:\n')
    for nome, (fn, _) in COMANDOS.items():
        d = [l for l in (fn.__doc__ or '').strip().split('\n') if l.strip()]
        print('  %-10s %s' % (nome, d[0].strip()[:110] if d else ''))
    print('\nAjuda de um comando: python3 convert_all.py <comando> --help')


def _executar(nome, args):
    fn, minimo = COMANDOS[nome]
    if (args and args[0] in ('-h', '--help')) or len(args) < minimo:
        _ajuda(nome)
        return 0 if args and args[0] in ('-h', '--help') else 2
    try:
        fn(['convert_%s.py' % nome] + list(args))
    except ModuleNotFoundError as e:
        if e.name in EXTERNOS:
            print('\nERRO: falta o arquivo %s ao lado de convert_all.py.' % EXTERNOS[e.name], file=sys.stderr)
            return 1
        raise
    return 0


def _todos(args):
    if args and args[0] == '--exemplo':
        print(json.dumps(CONFIG_EXEMPLO, indent=2, ensure_ascii=False)); return 0
    if not args:
        print('Uso: python3 convert_all.py all <config.json>   (modelo: python3 convert_all.py all --exemplo)'); return 2
    cfg = json.load(open(args[0], encoding='utf-8'))
    desconhecidos = [k for k in cfg if k not in COMANDOS]
    if desconhecidos:
        print('Comandos desconhecidos no config:', ', '.join(desconhecidos)); return 2
    falhas = []
    for nome, a in cfg.items():
        print('\n>>>>>>>> %s %s' % (nome, ' '.join(map(str, a))))
        try:
            rc = _executar(nome, [str(x) for x in a])
            if rc: falhas.append(nome)
        except SystemExit as e:
            if e.code not in (None, 0): falhas.append(nome)
        except Exception as e:
            import traceback; traceback.print_exc(); falhas.append(nome)
    print('\n==== resumo: %d ok, %d com falha%s' % (len(cfg) - len(falhas), len(falhas), (' (' + ', '.join(falhas) + ')') if falhas else ''))
    return 1 if falhas else 0


def main():
    a = sys.argv[1:]
    if not a or a[0] in ('-h', '--help', 'help'):
        print(__doc__); return 0
    if a[0] in ('list', 'listar'):
        _listar(); return 0
    if a[0] == 'all':
        return _todos(a[1:])
    if a[0] not in COMANDOS:
        print('Comando desconhecido: %s\n' % a[0]); _listar(); return 2
    return _executar(a[0], a[1:])


if __name__ == '__main__':
    sys.exit(main())
