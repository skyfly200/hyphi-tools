# @hyphi/tessera

Tessera builder core: Assembly in, Lattice + connector placement + power/data chains out. Pure JS, no DOM. See `docs/tessera.md`.

```js
import { voxCube, generate, RULES, createManual, solve, fitMesh, parseOBJ } from '@hyphi/tessera';
const { assembly } = generate(RULES.dodecahedron);
const solution = solve(assembly);
```
