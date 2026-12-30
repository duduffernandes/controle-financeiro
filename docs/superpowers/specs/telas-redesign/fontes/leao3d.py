import math
def lion(kind='amigo', uid='a'):
    # 3D-looking lion in a 200x200 box
    g=f'''<defs>
<radialGradient id="mane{uid}" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#ffc35c"/><stop offset=".55" stop-color="#e88b22"/><stop offset="1" stop-color="#9a4a10"/></radialGradient>
<radialGradient id="maneb{uid}" cx="50%" cy="45%" r="60%"><stop offset="0" stop-color="#c8681a"/><stop offset="1" stop-color="#6e300a"/></radialGradient>
<radialGradient id="face{uid}" cx="38%" cy="30%" r="75%"><stop offset="0" stop-color="#fff4d9"/><stop offset=".6" stop-color="#f6cf8a"/><stop offset="1" stop-color="#d99a48"/></radialGradient>
<radialGradient id="muz{uid}" cx="40%" cy="30%" r="80%"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#efd3a3"/></radialGradient>
<radialGradient id="nose{uid}" cx="40%" cy="25%" r="80%"><stop offset="0" stop-color="#8a4a3a"/><stop offset="1" stop-color="#3a1a14"/></radialGradient>
<radialGradient id="eye{uid}" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#5a3a1a"/><stop offset="1" stop-color="#140b05"/></radialGradient>
<radialGradient id="ear{uid}" cx="40%" cy="30%" r="80%"><stop offset="0" stop-color="#f6cf8a"/><stop offset="1" stop-color="#b8742c"/></radialGradient>
<filter id="sh{uid}" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4"/></filter>
<filter id="ds{uid}" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="6" stdDeviation="6" flood-color="#000" flood-opacity=".35"/></filter>
</defs>'''
    s=''
    cx,cy=100,98
    if kind=='majestoso':
        cy=90
        mc=cy+16
        def lock(a,r0,r1,w,fill,op=1):
            ca,sa=math.cos(a),math.sin(a); px,py=-sa,ca
            x0,y0=cx+r0*ca,mc+r0*sa*1.02; x1,y1=cx+r1*ca,mc+r1*sa*1.02
            bend=0.25
            mx,my=(x0+x1)/2+px*w*bend*3,(y0+y1)/2+py*w*bend*3
            return f'<path d="M{x0-px*w:.1f},{y0-py*w:.1f} Q{mx-px*w*0.6:.1f},{my-py*w*0.6:.1f} {x1:.1f},{y1:.1f} Q{mx+px*w*0.6:.1f},{my+py*w*0.6:.1f} {x0+px*w:.1f},{y0+py*w:.1f}Z" fill="{fill}" opacity="{op}"/>'
        s+=f'<ellipse cx="{cx}" cy="{mc}" rx="64" ry="68" fill="url(#maneb{uid})"/>'
        for (n,r0,r1,w,fill,off) in [(22,30,84,15,f'url(#maneb{uid})',0.5),(20,30,74,14,f'url(#mane{uid})',0),(18,30,62,11,'#f7a43a',0.25)]:
            for i in range(n):
                a=math.pi*2*(i+off)/n-math.pi/2
                low=max(0,math.sin(a))  # longer at bottom (beard)
                L=r1*(0.92+0.08*((i*7)%3)/2)+low*8
                L=min(L,92 if r1==84 else L)
                s+=lock(a,r0,L,w,fill)
        for i in range(20):
            a=math.pi*2*i/20-math.pi/2+0.1
            s+=lock(a,46,66,2.2,'#ffe0a0',0.45)
        s+=f'<ellipse cx="{cx}" cy="{cy+18}" rx="50" ry="56" fill="#000" opacity=".28" filter="url(#sh{uid})"/>'
        # ears
        for sx in (-1,1):
            s+=f'<ellipse cx="{cx+sx*38}" cy="{cy-22}" rx="13" ry="12" fill="url(#ear{uid})"/><ellipse cx="{cx+sx*38}" cy="{cy-21}" rx="7" ry="6.5" fill="#7a3f1a" opacity=".7"/>'
        # face: tapered
        s+=f'<path d="M{cx-44},{cy-10} C{cx-46},{cy-46} {cx+46},{cy-46} {cx+44},{cy-10} C{cx+44},{cy+30} {cx+26},{cy+62} {cx},{cy+66} C{cx-26},{cy+62} {cx-44},{cy+30} {cx-44},{cy-10}Z" fill="url(#face{uid})"/>'
        s+=f'<path d="M{cx},{cy-38} C{cx-6},{cy-10} {cx-8},{cy+10} {cx-10},{cy+26} L{cx+10},{cy+26} C{cx+8},{cy+10} {cx+6},{cy-10} {cx},{cy-38}Z" fill="#fff6e0" opacity=".45"/>'
        # brows
        for sx in (-1,1):
            s+=f'<path d="M{cx+sx*8},{cy-6} Q{cx+sx*20},{cy-16} {cx+sx*34},{cy-8}" stroke="#8a4a1a" stroke-width="4" fill="none" stroke-linecap="round"/>'
            s+=f'<path d="M{cx+sx*12},{cy+2} Q{cx+sx*21},{cy-6} {cx+sx*31},{cy+1} Q{cx+sx*21},{cy+8} {cx+sx*12},{cy+2}Z" fill="url(#eye{uid})"/><circle cx="{cx+sx*19}" cy="{cy}" r="2" fill="#fff"/>'
            s+=f'<ellipse cx="{cx+sx*21}" cy="{cy+2}" rx="5" ry="3.4" fill="#e7a12a"/><ellipse cx="{cx+sx*21}" cy="{cy+2}" rx="2" ry="3.2" fill="#140b05"/><circle cx="{cx+sx*19.5}" cy="{cy+0.5}" r="1.3" fill="#fff"/>'
        # muzzle
        s+=f'<ellipse cx="{cx-11}" cy="{cy+38}" rx="15" ry="12" fill="url(#muz{uid})"/><ellipse cx="{cx+11}" cy="{cy+38}" rx="15" ry="12" fill="url(#muz{uid})"/><ellipse cx="{cx}" cy="{cy+50}" rx="10" ry="7" fill="#efd3a3"/>'
        s+=f'<path d="M{cx-11},{cy+22} Q{cx},{cy+18} {cx+11},{cy+22} Q{cx+9},{cy+32} {cx},{cy+35} Q{cx-9},{cy+32} {cx-11},{cy+22}Z" fill="url(#nose{uid})"/><ellipse cx="{cx-3}" cy="{cy+23.5}" rx="4" ry="1.8" fill="#fff" opacity=".45"/>'
        s+=f'<path d="M{cx},{cy+35} V{cy+40} M{cx-9},{cy+44} Q{cx},{cy+40} {cx},{cy+40} Q{cx},{cy+40} {cx+9},{cy+44}" stroke="#3a1a14" stroke-width="2.2" fill="none" stroke-linecap="round"/>'
        for sx in (-1,1):
            for k in range(3): s+=f'<circle cx="{cx+sx*(8+k*5)}" cy="{cy+36+(k%2)*3}" r="1.1" fill="#9a6a3a"/>'
    else:
        # friendly round lion like the current logo, sculpted
        n=12
        for layer,(R,pr,fill,off) in enumerate([(66,24,f'url(#maneb{uid})',0.5),(60,23,f'url(#mane{uid})',0)]):
            for i in range(n):
                a=math.pi*2*(i+off)/n
                s+=f'<circle cx="{cx+R*math.cos(a):.1f}" cy="{cy+R*math.sin(a):.1f}" r="{pr}" fill="{fill}"/>'
        s+=f'<circle cx="{cx}" cy="{cy}" r="62" fill="url(#mane{uid})"/>'
        for i in range(n):
            a=math.pi*2*i/n
            s+=f'<circle cx="{cx+60*math.cos(a)-6:.1f}" cy="{cy+60*math.sin(a)-7:.1f}" r="7" fill="#ffe1a0" opacity=".35" filter="url(#sh{uid})"/>'
        s+=f'<circle cx="{cx}" cy="{cy+10}" r="48" fill="#000" opacity=".3" filter="url(#sh{uid})"/>'
        for sx in (-1,1):
            s+=f'<circle cx="{cx+sx*34}" cy="{cy-32}" r="15" fill="url(#ear{uid})"/><circle cx="{cx+sx*34}" cy="{cy-31}" r="8" fill="#b0632a" opacity=".6"/>'
        s+=f'<circle cx="{cx}" cy="{cy+6}" r="46" fill="url(#face{uid})"/>'
        for sx in (-1,1):
            s+=f'<ellipse cx="{cx+sx*17}" cy="{cy-2}" rx="7" ry="8.5" fill="url(#eye{uid})"/><circle cx="{cx+sx*17-2.5}" cy="{cy-5.5}" r="2.6" fill="#fff"/><circle cx="{cx+sx*17+2}" cy="{cy+1}" r="1.1" fill="#fff" opacity=".7"/>'
            s+=f'<ellipse cx="{cx+sx*30}" cy="{cy+18}" rx="8" ry="5" fill="#ff9a7a" opacity=".35"/>'
        s+=f'<ellipse cx="{cx-10}" cy="{cy+24}" rx="13" ry="10" fill="url(#muz{uid})"/><ellipse cx="{cx+10}" cy="{cy+24}" rx="13" ry="10" fill="url(#muz{uid})"/>'
        s+=f'<path d="M{cx-9},{cy+11} Q{cx},{cy+8} {cx+9},{cy+11} Q{cx+7},{cy+19} {cx},{cy+21} Q{cx-7},{cy+19} {cx-9},{cy+11}Z" fill="url(#nose{uid})"/><ellipse cx="{cx-2.5}" cy="{cy+12}" rx="3.4" ry="1.5" fill="#fff" opacity=".5"/>'
        s+=f'<path d="M{cx},{cy+21} V{cy+26} M{cx-8},{cy+29} Q{cx},{cy+34} {cx+8},{cy+29}" stroke="#3a1a14" stroke-width="2.4" fill="none" stroke-linecap="round"/>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">{g}<g filter="url(#ds{uid})">{s}</g></svg>'
if __name__=='__main__':
    open('lion-amigo.svg','w').write(lion('amigo','a'))
    open('lion-majestoso.svg','w').write(lion('majestoso','m'))
