"""Build 绛离 with the local base rig. blender -b -t 6 --factory-startup -P tools/rigging/jiangli.py"""
from math import sin, cos, tau
from pathlib import Path
import sys

import bpy
import bmesh
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from skeleton import ROOT, export

folder = ROOT / "work/champions/9/model"
folder.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(ROOT / "work/champions/0/rigged.blend"))
bpy.context.preferences.filepaths.save_version = 0
actor = bpy.context.active_object
actor.name = actor.data.name = "绛离"
rig = actor.parent
rig.select_set(False)
for obj in list(bpy.data.objects):
    if obj not in (actor, rig):
        bpy.data.objects.remove(obj, do_unlink=True)


def ramp(x, a, b):
    t = min(1., max(0., (x-a)/(b-a)))
    return t*t*(3-2*t)


def sculpt():
    """Keep the cheek and finger anchors. Lengthen the coat and widen the cuffs."""
    mesh = actor.data
    dye = mesh.color_attributes.new(name="Dye", type="FLOAT_COLOR", domain="POINT")
    for v, paint in zip(mesh.vertices, dye.data):
        x, d, y = v.co
        a = abs(x)
        hair = cloth = arm = 0
        for g in v.groups:
            name = actor.vertex_groups[g.group].name
            if name.startswith("Hair"):
                hair += g.weight
            if name.endswith("Arm"):
                arm += g.weight
            if name.startswith("Cloth"):
                cloth += g.weight
        hand = ramp(a, .473, .5)*ramp(y, 1.307, 1.265)*ramp(y, .99, 1.037)
        # The jaw narrows to the neck. Exclude the side locks and bangs from the skin mask.
        width = .068 + .024*ramp(y, 2.085, 2.15) - .025*ramp(y, 2.178, 2.235)
        bang = ramp(y, 2.15, 2.166)*ramp(d,-.127,-.143)
        face = ramp(abs(x+.016), width, width-.016)*ramp(d,.024,-.05)*(1-bang)
        face *= ramp(y, 1.984, 2.025)*ramp(y, 2.284, 2.249)
        paint.color = (hair, hand, face, 1)
        # Hook the fringe away from the eyes. Preserve the original jaw.
        fringe = ramp(d, -.126, -.153)*ramp(y, 2.144, 2.19)*ramp(y, 2.308, 2.236)
        v.co.x += (.043 if x > -.024 else -.027)*fringe
        v.co.z += .027*fringe
        if hair:
            t = ramp(y, 2.373, 1.249)*hair
            v.co.x += t*(.434-.507*x-.082*sin(t*tau))
            v.co.y += t*(.523+.093*cos(t*tau))
            v.co.z += t*(.207+.194*x-.1*d)
        if cloth:
            length = max(0., 1.183-y)*ramp(cloth, .2, .9)
            v.co.x += x*length*.105
            v.co.y += length*(.153-.167*d)
            v.co.z += length*(.119-.095*x-.163*d)
        # Lower the shoulder caps. Flared, dark sleeves carry a crimson lining.
        pauldron = ramp(a,.174,.339)*ramp(y,1.62,1.831)*ramp(y,2.062,2.016)
        v.co.x -= x*pauldron*.109
        v.co.z -= pauldron*.492*(y-1.853)
        v.co.y -= pauldron*.21*(d-.032)
        sleeve = ramp(y,1.279,1.387)*ramp(y,1.76,1.591)*arm
        v.co.y += (d+.009)*sleeve*.298
        v.co.z -= max(d+.04, 0)*sleeve*.491
    mesh.update()


def bake():
    """Keep the base rig's woven texture. Reserve one atlas strip for the ornaments."""
    mat = actor.active_material
    mat.name = "绛离 · 丹鹤锦"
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
    atlas = mesh.uv_layers.new(name="Brocade")
    mesh.uv_layers.active = atlas
    atlas.active_render = True
    for corner in atlas.data:
        corner.uv.x *= .96
    c = tex.outputs[0]
    r, g, b = node("SeparateXYZ", c).node.outputs
    lateral, depth, y = node("SeparateXYZ", node("NewGeometry")).node.outputs
    x = math("ABSOLUTE", lateral)
    tail, hands, face = node("SeparateXYZ", node("VertexColor", layer_name="Dye")).node.outputs
    rg = math("DIVIDE", r, g)
    jade = fade(rg, .93, .58)
    gold = product(fade(rg, .96, 1.27), fade(math("DIVIDE", g, b), 1.08, 1.31))
    black = tint(math("POWER", g, 1.42), (.099, .065, .11))
    vermilion = mix(fade(y,.62,1.825), tint(g,(2.43,.057,.091)), tint(g,(.804,.012,.034)))
    ink = tint(math("POWER", g, 1.89), (.094,.061,.102))
    hair = mix(product(fade(y,1.99,1.38),tail), ink, tint(g,(.87,.011,.027)))
    head = math("MAXIMUM", tail, fade(y,1.984,2.025))
    lapel = product(fade(y,1.502,1.615), fade(y,2.041,1.952),
                    fade(depth,-.044,-.107), fade(x,.17,.112))
    ivory = tint(c, (1.31,1.12,.913))
    lining = product(fade(y,1.34,1.392), fade(y,1.73,1.523), fade(x,.29,.396), fade(depth,.01,.122))
    border = product(fade(y,1.54,1.77),fade(x,.151,.244))
    black_trim = mix(border, vermilion, tint(g,(.145,.084,.156)))
    robe = mix(lining, mix(jade, mix(lapel, black, ivory), black_trim), vermilion)
    fabric = mix(head, robe, mix(jade, hair, vermilion))
    trim = tint(c, (1.69,1.156,.596))
    plate = product(fade(x,.151,.235),fade(y,1.613,1.756),fade(y,2.019,1.945))
    lacquer = mix(fade(g,.158,.325),tint(g,(.098,.077,.133)),trim)
    fabric = mix(gold, fabric, mix(plate, trim, lacquer))
    skin = product(face, fade(rg,1.03,1.204))
    body = mix(math("MAXIMUM", skin, hands), fabric, tint(c,(1.129,.951,.901)))
    tree.links.new(node("Emission", body), out.inputs[0])
    target = tree.nodes.new("ShaderNodeTexImage")
    image = bpy.data.images.new("Brocade", 2048, 2048, alpha=False)
    image.generated_color = (1, 1, 1, 1)
    target.image = image
    tree.nodes.active = target
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 1
    bpy.ops.object.bake(type="EMIT", margin=12, margin_type="EXTEND", use_clear=False)
    image.file_format = "JPEG"
    image.filepath_raw = str(folder / "brocade.jpg")
    image.save(quality=96)
    for n in list(tree.nodes):
        if n not in (target, bsdf, out):
            tree.nodes.remove(n)
    mesh.uv_layers.remove(mesh.uv_layers["UVMap"])
    mesh.color_attributes.remove(mesh.color_attributes["Dye"])
    target.image = bpy.data.images.load(str(folder / "brocade.jpg"), check_existing=False)
    target.image.pack()
    target.image.name = "绛离 · 丹鹤锦"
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
    """Ribbons, locks, gold combs and earrings share one skinned draw call."""
    points, colors, faces, weights, uvs = [], [], [], [], []
    gold, shine, bronze = (.86, .443, .115), (1, .793, .418), (.257, .096, .03)
    garnet, red, silk = (.359,.009,.022), (.85,.023,.052), (.163,.006,.032)
    ink, coal = (.018,.011,.025), (.047,.023,.046)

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
                bind.append({joint: 1-w, "Hair": w})
        loft(bind if trimmed else joint, rings)

    def pendant(joint, x, y, z, size):
        for width, depth, palette in [(1., 0., (bronze,gold,shine,gold)),
                                      (.67,.34, (garnet,red,silk,red))]:
            rings = []
            for d,w in [(-.28,.1),(0,1),(.32,.78),(.63,.06)]:
                row = []
                for k in range(4):
                    a = tau*k/4
                    pos = (x+size*w*width*cos(a), y+size*w*width*1.45*sin(a),
                           z+size*(depth+d*width))
                    row.append((pos, palette[k]))
                rings.append(row)
            loft(joint, rings)

    # Paired curling wings on the comb and the two drops below each ear.
    pendant("Head", -.012,2.399,.076,.037)
    pendant("Spine", 0,1.55,.21,.063)
    for s in (1,-1):
        def comb(path, palette, flat=.62):
            ribbon("Head", [(x*s-.012,y,z,w) for x,y,z,w in path], palette, flat)
        comb([(.012,2.397,.071,.008), (.059,2.422,.064,.019), (.111,2.439,.021,.016),
              (.157,2.461,-.017,.013), (.201,2.504,-.043,.001)], [bronze,gold,shine,gold,shine])
        comb([(.048,2.402,.072,.008), (.081,2.412,.057,.012), (.091,2.429,.032,.009),
              (.083,2.438,.022,.006), (.078,2.432,.026,.001)], [gold,shine,gold,bronze,gold])
        comb([(.051,2.408,.036,.007), (.096,2.409,.005,.012), (.135,2.421,-.021,.009),
              (.159,2.431,-.053,.001)], [bronze,gold,shine,bronze])
        comb([(.119,2.18,.051,.007), (.144,2.141,.088,.009), (.155,2.098,.095,.004),
              (.157,2.057,.098,.003)], [gold,shine,gold,bronze])
        pendant("Head", .157*s-.012,2.09,.101,.018)
        comb([(.157,2.075,.1,.003), (.16,2.05,.102,.008), (.162,2.024,.111,.001)], [red,garnet,red])
        # Framing strands, clear of portrait eye projection.
        comb([(.014,2.321,.117,.004), (.073,2.295,.152,.015), (.095,2.254,.152,.013),
              (.113,2.195,.136,.009), (.142,2.172,.114,.001)], [ink,coal,ink,coal,garnet], .41)
        # A crimson border along the wrap front, edged with narrow gold piping.
        for offset, radius, tone in [(0,.021,silk),(.024,.004,gold)]:
            ribbon("Chest", [(s*(x+offset),y,z,radius*w) for x,y,z,w in [
                (.123,1.975,.053,.3), (.135,1.912,.141,1.), (.141,1.811,.176,1.26),
                (.123,1.697,.171,1.09), (.097,1.581,.167,.87), (.092,1.534,.164,.1)]],
                [tone]*6, .38)
        # Ribbons of unequal length carried by the ponytail bones.
        reach = 1 if s>0 else .72
        ribbon("Head", [(x*reach+s*.057,y,z+s*.021,w) for x,y,z,w in [
            (.018,2.378,-.042,.014), (.186,2.324,-.159,.032), (.311,2.286,-.338,.041),
            (.455,2.199,-.473,.042), (.593,2.214,-.672,.034), (.706,2.15,-.822,.039),
            (.751,2.033,-.947,.028), (.816,1.998,-1.06,.002)]],
            [silk,garnet,red,garnet,silk,garnet,red,garnet], .14, True)

    mesh = bpy.data.meshes.new("赤绦金冠")
    mesh.from_pydata(points, [], faces)
    mesh.materials.append(actor.active_material)
    detail = bpy.data.objects.new("赤绦金冠", mesh)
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
export(ROOT / "public/heroes/9.glb")
