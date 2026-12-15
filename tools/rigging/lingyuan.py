"""绫鸢. Run blender -b -t 6 --factory-startup -P tools/rigging/lingyuan.py"""
from math import sin, cos, tau
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from skeleton import ROOT, export

folder = ROOT / "work/champions/8/model"
folder.mkdir(exist_ok=True, parents=True)
bpy.ops.wm.open_mainfile(filepath=str(ROOT / "work/champions/1/rigged.blend"))
bpy.context.preferences.filepaths.save_version = 0
actor = bpy.context.active_object
rig = actor.parent
rig.select_set(False)
actor.name = actor.data.name = "绫鸢"
for obj in list(bpy.data.objects):
    if obj not in (actor, rig):
        bpy.data.objects.remove(obj, do_unlink=True)


def ramp(x, a, b):
    t = min(1., max(0., (x-a)/(b-a)))
    return t*t*(3-2*t)


def tailor():
    """Pull the hair clear of the collar, fan out the tails and narrow the shoulders."""
    mesh = actor.data
    dye = mesh.color_attributes.new(name="Dye", type="FLOAT_COLOR", domain="POINT")
    for v, attr in zip(mesh.vertices, dye.data):
        x, d, y = v.co
        z, a = -d, abs(x)
        weights = [(actor.vertex_groups[g.group].name, g.weight) for g in v.groups]
        tail = sum(w for key, w in weights if key.startswith("Hair"))
        hem = sum(w for key, w in weights if key.startswith("Cloth"))
        arm = sum(w for key, w in weights if "Arm" in key or "Shoulder" in key)
        # Bangs have their own front surface, clear of the brow.
        fringe = ramp(z, .197, .219)*ramp(y, 2.134, 2.155)*ramp(y, 2.34, 2.22)*ramp(x, .017, -.007)
        v.co.x -= .038*fringe
        v.co.z += .054*fringe
        # Fold the high comb beneath the paper pin. Free its streamer from the shoulder.
        comb = ramp(x, .042, .091)*ramp(z, -.015, .016)*ramp(y, 2.256, 2.34)
        v.co.z -= comb*(y-2.256)*.46
        v.co.y += comb*.028
        streamer = ramp(x, .175, .253)*ramp(z, -.138, -.096)*ramp(y, 2.169, 2.057)
        streamer *= ramp(y, 1.744, 1.829)*(1-arm)*(1-tail)
        v.co.z += streamer*(2.18-y)*.77
        v.co.y += streamer*.051
        post = ramp(a, .049, .067)*ramp(a, .105, .092)*ramp(y, 2.14, 2.089)
        post *= ramp(y, 1.997, 2.031)*ramp(z, .053, .073)*ramp(z, .125, .109)
        v.co.z += post*(2.122-y)*.67
        t = ramp(y, 2.38, 1.65)*tail
        v.co.x += t*(.39-.28*x+.078*sin(tau*t))
        v.co.y += t*(.29+.09*sin(tau*t))
        v.co.z -= t*(.17-.42*x)
        skirt = max(0., 1.39-y)*hem
        v.co.y += skirt*(.68-.36*d)
        v.co.z += skirt*(.22-.51*x)
        v.co.x += skirt*x*.74
        shoulder = ramp(y, 1.64, 1.83)*arm
        v.co.x -= shoulder*(a-.18)*.32*(1 if x > 0 else -1)
        v.co.z -= shoulder*(y-1.82)*.23
        v.co.y -= shoulder*(d+.04)*.25
        loose = ramp(a, .128, .182)*ramp(y, 1.968, 2.018)*(1-arm)
        hair = max(tail, streamer, loose, ramp(y, 2.029, 2.064))
        collar = ramp(y, 1.95, 1.99)*ramp(a, .142, .07)
        coat = ramp(y, 1.61, 1.67)*(1-collar)
        # Narrow crossover placket, with the cuffs and leggings left dark.
        placket = ramp(abs(x-.38*(y-1.85)), .048, .022)*ramp(z, .107, .159)
        coat *= 1-placket
        skin = ramp(a, .12, .068)*ramp(y, 2.005, 2.037)*ramp(y, 2.269, 2.228)*ramp(z, .03, .071)
        skin *= (1-post)*(1-ramp(z, .2, .218)*ramp(y, 2.12, 2.15))
        hand = ramp(a, .45, .49)*ramp(y, 1.359, 1.316)*ramp(y, 1.093, 1.144)
        attr.color = (hair, coat, max(skin, hand), 1)
    mesh.update()


def dye_silk():
    """Rebake one diffuse map, with a blank gutter for the folded paper and silk trims."""
    mat = actor.active_material
    mat.name = "绫鸢 · 云锦"
    tree = mat.node_tree
    tex = next(n for n in tree.nodes if n.type == "TEX_IMAGE")
    out = next(n for n in tree.nodes if n.type == "OUTPUT_MATERIAL")
    bsdf = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")

    def node(kind, *values, **opts):
        n = tree.nodes.new("ShaderNode" + kind)
        for key, value in opts.items():
            setattr(n, key, value)
        for socket, value in zip(n.inputs, values):
            if isinstance(value, bpy.types.NodeSocket):
                tree.links.new(value, socket)
            else:
                socket.default_value = value
        return n.outputs[0]

    def math(op, *values):
        return node("Math", *values, operation=op)

    def tint(color, dye):
        return node("VectorMath", color, dye, operation="MULTIPLY")

    def fade(x, lo, hi):
        return node("MapRange", x, lo, hi)

    def mix(t, a, b):
        return node("MixRGB", t, a, b)

    mesh = actor.data
    tree.links.new(node("UVMap", uv_map=mesh.uv_layers.active.name), tex.inputs[0])
    atlas = mesh.uv_layers.new(name="Clouds")
    mesh.uv_layers.active = atlas
    atlas.active_render = True
    for corner in atlas.data:
        corner.uv.x *= .96
    color = tex.outputs[0]
    r, g, b = node("SeparateXYZ", color).node.outputs
    x, _, y = node("SeparateXYZ", node("NewGeometry")).node.outputs
    hair, jacket, skin = node("SeparateXYZ", node("VertexColor", layer_name="Dye")).node.outputs
    silk = tint(r, (.047, .396, .37))
    velvet = tint(r, (.074, .133, .225))
    pants = mix(fade(y, .82, .95), silk, velvet)
    fabric = mix(fade(math("ADD", y, math("ABSOLUTE", x)), 1.31, 1.46), pants, silk)
    ivory = tint(math("POWER", r, .67), (1.43, 1.28, 1.085))
    fabric = mix(jacket, fabric, ivory)
    ink = tint(math("POWER", r, 1.33), (.054, .094, .137))
    ink = mix(fade(y, 2.156, 1.51), ink, tint(r, (.048, .58, .485)))
    fabric = mix(hair, fabric, ink)
    metal = math("MULTIPLY", fade(math("SUBTRACT", g, b), .026, .09), fade(hair, .93, .49))
    fabric = mix(metal, fabric, tint(color, (1.47, 1.46, 1.09)))
    visible = math("MULTIPLY", skin, fade(math("DIVIDE", g, r), .104, .249))
    fabric = mix(visible, fabric, tint(color, (1.21, 1.17, 1.16)))
    tree.links.new(node("Emission", fabric), out.inputs[0])
    target = tree.nodes.new("ShaderNodeTexImage")
    image = bpy.data.images.new("Clouds", 2048, 2048, alpha=False)
    image.generated_color = (1, 1, 1, 1)
    target.image = image
    tree.nodes.active = target
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 1
    bpy.ops.object.bake(type="EMIT", margin=12, margin_type="EXTEND", use_clear=False)
    image.file_format = "JPEG"
    image.filepath_raw = str(folder / "clouds.jpg")
    image.save(quality=96)
    for n in list(tree.nodes):
        if n not in (target, bsdf, out):
            tree.nodes.remove(n)
    mesh.uv_layers.remove(mesh.uv_layers["UVMap"])
    mesh.color_attributes.remove(mesh.color_attributes["Dye"])
    target.image = bpy.data.images.load(str(folder / "clouds.jpg"), check_existing=False)
    target.image.pack()
    target.image.name = mat.name
    target.location = (-510, 220)
    detail = tree.nodes.new("ShaderNodeVertexColor")
    detail.layer_name = "Color"
    detail.location = (-510, -90)
    multiply = tree.nodes.new("ShaderNodeMix")
    multiply.data_type = "RGBA"
    multiply.blend_type = "MULTIPLY"
    multiply.inputs[0].default_value = 1
    multiply.location = (-230, 210)
    tree.links.new(target.outputs[0], multiply.inputs[6])
    tree.links.new(detail.outputs[0], multiply.inputs[7])
    tree.links.new(multiply.outputs[2], bsdf.inputs["Base Color"])
    tree.links.new(bsdf.outputs[0], out.inputs[0])


def ornaments():
    """Creased gold paper, bound silk and crystal drops use the existing cloth bones."""
    pts, tints, faces, uvs, weights = [], [], [], [], []
    gold, pearl, bronze = (.92, .56, .16), (1, .88, .57), (.334, .109, .022)
    red, fire, amber = (.71, .041, .012), (1, .218, .04), (1, .51, .021)
    dark, jade, mint = (.009, .059, .063), (.026, .433, .344), (.41, .982, .849)
    ivory, silk = (1, .944, .796), (.685, .507, .357)

    def section(rows, joint, loop=False, smooth=False):
        # Coordinates and paths use the game's Y-up, +Z-forward space.
        n, m, start = len(rows[0]), len(rows), len(pts)
        for i, row in enumerate(rows):
            for j, ((x, y, z), color) in enumerate(row):
                pts.append((x, -z, y))
                tints.append((*color, 1.))
                weights.append(joint[i] if isinstance(joint, list) else {joint: 1.})
                if loop or i+1 < m:
                    a, b = start+i*n, start+((i+1) % m)*n
                    k = (j+1) % n
                    faces.append(((a+j, a+k, b+k, b+j), smooth))
                    uvs.append([(i/m,j/n), (i/m,(j+1)/n), ((i+1)/m,(j+1)/n), ((i+1)/m,j/n)])
        if not loop:
            end = start+(m-1)*n
            cap = [(.5+.48*cos(tau*j/n), .5+.48*sin(tau*j/n)) for j in range(n)]
            for j in range(1, n-1):
                faces.extend([((start, start+j+1, start+j), False), ((end, end+j, end+j+1), False)])
                uvs.extend([(cap[0],cap[j+1],cap[j]), (cap[0],cap[j],cap[j+1])])

    def ribbon(joint, keys, palette, depth=.113, twist=0, curve=True):
        guide = [Vector(k) for k in keys]
        path, rows, bind = [], [], []
        for i in range(len(guide)-1):
            a,b,c,d = guide[max(0,i-1)], guide[i], guide[i+1], guide[min(i+2,len(guide)-1)]
            for t in ((0, .25, .5, .75) if curve else (0,)):
                path.append(b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*b-3*c+d-a))))
        path.append(guide[-1])
        last = len(path)-1
        for i, point in enumerate(path):
            direction = (path[min(i+1, last)].xyz-path[max(i-1, 0)].xyz).normalized()
            angle = twist*sin(9*i/last)
            axis = direction.cross(Vector((0,0,1))).normalized()
            width = axis*cos(angle) + direction.cross(axis)*sin(angle)
            normal = direction.cross(width)
            rows.append([(point.xyz + point.w*(width*cos(tau*j/len(palette)) + depth*normal*sin(tau*j/len(palette))), c)
                         for j,c in enumerate(palette)])
            if isinstance(joint, tuple):
                mix = ramp(i/last, .09, .81)
                bind.append({joint[0]: 1-mix, joint[1]: mix})
        section(rows, bind or joint, smooth=curve)

    def gem(joint, x, y, z, r, color, shine, elongation=1.):
        rows = []
        for h, w in [(-1, .17), (-.46, .85), (-.17, 1), (.55, .45), (1, .1)]:
            rows.append([((x+r*w*cos(tau*i/8), y+h*r*elongation, z+r*w*sin(tau*i/8)),
                          shine if i in (1, 4, 7) or h == -.46 else color) for i in range(8)])
        section(rows, joint)

    def swallow(joint, x, y, z, size, side):
        def fold(keys, palette):
            ribbon(joint, [(x+side*a*size, y+b*size, z+c*size, w*size) for a,b,c,w in keys],
                   palette, .44, curve=False)
        fold([(-1., .58, 0, .01), (-.64, .39, 0, .12), (-.25, -.02, .07, .22),
              (.53, -.18, .04, .06), (1, -.12, .03, .01)], [gold, pearl, gold, bronze])
        fold([(-.3, -.15, .05, .03), (.24, .42, .04, .21), (.66, 1.14, -.24, .013)],
             [bronze, gold, pearl, bronze])
        fold([(-.38, -.13, .05, .02), (.35, .18, .14, .23), (1.38, .72, -.24, .015)],
             [gold, pearl, bronze, pearl])
        fold([(-.3, -.1, .12, .025), (.46, -.23, .06, .055), (1.14, -.73, -.09, .008)],
             [gold, pearl, gold, bronze])
        gem(joint, x-.637*side*size, y+.4*size, z+.114*size, .043*size, dark, jade)

    # High knot and split tails. The ends turn with the lower ponytail.
    vermilion = [gold, red, fire, red, red, fire, red, red]
    ribbon(("Head", "HairEnd"), [(.056,2.416,-.048,.028), (.185,2.401,-.097,.052),
                                  (.334,2.297,-.132,.048), (.45,2.192,-.14,.039),
                                  (.633,2.18,-.186,.062), (.787,2.209,-.322,.047),
                                  (.93,2.157,-.421,.023), (1.03,2.091,-.473,.003)],
           vermilion, twist=.88)
    ribbon(("Head", "HairEnd"), [(.05,2.41,-.06,.02), (.145,2.452,-.128,.026),
                                  (.316,2.421,-.205,.037), (.478,2.271,-.279,.024),
                                  (.645,2.204,-.317,.02), (.76,2.217,-.294,.003)],
           [fire, red, fire, gold, red, red], twist=.42)
    swallow("Head", .119, 2.323, .153, .095, 1)
    for side in (-1, 1):
        x = .096*side
        z = .098 if side > 0 else .134
        ribbon("Head", [(x,2.173,z-.098,.004), (x,2.142,z-.032,.004),
                        (x*1.04,2.111,z,.003), (x*1.1,2.069,z,.003)], [gold, pearl, bronze, gold], .95)
        gem("Head", x*1.04, 2.111, z, .009, bronze, gold)
        gem("Head", x*1.1, 2.063, z, .013, fire, amber, 2.24)

    # Folded panels frame the shoulders. The sash and knot sit above the buckle.
    for side, bone in [(1, "LeftShoulder"), (-1, "RightShoulder")]:
        ribbon(bone, [(.126*side,1.906,.106,.025), (.201*side,1.938,.067,.056),
                      (.279*side,1.943,-.005,.045), (.402*side,1.984,-.136,.003)],
               [gold, ivory, silk, bronze, gold, ivory, silk, pearl], .43, curve=False)
        ribbon(bone, [(.165*side,1.893,.119,.019), (.258*side,1.913,.062,.046),
                      (.373*side,1.91,-.082,.003)], [bronze, gold, pearl, bronze], .38, curve=False)
        swallow(bone, .238*side, 1.947, .109, .057, side)
    for level in (0, 1):
        rows = []
        for i in range(48):
            a = i*tau/48
            row = []
            for j,c in enumerate([fire, red, red, gold, red, red, fire, red, red, gold, red, red]):
                phase = j*tau/12
                d = .024*cos(phase)
                y = 1.566+.045*level+.041*sin(phase)+.036*sin(a+level*2)
                row.append((((.149+d-.01*level)*sin(a), y, .096+(.135+d-.008*level)*cos(a)), c))
            rows.append(row)
        section(rows, "Spine", loop=True, smooth=True)
    gem("Spine", 0, 1.57, .255, .046, bronze, gold)
    gem("Spine", 0, 1.572, .297, .025, jade, mint)
    ribbon(("Spine","ClothRight"), [(-.088,1.574,.202,.017), (-.198,1.577,.079,.054),
                                    (-.265,1.625,-.159,.054), (-.386,1.647,-.341,.074),
                                    (-.596,1.515,-.449,.09), (-.826,1.538,-.526,.066),
                                    (-.957,1.661,-.636,.041), (-1.096,1.688,-.711,.003)],
           vermilion, twist=.82)
    ribbon(("Spine","ClothRight"), [(-.133,1.577,.12,.025), (-.199,1.538,.067,.04),
                                    (-.245,1.465,-.12,.056), (-.461,1.349,-.281,.076),
                                    (-.693,1.368,-.417,.055), (-.83,1.319,-.451,.049),
                                    (-.906,1.215,-.477,.003)],
           [gold, red, fire, fire, red, red], twist=1.22)
    swallow("Spine", -.127, 1.579, .235, .067, -1)

    mesh = bpy.data.meshes.new("纸燕")
    mesh.from_pydata(pts, [], [f for f,smooth in faces])
    mesh.materials.append(actor.active_material)
    detail = bpy.data.objects.new("纸燕", mesh)
    bpy.context.collection.objects.link(detail)
    groups = {k: detail.vertex_groups.new(name=k) for k in sorted({n for w in weights for n in w})}
    for i, w in enumerate(weights):
        for name, amount in w.items():
            if amount:
                groups[name].add([i], amount, "REPLACE")
    uv = mesh.uv_layers.new(name=actor.data.uv_layers.active.name)
    for f, (_, smooth), coords in zip(mesh.polygons, faces, uvs):
        f.use_smooth = smooth
        for i, (u,v) in zip(f.loop_indices, coords):
            uv.data[i].uv = (.978+.015*u, .3+.4*v)
    fabric = actor.data.color_attributes.new(name="Color", type="BYTE_COLOR", domain="POINT")
    fabric.data.foreach_set("color", [1.] * (4*len(actor.data.vertices)))
    enamel = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="POINT")
    for attr, c in zip(enamel.data, tints):
        attr.color = c
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    assert all(e.is_manifold for e in bm.edges)
    bm.to_mesh(mesh)
    bm.free()
    detail.select_set(True)
    bpy.ops.object.join()


tailor()
dye_silk()
ornaments()
rig.select_set(True)
bpy.ops.outliner.orphans_purge(do_recursive=True)
bpy.ops.wm.save_as_mainfile(filepath=str(folder / "rigged.blend"))
export(ROOT / "public/heroes/8.glb")
