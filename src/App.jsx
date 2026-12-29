import { Suspense, lazy, useEffect } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import Home from './Home'
import { tools } from './tools'

const FoldStudioDocs = lazy(() => import('./FoldStudioDocs'))

function Page({ title, children }) {
  useEffect(() => { document.title = title ? `${title} | Hyphi Tools` : 'Hyphi Tools' }, [title])
  return children
}

export default function App() {
  return (
    <Suspense fallback={null}>
      <Routes>
        <Route path="/" element={<Page><Home /></Page>} />
        {tools.map(({ path, name, Component }) => (
          <Route key={path} path={path} element={<Page title={name}><Component /></Page>} />
        ))}
        <Route path="/foldstudio/docs" element={<Page title="FoldStudio guide"><FoldStudioDocs /></Page>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}
