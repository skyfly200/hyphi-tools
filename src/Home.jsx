import { Link } from 'react-router-dom'
import Art from './homeArt'
import { groups } from './tools'

const css = `
  .home{--bg:#0a0a0f;--s:#111118;--bd:#2a2a3a;--t:#e8e8f0;--sub:#a3a3bd;--ac2:#7b5cfa;
    min-height:100dvh;background:var(--bg);color:var(--t);font:400 1rem/1.4 'DM Sans',sans-serif;
    padding:max(40px,env(safe-area-inset-top)) 20px 32px}
  .home *{box-sizing:border-box;margin:0;padding:0}
  .home-in{max-width:1120px;margin:0 auto;display:grid;gap:36px}
  .home h1{font:400 clamp(3rem,9vw,4.4rem)/.95 'Bebas Neue',sans-serif;letter-spacing:.03em;width:fit-content;
    background:linear-gradient(100deg,#ff6b35,#7b5cfa);-webkit-background-clip:text;background-clip:text;color:transparent}
  .home header p{color:var(--sub);margin-top:8px}
  .home-groups{display:grid;gap:32px}
  .home h2{font:500 1rem/1 'DM Sans',sans-serif;margin-bottom:12px}
  .home ul{list-style:none;display:grid;gap:10px}
  .tool{display:grid;grid-template-columns:72px 1fr;gap:16px;align-items:center;min-height:104px;padding:14px 16px;
    background:var(--s);border:1px solid var(--bd);border-radius:12px;color:inherit;text-decoration:none;transition:border-color .15s,background .15s}
  .tool svg{display:block;width:72px;height:72px}
  .tool strong{font-weight:500;font-size:1.08rem}
  .tool small{font:400 .72rem 'DM Mono',monospace;color:var(--sub);margin-left:8px}
  .tool span{display:block;color:var(--sub);font-size:.92rem;margin-top:3px;text-wrap:pretty}
  .home a:focus-visible{outline:2px solid var(--ac2);outline-offset:3px}
  .tool:active{border-color:var(--ac2)}
  @media(hover:hover){.tool:hover{border-color:var(--ac2);background:#161424}}
  .home footer{display:flex;gap:8px 24px;flex-wrap:wrap}
  .home footer a{color:var(--sub);padding:12px 0;text-underline-offset:4px;text-decoration-color:var(--bd)}
  .home footer a:hover{color:var(--t)}
  @media(min-width:960px){
    .home{padding-top:72px}
    .home-in{gap:52px}
    .home-groups{grid-template-columns:repeat(3,1fr);gap:24px}
  }
  @media(prefers-reduced-motion:reduce){.tool{transition:none}}
`

export default function Home() {
  return (
    <div className="home">
      <style>{css}</style>
      <div className="home-in">
        <header>
          <h1>Hyphi Tools</h1>
          <p>Design tools for folding, light and 3D printing</p>
        </header>

        <main className="home-groups">
          {groups.map(g => (
            <section key={g.name}>
              <h2>{g.name}</h2>
              <ul>
                {g.tools.map(t => (
                  <li key={t.path}>
                    <Link className="tool" to={t.path}>
                      <Art tool={t.file} />
                      <div>
                        <strong>{t.name}</strong>{t.stage && <small>{t.stage}</small>}
                        <span>{t.does}</span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </main>

        <footer>
          <a href="https://hyphi.art">hyphi.art</a>
          <a href="https://l.hyphi.art">Short links</a>
        </footer>
      </div>
    </div>
  )
}
