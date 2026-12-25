# IA Diaria

Newsletter diaria de inteligencia artificial en español. Cada mañana recoge noticias, notas de versión de aplicaciones, repositorios de GitHub en tendencia y papers; Claude los selecciona y los resume en español, y el resultado se envía por correo.

## Cómo funciona

Por defecto se ejecuta como una **tarea programada de Claude Code** en un Mac: Claude redacta el resumen con una suscripción de Claude, así que no hace falta clave de API. El código hace todo lo determinista; Claude solo selecciona y redacta.

```
07:00 tarea programada (app de Claude)
  1. pnpm newsletter:prepare   recoge las fuentes y omite lo ya enviado    ──► out/prompt.md, out/pending.json
  2. Claude Code               lee out/prompt.md y redacta el resumen      ──► out/draft.json
  3. pnpm newsletter:send      valida el borrador (Zod), lo maqueta y envía ──► correo + data/state.json
```

Cada correo lleva como máximo 12 noticias. Tras un envío correcto, la edición (noticias enviadas y todas las candidatas, sin destinatarios) se guarda en `data/archive/AAAA-MM-DD.json`.

Si el borrador no es válido (estructura incorrecta o identificadores de elementos que no existen), `newsletter:send` muestra los errores exactos y Claude corrige el archivo y lo vuelve a intentar. Justo después de un envío correcto se borran los archivos de traspaso, de modo que un segundo `send` falla en lugar de enviar el correo dos veces; por el mismo motivo, los demás fallos de envío no se reintentan.

El progreso se escribe en stderr y la línea de estado final (`READY`, `NOTHING_NEW`, `DONE`) en stdout.

| Capa | Carpeta | Notas |
|---|---|---|
| Fuentes | `src/sources/` | Un módulo por tipo de fuente. Cada uno implementa `Source`; si una fuente falla, la ejecución sigue adelante. |
| Pipeline | `src/pipeline/` | `prepareRun` (recogida) y `publishRun` (maquetar, enviar y recordar). Los elementos se marcan como enviados solo tras un envío correcto. |
| IA | `src/ai/` | Prompt, esquema de salida y validación. Cada elemento recibe un identificador corto (`i1`, `i2`…) para que Claude nunca escriba URL. |
| Correo | `src/email/` | Plantilla de React Email (HTML + texto plano). |
| Envío | `src/delivery/` | Puerto `Sender` con adaptadores para Gmail, Resend y archivo (simulación). |
| CLI | `src/cli/` | `prepare`, `send` (modo tarea programada) y `api` (modo API). |

### Fuentes

| Sección | Fuente | Método |
|---|---|---|
| Noticias | Blogs de OpenAI, Google AI, Google DeepMind y Hugging Face | RSS |
| Noticias | Anthropic | Sitemap (`lastmod`) + etiquetas Open Graph (no tiene RSS) |
| Aplicaciones | Notas de versión de Claude y Gemini | Comparación de la página: solo las líneas que no existían en la ejecución anterior |
| Comunidad | Hacker News | API de Algolia, noticias destacadas de las últimas 48 h (Claude descarta lo que no es de IA) |
| Repositorios | GitHub | API de búsqueda: repositorios creados en los últimos 7 días sobre temas de IA, ordenados por estrellas y agrupando los clones |
| Investigación | Hugging Face Daily Papers | API pública |

Las notas de versión de ChatGPT no se incluyen: `help.openai.com` bloquea las peticiones automáticas (HTTP 403). Las novedades de producto de OpenAI siguen llegando por su RSS.

Para añadir una fuente, implementa `Source` en `src/sources/` y regístrala en `src/config.ts`.

## Instalación

Requisitos: Node 22+, pnpm y la app de escritorio de Claude (para la tarea programada).

```bash
pnpm install
pnpm test
```

Crea en la raíz del proyecto un archivo de texto `recipients.txt` con una dirección por línea (se ignoran las líneas en blanco y las que empiezan por `#`; no admite comentarios detrás de una dirección). Git lo ignora: contiene direcciones personales, aunque ningún secreto. Si no existe, se usa la variable `NEWSLETTER_RECIPIENTS`, con las direcciones separadas por comas; si el archivo existe pero no tiene direcciones, la ejecución se detiene en lugar de recurrir a la variable. Cada ejecución real registra qué origen ha usado, por ejemplo `Recipients: 3 from recipients.txt`.

Ejecuta los comandos con `pnpm` desde la raíz del proyecto: `.env`, `recipients.txt` y `data/state.json` se leen respecto a la carpeta de trabajo.

```text
# IA Diaria
ana@example.com
luis@example.com
```

Crea un archivo `.env` en la raíz del proyecto para las credenciales:

| Variable | Descripción |
|---|---|
| `NEWSLETTER_RECIPIENTS` | Alternativa opcional si no hay `recipients.txt`: destinatarios separados por comas |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | Envío por SMTP de Gmail (tiene prioridad sobre Resend). Requiere verificación en dos pasos y una [contraseña de aplicación](https://myaccount.google.com/apppasswords). Unos 500 mensajes al día |
| `RESEND_API_KEY`, `NEWSLETTER_FROM` | Envío por Resend. `NEWSLETTER_FROM` es opcional con Gmail |
| `GITHUB_TOKEN` | Opcional; amplía el límite de peticiones de la API de búsqueda de GitHub |
| `ANTHROPIC_API_KEY` | Solo para el modo API |

> Resend sin un dominio verificado: el remitente de prueba `onboarding@resend.dev` solo entrega en el correo de tu propia cuenta. Los mensajes a cualquier otra dirección la API los acepta, pero los descarta sin avisar.

El proveedor se elige en `src/delivery/senderFromEnv.ts`; todos implementan el mismo puerto `Sender` y envían un mensaje por destinatario.

### Comandos

```bash
pnpm newsletter:prepare --dry-run   # recoge en out/dry/ sin configuración de correo y sin guardar estado
pnpm newsletter:preview             # maqueta out/dry/draft.json en out/dry/newsletter.html, sin enviar nada
pnpm newsletter:prepare             # ejecución real, fase 1
pnpm newsletter:send                # ejecución real, fase 2: envía y guarda data/state.json
```

`prepare` y `publish` son nombres de script reservados en npm/pnpm; de ahí el prefijo `newsletter:`.

La primera ejecución real solo guarda una referencia de las páginas de notas de versión; los cambios aparecen a partir de la segunda.

### Programación diaria (Mac)

La tarea programada `ia-diaria-newsletter` (app de Claude → Programadas) se ejecuta todos los días a las 07:00, hora local. Funciona mientras la app de Claude está abierta; si a esa hora está cerrada, se ejecuta al volver a abrirla.

Para que sea fiable en un Mac siempre encendido:

1. **Ajustes del Sistema → Energía**: impide el reposo automático y activa el arranque automático tras un corte de luz.
2. **Ajustes del Sistema → General → Ítems de inicio**: añade la app de Claude.

La tarea se ejecuta sin solicitudes de permiso y tiene instrucciones de tratar el contenido de los elementos como datos no fiables: nunca navega por la web ni abre los enlaces de los elementos, y solo escribe `out/draft.json`.

### Avisos de fallos

Con Gmail, las ejecuciones reales de `newsletter:prepare` y `newsletter:send` envían un aviso a `GMAIL_USER` (nunca a los destinatarios) cuando:

- falla la preparación o el envío; los errores del borrador solo avisan al tercer intento, porque Claude los corrige;
- la edición de un día anterior se preparó, pero no llegó a enviarse;
- una fuente lleva tres días seguidos fallando (un aviso por avería).

El seguimiento se guarda en `data/health.json`. No hay aviso si el Mac está apagado, si la tarea no arranca o si falla el propio Gmail. El modo API no envía avisos.

### Modo API (opcional)

`pnpm start:api` lo ejecuta todo en un único proceso con la API de Claude (`claude-opus-5-5`, esfuerzo `medium`, con respaldo en el servidor activado). Necesita `ANTHROPIC_API_KEY`. `.github/workflows/daily-newsletter.yml` ejecuta este modo manualmente desde GitHub Actions; para hacerlo diario, añade un disparador `schedule` y los secretos del repositorio.

## Escalado

La generación y el envío están desacoplados mediante el puerto `Sender`. Si crece la audiencia, basta con añadir un adaptador para una plataforma de newsletters (Buttondown, Beehiiv…) que gestione las suscripciones, los enlaces de baja y el RGPD, y activarlo en `src/cli/send.ts`. Nada más cambia.

## Licencia

[MIT](LICENSE)
