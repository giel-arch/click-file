# Click File — a ballpoint pen, taken apart

[![Made with pollinations.ai](https://raw.githubusercontent.com/pollinations/pollinations/main/packages/ui/src/brand/badge-made-with.svg)](https://pollinations.ai/?ref=badge)

**Open up an everyday thing, piece by piece.** Click File pulls a standard retractable ballpoint pen into seven real parts on a blueprint stage. Tap any part to see what it does, what happens if it goes missing, and one bench fact. Then ask the bench coach why the click sticks or what brings the tip home — answers are grounded in the same seven-part list.

Try it at **[giel-arch.github.io/click-file](https://giel-arch.github.io/click-file/)**.

![Click File with the spring selected and a grounded bench answer](docs/click-file.png)

## What you can do

1. **Slide the pen apart or together.** The cutaway view shows how the plunger, cam rotor, barrel, clip, spring, refill and nose cone nest in the assembled pen, then separates them along one axis.
2. **Inspect all seven parts.** Each part has its job, the symptom when it is missing or worn, and a short fact. The list and the diagram stay in sync; inspected parts are ticked.
3. **Ask the bench.** Pick a suggested question or type your own. One JSON-mode request to `openai/gpt-5.4-nano` returns a short answer plus the part ids that support it. The app rejects citations to parts that do not exist and turns the citations into buttons that highlight the part on the diagram.
4. **Stay honest about the facts.** The pen is a schematic, not a repair manual. The seven-part dataset in `pen-logic.js` is the only source given to the model, and the system prompt forbids inventing parts, materials or measurements.

## Pollinations usage

- **Text model:** `openai/gpt-5.4-nano` (`paid_only: false`), called at
  `POST https://gen.pollinations.ai/v1/chat/completions` with
  `response_format: { type: "json_object" }`, low reasoning effort and a
  240-token cap. The default experience runs on quest credit.
- **Sign-in and billing:** the header embeds the official `<polli-connect>`
  widget from `@pollinations/ui` with `budget="1"` and `expiry="7"`. No App Key
  and no pasted API key: the visitor pays from their own Pollinations balance.
  If a Pollinations balance notice arrives as plain text or as a 402, the app
  shows that notice directly.
- **Backend:** none besides Pollinations. The app is static HTML, CSS and ES
  modules with no build step and no network calls beyond the connect widget
  from jsDelivr, the Pollinations badge, and the chat completions endpoint.
- **Privacy:** the selected part and inspected ticks live in the tab only.
  Questions are sent to Pollinations for the answer and are not stored by the
  app. Avoid including personal information in a question.

## Run locally

No build step or dependencies are required. Serve the folder over HTTP (ES
modules do not run from `file://`):

```sh
npm run serve          # tiny zero-dependency static server on http://localhost:4177
```

Run the tests (Node 20+):

```sh
npm test
```

Generate the 1600×900 screenshot (`docs/click-file.png`) with Playwright. The
script runs the real app with stubbed account responses and a fixture bench
answer, so it needs no secret:

```sh
npm install --no-save playwright@1.66.1
npm run screenshot
```

To use a system Chromium instead, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to its
path and `SCREENSHOT_NO_SANDBOX=1` when the environment has no browser sandbox.

## Repository layout

```text
index.html                     page shell, blueprint stage, connect widget
styles.css                     blueprint and paper theme, responsive layout
app.js                         part selection, diagram state, chat call
pen-logic.js                   seven parts, bench prompt, answer parsing
test/pen-logic.test.js         node:test suite for the pure rules
docs/click-file.png            1600×900 screenshot for the catalog listing
scripts/serve.mjs              tiny static server
scripts/screenshot.mjs         Playwright screenshot script
```

## Quest

Built for Pollinations quest
[#24040 — Take it apart](https://github.com/pollinations/pollinations/issues/24040).

## License

[MIT](LICENSE)
