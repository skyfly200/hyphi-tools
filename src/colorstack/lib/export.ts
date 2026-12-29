import { zipSync, strToU8 } from 'fflate';
import type { Mesh } from './mesh.ts';
import type { Filament } from './filament.ts';

export interface Part { name: string; mesh: Mesh; filament: Filament }

/** Binary STL for one part. */
export function toStl(mesh: Mesh, name = 'part'): Uint8Array {
  const n = mesh.triangles.length / 3;
  const buf = new ArrayBuffer(84 + n * 50);
  const dv = new DataView(buf);
  const header = strToU8(name.slice(0, 79));
  new Uint8Array(buf, 0, header.length).set(header);
  dv.setUint32(80, n, true);
  const p = mesh.vertices;
  let o = 84;
  for (let t = 0; t < n; t++) {
    const ia = mesh.triangles[t * 3] * 3, ib = mesh.triangles[t * 3 + 1] * 3, ic = mesh.triangles[t * 3 + 2] * 3;
    const ux = p[ib] - p[ia], uy = p[ib + 1] - p[ia + 1], uz = p[ib + 2] - p[ia + 2];
    const vx = p[ic] - p[ia], vy = p[ic + 1] - p[ia + 1], vz = p[ic + 2] - p[ia + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1; nx /= len; ny /= len; nz /= len;
    for (const v of [nx, ny, nz]) { dv.setFloat32(o, v, true); o += 4; }
    for (const i of [ia, ib, ic]) for (let c = 0; c < 3; c++) { dv.setFloat32(o, p[i + c], true); o += 4; }
    dv.setUint16(o, 0, true); o += 2;
  }
  return new Uint8Array(buf);
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

function meshXml(m: Mesh): string {
  const parts: string[] = ['<mesh><vertices>'];
  const p = m.vertices;
  for (let i = 0; i < p.length; i += 3) parts.push(`<vertex x="${+p[i].toFixed(4)}" y="${+p[i + 1].toFixed(4)}" z="${+p[i + 2].toFixed(4)}"/>`);
  parts.push('</vertices><triangles>');
  const t = m.triangles;
  for (let i = 0; i < t.length; i += 3) parts.push(`<triangle v1="${t[i]}" v2="${t[i + 1]}" v3="${t[i + 2]}"/>`);
  parts.push('</triangles></mesh>');
  return parts.join('');
}

/**
 * 3MF with one object made of one part per filament. Core 3MF holds the
 * geometry; Metadata/model_settings.config carries the AMS slot per part in
 * the layout Bambu Studio writes. If a slicer ignores that file, the parts
 * still import, named by filament, and you set each slot by hand.
 */
export function to3mf(parts: Part[], objectName: string): Uint8Array {
  const objs: string[] = [];
  parts.forEach((pt, i) => {
    objs.push(`<object id="${i + 1}" name="${esc(pt.name)}" type="model">${meshXml(pt.mesh)}</object>`);
  });
  const groupId = parts.length + 1;
  const comps = parts.map((_, i) => `<component objectid="${i + 1}"/>`).join('');
  objs.push(`<object id="${groupId}" name="${esc(objectName)}" type="model"><components>${comps}</components></object>`);
  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
<metadata name="Application">hyphi-colorstack</metadata>
<resources>${objs.join('')}</resources>
<build><item objectid="${groupId}"/></build>
</model>`;
  const settings = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <object id="${groupId}">
    <metadata key="name" value="${esc(objectName)}"/>
    <metadata key="extruder" value="${parts[0]?.filament.slot ?? 1}"/>
${parts.map((pt, i) => `    <part id="${i + 1}" subtype="normal_part">
      <metadata key="name" value="${esc(pt.name)}"/>
      <metadata key="extruder" value="${pt.filament.slot}"/>
    </part>`).join('\n')}
  </object>
</config>`;
  const contentTypes = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
<Default Extension="config" ContentType="text/xml"/>
</Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>`;
  return zipSync({
    '[Content_Types].xml': strToU8(contentTypes),
    '_rels/.rels': strToU8(rels),
    '3D/3dmodel.model': strToU8(model),
    'Metadata/model_settings.config': strToU8(settings),
  }, { level: 6 });
}
