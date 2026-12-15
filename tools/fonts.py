"""Rebuild the local WOFF2 files with python -X utf8 tools/fonts.py.

Install fonttools and brotli. The unmodified source TTFs live under work/fonts.
See public/fonts/SOURCES.txt for the two Google Fonts downloads and licenses.
"""

from pathlib import Path
import re

from fontTools import subset
from fontTools.ttLib import TTFont


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public/fonts"
TITLES = (
    "绛离"
    "绫鸢"
    "云阙之战霁锋绯羽望舒玄岳青萝烛霄沧律夜衡天镜峡谷胜利失败落败战败凯旋出战英雄模式选择战绩"
    "结算快速开战创建房间加入对局准备开始战斗再来一局返回大厅设置操作指南局域网组队"
)


def game_chars():
    chars = set(TITLES)
    for folder in ("client", "shared", "server", "public"):
        for path in (ROOT / folder).rglob("*"):
            if path.suffix in {".js", ".html", ".css"}:
                chars.update(re.findall(r"[\u3400-\u9fff]", path.read_text(encoding="utf-8")))
    return chars


def build(source, name, chars):
    font = TTFont(ROOT / "work/fonts" / source, recalcTimestamp=False)
    missing = chars.difference(map(chr, font.getBestCmap()))
    if missing.intersection(TITLES) or (name == "serif" and missing):
        raise ValueError(f"{source} lacks {''.join(sorted(missing))}")
    if missing:
        print(f"Use the serif font for {''.join(sorted(missing))}")
    options = subset.Options()
    options.name_IDs.extend([13, 14])
    subsetter = subset.Subsetter(options)
    subsetter.populate(text="".join(sorted(chars)) + "　、。！？，：·《》「」")
    subsetter.subset(font)
    font.flavor = "woff2"
    target = OUT / f"{name}.woff2"
    font.save(target)

    with TTFont(target) as result:
        assert chars.difference(map(chr, result.getBestCmap())) == missing
        print(f"{target.name}  {len(result.getBestCmap())} characters  {target.stat().st_size:,} bytes")


if __name__ == "__main__":
    han = game_chars()
    build("mashanzheng-static.ttf", "brush", han)
    build("notoserifsc-static.ttf", "serif", han | set(map(chr, range(32, 127))))
