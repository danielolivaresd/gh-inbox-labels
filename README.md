# GitHub Inbox PR Labels

A tiny Chrome extension that shows label pills on every PR card in the
GitHub Pull Requests inbox (`https://github.com/pulls/inbox`) — across
all sections (Team review requested, Your drafts, Waiting for review,
Needs your attention, Ready to merge, Merge queue, etc.).

## How it works

The inbox page loads each section's data from
`https://github.com/pulls/inbox/queries?filter=<section>&max_pr_age=1m`,
and that JSON already includes each PR's `labels` array — it's just not
rendered in the UI. This extension:

1. Patches `fetch`/`XMLHttpRequest` **in the page's own context** to read
   those responses as they come in (no extra network calls, no special
   permissions).
2. Builds a lookup of `owner/repo#number -> labels`.
3. Watches the DOM and adds small colored label badges next to each PR's
   title link once its data has arrived.

It never talks to any server other than github.com, and only reads
responses the page was already requesting for itself.

## Install (unpacked, for personal use)

1. Unzip this folder — put it at `~/dev/utils/gh-inbox-labels` (or
   anywhere you like).
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the `gh-inbox-labels` folder.
5. Visit `https://github.com/pulls/inbox`. Badges should appear next to
   PRs that have labels within a second or two of the section loading.

## Notes / troubleshooting

- Requires Chrome 111+ (uses the `"world": "MAIN"` content script
  feature).
- If GitHub changes its markup or the inbox API shape, the DOM matching
  in `content.js` (`injectBadges`) or the payload path in
  `extractFromPayload` may need a small update.
- Open the DevTools console on the inbox page — the script logs
  `[gh-inbox-labels] loaded` on start and will `console.warn` if it ever
  fails to parse a response.
- To update the extension after editing files, go to
  `chrome://extensions` and click the reload icon on the card.
