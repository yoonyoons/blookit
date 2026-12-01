import { createRoot } from 'react-dom/client'
import 'wanted-sans/fonts/webfonts/variable/split/WantedSansVariable.css'
import './style.css'
import { usePath } from './lib.ts'
import { Join, Play } from './student.tsx'
import { TeacherGate } from './teacher.tsx'

function App() {
  const p = usePath()
  if (p === '/play') return <Play />
  if (/^\/(teacher|room|board)(\/|$)/.test(p)) return <TeacherGate path={p} />
  return <Join />
}
createRoot(document.getElementById('root')!).render(<App />)
