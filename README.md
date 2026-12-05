# Projects for the Hermes web dashboard (v0.2.0)

A browser dashboard plugin, not a standalone app. Name projects, write a short brief, link a Google Drive folder, and drag existing Hermes chats into projects without moving, changing, or deleting their transcripts or working directories. No extra container, model calls, build step, or outbound API calls. Opening a Drive link uses your browser normally.

## Install on a test profile first

1. Copy this repo's contents into your persistent Hermes data directory at `plugins/project-sessions/` (inside the container's mounted Hermes home). The installed path should end in `plugins/project-sessions/dashboard/manifest.json`.
2. In the Hermes environment, run `hermes plugins enable project-sessions` for the intended profile and reload the dashboard or restart its process if discovery is stale.
3. Open **Projects** in the dashboard navigation. In **Chat**, use **Show projects** for a left-side drawer (where the installed dashboard implements the documented `chat:top` slot). The cockpit theme also exposes a quick link. This does not replace the stock right-hand session rail.
4. Enter a named profile explicitly in the panel or leave the field empty for the dashboard process's profile. Select the same Hermes profile in the dashboard header before resuming a linked chat. Leave the profile field empty consistently for the process profile to avoid keeping duplicate views under its explicit name.
5. Click the ＋ beside Projects, enter a name and description, and save. Drag a chat onto a project name to link it immediately, or tick its checkbox and save for keyboard and touch access. The plugin automatically pages through the dashboard API for the selected profile; the title filter covers all loaded sessions, with up to 50 rows rendered at a time. Unlinking or removing a project never deletes a Hermes chat.

The authenticated dashboard's plugin API stores descriptions, Drive URLs, and session IDs in a separate SQLite file under `plugin-data/project-sessions` in the Hermes home. Include that folder in backups. Do not commit generated data to GitHub. The plugin does not read transcripts or use Drive credentials.

## Test

Run `python -m unittest -v test_plugin` with FastAPI, Pydantic 2 and HTTPX installed, then `node --check dashboard/dist/index.js` and `node --test test_frontend.cjs`. The tests cover profile isolation, invalid links, 300 concurrent/repeated link operations across 12 workers, and collection of 25,005 synthetic sessions through the dashboard API contract. Also smoke-test on a scratch Hermes dashboard: open Projects and the Chat drawer, create a dummy project, link a test chat, refresh, resume the chat, switch profiles, unlink it, and confirm the original remains in Sessions. Backend route tests are not a substitute for testing your exact installed Hermes version.
