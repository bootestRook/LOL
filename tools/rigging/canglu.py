"""沧律. Run blender -b -t 6 --factory-startup -P tools/rigging/canglu.py

Uses the local 霁锋 source rig, including its hand weights and gallery face anchors.
"""
from math import cos, sin, tau
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from skeleton import ROOT, SIDES, export

folder = ROOT / "work/champions/6/model"
folder.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(ROOT / "work/champions/0/rigged.blend"))
bpy.context.preferences.filepaths.save_version = 0
body = bpy.context.active_object
rig = body.parent
body.name = body.data.name = "沧律"
for obj in list(bpy.data.objects):
    if obj not in (body, rig):
        bpy.data.objects.remove(obj, do_unlink=True)


def ramp(x, a, b):
    t = min(1., max(0., (x-a)/(b-a)))
    return t*t*(3-2*t)


def close_hand(v):
    """Fold the right hand in the plane of the palm, with thumb over the index."""
    x, d, y = v.co
    if y > 1.208:
        return
    if x > -.536 and d < -.134 and y > 1.127:
        thumb = ramp(y, 1.216, 1.145)
        v.co.x += thumb*.021+.013*sin(thumb*tau/2)
        v.co.y += .034*thumb**2-.012*sin(thumb*tau/2)
        v.co.z += thumb*.012
        return
    index = ramp(-d, .036, .139)
    for joint_x, joint_y, bend in [
        (-.546, 1.144-.035*index, .68),
        (-.574, 1.166-.029*index, 1.12),
        (-.594+.016*index, 1.204-.009*index, .935),
    ]:
        t = bend*ramp(y, joint_y+.014, joint_y-.016)
        a, b = v.co.x-joint_x, v.co.z-joint_y
        v.co.x = joint_x + a*cos(t)-b*sin(t)
        v.co.z = joint_y + b*cos(t)+a*sin(t)
    v.co.x -= .019*ramp(y, 1.162, 1.096)


def tailor():
    """Sweep the ponytail to one side and pull up the hem, away from the shins."""
    mesh = body.data
    masks = mesh.color_attributes.new(name="Dye", type="FLOAT_COLOR", domain="POINT")
    for v, mask in zip(mesh.vertices, masks.data):
        x, d, y = v.co
        a = abs(x)
        side = -1 if x < 0 else 1
        weights = {body.vertex_groups[g.group].name: g.weight for g in v.groups}
        cloth = sum(w for name, w in weights.items() if name.startswith("Cloth"))
        hair = ramp(weights.get("Hair", 0) + weights.get("HairEnd", 0), .08, .69)
        hand = ramp(a, .472, .493)*ramp(y, 1.307, 1.265)*ramp(y, .99, 1.037)
        head = ramp(y, 1.98, 2.015)*ramp(a, .243, .16)
        lapel = abs(x+.66*(y-1.808))
        ivory = ramp(y, 1.589, 1.65)*ramp(y, 2.01, 1.97)*ramp(d, -.05, -.114)
        ivory *= max(ramp(lapel, .06, .014), ramp(a, .104, .064)*ramp(y, 1.76, 1.94))
        mask.color = (hair, max(hand, head), ivory, 1)
        if hair:
            u = min(1., max(0., (2.39-y)/1.21))
            bend = hair*ramp(u, .21, .73)
            v.co.x += bend*(.385*u*u-.117*sin(tau*u)-.54*x)
            v.co.y += bend*(.269*u+.027*sin(3.9*u))
            v.co.z += bend*(.157*u+.126*u*u)
        if cloth:
            lift = max(0., 1.135-y)*ramp(cloth, .03, .84)
            v.co.x -= x*.34*lift
            v.co.y += lift*(.12-.29*d)
            v.co.z += lift*(.645-.14*d+.104*x)
        # Move the upper layer of armour closer to the shoulder joint.
        shell = ramp(a, .174, .32)*ramp(y, 1.64, 1.814)*ramp(y, 2.062, 2.016)
        v.co.x -= side*shell*.047
        v.co.z -= shell*.48*(y-1.846)
        v.co.y -= shell*.29*(d-.032)
        if hand and x < 0:
            close_hand(v)
    mesh.update()


def dye():
    """Bake four fabric dyes and retain the woven detail of the original atlas."""
    mat = body.active_material
    mat.name = "沧律 · Azure silk"
    tree = mat.node_tree
    tex = next(n for n in tree.nodes if n.type == "TEX_IMAGE")
    out = next(n for n in tree.nodes if n.type == "OUTPUT_MATERIAL")
    bsdf = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")

    def node(kind, *values, **options):
        n = tree.nodes.new("ShaderNode" + kind)
        for name, value in options.items():
            setattr(n, name, value)
        for socket, value in zip(n.inputs, values):
            if isinstance(value, bpy.types.NodeSocket):
                tree.links.new(value, socket)
            else:
                socket.default_value = value
        return n.outputs[0]

    def mix(t, a, b):
        return node("MixRGB", t, a, b)

    def mul(a, b):
        return node("Math", a, b, operation="MULTIPLY")

    def tint(c, color):
        return node("VectorMath", c, color, operation="MULTIPLY")

    def fade(x, a, b):
        return node("MapRange", x, a, b)

    original = body.data.uv_layers.active
    tree.links.new(node("UVMap", uv_map=original.name), tex.inputs[0])
    atlas = body.data.uv_layers.new(name="Tide")
    body.data.uv_layers.active = atlas
    atlas.active_render = True
    for corner in atlas.data:
        corner.uv.x *= .96  # reserve a white strip for the enamel and metal

    c = tex.outputs[0]
    r, g, b = node("SeparateXYZ", c).node.outputs
    hair, skin, collar = node("SeparateXYZ", node("VertexColor", layer_name="Dye")).node.outputs
    lateral, depth, h = node("SeparateXYZ", node("NewGeometry")).node.outputs
    x = node("Math", lateral, operation="ABSOLUTE")
    rg = node("Math", r, g, operation="DIVIDE")
    gb = node("Math", g, b, operation="DIVIDE")
    jade = fade(rg, .89, .64)
    metal = mul(fade(rg, .94, 1.19), fade(gb, 1.08, 1.34))
    head = fade(h, 1.989, 2.026)
    face = mul(mul(fade(x, .138, .104), fade(h, 2.33, 2.27)), fade(depth, .045, .015))
    skin = mul(skin, mix(head, (1, 1, 1, 1), mul(face, fade(rg, 1.10, 1.24))))
    dark = tint(g, (.062, .044, .235))
    coat = tint(g, (.24, .189, .86))
    sea = tint(g, (.013, 2.53, 3.65))
    pigment = mix(jade, dark, mix(fade(h, .92, 1.5), sea, coat))
    pigment = mix(collar, pigment, tint(c, (1.41, 1.22, .95)))
    silver = tint(g, (1.22, 1.22, 1.64))
    tail = mix(fade(h, 2.08, 1.42), silver, tint(g, (.05, 1.25, 2.09)))
    pigment = mix(head, pigment, mix(jade, silver, sea))
    pigment = mix(hair, pigment, tail)
    trim = mix(mul(fade(h, 1.69, 1.77), mul(fade(h, 1.944, 1.865), fade(x, .158, .237))), tint(c, (1.51, 1.19, .62)), tint(g, (.023, .81, 1.35)))
    pigment = mix(metal, pigment, trim)
    pigment = mix(skin, pigment, tint(c, (1.07, .966, .94)))
    # A double wave below the exposed cheekbone, outside the portrait eye mask.
    for start, end, low, high, width in [(.016,.083,2.138,2.16,.0062),(.041,.085,2.141,2.151,.0026)]:
        t = fade(lateral, start, end)
        y = node("Math", low, mul(t, high-low), operation="ADD")
        arc = node("Math", y, mul(.0033, node("Math", mul(t, tau), operation="SINE")), operation="ADD")
        delta = node("Math", node("Math", h, arc, operation="SUBTRACT"), operation="ABSOLUTE")
        thickness = mul(width, node("Math", mul(t, tau/2), operation="SINE"))
        stroke = fade(node("Math", thickness, delta, operation="SUBTRACT"), .0001, .001)
        pigment = mix(mul(skin, stroke), pigment, (.019, .102, .356, 1))
    tree.links.new(node("Emission", pigment), out.inputs[0])
    target = tree.nodes.new("ShaderNodeTexImage")
    image = bpy.data.images.new("Tide", 2048, 2048, alpha=False)
    image.generated_color = (1, 1, 1, 1)
    target.image = image
    tree.nodes.active = target
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 1
    rig.select_set(False)
    bpy.ops.object.bake(type="EMIT", margin=12, margin_type="EXTEND", use_clear=False)
    image.file_format = "JPEG"
    image.filepath_raw = str(folder / "tide.jpg")
    image.save(quality=96)
    for n in list(tree.nodes):
        if n not in (out, target, bsdf):
            tree.nodes.remove(n)
    body.data.uv_layers.remove(body.data.uv_layers["UVMap"])
    body.data.color_attributes.remove(body.data.color_attributes["Dye"])
    target.image = bpy.data.images.load(str(folder / "tide.jpg"), check_existing=False)
    target.image.pack()
    target.image.name = "沧律 · Tide"
    target.location = (-530, 230)
    paint = tree.nodes.new("ShaderNodeVertexColor")
    paint.layer_name = "Color"
    paint.location = (-530, -90)
    tint = tree.nodes.new("ShaderNodeMix")
    tint.data_type = "RGBA"
    tint.blend_type = "MULTIPLY"
    tint.inputs[0].default_value = 1
    tint.location = (-230, 210)
    tree.links.new(target.outputs[0], tint.inputs[6])
    tree.links.new(paint.outputs[0], tint.inputs[7])
    tree.links.new(tint.outputs[2], bsdf.inputs["Base Color"])
    tree.links.new(bsdf.outputs[0], out.inputs[0])


def cut_sleeves():
    """Cut away both hanging cuffs. Seal the sleeve and wrist inside the new arm."""
    mesh = body.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    arm = {g.index for g in body.vertex_groups if g.name.endswith(("UpperArm", "LowerArm", "Hand"))}
    weights = bm.verts.layers.deform.active
    cut = []
    for v in bm.verts:
        x, d, y = v.co
        if not 1.25 < y < 1.88:
            continue
        if sum(g.weight for g in mesh.vertices[v.index].groups if g.group in arm) < .5:
            continue
        wrist = Vector((abs(x)-.55, d+.085, y-1.29)).dot(Vector((.1625, -.125, -.3)).normalized())
        origin = Vector((.3875, .04, 1.59))
        axis = Vector((.1175, 0, -.3075)).normalized()
        elbow = (Vector((abs(x),d,y))-origin).dot(axis)
        if elbow > -.075 and wrist < -.024 and y < 1.72:
            cut.append(v)
        elif y > 1.56:
            p = origin + min(elbow, -.15)*axis
            p.x *= -1 if x < 0 else 1
            v.co = v.co.lerp(p, .71*ramp(elbow, -.203, -.105))
            # The sleeve no longer extends past the elbow.
            side = "Left" if x > 0 else "Right"
            lower = body.vertex_groups[side+"LowerArm"].index
            upper = body.vertex_groups[side+"UpperArm"].index
            w = v[weights]
            if lower in w:
                w[upper] = w.get(upper, 0) + w[lower]
                del w[lower]
    while cut:
        bmesh.ops.delete(bm, geom=cut, context="VERTS")
        bmesh.ops.delete(bm, geom=[e for e in bm.edges if not e.link_faces], context="EDGES")
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
        cut = [v for v in bm.verts if sum(e.is_boundary for e in v.link_edges) > 2 or len(v.link_faces) == 1]

    uv = bm.loops.layers.uv.active
    remaining = {e for e in bm.edges if e.is_boundary}
    while remaining:
        edge = remaining.pop()
        start, current = edge.verts
        ring = [start]
        while current != start:
            ring.append(current)
            edge = next(e for e in current.link_edges if e in remaining)
            remaining.remove(edge)
            current = edge.other_vert(current)
        count = len(ring)
        center = bm.verts.new(sum((v.co for v in ring), Vector()) / count)
        side = "Left" if center.co.x > 0 else "Right"
        joint = side + ("Hand" if center.co.z < 1.45 else "UpperArm")
        center[weights][body.vertex_groups[joint].index] = 1
        for i, a in enumerate(ring):
            f = bm.faces.new((a, ring[(i+1) % count], center))
            for loop, p in zip(f.loops, [(i/count, 0), ((i+1)/count, 0), (.5, 1)]):
                loop[uv].uv = (.977+.015*p[0], .41+.1*p[1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    assert all(e.is_manifold for e in bm.edges)
    bm.to_mesh(mesh)
    bm.free()


def details():
    positions, colors, weights, faces, uvs = [], [], [], [], []
    gold, shine, bronze = (.83, .389, .071), (1, .827, .426), (.292, .102, .021)
    jade, ice, teal = (.02, .392, .48), (.46, .99, 1), (.013, .13, .209)
    navy, blue, silk = (.021, .014, .091), (.026, .094, .341), (.021, .724, .838)

    def loft(joint, rows, n=12, flat=1, ribbon=False):
        # Cross-sections follow the local tangent. Each path is in game space.
        path = [Vector(p) for p, _, _ in rows]
        first = len(positions)
        last = len(path)-1
        for i, (center, width, color) in enumerate(rows):
            tangent = (path[min(i+1, last)] - path[max(i-1, 0)]).normalized()
            axis = tangent.cross(Vector((0, 0, 1))).normalized()
            normal = tangent.cross(axis)
            for j in range(n):
                angle = tau*j/n
                p = path[i]+width*(axis*cos(angle)+normal*flat*sin(angle))
                positions.append((p.x, -p.z, p.y))
                weights.append(joint[i] if isinstance(joint, list) else {joint: 1.})
                c = gold if ribbon and j in (0, n//2) else color
                colors.append((*[v*(.76+.24*sin(angle)**2) for v in c], 1))
                if i < last:
                    a, b = first+n*i+j, first+n*i+(j+1)%n
                    faces.append((a,b,b+n,a+n))
                    uvs.append(((i/last,j/n), (i/last,(j+1)/n), ((i+1)/last,(j+1)/n), ((i+1)/last,j/n)))
        cap = [(.5+.4*cos(tau*j/n), .5+.4*sin(tau*j/n)) for j in range(n)]
        for j in range(1, n-1):
            end = first + last*n
            faces.extend([(first, first+j+1, first+j), (end, end+j, end+j+1)])
            uvs.extend([(cap[0],cap[j+1],cap[j]), (cap[0],cap[j],cap[j+1])])

    def arm(side, sign):
        upper = side + "UpperArm"
        lower = side + "LowerArm"
        elbow = Vector((sign*.3875, 1.59, -.04))
        wrist = Vector((sign*.55, 1.29, .085))
        down = (wrist-elbow).normalized()
        along = (elbow-Vector((sign*.27, 1.8975, -.04))).normalized()
        skin, shade, edge = (.66, .363, .236), (.465, .183, .11), (.84, .468, .324)
        rows, influence = [], []
        # Biceps, elbow and forearm. Smooth skin weights across the elbow.
        for t, r, color in [(-.185,.043,shade),(-.139,.079,shade),(-.092,.086,skin),
                            (-.068,.085,edge),(-.034,.077,skin),(-.01,.071,skin),
                            (.019,.07,skin),(.052,.078,edge),(.097,.081,skin),
                            (.137,.079,skin),(.197,.071,skin),(.265,.065,shade),(.32,.049,shade)]:
            blend = ramp(t, -.079, .084)
            rows.append((elbow+(along if t<0 else down)*t, r, color))
            influence.append({upper:1-blend, lower:blend})
        loft(influence, rows, 20, 1.04)
        # Short indigo sleeves with a gold fold just above the biceps.
        loft(upper, [(elbow+along*t, r, c) for t,r,c in [
            (-.214,.086,navy),(-.165,.103,blue),(-.137,.114,navy),(-.124,.115,blue),
            (-.116,.115,bronze),(-.11,.116,gold),(-.105,.114,shine),(-.103,.079,navy)]], 18)
        loft(lower, [(wrist-down*t, r, c) for t,r,c in [
            (-.022,.05,(.063,.018,.006)),(-.021,.059,bronze),(-.012,.069,shine),(-.004,.072,gold),(.005,.072,bronze),
            (.012,.069,teal),(.038,.073,jade),(.046,.074,teal),(.05,.075,gold),(.055,.076,shine),
            (.061,.075,teal),(.117,.084,jade),(.162,.09,teal),(.169,.093,gold),(.174,.094,shine),
            (.182,.092,teal),(.19,.093,bronze),(.202,.099,gold),(.211,.1,shine),(.22,.098,bronze),
            (.223,.074,teal)]], 20)
        # Tapered crests sweep around each vambrace.
        lateral = down.cross(Vector((0,0,1))).normalized()
        front = down.cross(lateral)
        for k in range(4):
            rows = []
            for i in range(19):
                t = i/18
                h = .041+.138*t
                angle = tau*(k/4+sign*(.135*t+.025*sin(tau*t)))
                p = wrist-down*h+(.068+.14*h)*(lateral*cos(angle)+front*sin(angle))
                rows.append((p, .001+.009*sin(t*tau/2)**2, shine if i in (8,9,10) else gold))
            loft(lower, rows, 6, .8)

    def braid(joint, knots, palette):
        knots = [Vector(p) for p in knots]
        path = []
        for i in range(len(knots)-1):
            a,b = knots[max(i-1,0)], knots[i]
            c,d = knots[i+1], knots[min(i+2,len(knots)-1)]
            for t in (0, .25, .5, .75):
                p = b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*b-3*c+d-a)))
                color = Vector(palette[i]).lerp(Vector(palette[i+1]), t)
                path.append((p.xyz, p.w, color))
        path.append((knots[-1].xyz, knots[-1].w, palette[-1]))
        loft(joint, path, 12, .116, ribbon=True)

    def pearl(joint, x, y, z, r):
        loft(joint, [((x,y+d*r,z), w*r, color) for d,w,color in [
            (-1,.12,bronze),(-.83,.61,gold),(-.56,.84,teal),(0,1,jade),
            (.42,.86,silk),(.65,.74,ice),(.86,.53,gold),(1,.1,bronze)]], 10, .73)

    pearl("Spine", 0, 1.555, .205, .034)
    for side, sign in SIDES:
        arm(side, sign)
        pearl("Chest", .156*sign, 1.844, .129, .025)
        pearl("Chest", .157*sign, 1.797, .139, .014)
        # Keep the two tide sashes behind the arm and out of the kicking arc.
        braid("Cloth"+side, [(sign*x, y+.069*sign*i/8, z, w) for i,(x,y,z,w) in enumerate([
            (.156,1.56,-.083,.018), (.273,1.477,-.179,.036), (.323,1.314,-.334,.061),
            (.427,1.199,-.411,.04), (.574,1.197,-.475,.052), (.683,1.098,-.584,.073),
            (.708,.937,-.706,.066), (.799,.871,-.757,.041), (.914,.909,-.801,.001)])],
            [navy,teal,jade,silk,teal,jade,silk,ice,jade])
    braid("Hair", [(.06,2.376,-.104,.014),(.137,2.352,-.208,.032),(.163,2.26,-.289,.038),
                   (.242,2.21,-.395,.021),(.308,2.13,-.482,.016),(.334,2.01,-.557,.036),
                   (.451,1.93,-.629,.041),(.559,1.925,-.707,.025),(.635,1.974,-.762,.001)],
          [teal,navy,blue,navy,teal,blue,navy,blue,jade])

    mesh = bpy.data.meshes.new("潮纹")
    mesh.from_pydata(positions, [], faces)
    mesh.materials.append(body.active_material)
    obj = bpy.data.objects.new("潮纹", mesh)
    bpy.context.collection.objects.link(obj)
    groups = {k: obj.vertex_groups.new(name=k) for k in sorted({n for w in weights for n in w})}
    for i, w in enumerate(weights):
        for name, amount in w.items():
            if amount:
                groups[name].add([i], amount, "REPLACE")
    uv = mesh.uv_layers.new(name=body.data.uv_layers.active.name)
    for f, corners in zip(mesh.polygons, uvs):
        f.use_smooth = True
        for index, (u,v) in zip(f.loop_indices, corners):
            uv.data[index].uv = (.977+.015*u, .3+.4*v)
    fabric = body.data.color_attributes.new(name="Color", type="BYTE_COLOR", domain="POINT")
    fabric.data.foreach_set("color", [1.] * (4*len(body.data.vertices)))
    enamel = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="POINT")
    for attr, color in zip(enamel.data, colors):
        attr.color = color
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    assert all(e.is_manifold for e in bm.edges)
    bm.to_mesh(mesh)
    bm.free()
    obj.select_set(True)
    bpy.ops.object.join()


tailor()
dye()
cut_sleeves()
details()
rig.select_set(True)
bpy.ops.outliner.orphans_purge(do_recursive=True)
bpy.ops.wm.save_as_mainfile(filepath=str(folder / "rigged.blend"))
export(ROOT / "public/heroes/6.glb")
