// The one list of tools. App.jsx makes the routes from it and Home.jsx makes
// the home page from it.
//
// A tool shows only when its component file is in the build. The entries for
// tools that are still in their own branch can wait here: the card and the
// route appear when the branch is merged.
import { lazy } from 'react'

const files = import.meta.glob([
  './FoldStudio.jsx',
  './FoldForm.jsx',
  './FoldPress.jsx',
  './FacetFold.jsx',
  './PolyForge.jsx',
  './Tessera.jsx',
  './HarnessCalculator.jsx',
  './ColorStack.jsx',
  './QRForge.jsx',
])

const GROUPS = [
  {
    name: 'Fold',
    tools: [
      { file: 'FoldStudio', path: '/foldstudio', name: 'FoldStudio', stage: 'beta', does: 'Draw a crease pattern and check that it folds flat' },
      { file: 'FoldForm', path: '/foldform', name: 'FoldForm', does: 'Print a crease pattern as a sheet with hinges' },
      { file: 'FoldPress', path: '/fold', name: 'FoldPress', does: 'Print two plates that press the creases into paper' },
      { file: 'FacetFold', path: '/facetfold', name: 'FacetFold', stage: 'alpha', does: 'Print a solid as one flat piece that folds up' },
    ],
  },
  {
    name: 'Light',
    tools: [
      { file: 'PolyForge', path: '/polyforge', name: 'PolyForge', stage: 'alpha', does: 'Lay out a flex LED board that folds into a solid' },
      { file: 'Tessera', path: '/tessera', name: 'Tessera', stage: 'alpha', does: 'Plan a light made of panels on a frame' },
      { file: 'HarnessCalculator', path: '/harness', name: 'Harness Calculator', does: 'Get the wire cut list for a light with stems' },
    ],
  },
  {
    name: 'Print',
    tools: [
      { file: 'ColorStack', path: '/colorstack', name: 'ColorStack', stage: 'alpha', does: 'Turn an image into a multicolor print' },
      { file: 'QRForge', path: '/qr', name: 'QRForge', does: 'Make a QR code to share or to 3D print' },
    ],
  },
]

export const groups = GROUPS
  .map(g => ({
    ...g,
    tools: g.tools
      .filter(t => files[`./${t.file}.jsx`])
      .map(t => ({ ...t, Component: lazy(files[`./${t.file}.jsx`]) })),
  }))
  .filter(g => g.tools.length)

export const tools = groups.flatMap(g => g.tools)
