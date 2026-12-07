#!/usr/bin/env python3
"""Generates js/levelMaps.js from room/corridor descriptions and verifies connectivity.
Usage: python3 tools/mapgen.py   (writes ../js/levelMaps.js)"""
import json, sys, os
from collections import deque

class M:
    def __init__(s, name, w, h):
        s.name, s.w, s.h = name, w, h
        s.g = [['#'] * w for _ in range(h)]
    def room(s, x0, z0, x1, z1, ch='.'):
        for z in range(z0, z1 + 1):
            for x in range(x0, x1 + 1):
                s.g[z][x] = ch
    def put(s, x, z, ch):
        assert s.g[z][x] != '#', f'{s.name}: put {ch!r} into wall at {x},{z}'
        s.g[z][x] = ch
    def many(s, ch, pts):
        for x, z in pts: s.put(x, z, ch)
    def hline(s, x0, x1, z, ch='.'):
        for x in range(min(x0, x1), max(x0, x1) + 1): s.g[z][x] = ch
    def vline(s, x, z0, z1, ch='.'):
        for z in range(min(z0, z1), max(z0, z1) + 1): s.g[z][x] = ch
    def door(s, x, z, ch='D'): s.g[z][x] = ch
    def rows(s): return [''.join(r) for r in s.g]
    def verify(s):
        start = [(x, z) for z in range(s.h) for x in range(s.w) if s.g[z][x] == 'P']
        assert len(start) == 1, f'{s.name}: need exactly one P, have {len(start)}'
        seen = set(start); q = deque(start)
        while q:
            x, z = q.popleft()
            for dx, dz in ((1,0),(-1,0),(0,1),(0,-1)):
                nx, nz = x + dx, z + dz
                if 0 <= nx < s.w and 0 <= nz < s.h and s.g[nz][nx] != '#' and (nx, nz) not in seen:
                    seen.add((nx, nz)); q.append((nx, nz))
        bad = [(x, z, s.g[z][x]) for z in range(s.h) for x in range(s.w) if s.g[z][x] not in '#' and (x, z) not in seen]
        if bad: print(f'!! {s.name}: unreachable cells:', bad[:12]); sys.exit(1)
        # border must be wall
        for x in range(s.w):
            assert s.g[0][x] == '#' and s.g[s.h - 1][x] == '#', f'{s.name}: open border row'
        for z in range(s.h):
            assert s.g[z][0] == '#' and s.g[z][s.w - 1] == '#', f'{s.name}: open border col'
    def show(s):
        print(f'--- {s.name} ({s.w}x{s.h})'); print('    ' + ''.join(str(i % 10) for i in range(s.w)))
        for i, r in enumerate(s.rows()): print(f'{i:3d} {r}')

maps = {}

# =============================================================== LEVEL 1: EMBER STATION
m = M('l1', 48, 30)
m.room(2, 3, 13, 11)                         # settlement yard
m.room(2, 13, 7, 17); m.door(4, 12)           # dispatcher shack
m.room(9, 13, 13, 16); m.door(11, 12)         # supply shack
m.door(14, 7, 'G')                            # ember gate (flag ember_gate)
m.room(15, 5, 33, 15)                         # station hall
m.room(20, 1, 27, 3); m.door(23, 4)           # stationmaster office
m.room(17, 17, 20, 19); m.door(18, 16, 'X')   # secret store
m.door(34, 10, 'G')                           # power gate (flag power)
m.room(35, 9, 46, 11)                         # tunnel east
m.room(38, 6, 40, 8)                          # nest alcove N
m.room(40, 12, 42, 14)                        # nest alcove S
m.room(44, 12, 46, 24)                        # tunnel south
m.room(40, 22, 46, 26)                        # maintenance access
# --- yard dressing
m.many('P', [(3, 8)]); m.many('l', [(4, 4), (9, 4), (12, 9)]); m.many('i', [(6, 8), (10, 7), (3, 11)])
m.many('F', [(8, 10), (5, 5)]); m.many('x', [(12, 4), (2, 10)]); m.many('o', [(13, 5)]); m.many('t', [(7, 3)])
m.many('a', [(6, 9)]); m.many('C', [(12, 7)]); m.many('H', [(10, 3)])
# dispatcher shack
m.many('Q', [(3, 14)]); m.many('i', [(5, 15)]); m.many('t', [(6, 14)]); m.many('b', [(6, 16)])
# supply shack
m.many('h', [(12, 14)]); m.many('A', [(10, 15)]); m.many('e', [(13, 15)]); m.many('H', [(9, 14)]); m.many('l', [(11, 14)])
# --- station hall
m.many('1', [(16, 7)]); m.many('p', [(17, 6), (21, 6), (25, 6), (29, 6), (17, 13), (21, 13), (25, 13), (29, 13)])
m.hline(18, 26, 8, 'V')
m.many('l', [(19, 7), (24, 7), (30, 7), (19, 12), (25, 12), (31, 12), (16, 10), (28, 10)])
m.many('L', [(32, 6), (32, 14)]); m.many('K', [(22, 10), (31, 7)]); m.many(',', [(27, 10), (23, 11), (30, 8)])
m.many('c', [(28, 12), (19, 10), (24, 14)]); m.many('*', [(32, 5)]); m.many('z', [(31, 13)])
m.many('a', [(30, 14), (16, 14)]); m.many('h', [(21, 14)]); m.many('x', [(20, 14)]); m.many('N', [(33, 8)]); m.many('^', [(26, 10)])
m.many('C', [(16, 11)]); m.many('2', [(33, 12)])
# office
m.many('M', [(21, 2)]); m.many('T', [(27, 2)]); m.many('d', [(25, 2)]); m.many('l', [(23, 2)]); m.many('K', [(24, 3)]); m.many(',', [(22, 3)]); m.many('t', [(26, 3)])
# secret
m.many('w', [(19, 18)]); m.many('h', [(18, 18)]); m.many('a', [(17, 18), (20, 17)]); m.many('r', [(19, 17)]); m.many('i', [(18, 17)])
# tunnel
m.many('C', [(36, 10)]); m.many('l', [(37, 9), (42, 9), (36, 11), (45, 10)]); m.many('L', [(41, 11), (35, 9)]); m.many('3', [(38, 10)])
m.hline(39, 43, 10, 'V'); m.many('o', [(37, 11), (44, 9)]); m.many('f', [(46, 9)]); m.many('^', [(40, 9)])
m.many('B', [(39, 7), (38, 7), (40, 6)]); m.many('B', [(41, 13), (40, 13)]); m.many('q', [(39, 8)]); m.many('h', [(41, 12)])
m.many('4', [(45, 16)]); m.many('l', [(45, 14), (45, 20)]); m.many('L', [(44, 18)]); m.many('c', [(45, 21)]); m.many('a', [(46, 13)]); m.many(',', [(45, 18)]); m.many('K', [(46, 19)])
# maintenance access
m.many('E', [(41, 25)]); m.many('l', [(43, 24), (45, 23)]); m.many('C', [(43, 22)]); m.many('s', []); m.many('o', [(46, 26)]); m.many('x', [(45, 26)])
m.verify(); maps['l1'] = m


# =============================================================== LEVEL 2: THE VEINS
m = M('l2', 44, 32)
m.room(2, 12, 8, 18)                         # A: arrival
m.door(9, 15)
m.room(10, 14, 20, 16)                       # corridor
m.room(21, 8, 33, 22)                        # sewer hall
m.room(21, 2, 33, 6); m.door(27, 7)          # north annex
m.room(14, 24, 25, 29); m.door(22, 23)       # pump room
m.room(35, 5, 41, 20); m.door(34, 15, 'U')   # boiler house (blue door)
m.room(35, 22, 41, 29); m.door(38, 21)       # control room
m.room(35, 2, 41, 3); m.door(38, 4, 'X')     # secret cache
m.many('P', [(3, 15)]); m.many('l', [(5, 13), (5, 17), (15, 15), (19, 15)]); m.many('f', [(3, 13)]); m.many('b', [(3, 17)]); m.many('a', [(7, 13)]); m.many('C', [(7, 15)])
m.many('i', [(3, 12)]); m.many('o', [(12, 14)]); m.many('x', [(17, 16)]); m.many(',', [(14, 15)]); m.many('^', [(10, 15)]); m.many('T', [(6, 12)])
m.many('c', [(18, 15)])
# sewer hall: rad pool in the centre, walkways around
for z in range(12, 19):
    for x in range(24, 31): m.g[z][x] = '~'
m.many('%', [(22, 14), (22, 15), (22, 16)])
m.many('p', [(22, 9), (22, 21), (32, 9), (32, 21)]); m.many('l', [(23, 10), (31, 10), (23, 20), (31, 20)]); m.many('L', [(27, 9), (27, 21)])
m.many('*', [(29, 9), (25, 21)]); m.many('2', [(22, 12)]); m.many('C', [(32, 15)])
m.many('c', [(25, 10), (28, 20), (31, 11), (23, 19), (26, 21)]); m.many('s', [(32, 20)])
m.many('f', [(22, 8)]); m.many('a', [(32, 8)]); m.many('h', [(23, 21)]); m.many('o', [(33, 12), (33, 18)]); m.many('K', [(24, 9)]); m.many(',', [(26, 10)])
# annex
m.many('l', [(24, 4), (30, 4)]); m.many('e', [(22, 3)]); m.many('f', [(32, 3)]); m.many('b', [(32, 5)]); m.many('T', [(27, 2)]); m.many('h', [(24, 5)]); m.many('i', [(27, 4)]); m.many('^', [(30, 2)])
# pump room
m.many('%', [(17, 26), (18, 26), (19, 26), (17, 27), (18, 27), (19, 27)])
m.many('l', [(15, 25), (24, 25), (20, 28)]); m.many('K', [(23, 27)]); m.many('N', [(25, 26)]); m.many('a', [(15, 28)]); m.many('h', [(16, 29)]); m.many('o', [(14, 24)]); m.many('x', [(23, 29)])
m.many('B', [(16, 25), (18, 29), (21, 25), (24, 29)]); m.many('d', [(14, 26)]); m.many('*', [(20, 24)])
# boiler house
m.many('s', [(37, 8), (40, 9), (38, 13), (40, 16), (37, 18)])
m.many('z', [(36, 10), (39, 11), (38, 16)]); m.many('x', [(38, 10), (40, 14), (36, 16), (39, 18)]); m.many('o', [(41, 6), (41, 12), (35, 19)]); m.many('p', [(37, 6), (37, 15)])
m.many('l', [(36, 6), (40, 6), (36, 12), (40, 12), (40, 18)]); m.many('L', [(38, 19)]); m.many('F', [(41, 9)]); m.many('A', [(41, 19)]); m.many('a', [(35, 7)]); m.many('h', [(41, 14)])
m.many('3', [(36, 15)]); m.many('q', [(36, 5)]); m.many('r', [(41, 7)]); m.many('C', [(38, 6)]); m.many('*', [(35, 10)])
# control room
m.many('4', [(38, 22)]); m.many('C', [(37, 23)]); m.many('s', [(36, 26), (40, 24)]); m.many('l', [(36, 24), (40, 28)]); m.many('i', [(38, 26)]); m.many('M', [(38, 29)]); m.many('T', [(41, 25)])
m.many('h', [(41, 23)]); m.many('a', [(35, 28)]); m.many('E', [(40, 29)]); m.many('^', [(35, 25)])
# cache
m.many('w', [(38, 2)]); m.many('a', [(36, 3), (40, 3)]); m.many('i', [(37, 2)])
m.verify(); maps['l2'] = m

# =============================================================== LEVEL 3: BUNKER ECHO
m = M('l3', 48, 34)
m.room(2, 14, 8, 19); m.door(9, 16)           # airlock
m.room(10, 15, 20, 18)                        # entry corridor
m.room(21, 8, 33, 26)                         # hub
m.room(21, 2, 33, 6); m.door(27, 7)           # north barracks
m.room(35, 2, 45, 5); m.door(34, 4)           # officers' quarters
m.room(10, 21, 19, 26); m.door(20, 23)        # sick bay
m.room(21, 28, 33, 32); m.door(27, 27)        # mess hall
m.room(35, 28, 45, 32); m.door(34, 30, 'U')   # armory (blue door)
m.room(35, 8, 45, 26); m.door(34, 17, 'R')    # generator hall (red door)
m.many('P', [(3, 16)]); m.many('l', [(4, 15), (7, 18)]); m.many('i', [(3, 18)]); m.many('a', [(7, 15)]); m.many('h', [(2, 14)]); m.many('f', [(8, 18)]); m.many('b', [(2, 19)]); m.many('C', [(7, 16)]); m.many('T', [(5, 14)])
m.many('l', [(12, 16), (17, 17)]); m.many('x', [(14, 18), (18, 15)]); m.many('o', [(11, 15)]); m.many('c', [(15, 16)]); m.many('^', [(13, 15)]); m.many(',', [(16, 17)]); m.many('2', [(20, 17)])
# hub
m.many('p', [(23, 10), (31, 10), (23, 24), (31, 24), (27, 17)]); m.many('l', [(24, 12), (30, 12), (24, 22), (30, 22), (27, 14), (27, 20)]); m.many('L', [(27, 9), (27, 25)])
m.many('z', [(25, 15), (29, 15), (25, 19), (29, 19)]); m.many('x', [(22, 13), (32, 21)]); m.many('o', [(33, 9), (22, 25)])
m.many('s', [(25, 12), (29, 20), (24, 24), (31, 12)]); m.many('a', [(22, 9), (32, 25)]); m.many('h', [(33, 17)]); m.many('K', [(27, 18)]); m.many(',', [(26, 16), (28, 18)]); m.many('C', [(21, 12)]); m.many('F', [(22, 17)])
# north barracks
m.many('l', [(24, 4), (30, 4)]); m.many('s', [(23, 3), (26, 4), (30, 3), (29, 5)]); m.many('x', [(22, 5), (32, 5)]); m.many('H', [(22, 2), (32, 2)]); m.many('f', [(27, 2)]); m.many('a', [(24, 2)]); m.many('f', [(31, 5)]); m.many('q', [(25, 6)])
# officers' quarters
m.many('i', [(37, 3), (43, 3)]); m.many('s', [(38, 4), (42, 4)]); m.many('t', [(39, 2)]); m.many('k', [(44, 3)]); m.many('e', [(40, 2)]); m.many('h', [(36, 3)]); m.many('A', [(45, 5)])
# sick bay
m.many('l', [(12, 22), (17, 25)]); m.many('L', [(11, 25)]); m.many('c', [(13, 24), (15, 22), (18, 24), (16, 26)]); m.many('j', [(18, 22)]); m.many('K', [(12, 24), (14, 25)]); m.many('h', [(11, 22)]); m.many('d', [(19, 26)]); m.many(',', [(14, 23), (16, 25)])
# mess hall
m.many('l', [(24, 30), (30, 30)]); m.many('t', [(24, 29), (26, 31), (30, 31)]); m.many('s', [(23, 31), (31, 29)]); m.many('m', [(27, 30)]); m.many('a', [(32, 32)]); m.many('h', [(22, 32)]); m.many('F', [(33, 28)]); m.many('r', [(22, 28)])
# armory
m.many('l', [(37, 29), (43, 29)]); m.many('w', [(44, 31)]); m.many('a', [(36, 31), (40, 31), (42, 29)]); m.many('A', [(45, 28)]); m.many('H', [(38, 32), (41, 32)]); m.many('3', [(36, 30)]); m.many('h', [(39, 29)]); m.many('m', [(41, 30)])
# generator hall
m.many('1', [(36, 17)]); m.many('p', [(38, 10), (38, 24), (44, 10), (44, 24), (40, 13), (40, 21)]); m.many('L', [(37, 9), (37, 25), (45, 9), (45, 25)]); m.many('l', [(41, 9), (41, 25), (36, 14), (36, 20)])
m.many('o', [(37, 12), (37, 22), (45, 13), (45, 21)]); m.many('x', [(39, 15), (39, 19), (43, 12), (43, 22)]); m.many('^', [(41, 12), (41, 22)]); m.many('*', [(44, 17)]); m.many('F', [(36, 9)])
m.many('h', [(36, 11), (36, 23)]); m.many('a', [(36, 12), (36, 22)]); m.many('A', [(36, 8)]); m.many('C', [(36, 16)]); m.many('W', [(41, 17)]); m.many('E', [(45, 17)])
m.verify(); maps['l3'] = m

# =============================================================== LEVEL 4: HALDEN DEEP
m = M('l4', 46, 34)
m.room(2, 14, 8, 19)                          # lift lobby
m.door(9, 16)
m.room(10, 16, 40, 17)                        # main spine
m.room(12, 6, 18, 14); m.door(15, 15)         # lab A
m.room(22, 6, 28, 14); m.door(25, 15)         # lab B
m.room(30, 7, 30, 12); m.door(29, 10, 'X')    # heavy weapon cache (secret)
m.room(32, 6, 40, 14); m.door(36, 15, 'R')    # archive (red door)
m.room(12, 19, 18, 27); m.door(15, 18)        # security
m.room(22, 19, 28, 27); m.door(25, 18)        # containment
m.room(32, 19, 40, 27); m.door(36, 18, 'G')   # quarantine lock (gated)
m.many('P', [(3, 16)]); m.many('l', [(4, 15), (7, 18)]); m.many('h', [(2, 14)]); m.many('a', [(7, 15)]); m.many('A', [(2, 19)]); m.many('C', [(7, 17)]); m.many('f', [(8, 14)]); m.many('b', [(8, 19)]); m.many('T', [(5, 14)])
m.many('l', [(12, 16), (18, 17), (24, 16), (30, 17), (38, 16)]); m.many('c', [(20, 16), (33, 17)]); m.many('m', [(26, 17)]); m.many(',', [(14, 16), (28, 17)]); m.many('^', [(22, 16)]); m.many('K', [(35, 16)])
# lab A
m.many('l', [(14, 8), (17, 12)]); m.many('t', [(13, 7), (17, 7)]); m.many('T', [(15, 6)]); m.many('c', [(13, 12), (16, 10), (17, 8)]); m.many('K', [(14, 11), (16, 13)]); m.many('%', [(13, 9), (13, 10)]); m.many('a', [(18, 14)]); m.many('e', [(12, 6)]); m.many(',', [(15, 12)])
# lab B + cache
m.many('l', [(24, 8), (27, 12)]); m.many('t', [(23, 7), (27, 7)]); m.many('c', [(23, 12), (26, 10), (27, 9)]); m.many('s', [(24, 13)]); m.many('h', [(22, 14)]); m.many('K', [(25, 11)]); m.many('q', [(28, 6)]); m.many('^', [(26, 6)])
m.many('w', [(30, 9)]); m.many('a', [(30, 8), (30, 11)]); m.many('i', [(30, 10)])
# archive
m.many('l', [(34, 8), (38, 8), (34, 12), (38, 12)]); m.many('H', [(33, 6), (35, 6), (37, 6), (39, 6)]); m.many('N', [(40, 10)]); m.many('s', [(34, 10), (38, 11)]); m.many('h', [(32, 14)]); m.many('a', [(40, 14)]); m.many('d', [(32, 8)]); m.many('3', [(36, 14)]); m.many('C', [(33, 13)])
# security
m.many('l', [(14, 21), (17, 25)]); m.many('t', [(13, 20), (17, 20)]); m.many('s', [(14, 23), (17, 22), (16, 26)]); m.many('k', [(13, 26)]); m.many('x', [(15, 24), (18, 20)]); m.many('A', [(18, 27)]); m.many('a', [(12, 22)]); m.many('r', [(18, 26)]); m.many('L', [(15, 19)])
# containment
m.many('l', [(24, 21), (27, 25)]); m.many('L', [(25, 19)]); m.many('m', [(25, 24)]); m.many('c', [(23, 22), (27, 22)]); m.many('M', [(25, 27)]); m.many('K', [(23, 26), (27, 20)]); m.many('h', [(22, 27)]); m.many('a', [(28, 27)]); m.many('^', [(26, 19)]); m.many(',', [(25, 22)])
m.many('i', [(23, 25)]); m.many('4', [(25, 20)])
# quarantine
m.many('l', [(34, 21), (38, 25)]); m.many('L', [(36, 19)]); m.many('m', [(36, 24)]); m.many('s', [(34, 24), (38, 22)]); m.many('p', [(34, 26), (38, 20)]); m.many('h', [(33, 20)]); m.many('a', [(40, 20)]); m.many('A', [(40, 26)]); m.many('5', [(36, 20)]); m.many('C', [(33, 26)]); m.many('E', [(39, 26)])
m.verify(); maps['l4'] = m

# =============================================================== LEVEL 5: LAZARUS
m = M('l5', 48, 30)
m.room(2, 12, 8, 17)                          # lift arrival
m.door(9, 14)
m.room(10, 13, 17, 16)                        # antechamber
m.room(18, 4, 36, 26)                         # reactor arena
m.door(37, 15, 'G')                           # purge gate
m.room(38, 15, 45, 15)                        # escape corridor
m.room(45, 15, 45, 26)
m.room(38, 27, 45, 28)
m.many('P', [(3, 14)]); m.many('l', [(4, 13), (7, 16)]); m.many('i', [(3, 17)]); m.many('h', [(2, 12)]); m.many('a', [(7, 13)]); m.many('A', [(8, 17)]); m.many('C', [(7, 14)]); m.many('T', [(5, 12)]); m.many('b', [(2, 16)]); m.many('f', [(8, 12)])
m.many('l', [(12, 14), (16, 15)]); m.many('d', [(11, 13)]); m.many('e', [(16, 14)]); m.many('h', [(14, 16)]); m.many('a', [(13, 13)]); m.many('x', [(15, 16)]); m.many('^', [(11, 15)]); m.many('L', [(17, 13)]); m.many('K', [(12, 15)])
# arena
m.many('1', [(19, 14)]); m.many('C', [(19, 16)])
m.many('p', [(21, 7), (21, 23), (33, 7), (33, 23), (25, 10), (29, 10), (25, 20), (29, 20)])
m.many('L', [(22, 6), (32, 6), (22, 24), (32, 24), (27, 5), (27, 25)]); m.many('l', [(20, 10), (20, 20), (34, 10), (34, 20), (27, 9), (27, 21)])
m.many('o', [(20, 6), (34, 6), (20, 24), (34, 24), (23, 15), (31, 15)]); m.many('x', [(24, 13), (30, 17), (24, 17), (30, 13)])
m.many('~', [(22, 12), (22, 13), (22, 17), (22, 18), (32, 12), (32, 13), (32, 17), (32, 18)]); m.many('^', [(27, 12), (27, 18)]); m.many('*', [(35, 15)])
m.many('h', [(19, 6), (19, 24), (35, 5), (35, 25)]); m.many('a', [(19, 8), (19, 22), (35, 8), (35, 22)]); m.many('A', [(27, 4)])
m.many('c', [(23, 9), (31, 21)]); m.many('Z', [(28, 15)])
# escape route
m.many('l', [(40, 15), (45, 18), (45, 23), (41, 27), (44, 28)]); m.many('L', [(42, 15), (45, 21), (39, 28)]); m.many('2', [(45, 17)]); m.many('3', [(45, 24)]); m.many('^', [(43, 15), (45, 25)]); m.many('E', [(39, 28)]); m.many('o', [(44, 27)])
m.verify(); maps['l5'] = m

if __name__ == '__main__':
    for k in maps: maps[k].show()
    out = os.path.join(os.path.dirname(__file__), '..', 'js', 'levelMaps.js')
    with open(out, 'w') as f:
        f.write('// Generated by tools/mapgen.py - ASCII level layouts (see legend in levelData.js)\nexport const MAPS = ' + json.dumps({k: v.rows() for k, v in maps.items()}, indent=1) + ';\n')
    print('wrote', out)
