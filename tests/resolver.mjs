// Permite correr las pruebas con Node 22 sin instalar nada más: el código importa sin
// extensión (como lo pide Vite) y Node necesita que se le agregue ".ts".
import { registerHooks } from 'node:module';

registerHooks({
  resolve(spec, ctx, next) {
    if (/^\.{1,2}\//.test(spec) && !/\.(ts|mjs|js|json)$/.test(spec)) {
      try { return next(spec + '.ts', ctx); } catch { /* sigue con el nombre original */ }
    }
    return next(spec, ctx);
  },
});
