"""Prepare an editable low-poly mesh from a Tripo export without modifying the source.

blender -b --factory-startup --python tools/rigging/prepare.py -- 0
"""
import argparse
import hashlib
import json
import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from skeleton import HEIGHT, ROOT

NAMES = ["霁锋", "绯羽", "望舒", "玄岳", "青萝"]
TARGETS = [48500,51000,52500,53500,53500]

def coords(mesh):
    v = np.empty((len(mesh.vertices), 3), dtype="f")
    mesh.vertices.foreach_get("co", v.ravel())
    return v

def read(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path), merge_vertices=True, import_shading="SMOOTH")
    original = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    archive = bpy.data.collections.new("Tripo · source")
    bpy.context.scene.collection.children.link(archive)
    copies = []
    for source in original:
        obj = source.copy()
        obj.data = source.data.copy()
        obj.parent = None
        obj.matrix_world = source.matrix_world.copy()
        bpy.context.scene.collection.objects.link(obj)
        obj.select_set(True)
        copies.append(obj)
        for collection in list(source.users_collection):
            collection.objects.unlink(source)
        archive.objects.link(source)
        for mat in source.data.materials:
            for node in mat.node_tree.nodes:
                if node.type == "TEX_IMAGE" and node.image and not node.image.packed_file:
                    node.image.pack()
    archive.hide_render = archive.hide_viewport = True
    bpy.context.view_layer.objects.active = copies[0]
    if len(copies) > 1:
        bpy.ops.object.join()
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    obj = bpy.context.active_object
    for slot in obj.material_slots:
        if slot.material:
            slot.material = slot.material.copy()
    return obj, archive

def optimize_materials(obj, folder):
    for index, mat in enumerate(obj.data.materials):
        tree = mat.node_tree
        p = next(n for n in tree.nodes if n.type=="BSDF_PRINCIPLED")
        p.inputs["Roughness"].default_value=.69
        p.inputs["Metallic"].default_value=.035
        mat.name = f"{obj.name} · Silk"
        mat.use_backface_culling = True
        p.inputs["Alpha"].default_value = 1.
        base = p.inputs["Base Color"]
        if not base.links:
            continue
        tex = base.links[0].from_node
        assert tex.type=="TEX_IMAGE"
        original = tex.image
        target = folder/f"atlas{index}.jpg"
        if max(original.size)>2048 or original.file_format!="JPEG":
            image = original.copy()
            image.scale(*(round(v*min(1,2048/max(image.size))) for v in image.size))
            image.file_format="JPEG"
            image.filepath_raw=str(target)
            image.save(quality=96)
            bpy.data.images.remove(image)
            tex.image = bpy.data.images.load(str(target), check_existing=False)
            tex.image.pack()
            tex.image.name = f"{obj.name} · Albedo"
        for inp in p.inputs:
            if inp != base:
                for link in list(inp.links):
                    tree.links.remove(link)
        for node in list(tree.nodes):
            if node not in (p,tex) and node.type!="OUTPUT_MATERIAL":
                tree.nodes.remove(node)

def weld(mesh, final=False):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-7)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=1e-7)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts)>3])
    bm.normal_update()
    if final:
        for face in bm.faces:
            face.smooth=True
        for edge in bm.edges:
            if edge.is_manifold:
                edge.smooth = edge.calc_face_angle(0) < math.radians(69)
    stats = dict(vertices=len(bm.verts), faces=len(bm.faces),
                 non_manifold=sum(not e.is_manifold for e in bm.edges),
                 degenerate=sum(f.calc_area()<=1.e-12 for f in bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    return stats

def repair_uv(mesh):
    if not mesh.uv_layers:
        return 0
    uv = mesh.uv_layers.active.data
    count = 0
    for face in mesh.polygons:
        loops = list(face.loop_indices)
        a,b,c = [uv[i].uv.copy() for i in loops]
        if abs((b-a).cross(c-a))>1.e-12:
            continue
        j = max(range(3),key=lambda k:(uv[loops[(k+1)%3]].uv-uv[loops[k]].uv).length)
        edge = uv[loops[(j+1)%3]].uv-uv[loops[j]].uv
        if edge.length < 1.e-7:
            edge = Vector((.25/2048,0))
            uv[loops[(j+1)%3]].uv += edge
        normal = Vector((-edge.y,edge.x)).normalized()
        uv[loops[(j+2)%3]].uv += normal*(.25/2048)
        count += 1
    mesh.update()
    return count

def normalize(obj, archive, yaw):
    rotation = Matrix.Rotation(math.radians(yaw),4,"Z")
    obj.data.transform(rotation)
    v = coords(obj.data)
    lo, hi = v.min(axis=0), v.max(axis=0)
    h = hi[2]-lo[2]
    feet = v[(v[:,2] > lo[2]+.028*h) & (v[:,2]<lo[2]+.065*h)]
    center = np.median(feet,axis=0)
    center[0] = (lo[0]+hi[0])*.5
    center[2] = lo[2]
    transform = Matrix.Scale(HEIGHT/float(h),4) @ Matrix.Translation(-Vector(center))
    obj.data.transform(transform)
    for source in archive.objects:
        source.matrix_world = transform @ rotation @ source.matrix_world
    return (transform @ rotation)

def decimate(obj,target,hero):
    if len(obj.data.polygons)<=target:
        return
    # Preserve the face and hands, including the narrow seam at the cuffs.
    x,z,y = coords(obj.data).T/HEIGHT
    focus = ((y>.82)&(y<.936)&(abs(x)<.063)&(z<.006)) | ((abs(x)>.18)&(y<.546)&(y>.425))
    if hero==0:
        # Preserve the filigree on the wider silver headdress and both bracers.
        focus = ((y>.81)&(abs(x)<.095)&(z<.015)) | ((abs(x)>.18)&(y<.565)&(y>.425))
    mask = obj.vertex_groups.new(name="Fine details")
    mask.add(np.where(~focus)[0].tolist(),1.,"REPLACE")
    mask.add(np.where(focus)[0].tolist(),.1,"REPLACE")
    mod = obj.modifiers.new(name="Budget",type="DECIMATE")
    mod.vertex_group=mask.name
    mod.vertex_group_factor=.55 if hero==0 else .014
    mod.ratio=target/len(obj.data.polygons)
    mod.use_collapse_triangulate=True
    bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.vertex_groups.remove(obj.vertex_groups["Fine details"])

def arrays(mesh):
    verts = coords(mesh)[:,[0,2,1]] * np.array([1,1,-1],dtype="f")/HEIGHT
    faces = np.empty((len(mesh.polygons),3),dtype="i")
    mesh.loops.foreach_get("vertex_index",faces.ravel())
    out = {"verts":verts, "faces":faces}
    if not mesh.uv_layers or not mesh.materials:
        return out
    uv = np.empty((len(mesh.loops),2),dtype="f")
    mesh.uv_layers.active.data.foreach_get("uv",uv.ravel())
    tex = next((n.image for n in mesh.materials[0].node_tree.nodes if n.type=="TEX_IMAGE"),None)
    if tex:
        width,height = tex.size
        rgba = np.empty((height,width,4),dtype="f")
        tex.pixels.foreach_get(rgba.ravel())
        u,v = np.floor(np.clip(uv,0,.999999)*[width,height]).astype("i").T
        color = np.empty_like(verts)
        color[faces.ravel()] = rgba[v,u,:3]
        out["colors"] = np.clip(color,0,1)**(1/2.2)
    return out

def prepare(options):
    folder = ROOT/"work/champions"/str(options.hero)
    if options.output:
        folder = options.output.resolve()
    folder.mkdir(parents=True, exist_ok=True)
    source = (options.source or folder/"textured.glb").resolve()
    info = {"sha256":hashlib.sha256(source.read_bytes()).hexdigest()}
    obj, archive = read(source)
    obj.name = obj.data.name = NAMES[options.hero]
    info["source"] = weld(obj.data)
    info["matrix"] = [list(row) for row in normalize(obj,archive,options.yaw)]
    decimate(obj,options.target or TARGETS[options.hero],options.hero)
    if obj.data.has_custom_normals:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    info["reduced"] = weld(obj.data,True)
    info["uv_repairs"] = repair_uv(obj.data)
    optimize_materials(obj,folder)
    np.savez(folder/"fit.npz",**arrays(obj.data))
    (folder/"preparation.json").write_text(json.dumps(info, indent=2),encoding="utf-8")
    bpy.ops.outliner.orphans_purge(do_recursive=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(folder/"prepared.blend"))
    print(json.dumps(info))

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("hero", type=int)
    p.add_argument("--source", type=Path)
    p.add_argument("--output", type=Path)
    p.add_argument("--yaw", type=float, default=-90)
    p.add_argument("--target", type=int)
    prepare(p.parse_args(sys.argv[sys.argv.index("--")+1:]))
