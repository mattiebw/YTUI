# StreamDeck — YouTube Live Stream Manager

A fast, zero-backend web UI for managing YouTube live stream archives and playlists directly in your browser using Google OAuth 2.0 and the YouTube Data API v3.

## Features

- **Google OAuth 2.0 Sign-In** — Client-side via Google Identity Services (`youtube` scope). Enter your OAuth Client ID once on the login screen (stored in `localStorage`) or set `VITE_GOOGLE_CLIENT_ID` in `.env`.
- **Single-Page Infinite Scroll** — Loads all channel uploads using the quota-efficient Uploads Playlist (`2 units` per 50 videos instead of `100 units` for `search.list`), automatically fetching more as you scroll. Defaults to filtering **Live Streams**.
- **Keyboard-First Quick Rename Dialog** — Click any video title/thumbnail or **Rename** button. Title is auto-focused & selected. Press `Enter` to save, `Ctrl/Cmd + Enter` to save & jump straight to the next video, and `Esc` to close.
- **Instant Privacy Changes** — Switch between `Public`, `Unlisted`, and `Private` inline on any row or inside the Quick Edit dialog. Preserves existing metadata (tags, category, language).
- **Subscription Feed Suppression Workflow** — YouTube Data API v3 **does not expose** *"Publish to subscriptions feed and notify subscribers"* on `videos.update` or `liveBroadcasts.update` (only on `videos.insert` during initial upload). To keep this honest and fast, every video has:
  - A one-click **Studio** button opening `https://studio.youtube.com/video/{id}/edit` directly.
  - A local **Feed suppressed** checkmark tracker (`localStorage`) and filter (`Needs check` / `Suppressed`).
  - An optional warning when switching an unchecked video to `Public`.
- **Quick Playlists & Creation** — Every video row has a **Playlist** popover with instant checkboxes and an inline **Create new playlist** form.
- **Sort Playlists by Upload Date** — Open any playlist in the **Playlists** tab and preview **Newest First** or **Oldest First** sorted by actual video upload/publish date (`videos.list` `snippet.publishedAt`). Uses Longest Increasing Subsequence (LIS) optimization to issue the minimum possible `playlistItems.update` API calls.
- **Demo Mode** — Explore all features immediately with 72 mocked streams and 3 shuffled playlists without needing Google Cloud credentials first.

## Setup

```bash
npm install
npm run dev
```

Then open the local URL printed by Vite (typically `http://localhost:5173`).

### Configuring Google OAuth

1. In [Google Cloud Console](https://console.cloud.google.com/), enable **YouTube Data API v3**.
2. Configure **OAuth consent screen** (External → add your Google account as a Test User).
3. Under **Credentials → Create Credentials → OAuth client ID**, select **Web application** and add your app origin (e.g. `http://localhost:5173`) to **Authorized JavaScript origins**.
4. Paste the Client ID into the login screen (or put it in `.env` as `VITE_GOOGLE_CLIENT_ID`).
