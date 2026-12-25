# Ekatra on Call

A WhatsApp tip after a workshop, and a voice helper for when you're stuck.

**Status:** started on 25 December 2026 for the Sarvam Year-End Hackathon, in the "Learn a New Skill" track. The call page and its server are written. A real call hasn't been made yet, because the voice agent still has to be set up.

## The problem

A small-business owner goes to a workshop on AI tools, and it all makes sense in the room. Two days later a customer asks for a price on WhatsApp. The owner wants to use what they learned, gets stuck on the second step, and has nobody to ask. So they go back to the old way.

Another video or a long chat reply doesn't help much when your hands are busy and the instructions are in your second language. Talking it through with someone does.

## Who it's for

Owners of small businesses in India who have just learned about an AI tool and want to use it in their own work. They have a phone and WhatsApp, and they would rather talk than type.

## How it works

1. **Tip:** after a session, the owner gets one tip on WhatsApp, and a question: are you stuck on anything?
2. **Problem:** they answer by text or voice note, in their own language.
3. **Call:** they tap a button, and a voice agent walks them through the problem. It gives one step at a time and waits while they try.
4. **Summary:** WhatsApp sends them the steps they took.
5. **Check-in:** a few days later, WhatsApp asks if they're still using the tool.

The owner always starts the call. We don't ring people.

Our first example is the price question above: by the end of the call, the owner has written a clear reply themselves and knows how to do it again.

## What works today, and what's planned

| Part | State |
| --- | --- |
| Page where the owner writes the problem, picks a language and taps "Start call" | Built, tested with a stand-in for Sarvam's SDK |
| Server that keeps the Sarvam key private and limits the number of calls | Built, tested with stand-in answers from Sarvam |
| Live transcript on the page during the call | Built, tested with a stand-in for Sarvam's SDK |
| Voice agent that handles the price question | First draft of the [instructions](agent/README.md) written, not set up yet |
| A real call in Hindi | Next |
| Tip and problem on WhatsApp, by text | Planned |
| Voice notes on WhatsApp | Planned |
| Summary on WhatsApp after the call | Planned |
| Check-in a few days later | Planned |

## Sarvam products

| Product | What it does here | State |
| --- | --- | --- |
| Voice Agents | Runs the call, started from our own page with Sarvam's web SDK | In the code, waiting for its first real call |
| Saaras | Turns the owner's voice note into text | Planned |
| Token Factory, with Gemma 4 | Sums up the problem before the call, and the steps after it | Planned |

## Set it up

You need [Node.js](https://nodejs.org) 20.12 or newer, and a Sarvam account with Voice Agents.

1. Clone this repo and install its one dependency, Sarvam's SDK:

   ```sh
   npm install
   ```

2. Set up the voice agent by following [agent/README.md](agent/README.md).

3. Copy the example settings, then fill in your key and the agent's three ids:

   ```sh
   cp .env.example .env
   ```

4. Start the server and open http://localhost:3000:

   ```sh
   npm start
   ```

5. Write a problem and tap **Start call**. This works without WhatsApp.

To try it on a phone, the page has to be served over https, because phones allow the microphone only there. Run the tests with `npm test`. They need no key and make no calls.

## How the call page works

```text
phone browser ── "start a call" ──> our server ── adds the key ──> Sarvam
      │                                                              │
      │ <───────────── a call address that works once ───────────────┘
      │
      └──────────────── the owner's voice, directly ───────────────> Sarvam
```

The browser never gets the key. The server always uses the agent named in its own settings, whatever the browser asks for. It stops handing out calls after a daily limit and an hourly limit per visitor, which you can set in `.env`.

## Privacy

- This repo has no real participants' data. We test with our own phones.
- Our server doesn't store what the owner writes or says. The page shows the transcript, and it's gone when the page closes.
- Sarvam processes the call and may keep a record of it in the agent's dashboard. Each call has a random id, not a phone number or an email address.

## Team

Abheejit Khandagale, [Ekatra](https://github.com/ekatraone). Teammates to be added.
