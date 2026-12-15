"""Plot normalized joint fitting guides from fit.npz. Run with a champion index."""
from pathlib import Path
import sys

import cv2
import numpy as np
from PIL import Image

BACKGROUND = (19, 28, 38)
AXIS = (94, 215, 205)
LABEL = (202, 219, 229)
TICK = (132, 171, 195)
JOINT = (255, 205, 60)
AA = cv2.LINE_AA


def text(image, string, x, y, color=LABEL, size=.43):
    font = cv2.FONT_HERSHEY_SIMPLEX
    width, height = cv2.getTextSize(string, font, size, 1)[0]
    cv2.putText(image, string, (x - width//2, y + height//2), font, size, color, 1, AA)


class Plot:
    """Equal scale axes, numbered every 0.05, with 0.01 subdivisions."""
    def __init__(self, horizontal, vertical, scale, title):
        self.scale = scale
        x0, x1 = horizontal
        y0, y1 = vertical
        step = scale//20
        left, top = 47, 55
        right, bottom = left+(x1-x0)*step, top+(y1-y0)*step
        self.origin = np.array([left-x0*step, top+y1*step])
        self.grid = np.full((bottom+31, right+47, 3), BACKGROUND, np.uint8)
        text(self.grid, title, (left+right)//2, 14, AXIS, .5)
        for axis, low, high in [(0,x0,x1), (1,y0,y1)]:
            for k in range(low, high+1):
                tint = AXIS if k==0 else LABEL if k%2==0 else TICK
                value = f"{k/20:.2f}"
                if axis == 0:
                    if step < 50:
                        value = value.replace("0.", ".")
                    x = self.origin[0]+k*step
                    start, end = (x,top), (x,bottom)
                    text(self.grid, value, x, top-14, tint)
                    text(self.grid, value, x, bottom+14, tint)
                else:
                    y = self.origin[1]-k*step
                    start, end = (left,y), (right,y)
                    text(self.grid, value, left-24, y, tint)
                    text(self.grid, value, right+24, y, tint)
                cv2.line(self.grid, start, end, AXIS if k==0 else (79, 114, 140))
        for y in range(top, bottom+1, step):
            self.grid[y-1:y+2, left:right+1:step//5] = TICK
        for x in range(left, right+1, step):
            self.grid[top:bottom+1:step//5, x-1:x+2] = TICK
        self.image = self.grid.copy()
        self.area = np.s_[top:bottom+1, left:right+1]
        self.image[self.area] = BACKGROUND

    def pixels(self, xy):
        return self.origin + np.array([self.scale,-self.scale])*xy

    def overlay(self):
        # The measuring grid stays legible on both light fabrics and dark hair.
        image = self.image[self.area]
        grid = self.grid[self.area]
        marks = (grid != BACKGROUND).any(axis=2)
        image[marks] = cv2.addWeighted(image, .46, grid, .54, 0)[marks]

    def bones(self, segments):
        for a, b in np.rint(self.pixels(segments)).astype(int):
            cv2.line(self.image, a, b, BACKGROUND, 5, AA)
            cv2.line(self.image, a, b, JOINT, 2, AA)
        for p in np.rint(self.pixels(segments)).astype(int).reshape(-1,2):
            cv2.circle(self.image, p, 5, BACKGROUND, -1, AA)
            cv2.circle(self.image, p, 3, JOINT, -1, AA)


def bounds(v):
    return int(np.floor((v.min()-.01)*20)), int(np.ceil((v.max()+.01)*20))


def render(plot, xyz, faces, colors):
    """Orthographic z-buffer, with barycentric interpolation of shaded vertex colors."""
    a,b,c = xyz[faces].transpose(1,0,2)
    normals = np.zeros_like(xyz)
    np.add.at(normals, faces, np.cross(b-a,c-a)[:,None,:])
    normals /= np.maximum(np.linalg.norm(normals,axis=1,keepdims=True),1e-12)
    light = .56 + .52*np.maximum(normals @ [-.31,.49,.81],0)
    rgb = np.clip(colors*light[:,None]*255 + 6, 0, 255)
    points = plot.pixels(xyz[:,:2])[faces]
    start = np.ceil(points.min(axis=1)).astype(int)
    span = np.maximum(0, np.floor(points.max(axis=1)).astype(int)-start+1)
    counts = span.prod(axis=1)
    zbuf = np.full(plot.image.shape[:2], -np.inf)
    # Work in batches so dense or highly foreshortened triangles fit comfortably.
    for base in range(0,len(faces),512):
        batch = counts[base:base+512]
        ids = np.repeat(np.arange(base,base+len(batch)), batch)
        n = np.arange(len(ids)) - np.repeat(batch.cumsum()-batch,batch)
        x = start[ids,0] + n%span[ids,0]
        y = start[ids,1] + n//span[ids,0]
        p, q, r = points[ids].transpose(1,0,2)
        ux, uy = (q-p).T
        vx, vy = (r-p).T
        dx, dy = x-p[:,0], y-p[:,1]
        det = ux*vy-uy*vx
        det[np.abs(det)<1e-10] = np.nan
        u = (dx*vy-dy*vx)/det
        v = (dy*ux-dx*uy)/det
        weights = np.column_stack((1-u-v,u,v))
        inside = (weights>=-1e-7).all(axis=1)
        xi, yi, w = x[inside], y[inside], weights[inside]
        tri = faces[ids[inside]]
        depth = np.einsum("ij,ij->i", xyz[tri,2], w)
        np.maximum.at(zbuf, (yi,xi), depth)
        keep = depth == zbuf[yi,xi]
        plot.image[yi[keep],xi[keep]] = np.einsum("ij,ijk->ik", w[keep], rgb[tri[keep]])


def elevation(verts, faces, colors, joints, profile):
    # The right profile is viewed from -X. The face points to screen right.
    axes = [2,1,0] if profile else [0,1,2]
    xyz = verts[:,axes]
    if profile:
        xyz[:,2] *= -1
    title = "RIGHT     +Z right     +Y up" if profile else "FRONT     +X right     +Y up"
    plot = Plot(bounds(xyz[:,0]), (0,20), 1200, title)
    render(plot, xyz, faces, colors)
    plot.overlay()
    plot.bones(joints[:,:,axes[:2]])
    return plot.image


def section(verts, faces, colors, joints, level):
    """Find the exact pair of edge crossings per triangle, including thin layers."""
    y = level/100
    plot = Plot(bounds(verts[:,0]), bounds(verts[:,2]), 800,
                f"Y = {y:.2f}     +X right     +Z up")
    plot.overlay()
    above = verts[faces,1] > y
    tri, first = np.nonzero(above != np.roll(above,-1,axis=1))
    a, b = faces[tri,first], faces[tri,(first+1)%3]
    t = ((y-verts[a,1])/(verts[b,1]-verts[a,1]))[:,None]
    xyz = verts[a] + t*(verts[b]-verts[a])
    lines = np.rint(plot.pixels(xyz[:,[0,2]])).astype(int).reshape(-1,2,2)
    rgb = ((1-t)*colors[a]+t*colors[b]).reshape(-1,2,3).mean(axis=1)
    for (p,q), color in zip(lines, (rgb*172 + 83).astype(int).tolist()):
        cv2.line(plot.image,p,q,color,2,AA)
    for start, end in joints:
        if (start[1] > y) != (end[1] > y):
            xyz = start + (y-start[1])/(end[1]-start[1])*(end-start)
            p = np.rint(plot.pixels(xyz[[0,2]])).astype(int)
            cv2.circle(plot.image,p,5,BACKGROUND,-1,AA)
            cv2.circle(plot.image,p,3,JOINT,-1,AA)
    return plot.image


def generate(path):
    with np.load(path/"fit.npz") as data:
        verts = data["verts"].astype(float)
        faces = data["faces"]
        colors = data.get("colors", np.full_like(verts, [.69,.79,.85]))
        joints = data.get("joints", np.empty((0,2,3)))
    front, profile = [elevation(verts,faces,colors,joints,p) for p in (False,True)]
    Image.fromarray(np.hstack((front,profile))).save(path/"fit.png")
    levels = sorted(set(range(5,86,10)) | set(range(42,82,3)), reverse=True)
    rows = [np.hstack([section(verts,faces,colors,joints,k) for k in levels[i:i+3]])
            for i in range(0,len(levels),3)]
    Image.fromarray(np.vstack(rows)).save(path/"slices.png")


if __name__ == "__main__":
    generate(Path(__file__).resolve().parents[2]/"work/champions"/str(int(sys.argv[1])))
