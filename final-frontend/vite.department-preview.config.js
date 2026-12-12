import { defineConfig, mergeConfig } from 'vite'
import appConfig from './vite.config.js'

export default mergeConfig(
  appConfig,
  defineConfig({
    plugins: [
      {
        name: 'department-create-preview',
        apply: 'serve',
        configureServer(server) {
          server.middlewares.use((request, _response, next) => {
            const [path] = (request.url || '').split('?')
            if (['/', '/hr/departments', '/hr/departments/new'].includes(path)) {
              request.url = '/department-preview.html'
            }
            next()
          })
        },
      },
    ],
  }),
)
