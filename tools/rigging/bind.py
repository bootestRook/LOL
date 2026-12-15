"""Bind the prepared mesh to its artist-fitted skeleton and export the runtime GLB.

blender -b --factory-startup --python tools/rigging/bind.py -- 0
"""
import argparse
import hashlib
import json
import struct
from pathlib import Path
import sys

import bpy
import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parent))
from fits import fit
from skeleton import HEIGHT, ROOT, SIDES, add_rig, anatomy, export

def compare_corners(mesh,dest):
    """Compare every exported corner to its local position and atlas coordinates."""
    data = dest.read_bytes()
    nbytes, = struct.unpack_from("<I",data,12)
    header = json.loads(data[20:20+nbytes])
    def array(index):
        info = header["accessors"][index]
        section = header["bufferViews"][info["bufferView"]]
        width = {"SCALAR":1,"VEC2":2,"VEC3":3}[info["type"]]
        dtype = {5123:"<u2",5125:"<u4",5126:"<f4"}[info["componentType"]]
        offset = 28+nbytes+section.get("byteOffset",0)+info.get("byteOffset",0)
        return np.frombuffer(data,dtype,width*info["count"],offset).reshape(-1,width)
    parts = []
    for primitive in header["meshes"][0]["primitives"]:
        attrs = primitive["attributes"]
        rows = array(primitive["indices"]).ravel()
        parts.append(np.column_stack((array(attrs["POSITION"]),array(attrs["TEXCOORD_0"])))[rows])
    exported = np.vstack(parts)
    xyz = np.empty((len(mesh.vertices),3),dtype="f")
    mesh.vertices.foreach_get("co",xyz.ravel())
    ids = np.empty(len(mesh.loops),dtype="i")
    mesh.loops.foreach_get("vertex_index",ids)
    uv = np.empty((len(mesh.loops),2),dtype="f")
    mesh.uv_layers.active.data.foreach_get("uv",uv.ravel())
    uv[:,1] = 1-uv[:,1]
    expected = np.column_stack((xyz[ids][:,[0,2,1]],uv))
    expected[:,2] *= -1
    diff = np.abs(expected[np.lexsort(expected.T[::-1])] - exported[np.lexsort(exported.T[::-1])])
    assert diff.max()<.00001, diff.max(axis=0)
    return {"corners":len(expected),"maxPositionError":float(diff[:,:3].max()),"maxUvError":float(diff[:,3:].max())}

def ramp(x,a,b):
    t = np.clip((x-a)/(b-a),0,1)
    return t*t*(3-2*t)

def smooth(x,center,width):
    return ramp(x,center-width,center+width)

def line(y,points):
    return np.interp(y,*np.asarray(points).T)

def plane(verts,origin,axis):
    return (verts-origin) @ (axis/np.linalg.norm(axis))

def curl_staff_hand(obj,verts):
    """Bend the four right fingertips around the staff. The thumb is already opposed."""
    x,y,z = verts.T
    fingers = (x<-.2465)&(y<.49)&(z>.002)
    radius = .024
    theta = (.49-y[fingers])/radius
    arc = radius-(x[fingers]+.261)
    bent = verts.copy()
    bent[fingers,0] = -.261+radius-arc*np.cos(theta)
    bent[fingers,1] = .49-arc*np.sin(theta)
    coords = bent[:,[0,2,1]]*np.array([HEIGHT,-HEIGHT,HEIGHT],dtype="f")
    obj.data.vertices.foreach_set("co",coords.ravel())
    obj.data.update()

def connected(faces,region,seeds):
    """Grow below a section plane so adjacent boots and skirt panels stay independent."""
    edges = np.column_stack((faces.ravel(),np.roll(faces,-1,axis=1).ravel()))
    mask = np.logical_and(region[edges[:,0]],region[edges[:,1]])
    links = [[] for _ in region]
    for a,b in edges[mask]:
        links[a].append(b)
        links[b].append(a)
    seen = seeds & region
    queue = np.flatnonzero(seen).tolist()
    for i in queue:
        for n in links[i]:
            if not seen[n]:
                seen[n] = True
                queue.append(n)
    return seen

def influences(hero,spec,bones,verts,faces):
    """Separate sleeve, train, hair and limb volumes before smoothing on the surface."""
    x,y,z = verts.T
    ax = abs(x)
    out = {name:np.zeros_like(y) for name in bones}
    joint = {k:np.array(start) for k,(_, start,_) in bones.items()}
    waist = joint["Spine"][1]
    hip = joint["Hips"][1]
    throat = joint["Neck"][1]
    collar = joint["Head"][1]
    # The cut follows the inner edge of the draped sleeve. Posterior hair and cloak
    # pass *behind* it, with no shared influence until they meet at the shoulder.
    cuffWidth = line(y,spec["sleeve"])
    arm = smooth(ax,cuffWidth,.01+.013*ramp(y,.66,.79))
    arm *= smooth(y,spec["sleeve"][0][0],.021)
    arm *= smooth(z, -.084 if hero in (0,3) else -.059,.017)
    if hero==1:
        arm *= 1-ramp(y,.709,.771)*ramp(z,-.009,-.027)
        arm *= 1-ramp(y,.644,.695)*ramp(z,.052,.076)
    if hero==2:
        sleeves = connected(faces,y<.686,(y>.49)&(y<.57)&(ax>.208))
        arm = np.where(y<.686,sleeves,arm*smooth(z,.009,.018))
        arm *= 1-ramp(y,.66,.735)*ramp(z,.08,.111)
    if hero==3:
        cape = connected(faces,y<.669,(y<.21)&(z<-.178))
        sleeves = connected(faces,y<.665,(y>.47)&(y<.55)&(ax>.223)&(z>-.05))
        arm = np.where(y<.665,sleeves,smooth(ax,cuffWidth,.031)*smooth(z,-.101,.034))
    if hero==4:
        sleeves = connected(faces,y<.701,(y>.49)&(y<.58)&(ax>.23)&(z>0))
        arm = np.where(y<.701,sleeves,arm*ramp(z,.065,.035)*ramp(z,-.058,-.024))
    spine = 1-arm
    for side,sign in SIDES:
        mass = arm * (sign*x>0)
        s,e,w,f = [joint[side+name] for name in ("UpperArm","LowerArm","Hand","Grip")]
        # Deltoid and decorative pauldrons follow the clavicle. Bicep folds under it.
        u = smooth(plane(verts,s,e-s),-.005,.051)
        if hero==3:
            u *= ramp(y,.831,.708)
        el = smooth(plane(verts,e,w-s),0,.041 if hero==3 else .028)
        palm = smooth(plane(verts,w,f-e),-.002,.017)
        if hero in (0,2,4):
            # Rigid bangles with long trailing fabric behind the wrist.
            palm *= smooth(sign*x,abs(w[0])-.033,.013)
            palm *= smooth(z,w[2]-.029,.016)
            if hero==2:
                palm *= ramp(z,.052,.071)
            if hero==4:
                palm *= ramp(ax,.216,.231)
        out[side+"Shoulder"] = mass*(1-u)
        out[side+"UpperArm"] = mass*u*(1-el)
        out[side+"LowerArm"] = mass*u*el*(1-palm)
        out[side+"Hand"] = mass*u*el*palm
        if "drape" in spec:
            start,hinge,_ = spec["drape"]
            loose = ramp(y,start[1]+.025,start[1]-.048)*ramp(z,w[2]-.023,w[2]-.045)
            if hero==4:
                loose = ramp(y,.624,.523)*ramp(ax,.23,.20)
            tip = smooth(hinge[1]-y,0,.045)
            amount = loose*out[side+"LowerArm"]
            out[side+"LowerArm"] -= amount
            out[side+"Sleeve"] = amount*(1-tip)
            out[side+"SleeveEnd"] = amount*tip

    hair = smooth(-z,.063 if hero!=3 else .086,.023)
    hair *= ramp(y,spec["hair"][2][1]-.04,spec["hair"][2][1]+.055)
    if hero==0:
        hair = smooth(-z,line(y,[(.52,.099),(.68,.082),(.806,.064),(.88,.048)]),.012)
        hair *= ramp(y,.446,.468)
    if hero==1:
        hair = smooth(-z,.036,.013)*ramp(y,.629,.667)
    if hero==2:
        tail = connected(faces,y<.732,(y>.588)&(y<.708)&(z<-.035))
        hair = np.where(y<.732,tail,smooth(-z,-.009,.038))
    if hero==3:
        hair = smooth(-z,.123,.022)*ramp(y,.758,.805)*ramp(ax,.143,.09)
    hair *= ramp(y,spec["hair"][0][1]+.028,spec["hair"][0][1]-.06)
    hair *= ramp(ax,.19,.10)
    if hero==4:
        tail = connected(faces,y<.701,(y>.546)&(z<-.09))
        hair = np.where(y<.701,tail,smooth(-z,.053,.025)*ramp(y,.937,.841))
    hairTip = smooth(spec["hair"][1][1]-y,0,.066)
    if hero==3:
        hairTip = smooth(.81-y,0,.031)
    out["Hair"] = spine*hair*(1-hairTip)
    out["HairEnd"] = spine*hair*hairTip
    spine *= 1-hair

    head = smooth(y,collar-.009,.024)
    neck = smooth(y,throat,.022)
    if hero==3:
        head *= ramp(ax,.091,.055)
        neck *= ramp(ax,.096,.054)
    chest = smooth(y,waist*.18+joint["Chest"][1]*.82,.057)
    mid = smooth(y,waist,.054)
    out["Head"] = spine*head
    out["Neck"] = spine*(1-head)*neck
    out["Chest"] = spine*(1-head)*(1-neck)*chest
    out["Spine"] = spine*(1-head)*(1-neck)*(1-chest)*mid
    lower = spine*(1-head)*(1-neck)*(1-chest)*(1-mid)
    out["Hips"] = lower.copy()
    cut = spec.get("separate",.342)
    boots = connected(faces,y<cut,y<.018)
    for side,sign in SIDES:
        h,k,a,t = [joint[side+name] for name in ("UpperLeg","LowerLeg","Foot","Toes")]
        part = lower*(sign*x>=0 if sign>0 else sign*x>0)
        axis = np.array([a,k,h])
        cx = np.interp(y,axis[:,1],axis[:,0])
        cz = np.interp(y,axis[:,1],axis[:,2])
        radius = line(y,spec["leg_radius"])
        dist = np.hypot(x-cx,(z-cz)*.90)
        leg = smooth(dist,radius,-.014)
        leg = np.maximum(leg,ramp(y,.157,.094)*ramp(ax,.154,.12))
        leg *= smooth(ax,.016,.016)
        if hero==0:
            # Gold-trimmed front panel sits a few millimeters above the trouser leg.
            leg *= 1-ramp(ax,.061,.083)*ramp(z,.024,.044)
        if hero==1:
            leg *= ramp(z,-.014,.023)
        leg = np.where(y<cut,boots,leg)
        if hero==3:
            # Lower lamellar panels move with the thighs. The split cape stays free.
            leg = np.where(cape,0,np.maximum(leg,.72*ramp(ax,.056,.098)))
        knee = smooth(k[1]-y,0,.04)
        ankle = smooth(a[1]-y,0,.023)
        toe = smooth(z,t[2],.022)
        gait = part*leg*ramp(y,hip+.033,hip-.083)
        out[side+"UpperLeg"] = gait*(1-knee)
        out[side+"LowerLeg"] = gait*knee*(1-ankle)
        out[side+"Foot"] = gait*knee*ankle*(1-toe)
        out[side+"Toes"] = gait*knee*ankle*toe
        # Side panels and the back train have their own pendulum joints.
        train = part*(1-leg)*ramp(y,waist-.018,hip-.089)
        if hero==3:
            train = np.where(cape,part*ramp(y,.622,.473),train*.23)
        toSide = smooth(ax,.126 if hero!=3 else .155,.144)
        if hero in (2,4):
            toSide += (1-toSide)*ramp(y,.489,.243)
        if hero==3:
            toSide += (1-toSide)*ramp(y,.551,.264)*cape
        toEnd = smooth(spec["cloth"][1][1]-y,0,.063)
        toBackEnd = smooth(spec["back"][1][1]-y,0,.078)
        out["Cloth"+side] = train*toSide*(1-toEnd)
        out["Cloth"+side+"End"] = train*toSide*toEnd
        out["ClothBack"] += train*(1-toSide)*(1-toBackEnd)
        out["ClothBackEnd"] += train*(1-toSide)*toBackEnd
        out["Hips"] -= train+gait
    return np.column_stack(list(out.values()))

def diffuse(w,vertices,mesh,hero,iterations=8):
    """Surface-only heat diffusion preserves gaps between hair, cloth and limbs."""
    edges = np.empty((len(mesh.edges),2),dtype="i")
    mesh.edges.foreach_get("vertices",edges.ravel())
    i,j = np.vstack((edges,edges[:,::-1])).T
    conductance = 1/np.maximum(.0003,np.linalg.norm(vertices[i]-vertices[j],axis=1))
    valence = np.bincount(i,weights=conductance)
    conductance /= valence[i]
    # Extra iterations at the narrow welds where thigh, tunic and belt meet.
    y = vertices[:,1]
    overlap = ramp(y,.33,.39)*ramp(y,.53,.47)
    if hero==2:
        overlap += .43*ramp(y,.674,.735)*ramp(y,.826,.798)
    if hero==4:
        overlap += .83*ramp(y,.644,.709)*ramp(y,.846,.811)
    if hero==3:
        overlap += .68*ramp(y,.61,.689)*ramp(y,.864,.827)
    for step in range(iterations+20):
        mix = .68 if step<iterations else .68*overlap
        for c in w.T:
            avg = np.bincount(i,weights=c[j]*conductance)
            c += mix*(avg-c)
    # glTF skin weights use four influences. Fade weak ones before truncating.
    cutoff = np.partition(w,-5,axis=1)[:,-5]
    w = np.maximum(0,w-cutoff[:,None])
    w[w<.001]=0
    return w/w.sum(axis=1,keepdims=True)

def bind(options):
    i = options.hero
    folder = ROOT/"work/champions"/str(i) if not options.test else options.test.resolve()
    source = folder/"prepared.blend"
    dest = ROOT/"public/heroes"/(str(i)+".glb") if not options.test else folder/"test.glb"
    bpy.ops.wm.open_mainfile(filepath=str(source))
    bpy.context.preferences.filepaths.save_version = 0
    obj = bpy.context.active_object
    assert obj and obj.type=="MESH"
    with np.load(folder/"fit.npz") as data:
        arrays = dict(data)
    verts = arrays["verts"]
    assert len(verts)==len(obj.data.vertices)
    spec = fit(i)
    bones = anatomy(spec)
    arrays["joints"] = np.array([bone[1:] for bone in bones.values()])
    np.savez(folder/"fit.npz",**arrays)
    w = diffuse(influences(i,spec,bones,verts,arrays["faces"]),verts,obj.data,i)
    assert np.all(np.isfinite(w)) and np.all((w>0).sum(axis=1)<=4)
    if i==4:
        curl_staff_hand(obj,verts)
    add_rig(obj,bones)
    groups = list(obj.vertex_groups)
    for v,b in zip(*np.nonzero(w)):
        groups[b].add([int(v)],float(w[v,b]),"REPLACE")
    bpy.context.view_layer.objects.active = obj
    bpy.context.view_layer.update()
    # Open in an uncluttered front view with the packed atlas visible.
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type!="VIEW_3D":
                continue
            space = area.spaces.active
            space.shading.type = "SOLID"
            space.shading.color_type = "TEXTURE"
            space.overlay.show_overlays = False
            view = space.region_3d
            view.view_rotation = (.70710678,.70710678,0,0)
            view.view_perspective = "ORTHO"
            view.view_distance = 3.2
            view.view_location = (0,0,1.25)
    blend = folder/"rigged.blend"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend))
    bpy.ops.wm.open_mainfile(filepath=str(blend))
    assert all(image.packed_file for image in bpy.data.images if image.type=="IMAGE")
    assert sum(obj.type=="ARMATURE" for obj in bpy.context.selected_objects)==1
    export(dest)
    stats = {"sha256":hashlib.sha256(dest.read_bytes()).hexdigest(),
             "bytes":dest.stat().st_size,
             "readback":compare_corners(bpy.context.active_object.data,dest),
             "maxWeightError":float(abs(w.sum(axis=1)-1).max()),
             "influenced":dict(zip(bones,(w>.01).sum(axis=0).tolist()))}
    print(json.dumps(stats))
    (folder/"rigging.json").write_text(json.dumps(stats,indent=2),encoding="utf-8")

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("hero",type=int)
    p.add_argument("--test",type=Path)
    bind(p.parse_args(sys.argv[sys.argv.index("--")+1:]))
