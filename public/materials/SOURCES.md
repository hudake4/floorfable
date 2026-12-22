# Where these materials come from

Every scan is from [Poly Haven](https://polyhaven.com) and is public domain ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), [Poly Haven's licence page](https://polyhaven.com/license)). `node scripts/make-materials.ts` downloads the originals from `https://dl.polyhaven.org/file/ph-assets/` and makes the files here.

| Files | Source | Authors | Real size | Changes |
| --- | --- | --- | --- | --- |
| `oak-*.webp` | [Laminate Floor 02](https://polyhaven.com/a/laminate_floor_02), oak-look boards | Dario Barresi, Charlotte Baglioni | 1.7 m | Rows shifted so every board starts at the edge |
| `tile-*.webp` | [Granite Tile 04](https://polyhaven.com/a/granite_tile_04) | Amal Kumar | 2 m | Shifted so tiles start at the edge; contrast softened |
| `concrete-*.webp` | [Concrete Floor Worn 001](https://polyhaven.com/a/concrete_floor_worn_001) | Dimitrios Savva, Rico Cilliers | 3 m | None |
| `paving-*.webp` | [Rectangular Paving](https://polyhaven.com/a/rectangular_paving) | Dimitrios Savva | 2 m | None |
| `plaster-*.webp` | [White Stucco](https://polyhaven.com/a/white_stucco) | Amal Kumar | 2 m | None |
| `room.hdr` | [Unfinished Office](https://polyhaven.com/a/unfinished_office) | Sergej Majboroda | | Shrunk to 256 by 128, colour balanced to white |

The `-color` files use each scan's `diff` map and the `-normal` files its `nor_gl` map, both shrunk from 2048 to 1024 pixels across. The app tints them to the colours in `src/lib/materials.ts`.
