#돌린 탐지 상자 (12-03): pos = 돌리기 전 상자 [x0, y0, x1, y1], pos_rot = 그 가운데를 축으로 시계 방향으로 돌린 각도(도). 화면(CSS rotate)과 같은 방향
#  bbox    = 돌린 상자를 감싸는 똑바른 상자 (마스크·색을 잴 때)
#  inside  = 쪽 전체 크기의 "돌린 상자 안" 마스크 (지우기·마스크를 이 안으로 자른다)
#  upright = 돌린 상자 안을 똑바로 편 그림 (글자 읽기·Codex 에 보낼 때)
import math
import numpy as np
import cv2


def rot(c):
    return float(c.get("pos_rot") or 0) % 360


def _m(pos, deg):   # 편 그림의 (u, v) → 쪽의 (x, y)
    x0, y0, x1, y1 = pos
    cx, cy, w, h = (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0
    t = math.radians(deg)
    cs, sn = math.cos(t), math.sin(t)
    return np.float32([[cs, -sn, cx - w / 2 * cs + h / 2 * sn], [sn, cs, cy - w / 2 * sn - h / 2 * cs]])


def corners(pos, deg):
    w, h = pos[2] - pos[0], pos[3] - pos[1]
    m = _m(pos, deg)
    return [(float(m[0, 0] * u + m[0, 1] * v + m[0, 2]), float(m[1, 0] * u + m[1, 1] * v + m[1, 2])) for u, v in ((0, 0), (w, 0), (w, h), (0, h))]


def bbox(pos, deg, W, H):
    xs, ys = zip(*corners(pos, deg))
    return max(0, int(math.floor(min(xs)))), max(0, int(math.floor(min(ys)))), min(W, int(math.ceil(max(xs)))), min(H, int(math.ceil(max(ys))))


def inside(pos, deg, H, W):
    out = np.zeros((H, W), np.uint8)
    cv2.fillPoly(out, [np.round(np.array(corners(pos, deg))).astype(np.int32)], 1)
    return out > 0


def upright(arr, pos, deg, nearest=False):
    w, h = max(1, int(round(pos[2] - pos[0]))), max(1, int(round(pos[3] - pos[1])))
    flags = (cv2.INTER_NEAREST if nearest else cv2.INTER_LINEAR) | cv2.WARP_INVERSE_MAP
    return cv2.warpAffine(arr, _m(pos, deg), (w, h), flags=flags, borderMode=cv2.BORDER_REPLICATE)


def grow(pos, k=0.03, px=6):   # 긴 변 쪽 끝만 긴 변의 k 배 + px 만큼 넓힌다 (옆으로 넓히면 붙어 있는 옆 줄 글자가 섞인다)
    w, h = pos[2] - pos[0], pos[3] - pos[1]
    m = k * max(w, h) + px
    return [pos[0] - m, pos[1], pos[2] + m, pos[3]] if w > h else [pos[0], pos[1] - m, pos[2], pos[3] + m]