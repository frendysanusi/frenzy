# Frenzy: product requirements

Made by frennn. Last updated 7 December 2026.

## What it is

A web lobby of short 3D multiplayer games for a small group of close people: a crush and best friends, up to 5 players. One person opens a room, shares a link, and everyone plays from their phone. A player on their own can play against bots.

## Why

The goal is bonding and shared memories, so the games are an excuse to laugh and talk together. Most party games online are built for larger groups or for a keyboard. Frenzy is built for a handful of people on phones.

## Who it is for

- Groups of 2 to 5 who already know each other.
- One person alone, practising or waiting for friends, playing against bots.
- Playing together in one place or on a call.
- On phones first; laptops also work.
- Indonesian speakers by default, with English available.

## Principles

1. **Easy to start.** Enter a name, share a link, play. No install and no sign-up.
2. **Few rules.** A game is explained in three short steps and learned in the first round.
3. **Short rounds.** About 4 minutes, so losing never stings and "one more" is easy.
4. **Works with 2.** Every game must be fun with two players.
5. **Phone-first.** Everything is usable with one thumb on a small screen.

## Top priorities

This is a game, so three qualities come before features. When they conflict with anything else, they win.

1. **Latency.** Your own actions respond instantly; other players look smooth.
2. **Speed.** The lobby and each game load quickly on a phone, and games run at a steady frame rate.
3. **Availability.** The room is there when the group wants to play, and a dropped connection does not end the game.

Targets, to be confirmed by measuring on real phones:

| Quality | Target |
|---|---|
| Your own input shows on screen | Same frame, without waiting for the server |
| Round trip to the server from Indonesia | Under 80 ms on a good connection |
| Lobby usable after opening the link, on 4G | Under 2 seconds |
| Game playable after the host presses start, on 4G | Under 5 seconds |
| Frame rate on a mid-range phone | 60 frames per second, never below 30 |
| First player of the evening | No wait for a sleeping server |
| A dropped player | Back in the same game within 30 seconds, automatically |

## What a session looks like

1. The host opens Frenzy and enters a name.
2. The host shares the room link.
3. Friends open the link, enter a name, and appear in the room.
4. Everyone votes for a game; the host starts one.
5. They play a round, see the result, and return to the lobby.

## Group size rules

- **A room holds at most 5 people.** A sixth person cannot join.
- **A game's maximum is a hard limit.** People and bots together never exceed it. If the group is too big for a game, that game cannot be started.
- **Bots fill empty seats.** When the group is below a game's minimum, or leaves a team incomplete, bots take the missing seats, as long as the total stays within the game's maximum.
- **Solo play is allowed.** One person can start any game; bots take every other seat the game needs.
- **The host can add bots and set their level.** From the number a game needs up to its free seats, as long as teams stay complete. Each bot is Santai, Biasa or Jago (easy, normal, hard). A level changes how a bot plays, never its speed or weight.

Example: a game played in pairs with a maximum of 4. Two or four people play as they are. One or three people play with one bot. Five people cannot play it, because completing the pairs would need six seats.

## Requirements

### Lobby

| # | Requirement | Status |
|---|---|---|
| L1 | List the games with name, player range, length, a one-line description and status | Done |
| L2 | Show how to play each game in up to three steps | Done |
| L3 | Account settings: name, theme (system, light, dark), language (Indonesian, English) | Done |
| L4 | Indonesian by default; all interface text in both languages | Done |
| L5 | Say how many bots will join a game for the current group | Done |
| L6 | Dim a game the group is too big for, and say its limit | Done |
| L7 | Vote for a game | Done |
| L8 | A room link that puts everyone who opens it in the same room, up to 5 people | Done |
| L9 | Show who is in the room; group size comes from who joined | Done |
| L10 | Votes are shared across the room | Done |
| L11 | The host starts a game and everyone enters it together, with bots seated | Done |
| L12 | A player who drops can rejoin the same room and game | Done; a returning player coasts while away |

### Every game

The games are Oshikura, Mikoshi and Spot the Difference (see below). Each game must meet these:

- 1 to 5 people, about 4 minutes, with bots making up the minimum the game needs.
- 3D, with touch controls on phones and keyboard controls on laptops.
- Follows the group size rules above. Every game needs a bot, since anyone can play solo.
- The server decides the game state; phones only send inputs, so players cannot drift out of sync or cheat.
- Meets the targets under Top priorities on a mid-range phone over mobile data from Indonesia.
- Shows each player their connection quality, so lag is not mistaken for a bug.
- Ends on a result screen, then returns everyone to the lobby.

### Privacy

No personal data beyond a display name, which stays in the browser.

## Out of scope for now

- Accounts, passwords and profiles.
- Public rooms, matchmaking and playing with strangers.
- Chat, voice and video: players are together or already on a call.
- A recap card and saved keepsakes. These come after the first two games work.

## How we know it works

- A group goes from opening the link to playing in under a minute.
- Nobody needs the rules explained twice.
- The group plays more than one round without being asked.

### Oshikura

A sumo of spinning tops. Everyone is a daruma doll riding a top on a floating ring. Hold the charge button to wind up and let go to launch: a hard hit sends the other reeling, far. Hold the guard button to dig in: a charge into a guard is thrown back. The guard runs down, so it has to be timed. Each of the three rounds is on a different ring, each harder: a still ring, a spinning drum with three bumpers that flings everyone outward, and a dish that tilts further and further. Every ring also shrinks. Named after *oshikura manjū*, a Japanese children's pushing game.

- 2 to 5 players; one person alone plays a bot.
- Three rounds of up to 60 seconds. Each round you score one point for every player you outlasted; the highest total wins.
- Phone: drag anywhere to steer, hold and release the charge button, hold the guard button. Laptop: arrow keys or WASD, hold and release Space to charge, hold E to guard.
- Portrait on phones; laptops and landscape also fit.

Not built yet: sound, and something to do after being knocked out.

### Mikoshi

A *kenka matsuri*, a fighting festival. Everyone in the room is a fox carrying one portable shrine, racing a rival shrine carried by tanuki (bots), down a festival street at sunset, while an oni chases both.

- 1 to 5 players on one shrine; the host may add bot carriers. The host also sets the rival's level.
- The shrine moves by the average of everyone's steering. Pulling apart, knocks and rams tilt it; at full tilt it drops for a moment.
- Tap "Wasshoi!" within about half a second of each other for a burst of speed. Hold it together to brace for an earthquake.
- The street has mud (very slow), water (slippery), rocks, deer that cross, and earthquakes.
- Gift boxes give one power at a time, used by any carrier: a firework or a mochi trap, thrown by pulling the power button back like a sling and letting go, so it lands where it was aimed; a charm that blocks a hit; or salt that throws the oni back. The rival uses them too, and the shrine that is behind gets better ones.
- First to the gate wins the stage. A shrine the oni catches loses it. The score is stages won.
- The street forks around islands: one branch has a gift box, the other a fast strip. Following in the other shrine's wake gives a tow, so being behind is not the end.
- Three stages, each a different place and harder than the one before:
  1. **Festival Street** at sunset: wide and gentle, rocks and a little mud, one fork.
  2. **Deer Forest** after rain: deer crossing, puddles, tighter bends, two forks, one earthquake.
  3. **Mountain Pass** at night: narrow and sharp, boulders rolling down against the race, three forks, three earthquakes, the fastest oni.

Not built yet: a two-human-team mode for four or five players, a bridge with no walls, and more powers.

## Open questions

1. **Which game to build third**, and whether the pairs format (teams of two) gets a game.

### Spot the Difference

Two copies of a miniature 3D city, side by side or stacked, seen through one camera. Ten things differ between them. Shown as "Cari Bedanya" in Indonesian.

- For 1 to 5 people, each for themselves. No bots.
- The city is modelled on Jakarta: a street grid of about twenty blocks with towers, old-town shops, parks, cafés, markets, kampung houses, car parks and a harbour, and roughly 400 things in all, down to chairs, rooftop tanks and people.
- Drag to turn the view all the way round; pinch or use the wheel to zoom toward a spot; two fingers or WASD slide the view. The view glides to where it is sent.
- Tap a difference in either copy. The first to tap it takes its points and it is marked for everyone. A wrong tap stops that player's taps for 2 seconds.
- Kinds and points: missing 1, colour 2, size 3, turned 3, moved 3, and 2 more on a small thing. The value shows only once it is found.
- Five stages of 90 seconds, each harder: more differences on small things, and more of them slight (a near shade, a little bigger, barely moved). The stages are Kota Tua, Monas, Bundaran HI, Sunda Kelapa and Pasar Malam. How hard a stage is is never shown.
- A stage is not meant to be finished: the clock is expected to run out first.
- In the last 15 seconds the clock turns red, a count is shown and it ticks aloud.
- When time runs out, the view goes to each difference nobody found, close, and rings it, before the standings appear.
- The standings so far are shown after every stage, and the final result after the fifth.
- There is no music. Sounds mark a stage starting, a find (your own and someone else's differ), a wrong tap, the last seconds, time running out, and each missed difference being shown.
- Not built yet: teams, more than five players, hints.
