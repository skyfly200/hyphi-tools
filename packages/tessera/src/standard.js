// The shared Tessera connector standard. Every Facet, flat or domed or a segment, and every Lattice edge uses
// this one connector, so any panel can mate with any other. The values below are PLACEHOLDERS to be replaced
// with the real Tessera numbers; every check in the solver reads them from here (or from an override).
export const TESSERA_STANDARD = Object.freeze({
  name: 'tessera-placeholder-v0',
  edgeMinMm: 20,            // shortest straight edge that still carries a connector
  edgeMaxMm: 120,           // longest edge before a panel should be split into segments
  edgeToleranceMm: 0.6,     // two panels sharing an edge must agree on its length to within this
  flangeMm: 3,              // mounting flange width on every edge, flat or domed
  connectorsPerEdge: 1,     // one mated connector pair per shared edge (centred)
  connectorPitchMm: 60,     // an edge longer than this carries an extra connector per pitch
  maxFoldDeg: 140,          // largest exterior fold between neighbours the snap joint tolerates
  maxSides: 8,              // largest polygon a Facet can be
  ledsPerFacet: { flat: 1, domed: 1, segment: 1 }, // ornament mode: every panel is one LED face
  mAPerLed: 60,             // full-white draw per LED
  supplyMA: 2000,           // current one injection point can supply
  maxChainLength: 64,       // longest data chain before a re-driver / second controller is advised
  lines: ['5V', 'GND', 'DATA'] // lines on the connector
});
export const withStandard = o => ({ ...TESSERA_STANDARD, ...(o || {}) });
