import { Routes, Route, Outlet } from 'react-router-dom'
import { lazy, Suspense } from 'react'
import Agent from '@/pages/Agent'

// Lazy load all components
const Home = lazy(() => import('@/pages/Home'))

// Loading fallback component
const LoadingFallback = () => (
  <div className="h-full w-full flex items-center justify-center bg-black text-white">
    <div className="flex flex-col items-center">
      <div className="w-12 h-12 border-4 border-t-transparent border-white rounded-full animate-spin"></div>
      <p className="mt-4 font-mono">Loading...</p>
    </div>
  </div>
)

function AppRoutes() {
  return (
    <Routes>
      <Route element={
        <Suspense fallback={<LoadingFallback />}>
          <Outlet />
        </Suspense>
      }>
        <Route path="/" element={<Home />} />
        <Route path="/agent/new" element={<Agent />} />
        <Route path="/agent/starter" element={<Agent />} />
        <Route path="/agent/:owner/:repo" element={<Agent />} />
      </Route>
    </Routes>
  )
}

export default AppRoutes