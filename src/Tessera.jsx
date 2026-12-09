import { useEffect, useRef } from 'react'

// Vue island, same pattern as FacetFold.
export default function Tessera() {
  const hostRef = useRef(null)
  useEffect(() => {
    let cleanup = () => {}
    let cancelled = false
    import('./tessera/mount.js').then(({ mountTessera }) => {
      if (cancelled || !hostRef.current) return
      cleanup = mountTessera(hostRef.current)
    })
    return () => { cancelled = true; cleanup() }
  }, [])
  return <div ref={hostRef} style={{ position: 'fixed', inset: 0 }} />
}
