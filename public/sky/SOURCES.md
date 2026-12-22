# Where the sky's data comes from

`sky.json` holds how air scatters sunlight, worked out ahead of time. It's cut from two files in the npm package [`@takram/three-atmosphere`](https://www.npmjs.com/package/@takram/three-atmosphere/v/0.19.1), version 0.19.1, by Shota Matsuda (Takram Design Engineering). Their source is [`packages/atmosphere/assets`](https://github.com/takram-design-engineering/three-geospatial/tree/main/packages/atmosphere/assets) in `takram-design-engineering/three-geospatial`.

| Part of `sky.json` | Cut from | What was kept |
| --- | --- | --- |
| `scattering`, 131,072 bytes | `scattering.bin` (8.4 MB) | The layer at sea level, looking up: 256 by 64 spots, each four half-size numbers |
| `sunlight`, 2,048 bytes | `transmittance.bin` (131 KB) | The row at sea level: 256 spots |

The numbers themselves aren't changed, only written out as base64 text. `node scripts/make-sky.ts` makes the file again from the installed package. The package's other data isn't used, and nothing is fetched from its default address.

## Licence

The package and its data are under the [MIT licence](https://github.com/takram-design-engineering/three-geospatial/blob/main/LICENSE):

> Copyright (c) 2024 Shota Matsuda
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

The method, and the package's shader code that draws the sky, come from Eric Bruneton's [Precomputed Atmospheric Scattering](https://ebruneton.github.io/precomputed_atmospheric_scattering/) (copyright 2017 Eric Bruneton, 2008 INRIA; BSD 3-Clause). Its full notice travels with the shader code.
