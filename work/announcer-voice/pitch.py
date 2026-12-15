import parselmouth as pm
from parselmouth.praat import call
import numpy as np
from render import SR

def curve(y,points):
    s=pm.Sound(y,SR)
    manip=call(s,'To Manipulation',0.005,110,500)
    tier=call(manip,'Extract pitch tier')
    call(tier,'Remove points between',0,s.duration+1)
    for x,f in points: call(tier,'Add point',x,f)
    call([tier,manip],'Replace pitch tier')
    out=call(manip,'Get resynthesis (overlap-add)').values[0]
    return out / np.max(np.abs(out))*.94

# For the first tones, keep the final syllable high and level. 五 dips before 杀.
contours={
    "double": [(0.10,257),(.16,253),(.29,250),(.36,246),(.405,236),(.48,259),(.54,245),(.61,243),(.68,231)],
    "triple": [(0.10,264),(.15,259),(.22,255),(.32,253),(.38,240),(.46,270),(.52,266),(.62,253),(.68,235)],
    "penta": [(.04,239),(.10,232),(.14,212),(.18,184),(.23,164),(.27,158),(.30,160),(.34,174),(.40,205),(.52,275),(.62,271),(.71,265),(.79,249)]
}
