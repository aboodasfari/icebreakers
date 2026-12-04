# Icebreakers

A meet-and-greet party game for events. Everyone joins on their phone and gets a penguin egg. During a timed round (5 minutes by default), the game pairs people up. Each pair finds each other by their matching colour and badge, answers a silly icebreaker question together, and takes a selfie. Every new friend helps your penguin grow, from egg to emperor.

A big screen shows the whole huddle live. At the end, the top three penguins get a podium ceremony, then everyone's photos play as a slideshow. Players can save their photos from their phone.

## What you need

- [Node.js](https://nodejs.org) 22 or newer
- [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/), which gives phones a public HTTPS link. Phone cameras only work over HTTPS. On macOS, run `brew install cloudflared`.

You don't need a Cloudflare account.

## Run it

```sh
git clone https://github.com/aboodasfari/icebreakers.git
cd icebreakers
npm install
npm run dev
```

**On a corporate network?** If the public npm registry is blocked, `npm install` uses whatever registry your npm is already set up for, so it should just work. If it fails, point npm at your company's registry first with `npm config set registry <your company registry URL>`, then run `npm install` again.

In a second terminal:

```sh
npm run tunnel
```

The tunnel prints a link like `https://something-random.trycloudflare.com`.

1. On the big screen, open that link with `/screen` on the end, for example `https://something-random.trycloudflare.com/screen`. Open it through the tunnel link, not `localhost`, because the QR code uses whatever address the screen is on.
2. Click once on the screen to turn the sound on.
3. Players scan the QR code to join.
4. Optionally press **Left / Right** to change the round length, then press **Space** to start.

## Host controls (on `/screen`)

| Key | Action |
|---|---|
| Space | Start the round, or end it early |
| R (twice) | Reset: clears all players and photos |
| M | Mute or unmute |
| F | Fullscreen |
| Left / Right | Change the round length in the lobby (15-second steps) |
| G | Switch between photos and penguins after the game |
| S | After the game, save every photo as one ZIP |

## Good to know

- **Nothing is saved.** Players and photos live only in memory. Restarting `npm run dev` or pressing Reset wipes them, so save the photos (S, or Save all in the album) and remind players to save theirs first.
- **The link changes.** Each `npm run tunnel` gives a new link, and players need the new one.
- **There's no host login.** Anyone who opens `/screen` can control the game, so keep that link to yourself.

## Try it alone

You can preview every screen with fake players, without needing a crowd:

- `http://localhost:8787/screen?dev=1`: press **B** to add 40 bots, then **Space** to start.
- `http://localhost:8787/screen?mock=lobby&n=40&dev=1`: a menu at the top jumps between every screen.

## Optional: host it on Cloudflare

To get a permanent link instead of a tunnel, deploy it as a Cloudflare Worker. This needs a free Cloudflare account:

```sh
npx wrangler login
npm run deploy
```

Wrangler sets up everything the game needs. The same rules apply: games aren't saved, and anyone with the `/screen` link can control them.

## Development

```sh
npm test
npm run typecheck
```

`PROTOCOL.md` describes how the server, phones and screen talk to each other.
