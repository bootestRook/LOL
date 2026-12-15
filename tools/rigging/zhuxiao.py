"""Build 烛霄 from the existing game rig. Run blender -b -t 6 --factory-startup -P tools/rigging/zhuxiao.py."""
from math import cos, sin, tau
from pathlib import Path
import sys

import bpy
import bmesh
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from skeleton import export, ROOT

folder = ROOT / "work/champions/5"
folder.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(ROOT / "work/champions/0/rigged.blend"))
bpy.context.preferences.filepaths.save_version = 0
actor = bpy.context.active_object
actor.name = actor.data.name = "烛霄"
rig = actor.parent
for obj in list(bpy.data.objects):
    if obj not in (actor, rig):
        bpy.data.objects.remove(obj, do_unlink=True)


def sculpt():
    # Preserve limb seams and the gallery's eye and lip anchors.
    for vert in actor.data.vertices:
        x, z, y = vert.co
        hair = sum(g.weight for g in vert.groups if actor.vertex_groups[g.group].name.startswith("Hair"))
        if hair:
            bend = (2.42 - y) * hair
            vert.co.x += bend * (.135 - .47 * x)
            vert.co.y += .123 * bend
            vert.co.z += .08 * bend
        skirt = sum(g.weight for g in vert.groups if actor.vertex_groups[g.group].name.startswith("Cloth"))
        if skirt and abs(x) > .21 and y < 1.07:
            flare = min(1., (abs(x) - .21) * 5.) * (1.07 - y) * skirt
            vert.co.x += x * .22 * flare
            vert.co.y += .18 * flare
            vert.co.z += (.17 + .16 * x) * flare
    actor.data.update()


def bake():
    """Bake a spatially masked silk, lacquer and gold material with Cycles."""
    mat = actor.active_material
    mat.name = "烛霄 · Silk"
    tree = mat.node_tree
    tex = next(n for n in tree.nodes if n.type == "TEX_IMAGE")
    out = next(n for n in tree.nodes if n.type == "OUTPUT_MATERIAL")
    bsdf = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    def node(kind, *inputs, **params):
        n = tree.nodes.new("ShaderNode" + kind)
        for k, v in params.items():
            setattr(n, k, v)
        for socket, v in zip(n.inputs, inputs):
            if isinstance(v, bpy.types.NodeSocket):
                tree.links.new(v, socket)
            else:
                socket.default_value = v
        return n.outputs[0]

    def math(op, *inputs):
        return node("Math", *inputs, operation=op)
    def mix(a, b, t):
        return node("MixRGB", t, a, b)
    def scale(c, tint):
        return node("VectorMath", c, tint, operation="MULTIPLY")
    def ramp(x, start, end):
        return node("MapRange", x, start, end)
    def product(*values):
        v = values[0]
        for other in values[1:]:
            v = math("MULTIPLY", v, other)
        return v

    # UVMap samples the original embroidery. The new map leaves a narrow white
    # swatch at the end of U for the vertex-coloured gold filigree and silk.
    original = actor.data.uv_layers.active
    tree.links.new(node("UVMap", uv_map=original.name), tex.inputs[0])
    atlas = actor.data.uv_layers.new(name="Sun")
    actor.data.uv_layers.active = atlas
    atlas.active_render = True
    for uv in atlas.data:
        uv.uv.x *= .96
    c = tex.outputs[0]
    r, g, b = node("SeparateXYZ", c).node.outputs
    x, depth, height = node("SeparateXYZ", node("NewGeometry")).node.outputs
    x = math("ABSOLUTE", x)
    rg = math("DIVIDE", r, g)
    gb = math("DIVIDE", g, b)
    silk = scale(math("POWER", g, 1.5), (.135, .076, .2))
    purple = scale(g, (.55, .124, .98))
    hair = scale(math("POWER", g, 2), (.114, .073, .16))
    gold = scale(c, (1.45, 1., .63))
    cord = scale(g, (3.7, .25, .045))
    skin = scale(c, (1.08, .89, .86))
    head = ramp(height, 1.986, 2.013)
    tassel = product(ramp(height, 1.076, 1.135), ramp(depth, -.098, -.122), ramp(x, .216, .17))
    trim = product(ramp(rg, .92, 1.27), ramp(gb, 1.04, 1.26))
    jade = ramp(rg, .91, .69)
    body = mix(mix(silk, hair, head), mix(purple, cord, math("MAXIMUM", tassel, ramp(height, 2.02, 2.05))), jade)
    body = mix(body, gold, trim)
    hands = product(ramp(x, .47, .49), ramp(height, 1.31, 1.27), ramp(height, 1., 1.04))
    face = product(ramp(x, .132, .11), ramp(height, 1.967, 2.01), ramp(height, 2.325, 2.275),
                   ramp(depth, .057, .032), ramp(rg, 1.133, 1.238))
    body = mix(body, skin, math("MAXIMUM", face, hands))
    tree.links.new(node("Emission", body), out.inputs[0])
    target = tree.nodes.new("ShaderNodeTexImage")
    image = bpy.data.images.new("烛霄 · Albedo", 2048, 2048, alpha=False)
    image.generated_color = (1, 1, 1, 1)
    target.image = image
    tree.nodes.active = target
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 1
    rig.select_set(False)
    bpy.ops.object.bake(type="EMIT", margin=12, margin_type="EXTEND", use_clear=False)
    image.file_format = "JPEG"
    image.filepath_raw = str(folder / "silk.jpg")
    image.save(quality=96)
    actor.data.uv_layers.remove(actor.data.uv_layers["UVMap"])
    for n in list(tree.nodes):
        if n not in (bsdf, out, target):
            tree.nodes.remove(n)
    tree.links.new(bsdf.outputs[0], out.inputs[0])
    tree.links.new(target.outputs[0], bsdf.inputs["Base Color"])
    target.location = (-440, 210)
    target.image = bpy.data.images.load(str(folder / "silk.jpg"), check_existing=False)
    target.image.pack()
    target.image.name = "烛霄 · Gold and Silk"
    rig.select_set(True)


def regalia():
    """Ornaments share the skin, atlas and draw call of the body."""
    points, faces, colors, joints, coords = [], [], [], [], []
    gold = (1., .46, .062)
    pale = (1., .83, .35)
    copper = (.51, .103, .012)
    fire = (1., .237, .008)
    silk = (.84, .034, .008)
    red = (.33, .008, .003)

    def tube(bone, path, radii, tint, sides=6, flat=1., closed=False, ribbon=False):
        path = [Vector(p) for p in path]
        start, n = len(points), len(path)
        for i, p in enumerate(path):
            tangent = (path[(i+1) % n if closed else min(i+1, n-1)] -
                       path[(i-1) % n if closed else max(0, i-1)]).normalized()
            a = tangent.cross(Vector((0, 0, 1))).normalized()
            b = tangent.cross(a)
            for j in range(sides):
                angle = tau * j / sides
                r = radii[i] if isinstance(radii, list) else radii
                u = p + (cos(angle)*a + flat*sin(angle)*b) * r
                points.append((u.x, -u.z, u.y))
                joints.append(bone)
                color = tint[i] if isinstance(tint, list) else tint
                if ribbon and j in (0, sides//2):
                    color = gold
                colors.append((*[c*(.63+.37*sin(angle)**2) for c in color], 1))
                if i < n-1 or closed:
                    row, nxt = start + i*sides, start + ((i+1) % n)*sides
                    k = (j+1) % sides
                    faces.append((row+j, row+k, nxt+k, nxt+j))
                    coords.append([(i/n, j/sides), (i/n, (j+1)/sides),
                                   ((i+1)/n, (j+1)/sides), ((i+1)/n, j/sides)])
        if not closed:
            end = start + (n-1)*sides
            cap = [(.5+.4*cos(tau*j/sides), .5+.4*sin(tau*j/sides)) for j in range(sides)]
            for j in range(1, sides-1):
                faces.extend([(start, start+j+1, start+j), (end, end+j, end+j+1)])
                coords.extend([(cap[0], cap[j+1], cap[j]), (cap[0], cap[j], cap[j+1])])

    def jewel(bone, center, radius):
        x, y, z = center
        tube(bone, [(x, y+d*radius, z) for d in (-1, -.57, -.11, .35, .86, 1)],
             [radius*d for d in (.12, .82, 1, .95, .56, .12)], [copper, pale, fire, red, gold, copper], 10, .72)

    def streamer(sign):
        # The two streamers bend in opposite directions under the same hair bone.
        keys = [(.052,2.387,.021,.021), (.111,2.384,-.068,.027), (.174,2.349,-.142,.034),
                (.249,2.263,-.167,.032), (.289,2.22,-.222,.021), (.3,2.16,-.27,.029),
                (.366,2.081,-.286,.037), (.429,2.052,-.321,.042), (.51,1.98,-.388,.026),
                (.55,1.94,-.455,.018), (.561,1.865,-.584,.021), (.545,1.813,-.665,.002)]
        guide = [Vector((sign*x, y+.048*sin(i*.96)*sign, z, w)) for i,(x,y,z,w) in enumerate(keys)]
        palette = [red,fire,silk,red,silk,fire,silk,silk,fire,silk,red,fire]
        path, widths, tones = [], [], []
        for i in range(len(keys)-1):
            a,b,c,d = guide[max(0,i-1)], guide[i], guide[i+1], guide[min(i+2,len(keys)-1)]
            for t in (0, .25, .5, .75):
                p = b + .5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*b-3*c+d-a)))
                path.append(p.xyz)
                widths.append(p.w)
                tones.append(Vector(palette[i]).lerp(Vector(palette[i+1]),t))
        path.append(guide[-1].xyz)
        widths.append(guide[-1].w)
        tones.append(palette[-1])
        tube("Hair", path, widths, tones, 12, .099, ribbon=True)

    def sun(bone, center, radius, rays):
        x, y, z = center
        def polar(t, r, depth=0):
            return (x+cos(t)*r*radius, y+sin(t)*r*radius, z+depth*radius)
        large = radius > .2
        for r, w, clr in [(.945, .046, gold), (1, .016, pale), (.84, .013, fire)] if large else [(1, .14, gold)]:
            n = rays*4
            tube(bone, [polar(i*tau/n, r) for i in range(n)], w*radius, clr, closed=True)
        for i in range(rays):
            t = tau*i/rays
            spread = .033 if large else .118
            length = (.17 if i % 4 == 0 else .108) if large else .67
            tube(bone, [polar(t, .98), polar(t-spread, 1+length*.32),
                        polar(t, 1+length*.7), polar(t+spread, 1+length)],
                 [spread*radius*f for f in (.88, 1., .58, .13)], [copper, gold, pale, gold], 5, .67)
            if large and i % 2 == 0:
                jewel(bone, polar(t, .923, .04), .027)
        if not large:
            jewel(bone, center, radius*.91)

    sun("Chest", (0, 2.036, -.409), .407, 20)
    sun("Head", (-.016, 2.393, .082), .041, 12)
    sun("Spine", (0, 1.565, .204), .04, 10)
    for sign in (-1, 1):
        jewel("Chest", (sign*.168, 1.843, .133), .023)
        streamer(sign)
        # Lanterns hang from the outer corners of the wheel.
        x, y, z = sign*.398, 1.912, -.406
        def spindle(levels, widths, color):
            tube("Chest", [(x, y-h, z) for h in levels], widths, color, 8)
        spindle([0,.094], .006, gold)
        spindle([.074,.086,.096,.108], [.024,.041,.059,.052], [gold,copper,gold,copper])
        spindle([.105,.127,.159,.19,.214], [.046,.059,.063,.059,.045], [red,fire,pale,fire,red])
        spindle([.211,.225,.232], [.05,.054,.031], [copper,gold,copper])
        spindle([.229,.253,.255,.315], [.007,.014,.008,.018], [gold,gold,silk,red])

    mesh = bpy.data.meshes.new("Sun inlay")
    mesh.from_pydata(points, [], faces)
    mesh.materials.append(actor.active_material)
    detail = bpy.data.objects.new("Sun inlay", mesh)
    bpy.context.collection.objects.link(detail)
    for name in set(joints):
        detail.vertex_groups.new(name=name).add([i for i,b in enumerate(joints) if b == name], 1, "REPLACE")
    uv = mesh.uv_layers.new(name=actor.data.uv_layers.active.name)
    for f, corners in zip(mesh.polygons, coords):
        f.use_smooth = True
        for i, (u, v) in zip(f.loop_indices, corners):
            uv.data[i].uv = (.976+.019*u, .35+.3*v)
    for data in (actor.data, mesh):
        attr = data.color_attributes.new(name="Color", type="BYTE_COLOR", domain="POINT")
        if data == mesh:
            for c, v in zip(attr.data, colors):
                c.color = v
        else:
            attr.data.foreach_set("color", [1.] * (4*len(data.vertices)))
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    assert all(e.is_manifold for e in bm.edges)
    bm.to_mesh(mesh)
    bm.free()
    detail.select_set(True)
    rig.select_set(False)
    bpy.ops.object.join()
    rig.select_set(True)
    tree = actor.active_material.node_tree
    tex = next(n for n in tree.nodes if n.type == "TEX_IMAGE")
    bsdf = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    paint = tree.nodes.new("ShaderNodeVertexColor")
    paint.layer_name = "Color"
    paint.location = (-480,-98)
    modulate = tree.nodes.new("ShaderNodeMix")
    modulate.data_type = "RGBA"
    modulate.blend_type = "MULTIPLY"
    modulate.inputs[0].default_value = 1
    modulate.location = (-180,218)
    tree.links.new(tex.outputs[0], modulate.inputs[6])
    tree.links.new(paint.outputs[0], modulate.inputs[7])
    tree.links.new(modulate.outputs[2], bsdf.inputs["Base Color"])


sculpt()
bake()
regalia()
bpy.ops.outliner.orphans_purge(do_recursive=True)
bpy.ops.wm.save_as_mainfile(filepath=str(folder / "rigged.blend"))
export(ROOT / "public/heroes/5.glb")
