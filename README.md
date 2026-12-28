# Business Sahayak

Say what you're stuck on, and Mira, a voice agent, calls you and works through it with you.

**[Try the live page](https://ekatra-on-call-production.up.railway.app)** · **[Watch the 2-minute demo](https://drive.google.com/file/d/1p2pA7vvVVIW16Y_vyPeXYjBKV5XoRRUb/view?usp=drivesdk)**

**Status:** built from 25 December 2026 for the Sarvam Year-End Hackathon, in the "Learn a New Skill" track. On 26 December, Mira rang a real phone from our page and talked a tiffin price question through in Hindi. Abheejit played the owner. The WhatsApp part is written and tested, but not connected yet.

## The problem

A small-business owner goes to a workshop on AI tools, and it all makes sense in the room. Two days later a customer asks for a price on WhatsApp. The owner wants to use what they learned, gets stuck on the second step, and has nobody to ask. So they go back to the old way.

Another video or a long chat reply doesn't help much when your hands are busy and the instructions are in your second language. Talking it through with someone does.

## Who it's for

Owners of small businesses in India who have just learned about an AI tool and want to use it in their own work. They have a phone and WhatsApp, and they would rather talk than type.

## How it works

1. **Problem:** on our page, the owner says or types what they're stuck on. Saaras writes it down and picks up the language. Gemma can then put it in one line for Mira, which the owner can fix or swap back for their own words.
2. **Call:** they enter their mobile number, and Mira rings them, already knowing the problem. They can also talk in the browser instead.
3. **One step at a time:** Mira asks one question at a time and waits while they try.

WhatsApp comes next, and will take the place of the page:

```text
WhatsApp: what are you stuck on? ──> when should Mira call? ──> Mira rings at that time
    ^                                                                      │
    └── "Did that sort it out?" <── the steps, in the owner's language <───┘
```

The owner picks "Call me now", "In 1 hour" or writes a time, like "शाम 6 बजे". If they don't pick up, WhatsApp asks for another time. If they ring Mira themselves, their steps can come back on WhatsApp too. A check-in a few days later is planned.

Mira rings only when someone asks. The page tells people to enter only their own number, but nothing checks that yet, so the server allows few calls.

Our first example is the price question above: by the end of the call, the owner has written a clear reply themselves and knows how to do it again.

## What works today, and what's planned

| Part | State |
| --- | --- |
| "Say it instead": the owner speaks the problem, and Saaras writes it down | Works on the live page |
| "Put it in one line": Gemma shortens a rambling problem for Mira | Works on the live page, tried with typed Hindi and Marathi. After a voice note it runs by itself, which is tested only against a stand-in |
| "Call my phone": Mira rings the owner and already knows the problem | Works, with real calls in Hindi |
| Server that keeps the Sarvam key private and limits the calls | Works |
| Call in the browser, with a live transcript | Built and tested against a stand-in |
| WhatsApp asks for the problem and a time, and Mira rings then | Built and tested against a stand-in, not connected |
| Steps on WhatsApp after the call, and "Did that sort it out?" | Built and tested against a stand-in, not connected |
| WhatsApp through MicroLearn, the course app that owns our number | Both sides are built, and they work together in a test with stand-ins. Not switched on yet |
| Calls in Marathi, Gujarati and English | Allowed by the page, not tried on a real call |
| Check that a number belongs to the person who typed it | Planned |
| Check-in a few days later | Planned |

## Sarvam products

| Product | What it does here | Where in the code | State |
| --- | --- | --- | --- |
| Voice Agents | Runs Mira. Our server asks Sarvam to ring the owner, or the page opens the call with Sarvam's web SDK | `callPhone` and `startCall` in `server/sarvam.js`, `public/call.js` | Real phone calls made |
| Saaras v4 | Turns the owner's voice into text and detects the language | `transcribe` in `server/sarvam.js` | Works on the live page |
| Token Factory, with Gemma 4 | Puts the owner's problem in one line, reads the time they want a call, and writes the steps after it | `understand`, `readTime` and `sumUp` in `server/sarvam.js` | The one line works on the live page. The rest runs once WhatsApp is connected |

## Set it up

You need [Node.js](https://nodejs.org) 20.12 or newer, and a Sarvam account with Voice Agents.

1. Clone this repo and install its one dependency, Sarvam's SDK:

   ```sh
   npm install
   ```

2. Set up the voice agent by following [agent/README.md](agent/README.md).

3. Copy the example settings, then fill in your key and the agent's three ids. The file says where to find each one:

   ```sh
   cp .env.example .env
   ```

4. Start the server and open http://localhost:3000:

   ```sh
   npm start
   ```

5. Write a problem and tap **Start call**. This works without WhatsApp.

With only `SARVAM_API_KEY` set, you can already tap **Say it instead** and see your words written down, then put in one line. If Sarvam refuses with a 403, the Voice Agents key doesn't cover speech and text models: create a second key and set it as `SARVAM_MODELS_API_KEY`.

To try it on a phone, the page has to be served over https, because phones allow the microphone only there. When you host it, set `TRUST_PROXY_HOPS` to the number of proxies your provider uses, which is 2 on Railway. Otherwise all visitors share one hourly limit. Run the tests with `npm test`. They need no key and make no calls.

### Let owners ask for a phone call

Connect or rent a number in Sarvam, then fill in the "Call my phone" part of `.env`. The page shows the box only when all three settings are there. Each call costs money and rings a real phone. Nothing checks that a number belongs to the person who typed it, so keep the limits low.

### Add WhatsApp

With "Call my phone" set up as well, WhatsApp asks for a time and Mira rings. Without it, WhatsApp sends a link to the call page instead.

If the number is your own:

1. In your Meta app, open **WhatsApp > API Setup**. Use the test number, and add your own phones to its list of recipients.
2. Put this app on an https address, because Meta sends messages only there.
3. Fill in the WhatsApp part of `.env`, and restart the server.
4. In the app's WhatsApp **Configuration**, set the callback URL to `https://your-address/webhooks/whatsapp`, type your verify token, and subscribe to **messages**.
5. Send "hi" from one of the listed phones.

If a message doesn't arrive, the server's log gives WhatsApp's reason. With a test number it's often 131030: that phone isn't on the list from step 1.

If the number belongs to another app of yours, as ours does to MicroLearn, that app passes messages on. Set `PUBLIC_URL`, `MICROLEARN_URL` and `MICROLEARN_SECRET`, and see [How another app passes messages on](#how-another-app-passes-messages-on).

A booked call is lost when the server restarts, unless `DATA_FILE` points to a disk that stays.

To send steps to people who ring Mira's number, add a webhook in Sarvam for that number's deployment, with the address `https://your-address/webhooks/mira-line`. Put its signing secret in `SARVAM_LINE_WEBHOOK_SECRET`.

We only answer people who write first, so no message template is needed. WhatsApp allows these replies for 24 hours after a person's last message. The later check-in will need an approved template.

## How the call page works

```text
phone browser ── "start a call" ──> our server ── adds the key ──> Sarvam
      │                                                              │
      │ <───────────── a call address that works once ───────────────┘
      │
      └──────────────── the owner's voice, directly ───────────────> Sarvam
```

The browser never gets the key. The server always uses the agent named in its own settings, whatever the browser asks for. It stops handing out calls after a daily limit and an hourly limit per visitor, which you can set in `.env`.

An owner who comes from WhatsApp opens a private link that lasts a day. When their call ends, the page sends the transcript to our server, Gemma turns it into a short list of steps, and WhatsApp delivers it.

## How another app passes messages on

The app that owns the WhatsApp number sends us each message that's meant for Mira, and we send every answer back through it.

| | To us | From us |
| --- | --- | --- |
| Address | `POST {PUBLIC_URL}/webhooks/microlearn` | `POST {MICROLEARN_URL}/api/public/sahayak/send` |
| Body | `id`, `from`, `type`, `text`, `replyId`, `name` | `to`, `payload`, `content`, `awaitsReply` |
| Answer | 200 at once. Our reply comes separately | 200 once WhatsApp has the message |

- `id` is WhatsApp's own message id, so a repeat is ignored. `from` and `to` are digits with the country code. `replyId` is the id of a tapped button.
- `payload` is the message in WhatsApp's format, without the recipient. `content` is the same message as plain text, for a chat history.
- Ours are the taps whose `replyId` starts with `mira:`, the words "MIRA" and "call me", and whatever someone writes after a message of ours with `awaitsReply: true`. That lasts until our next message, or 30 minutes. A tap on any other button, or a word that belongs to the other app, isn't for us and ends the wait. Pass on STOP too, for 24 hours after someone last talked to Mira, because their call can be booked for the next day.
- Both directions are signed with the shared secret. `X-Sahayak-Timestamp` is the time in seconds, and `X-Sahayak-Signature` is `sha256=` and the hex HMAC-SHA256 of `<timestamp>.<raw body>`. Refuse anything more than five minutes old.

`test/loop.test.js` plays the other app, from the first message to the last.

## Privacy

- This repo has no real participants' data. We test with our own phones.
- Our server has no database. It keeps an owner's phone number, first name, problem and booked call for up to a day after their last message, so that Mira can ring and we can send the steps. That's in memory, or in one file if `DATA_FILE` is set. Sending STOP deletes the name and the problem at once, and cancels the call. The number stays in the daily message count until the day is over.
- The call transcript is used to write the summary, and our server doesn't keep it.
- Sarvam processes the voice note, the messages and the call, and may keep records of them. For a call in the browser we give it a random id, never the owner's phone number. For a phone call it gets the number, because it has to ring it. Our server keeps that number in memory for up to a day, only to limit calls. WhatsApp messages go through Meta.

## What came before the hackathon

Ekatra already teaches short courses on WhatsApp, and built [Ekatra Offline](https://github.com/ekatraone/ekatra-offline-hackathon) for another hackathon in autumn 2026. We read that code before writing parts of this. The code here was written for this project from 25 December 2026, with Claude Code, except for one adapted file.

| Taken from earlier work | How it's used here |
| --- | --- |
| WhatsApp formatting, from [ekatra-platform-base](https://github.com/ekatraone/ekatra-platform-base) (MIT) | Adapted in `server/format.js` |
| Buttons to answer with, and ignoring a second tap | The idea only, for "Did that sort it out?" |
| Handling one message at a time for each person, and logging why WhatsApp failed | The idea only |
| Railway puts two proxies in front of an app | A lesson from running the earlier project |

The page, the voice agent, the phone calls, the voice notes and everything that uses Sarvam are new.

## Team

Abheejit Khandagale, [Ekatra](https://github.com/ekatraone). Teammates to be added.
