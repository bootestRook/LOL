"""Joint locations use Three's axes, normalized to total figure height."""
from pathlib import Path
import sys

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
HEIGHT = 2.5
SIDES = (("Left", 1), ("Right", -1))

def xyz(v):
    return Vector((v[0], -v[2], v[1])) * HEIGHT

def anatomy(spec):
    """Ordered (parent, head, tail) triplets. Side overrides use signed x."""
    bones = {}
    def chain(label, parent, names, sign=1):
        path = spec.get(label) or [(x * sign, y, z) for x,y,z in spec[label.removeprefix("Left").removeprefix("Right")]]
        assert len(path) == len(names)+1, label
        for name, start, end in zip(names, path, path[1:]):
            bones[name] = (parent, start, end)
            parent = name

    chain("core", None, ["Hips", "Spine", "Chest", "Neck", "Head"])
    for side, sign in SIDES:
        chain(side+"arm", "Chest", [side+n for n in ["Shoulder","UpperArm","LowerArm","Hand","Grip"]], sign)
        if "drape" in spec:
            chain(side+"drape",side+"LowerArm",[side+"Sleeve",side+"SleeveEnd"],sign)
        chain(side+"leg", "Hips", [side+n for n in ["UpperLeg","LowerLeg","Foot","Toes"]], sign)
        chain(side+"cloth", "Hips", ["Cloth"+side, "Cloth"+side+"End"], sign)
    chain("back", "Hips", ["ClothBack","ClothBackEnd"])
    chain("hair", "Head", ["Hair","HairEnd"])
    return bones

def add_rig(obj, bones):
    bpy.ops.object.select_all(action="DESELECT")
    data = bpy.data.armatures.new("Champion")
    rig = bpy.data.objects.new("Rig", data)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (parent, start, end) in bones.items():
        bone = data.edit_bones.new(name)
        bone.head, bone.tail = xyz(start), xyz(end)
        assert bone.length > 1e-5, name
        if parent:
            bone.parent = data.edit_bones[parent]
            bone.use_connect = (bone.parent.tail - bone.head).length < 1.e-6
    bpy.ops.object.mode_set(mode="OBJECT")
    data.display_type = "STICK"
    obj.parent = rig
    obj.modifiers.new(name="Skin", type="ARMATURE").object = rig
    obj.select_set(True)
    for name in bones:
        if name not in obj.vertex_groups:
            obj.vertex_groups.new(name=name)
    return rig

def export(dest):
    dest.parent.mkdir(exist_ok=True, parents=True)
    bpy.ops.export_scene.gltf(filepath=str(dest), export_format="GLB",
                              use_selection=True, export_yup=True, export_normals=True,
                              export_image_format="AUTO", export_materials="EXPORT",
                              export_animations=False, export_texcoords=True,
                              export_skins=True, export_def_bones=False)

def actor_test():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bones = anatomy({
        "core":[[0,.515,0],[0,.59,0],[0,.69,0],[0,.79,0],[0,.83,0],[0,.965,0]],
        "arm":[[.023,.763,0],[.105,.76,0],[.191,.644,-.005],[.29,.54,.025],[.318,.508,.042],[.346,.485,.05]],
        "leg":[[.056,.51,0],[.071,.286,.023],[.094,.055,-.012],[.098,.023,.065],[.1,.023,.096]],
        "cloth":[[.077,.557,0],[.108,.4,-.03],[.16,.25,-.072]],
        "back":[[0,.553,-.061],[0,.411,-.102],[0,.17,-.15]],
        "hair":[[0,.92,-.04],[0,.83,-.136],[0,.61,-.173]],
    })
    radii = [.08,.064,.088,.031,.061] + 2*[.033,.034,.029,.024,.01,.053,.037,.022,.022,.026,.022] + [.05,.044,.03,.029]
    body = []
    for (name, (_, start, end)), radius in zip(bones.items(), radii):
        a, b = xyz(start), xyz(end)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=1, location=(a+b)/2)
        obj = bpy.context.object
        obj.rotation_euler = (b-a).to_track_quat("Z","Y").to_euler()
        r = radius * HEIGHT
        obj.scale = (r, r, (a-b).length*.5+r*.45)
        obj.vertex_groups.new(name=name).add(list(range(len(obj.data.vertices))),1,"REPLACE")
        body.append(obj)
    for obj in body:
        obj.select_set(True)
    bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = "Fitting"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    mat = bpy.data.materials.new("Ceramic")
    obj.data.materials.append(mat)
    add_rig(obj, bones)
    export(ROOT/"work/actors2/test.glb")

if __name__ == "__main__" and "--test" in sys.argv:
    actor_test()
