// 실제 data 폴더를 건드리지 않는 확인용 서버 (포트 4174)
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'twinkle-'))
process.env.PORT = '4174'
await import('../server/index.ts')
