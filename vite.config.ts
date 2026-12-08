import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
// `npm run dev` in worker/ serves the API on :8787
export default defineConfig({plugins:[react()],server:{proxy:{'/api':'http://localhost:8787'}}})
