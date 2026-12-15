"""Build 夜衡 with the local base rig. blender -b -t 6 --factory-startup -P tools/rigging/yeheng.py"""
from math import sin, cos, tau
from pathlib import Path
import sys

import bpy
import bmesh
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from skeleton import ROOT, export

folder = ROOT / "work/champions/7/model"
folder.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(ROOT / "work/champions/0/rigged.blend"))
bpy.context.preferences.filepaths.save_version = 0
actor = bpy.context.active_object
actor.name = actor.data.name = "夜衡"
rig = actor.parent
rig.select_set(False)
for obj in list(bpy.data.objects):
    if obj not in (actor, rig):
        bpy.data.objects.remove(obj, do_unlink=True)


def ramp(x, a, b):
    t = min(1., max(0., (x-a)/(b-a)))
    return t*t*(3-2*t)


def sculpt():
    """Taper the half-cape and sweep the high ponytail away from the scarf."""
    mesh = actor.data
    dye = mesh.color_attributes.new(name="Dye", type="FLOAT_COLOR", domain="POINT")
    for v, paint in zip(mesh.vertices, dye.data):
        x, d, y = v.co
        a = abs(x)
        hair = cloth = 0
        for g in v.groups:
            name = actor.vertex_groups[g.group].name
            if name.startswith("Hair"):
                hair += g.weight
            if name.startswith("Cloth"):
                cloth += g.weight
        hand = ramp(a, .473, .5)*ramp(y, 1.307, 1.265)*ramp(y, .99, 1.037)
        # The jaw narrows to the neck. Exclude the side locks and bangs from the skin mask.
        width = .068 + .024*ramp(y, 2.085, 2.15) - .025*ramp(y, 2.178, 2.235)
        bang = ramp(y, 2.15, 2.166)*ramp(d,-.127,-.143)
        face = ramp(abs(x+.016), width, width-.016)*ramp(d,.024,-.05)*(1-bang)
        face *= ramp(y, 1.984, 2.025)*ramp(y, 2.284, 2.249)
        paint.color = (hair, hand, face, 1)
        v.co.x += .021*ramp(d,-.132,-.146)*ramp(x,-.021,.011)*ramp(y,2.28,2.198)*ramp(y,2.134,2.16)
        if hair:
            t = ramp(y, 2.39, 1.19)*hair
            v.co.x += t*(-.36-.52*x+.141*sin(t*tau))
            v.co.y += t*(.356+.09*cos(t*tau))
            v.co.z += t*(.12-d*.11)
        if cloth:
            lift = max(0., 1.24-y)*ramp(cloth, .04, .89)
            v.co.x -= x*lift*.26
            v.co.y += lift*(.256-.22*d)
            v.co.z += lift*(.34+.43*x-.14*d)
        # Reduce the shoulder plates and streamline the wide sleeves.
        shell = ramp(a, .17, .32)*ramp(y, 1.64, 1.804)*ramp(y, 2.04, 2.019)
        v.co.x -= x*shell*.115
        v.co.z -= shell*.31*(y-1.85)
        v.co.y -= shell*.19*(d-.03)
        sleeve = ramp(a, .248, .34)*ramp(y, 1.337, 1.435)*ramp(y, 1.75, 1.628)
        v.co.y -= sleeve*.29*(d-.03)
    mesh.update()


def bake():
    """Keep the base rig's woven texture. Reserve one atlas strip for the ornaments."""
    mat = actor.active_material
    mat.name = "夜衡 · 星缎"
    tree = mat.node_tree
    tex = next(n for n in tree.nodes if n.type == "TEX_IMAGE")
    out = next(n for n in tree.nodes if n.type == "OUTPUT_MATERIAL")
    bsdf = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")

    def node(kind, *values, **options):
        n = tree.nodes.new("ShaderNode" + kind)
        for k, v in options.items():
            setattr(n, k, v)
        for socket, value in zip(n.inputs, values):
            if isinstance(value, bpy.types.NodeSocket):
                tree.links.new(value, socket)
            else:
                socket.default_value = value
        return n.outputs[0]

    def math(op, *s):
        return node("Math", *s, operation=op)

    def tint(c, dye):
        return node("VectorMath", c, dye, operation="MULTIPLY")

    def fade(x, low, high):
        return node("MapRange", x, low, high)

    def mix(t, a, b):
        return node("MixRGB", t, a, b)

    def product(a, *more):
        for b in more:
            a = math("MULTIPLY", a, b)
        return a

    mesh = actor.data
    original = mesh.uv_layers.active
    tree.links.new(node("UVMap", uv_map=original.name), tex.inputs[0])
    atlas = mesh.uv_layers.new(name="Stars")
    mesh.uv_layers.active = atlas
    atlas.active_render = True
    for corner in atlas.data:
        corner.uv.x *= .96
    c = tex.outputs[0]
    r, g, b = node("SeparateXYZ", c).node.outputs
    lateral, _, y = node("SeparateXYZ", node("NewGeometry")).node.outputs
    x = math("ABSOLUTE", lateral)
    tail, hands, face = node("SeparateXYZ", node("VertexColor", layer_name="Dye")).node.outputs
    rg = math("DIVIDE", r, g)
    jade = fade(rg, .93, .58)
    gold = product(fade(rg, .96, 1.27), fade(math("DIVIDE", g, b), 1.08, 1.31))
    silk = tint(math("POWER", g, 1.31), (.089, .076, .238))
    velvet = mix(fade(y, .45, 1.7), tint(g, (1.03, .376, 2.74)), tint(g, (.34, .134, 1.05)))
    ink = tint(math("POWER", g, 1.87), (.079, .056, .169))
    hair = mix(product(fade(y, 2.11, 1.44), tail), ink, tint(g, (.166, .051, .493)))
    head = math("MAXIMUM", tail, fade(y, 1.984, 2.025))
    fabric = mix(jade, mix(head, silk, hair), velvet)
    # Keep metal filigree on the outer edges of ebony pauldrons.
    plates = product(fade(x, .176, .21), fade(y, 1.63, 1.74), fade(y, 2.02, 1.953))
    lacquer = mix(fade(g, .148, .317), tint(g, (.14, .097, .47)), tint(c, (1.82, 1.24, .71)))
    fabric = mix(gold, fabric, mix(plates, tint(c, (1.66, 1.19, .75)), lacquer))
    skin = product(face, fade(rg, 1.03, 1.204))
    body = mix(math("MAXIMUM", skin, hands), fabric, tint(c, (1.086, .99, .995)))
    tree.links.new(node("Emission", body), out.inputs[0])
    target = tree.nodes.new("ShaderNodeTexImage")
    image = bpy.data.images.new("Stars", 2048, 2048, alpha=False)
    image.generated_color = (1, 1, 1, 1)
    target.image = image
    tree.nodes.active = target
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 1
    bpy.ops.object.bake(type="EMIT", margin=12, margin_type="EXTEND", use_clear=False)
    image.file_format = "JPEG"
    image.filepath_raw = str(folder / "stars.jpg")
    image.save(quality=96)
    for n in list(tree.nodes):
        if n not in (target, bsdf, out):
            tree.nodes.remove(n)
    mesh.uv_layers.remove(mesh.uv_layers["UVMap"])
    mesh.color_attributes.remove(mesh.color_attributes["Dye"])
    target.image = bpy.data.images.load(str(folder / "stars.jpg"), check_existing=False)
    target.image.pack()
    target.image.name = "夜衡 · 星缎"
    target.location = (-530, 230)
    paint = tree.nodes.new("ShaderNodeVertexColor")
    paint.layer_name = "Color"
    paint.location = (-530, -90)
    multiply = tree.nodes.new("ShaderNodeMix")
    multiply.data_type = "RGBA"
    multiply.blend_type = "MULTIPLY"
    multiply.inputs[0].default_value = 1
    multiply.location = (-230, 210)
    tree.links.new(target.outputs[0], multiply.inputs[6])
    tree.links.new(paint.outputs[0], multiply.inputs[7])
    tree.links.new(multiply.outputs[2], bsdf.inputs["Base Color"])
    tree.links.new(bsdf.outputs[0], out.inputs[0])


def ornaments():
    """Scarf, silver locks, crown and astrolabe share one skinned draw call."""
    points, colors, faces, weights, uvs = [], [], [], [], []
    gold, shine, bronze = (.86, .443, .115), (1, .793, .418), (.257, .096, .03)
    violet, purple, ink = (.243, .064, .668), (.093, .019, .276), (.031, .014, .103)
    lilac, ice, white = (.714, .431, 1), (.34, .21, .67), (.985, .94, 1.)

    def loft(joint, sections, closed=False):
        """Link rings in the game's Y-up space, with a separate UV strip for each path."""
        n = len(sections[0])
        m = len(sections)
        first = len(points)
        for i, row in enumerate(sections):
            for j, (p, c) in enumerate(row):
                points.append((p[0], -p[2], p[1]))
                colors.append((*c, 1.))
                weights.append(joint[i] if isinstance(joint, list) else {joint: 1})
                if closed or i < m-1:
                    a, b = first+i*n, first+((i+1) % m)*n
                    k = (j+1) % n
                    faces.append((a+j, a+k, b+k, b+j))
                    uvs.append([(i/m,j/n), (i/m,(j+1)/n), ((i+1)/m,(j+1)/n), ((i+1)/m,j/n)])
        if not closed:
            last = first + (m-1)*n
            cap = [(.5+.42*cos(tau*j/n), .5+.42*sin(tau*j/n)) for j in range(n)]
            for j in range(1, n-1):
                faces.extend([(first, first+j+1, first+j), (last, last+j, last+j+1)])
                uvs.extend([(cap[0],cap[j+1],cap[j]), (cap[0],cap[j],cap[j+1])])

    def ribbon(joint, keys, palette, flat, trimmed=False):
        guide = [Vector(key) for key in keys]
        path, tones = [], []
        for i in range(len(keys)-1):
            a,b,c,d = guide[max(0,i-1)], guide[i], guide[i+1], guide[min(i+2,len(keys)-1)]
            for t in (0, .25, .5, .75):
                path.append(b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*b-3*c+d-a))))
                tones.append(Vector(palette[i]).lerp(Vector(palette[i+1]), t))
        path.append(guide[-1])
        tones.append(Vector(palette[-1]))
        rings, bind = [], []
        last = len(path)-1
        for i, (p, color) in enumerate(zip(path, tones)):
            tangent = (path[min(i+1, last)].xyz - path[max(i-1, 0)].xyz).normalized()
            axis = tangent.cross(Vector((0, 0, 1))).normalized()
            normal = tangent.cross(axis)
            twist = .43*sin(10.3*i/last) if trimmed else 0
            side = cos(twist)*axis + sin(twist)*normal
            front = tangent.cross(side)
            ring = []
            for j in range(12):
                a = tau*j/12
                q = p.xyz + p.w*(side*cos(a)+front*flat*sin(a))
                c = gold if trimmed and j in (0,6) else color*(.64+.36*sin(2*a+.42*i)**2)
                ring.append((q, c))
            rings.append(ring)
            if trimmed:
                w = ramp(i/last, .085, .71)
                bind.append({"Chest": 1-w, "Hair": w})
        loft(bind if trimmed else joint, rings)

    def dial(joint, center, size, compass=False):
        x, y, z = center

        def polar(a, r, d):
            return (x+size*r*cos(a), y+size*r*sin(a), z+size*d)

        for radius, width in ([(1., .044), (.824, .018), (.443, .029)] if compass else [(.63, .071)]):
            rings = []
            for i in range(48 if compass else 24):
                a = tau*i/(48 if compass else 24)
                rings.append([(polar(a, radius+width*cos(tau*j/6), width*sin(tau*j/6)), c)
                              for j, c in enumerate([gold,shine,gold,bronze,gold,shine])])
            loft(joint, rings, True)
        # Fluted star with a faceted amethyst at the centre.
        for low, mid, high, palette in [(.17,.57,1.15,(bronze,gold,shine)),
                                        (.125,.19,.28,(purple,lilac,white))]:
            rows = []
            for w, d, c in [(.17,-.089,palette[0]),(1,0,palette[1]),(.7,.05,palette[2]),(.14,.147,palette[1])]:
                row = []
                for i in range(16):
                    length = low if i%2 else mid if i%4 else high
                    row.append((polar(tau*i/16, length*w, d+(.129 if high<1 else 0)), c))
                rows.append(row)
            loft(joint, rows)
        if compass:
            for i in range(24):
                a = tau*i/24
                loft(joint, [[(polar(a+t, r, d), c) for t,d in [(-w,0), (0,w), (w,0), (0,-w)]]
                             for r,w,c in [(.72 if i%3==0 else .86,.005,shine),
                                           (.91,.041,gold), (1.,.012,bronze)]])

    # Silver locks follow the curve of the fringe, tapering below the brow.
    ribbon("Head", [(.021,2.337,.083,.003), (-.009,2.315,.145,.009),
                    (-.052,2.291,.166,.014), (-.075,2.244,.169,.013),
                    (-.105,2.205,.153,.009), (-.143,2.182,.124,.006), (-.177,2.174,.079,.001)],
           [ink,ice,white,white,lilac,white,ice], .38)
    ribbon("Head", [(.006,2.33,.109,.002), (-.024,2.3,.15,.004),
                    (-.044,2.275,.168,.006), (-.046,2.236,.164,.003), (-.037,2.21,.153,.001)],
           [purple,ice,white,lilac,white], .3)
    dial("Head", (-.015,2.411,.077), .072)
    dial("Spine", (0,1.556,.221), .081, True)

    # Cowl wraps the neck in overlapping folds. The tips trail behind
    # the off shoulder and gradually inherit the ponytail's secondary motion.
    for i in range(2):
        rings = []
        for k in range(36):
            a = tau*k/36
            row = []
            for j in range(10):
                t = tau*j/10
                r = .173 - i*.026 + .036*cos(t)
                y = 1.949+i*.045+.052*sin(t)-.074*cos(a)-.034*sin(a*(i+1))
                pos = (r*sin(a), y, r*cos(a)-.015)
                row.append((pos, [purple, violet, ink, purple, violet, ink, ink, bronze if i==0 else ink, purple, ink][j]))
            rings.append(row)
        loft("Chest", rings, True)
    ribbon("Chest", [(-.165,1.93,.113,.004), (-.159,1.91,.155,.003),
                     (-.13,1.83,.157,.003), (-.105,1.78,.169,.002)],
           [bronze,shine,gold,shine], .8)
    dial("Chest", (-.159,1.91,.155), .056)
    dial("Chest", (-.13,1.83,.157), .022)
    dial("Chest", (-.105,1.78,.169), .013)
    ribbon("Chest", [(.117,1.983,-.05,.034), (.219,2.019,-.139,.074), (.362,2.098,-.278,.082),
                     (.491,2.095,-.369,.063), (.626,2.014,-.479,.094), (.732,1.994,-.594,.118),
                     (.858,2.071,-.63,.093), (.983,2.083,-.668,.069), (1.11,2.02,-.682,.002)],
           [ink,purple,violet,purple,ink,purple,violet,lilac,violet], .113, True)
    ribbon("Chest", [(.112,1.95,-.083,.041), (.191,1.974,-.188,.063), (.265,1.945,-.309,.051),
                     (.441,1.807,-.454,.043), (.573,1.764,-.517,.062), (.679,1.824,-.623,.046),
                     (.792,1.857,-.75,.002)],
           [violet,ink,purple,violet,purple,violet,lilac], .134, True)

    mesh = bpy.data.meshes.new("星晷")
    mesh.from_pydata(points, [], faces)
    mesh.materials.append(actor.active_material)
    detail = bpy.data.objects.new("星晷", mesh)
    bpy.context.collection.objects.link(detail)
    groups = {k: detail.vertex_groups.new(name=k) for k in sorted({n for w in weights for n in w})}
    for i, w in enumerate(weights):
        for name, amount in w.items():
            if amount:
                groups[name].add([i], amount, "REPLACE")
    uv = mesh.uv_layers.new(name=actor.data.uv_layers.active.name)
    for f, corners in zip(mesh.polygons, uvs):
        f.use_smooth = True
        for i, (u,v) in zip(f.loop_indices, corners):
            uv.data[i].uv = (.977+.015*u, .3+.4*v)
    fabric = actor.data.color_attributes.new(name="Color", type="BYTE_COLOR", domain="POINT")
    fabric.data.foreach_set("color", [1.] * (4*len(actor.data.vertices)))
    enamel = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="POINT")
    for attr, c in zip(enamel.data, colors):
        attr.color = c
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    assert all(e.is_manifold for e in bm.edges)
    bm.to_mesh(mesh)
    bm.free()
    detail.select_set(True)
    bpy.ops.object.join()


sculpt()
bake()
ornaments()
rig.select_set(True)
bpy.ops.outliner.orphans_purge(do_recursive=True)
bpy.ops.wm.save_as_mainfile(filepath=str(folder / "rigged.blend"))
export(ROOT / "public/heroes/7.glb")
