# webdbd

Códigos de recompensa de Dead by Daylight, actualizados automáticamente.

- `data/codes.json`: lista de códigos activos (`code`, `reward`, `until`, `img`).
- `scripts/update-codes.js`: agrega los códigos nuevos, actualiza vencimientos y saca los vencidos.
- `.github/workflows/update-codes.yml`: corre el script cada 6 horas y guarda los cambios.

Fuentes: [nightlight.gg/codes](https://nightlight.gg/codes) y [deadbydaylight.wiki.gg](https://deadbydaylight.wiki.gg).

Para correrlo a mano: `node scripts/update-codes.js` (Node 18+ y curl).

Sitio de fans sin afiliación con Behaviour Interactive.
