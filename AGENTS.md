<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Video generation goes through `@lovable.dev/ai-gateway` in `src/lib/videos.server.ts`, called only from the server functions in `src/lib/videos.functions.ts`. Why: the gateway key is server-only and each call bills.
- A new video job is created only when no row in `videos` is queued, in progress or saving. Why: the gateway runs one video job at a time and finished clips must be saved before the next starts.
- Finished clips are copied into the private `videos` storage bucket under `<user id>/<video id>.mp4` and played through signed URLs. Why: the gateway deletes its copy after 48 hours.
- Access is owner-only: `claim_studio()` gives the studio to the first signed-in account, and every table and storage policy checks `is_studio_owner()`. Why: the site is a private studio, not a public product.
- Request rules (length, shapes, quality, looks) live in `src/lib/video-settings.ts` and are covered by `src/test/video-settings.test.ts`. Why: the browser form and the server validate against one definition.
