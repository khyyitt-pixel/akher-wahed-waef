# Assets and licences

Every external asset used by the game, with its source and licence. Downloaded assets live
under `assets/` (textures, sky) and `models/` (characters).

## Realistic people

| File | Source | Licence | Notes |
| --- | --- | --- | --- |
| `models/humans/man_base_rigged.glb` | Grab3D, "Man Base Mesh" — https://grab3d.com/models/characters/man-base-character/ | CC0 1.0 (LICENSE.txt shipped in the same download: https://grab3d.com/dl/man-base-character-rigged/LICENSE.txt) | 262,348 tris, 24 joints, clips `walk` and `run`, PBR basecolor + normal + metallic/roughness. The pack's own licence file discloses AI-assisted content: body and textures generated with Meshy and cleaned in Blender, skeleton/skinning/clips via Meshy Auto-Rig. |

## Older stylised people (kept until the realistic pass replaces them)

`models/people/*.glb` — "Low Poly Characters: Rigged & Animated" by Kayque Rotondo,
https://github.com/kayquer/low-poly-characters-rigged-animated, CC0 1.0 (see that repo's LICENSE).
1,058–1,806 tris each, 19-bone skeleton, 10 clips (Portuguese names).

## Ground and stone textures

All from Poly Haven (https://polyhaven.com), CC0 1.0. Downloaded at 1k as JPG
(Diffuse / nor_gl / Rough), in `assets/tex/`:

- `sand_01` — desert sand (ground around Giza, village edges)
- `aerial_ground_rock` — rocky ground (pyramid plateau)
- `rock_face_03` — weathered rock face (pyramid stone reference)

## Sky

All from Poly Haven (https://polyhaven.com), CC0 1.0, 1k `.hdr`, in `assets/sky/`:

- `kloppenheim_06_puresky` — clear sky with sun (default day sky)
- `qwantani_puresky` — clear sky, different sun angle
- `the_sky_is_on_fire` — warm desert sunset (dusk)

## Third-party code

`three.module.min.js`, `GLTFLoader.js`, `SkeletonUtils.js`, `BufferGeometryUtils.js` — three.js, MIT.
