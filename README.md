# Meridian: Gmail, Docs y Drive

Añade a Meridian herramientas para leer Gmail, listar y leer Drive/Docs y crear borradores. Todo pasa por una función de Vercel que guarda las credenciales en el servidor.

## Archivos

- `api/google.js` — la función de Vercel con las acciones.
- `get-refresh-token.mjs` — script local para obtener el `refresh_token` una sola vez.

## Pasos

1. En Google Cloud: crea un proyecto, habilita **Gmail API** y **Google Drive API**.
2. Crea un cliente OAuth de tipo **Aplicación web** y añade `http://localhost:53682/callback` como URI de redirección autorizado.
3. En tu máquina, con Node instalado:

   ```bash
   GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... node get-refresh-token.mjs
   ```

   Abre la URL, concede el acceso y copia el `GOOGLE_REFRESH_TOKEN` que imprime.

4. En Vercel, Settings → Environment Variables, añade:

   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - `GOOGLE_REFRESH_TOKEN`

   Y redespliega.

5. Comprueba que responde:

   ```bash
   curl -X POST https://TU-APP.vercel.app/api/google \
     -H 'Content-Type: application/json' \
     -d '{"action":"list_drive","max":5}'
   ```

## Acciones

| action | cuerpo | resultado |
| --- | --- | --- |
| `search_gmail` | `query`, `max` | mensajes con from, to, subject, date, snippet |
| `read_thread` | `id` | mensajes del hilo con el cuerpo |
| `create_draft` | `to`, `subject`, `body`, `threadId?` | borrador creado (nada enviado) |
| `list_drive` | `query`, `max` | archivos con id, nombre, tipo, fecha |
| `read_doc` | `id` | texto del documento (hasta 20 000 caracteres) |

## Permisos

Los scopes son de solo lectura para Gmail y Drive, y de composición (borradores) para Gmail. Meridian puede leer y redactar, pero **no enviar** correos: eso queda fuera a propósito.

## Nota

Si prefieres que el navegador llame a Google directamente, se puede añadir Google Identity Services en `index.html` y declarar las herramientas en el array `tools` del front. Con el endpoint del servidor no hace falta tocar el front: basta con que Meridian llame a `/api/google`.
