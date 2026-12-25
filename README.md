# Andaaz

**Your mother explains a dish in her own language. Andaaz asks what she skipped, then cooks with you in her voice.**

*Andaaz* is Hindi for "by feel", which is how she measures everything. "थोड़ी सी हल्दी, नमक अंदाज़ से" is all a beginner gets, and it is not enough to cook from.

**[Watch the film](https://andaaz-home.sleek-portfolio.workers.dev/#film)** · **[Landing page](https://andaaz-home.sleek-portfolio.workers.dev)** · **[Open the app](https://andaaz.sleek-portfolio.workers.dev)** · **[Cook the sample](https://andaaz.sleek-portfolio.workers.dev/cook#SampleDalTadka01)**

![Her page, the recipe, cooking mode and the final call](docs/screens.png)

Built for the Sarvam AI Year-End Hackathon, track: Call Family More.

## How it works

1. **You make a link** and send it on WhatsApp. Nothing to install on her phone.
2. **She taps once and talks**, in any of 11 languages. A voice asks one short question at a time about the thing a beginner would get wrong: *"How much turmeric? One small spoon, or just a pinch?"*
3. **You get a recipe in English.** Tap any amount or step to hear the exact second she said it. If she never gave an amount, the recipe says so.
4. **You cook hands free.** Say "next", ask "how much ghee?" in any language, start a timer. She speaks first, then the guide.
5. **You call her.** What she didn't cover is on a list. Ask on the call, or open her link again and Andaaz asks her. Her answers go into the recipe.
6. **You send the family a video.** Pick something she said, add a photo of your dish, and it makes a short clip of her voice with the words lighting up. It is made on your phone, and the photo is not uploaded.

## She said it, or it isn't there

A language model will happily invent an amount. In testing it once wrote "for 3 people" when nobody had said so. So nothing is trusted until it is found in her recording:

- Saaras v4 gives the time of **every word**. A quote is matched to those words in code, and only then gets a play button.
- **Prism reads her words for every amount** and must agree that she said it. If the wrong clip was picked, her other recordings are tried. If nobody said it, the amount is removed and goes on the list to ask her.
- In the kitchen, "Mummy said" is only used when Prism agrees that her words say it *and* answer the question. "Don't burn it" is no help once the garlic is burning, so that gets general advice, clearly marked as not hers.
- Before asking her anything, Prism checks that she hasn't already told us.

## Where Sarvam is used

| Product | What it does here |
| --- | --- |
| **Saaras v4** | Hears her in 11 languages with word timings; hears the cook in any language and returns English |
| **Sarvam 105B** | Finds the most important gap, asks in her language, writes the recipe, answers in the kitchen |
| **Sarvam Prism** | Checks amounts, claims and repeated questions; tells "next" from a question from the television |
| **Bulbul v4 Flash** | The voice that asks her, in her language, and the guide in your kitchen |

A full recipe costs about 4 credits by Sarvam's published prices.

## Run it

You need Node 20 or newer and a [Sarvam key](https://indus.sarvam.ai/key-management). There is nothing to install.

```
cp .env.example .env     # paste your key into it
npm start                # http://localhost:5180
npm test                 # the whole journey with a stand-in for Sarvam, no credits
npm run sample           # the whole journey with real calls, about 6 credits
```

## Put it online

`npm run deploy` puts the same code on Cloudflare, then `npm run site-key` copies the key from your `.env` into Cloudflare's secret store. The spending limit is in `wrangler.jsonc`: 150 credits in total, 50 a day, plus a daily allowance per visitor. The cost of each call is set aside before it is sent.

## Privacy

- Her recordings are stored with the recipe, because playing them back is the point. Her page says so before she starts.
- Anyone with a recipe's link can open it. Links hold a random 16-character id. Only her link can add recordings, and only the person who made the recipe can delete it. Deleting removes the recordings too.
- Speech is sent to Sarvam to be turned into text. The kitchen microphone is on only in cooking mode, and those clips are not stored.
- Her phone number stays on your phone.

## Honest limits

- The sample's mother is an AI voice, made by `scripts/make-sample.js`. It has been tested with generated speech and added noise. Real kitchens and accents will be harder.
- The words on her page were written for all 11 languages but have not all been checked by native speakers.
- General cooking advice comes from a language model. Use your own judgement about food safety.

## Code map

- `lib/api.js` is the whole API, shared by `server.js` (your computer) and `worker/index.js` (Cloudflare)
- `lib/match.js` finds the second she said something, `lib/recipe.js` checks the recipe against it
- `lib/prompts.js` holds the prompts, `lib/sarvam.js` the Sarvam calls, `lib/budget.js` the spending limit
- `public/js/talk.js` is her page, `cook.js` the recipe and kitchen, `audio.js` tells speech from a noisy cooker

MIT licensed. `public/vendor/mp4-muxer.js` is by Vanilagy, also MIT.
