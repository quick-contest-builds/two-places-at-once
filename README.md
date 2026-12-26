# Two Places at Once

**Turns a fest's sign-up sheet into a timetable that people can actually attend.**

![The sample fest being untangled: 144 of 420 people needed in two places at once goes down to 31](docs/untangle.gif)

*One sample fest with 420 made-up people: **144** double-booked when it is planned by eye, **31** with the app.*

### [▶ Open the app in your browser](https://quick-contest-builds.github.io/two-places-at-once/app/) &nbsp;·&nbsp; [Installation page](https://quick-contest-builds.github.io/two-places-at-once/) &nbsp;·&nbsp; [Watch the demo](https://quick-contest-builds.github.io/two-places-at-once/docs/demo.mp4) &nbsp;·&nbsp; Cosmo Hacks 2026, College/University division

**The app is the project: the timetable, a box where you type a change, Who still clashes, What would help, Lost a place, Send it out and Fest day.** The installation page only puts it on your phone or laptop. It is the same app in the browser and installed; installing adds its own icon and window, and it opens with no signal.

## Tested on 30 more fests: 137 double-booked by eye, 27 with this.

| How the fest is planned | People double-booked, middle of 30 fests |
|---|---:|
| Next free place, down the list | 203 |
| Spread out by eye, similar events kept apart | 137 |
| Careful spreadsheet of who shares what | 49 |
| **Two Places at Once** | **27** |
| **... with early and late turns** | **21** |

Each test fest is made up, with 420 people and 34 events. The app had the lowest count in **all 30**. "By eye" is a fixed rule in the code that stands in for a careful organiser: it spreads the events over the days and keeps similar ones from running together. It is not a real organiser's timetable. The spreadsheet row is a fixed rule too. Run it yourself: `npm run bench` repeats the sample and all 30 ([code](bench/bench.js)).

## Need a change? Type it.

![The sample fest after typing: short film on Saturday evening. 2 events moved, and 37 people are now in two places at once instead of 31](docs/ask.webp)

*The fest the app opens with. Press **Untangle it**, then type **short film on Saturday evening**.*

**It says what a change costs in people before anyone is told: 6 more here.** Press **Move more events to cut clashes** and it finds a bigger reshuffle that keeps the request and brings the count back to about 30 (26 to 33 over 48 tries). Works while planning and on the day itself, with no signal and no AI. One press undoes it.

## The problem

Every college fest and school sports day has the same week. The sign-up form closes with hundreds of names, a few student volunteers write the timetable by eye, and nobody can see who picked both the debate and the solo dance. They find out on the day, when the debate starts with a speaker missing.

**This is for that student committee.** Paste the sheet you already have and get a timetable back in seconds.

## What it does

- **Reads your sheet as it is.** Google Form export, one row per sign-up, or a grid of ticks. It finds the columns itself. ([read.js](src/read.js))
- **Untangles it.** It compares hundreds of thousands of timetables in your browser, and respects event lengths, rooms, walking time and anything you pin. ([plan.js](src/plan.js))
- **Shows the tangle.** Every person is a thread, and every red arch is someone needed in two places at once. Watch the arches fall. ([view.js](src/view.js))
- **Takes requests in plain words.** Type "short film on Saturday evening" or "open air is closed for the rest of the day". It shows what it understood, asks back when it isn't sure, plans again while moving little else, and says the cost in people. One press undoes it. This runs on the device, with no AI. ([ask.js](src/ask.js))
- **Can call an AI for messy requests, if you want.** One sign-in, no key to paste, and a "Why sign in?" that says what is sent. The AI only puts your words more simply; the planner still does the planning. ([ai.js](src/ai.js))
- **Dares you to beat it.** Press or drag any event, and each free slot shows what the total would become. ([app.js](src/app.js))
- **Gives early and late turns.** In events where people go one by one, going first in one and last in the other saves both. ([giveTurns](src/plan.js))
- **Names who still loses out**, with a message ready to send them.
- **Plans around rain.** Lose a stage at 1 pm on the first day, and a quick fix leaves 42 people double-booked. This leaves 31 and moves only 3 events (middle result over the test fests).
- **Tells you what would help.** Another room, a longer day or shorter events, each tried as a full timetable.
- **Runs the day.** The fest day screen shows what is on now and next in every place, with the names to call, who asked for an early or late turn, and a tick for each person who turns up. ([day.js](src/day.js))
- **Is a real app.** It installs with its own icon on Android, iPhone and laptops, keeps as many fests as you like on the device, and works with no signal. ([sw.js](sw.js))
- **Hands it out.** A group message, a spreadsheet, a printout, and a calendar file for each person.

**Private by design.** No account needed, no server of ours, and the sign-up sheet never leaves the device. The page's own [security policy](app/index.html) lets it reach one address only, the optional AI, and only after you connect it and press the button. Names from the sheet that it spots in your words are swapped for "Person 1" first.

## Against the five judging points

| | What to look at |
|---|---|
| **Creativity** | A timetable you can see as cloth: the clash is a red arch, and a good plan lies flat. The live untangling uses the plans the search really passes through. [view.js](src/view.js) |
| **Functionality** | Goes from a pasted sheet to a finished timetable, to last-minute changes typed in plain words, to running the day, on a laptop or a phone, online or off. Every feature above is in the live app. [app.js](src/app.js) |
| **Technical implementation** | Simulated annealing over plain number arrays in a web worker, about 830,000 timetables compared in seconds. Typed requests are read by a small grammar that needs no internet. 60 tests, including one that checks the search against **every possible timetable** on small fests. [plan.js](src/plan.js), [ask.js](src/ask.js), [tests](test/plan.test.js) |
| **Impact and theme fit** | One real group, the student committee, and one job it does every term. Measured in people who no longer have to give up something they signed up for. [bench.js](bench/bench.js) |
| **Presentation** | This page, a [demo film](docs/demo.mp4) that follows one double-booked student through a hand-drawn cartoon and then the app itself in seven steps, an [installation page](https://quick-contest-builds.github.io/two-places-at-once/), and one command that repeats every number here: `npm run check` |

## Run it

```bash
git clone https://github.com/quick-contest-builds/two-places-at-once
cd two-places-at-once
npm start        # then open http://localhost:8080/app/
npm run check    # the 60 tests, then the table above (about two minutes)
```

Nothing to install and no build step. It needs Node 20 or newer for the tests, and Python 3 for `npm start`.

## How it works

1. **Count.** Someone is double-booked when two of their events overlap on the same day, with the walk between places added.
2. **Search.** Start from the plan on the page. Move one event or trade two, and recount only the people it touches. Keep what helps. Early on, also keep some changes that hurt, less and less often, so it doesn't settle for the first dead end.
3. **Prefer fixable clashes.** Between two equal plans it takes the one where an early or late turn can still save someone's day.
4. **Hand out turns.** Each one-by-one event is cut into equal turns, and a matching step gives the scarce early and late ones to the people who need them. Every person counted as helped is [checked again by a test](test/plan.test.js).
5. **Replan on the day.** What already started is frozen, and every moved event has a price, so the timetable people already know mostly survives.
6. **Listen.** A typed request is turned into plain rules (this event, that day, not before 5 pm), shown back in words, and kept while the search runs again with a price on every move.
7. **Draw.** All threads share one three.js mesh that is rebuilt while the events glide.

An idea that didn't earn its place was dropped: replanning when an event runs late saved one person out of 36 over simply pushing the rest back, so it isn't here.

## What's next

- **A real fest.** So far it has been tested on made-up ones. The next step is a real committee's sheet, side by side with the timetable they published.
- **Real phones.** The app has been checked live in a browser. Installing it and signing in to connect an AI have been checked in code and with stand-in answers, and a round on real devices comes next.
- **More ways to say it.** It read about three in four of 190 test requests right the first time, and the misses taught it more. Every committee talks differently, so real requests will teach it the rest.
- **More ways in.** It reads pasted cells and CSV files today. Excel files and a direct link to the form come next.

## How AI was used

I made this together with Claude, an AI assistant. We used AI for the planning, code, tests, demo film and text, with my ideas and direction.

The app itself doesn't need AI. Its timetable search is ordinary code you can read in [one file](src/plan.js), and the typing box works without AI too. Connecting one, through OpenRouter, is optional and only for messy requests.

## Credits

[three.js](https://threejs.org) ([MIT](vendor/three.LICENSE.txt)), kept in `vendor/`. Anek Latin by Ek Type ([SIL Open Font License](fonts/OFL.txt)). The cartoon's lettering is Patrick Hand by Patrick Wagesreiter (same licence); its drawings, music and sounds were made for it. The sample fest and every name in it are made up. Everything else was made during the Cosmo Hacks build window.
