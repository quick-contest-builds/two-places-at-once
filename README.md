# Two Places at Once

**Turns a fest's sign-up sheet into a timetable that people can actually attend.**

![The sample fest being untangled: 144 of 420 people needed in two places at once goes down to 29](docs/untangle.gif)

### [▶ Try it now](https://quick-contest-builds.github.io/two-places-at-once/) &nbsp;·&nbsp; [Watch the 2-minute demo](https://quick-contest-builds.github.io/two-places-at-once/docs/demo.mp4) &nbsp;·&nbsp; Cosmo Hacks 2026, College/University division

## 137 people double-booked by eye. 28 with this.

| The same fest (420 people, 34 events), planned four ways | People double-booked |
|---|---:|
| Next free place, down the list | 203 |
| Spread out by eye, similar events kept apart | 137 |
| Careful spreadsheet of who shares what | 49 |
| **Two Places at Once** | **28** |
| **... with early and late turns** | **21** |

Middle result over 30 made-up test fests. It had the lowest count in **all 30**. The by-hand rows are fixed rules that act like a careful organiser. Run it yourself: `npm run bench` ([code](bench/bench.js)).

## The problem

Every college fest and school sports day has the same week. The sign-up form closes with hundreds of names, a few student volunteers write the timetable by eye, and nobody can see who picked both the debate and the solo dance. They find out on the day, when the debate starts with a speaker missing.

**This is for that student committee.** Paste the sheet you already have and get a timetable back in seconds.

## What it does

- **Reads your sheet as it is.** Google Form export, one row per sign-up, or a grid of ticks. It finds the columns itself. ([read.js](src/read.js))
- **Untangles it.** It compares hundreds of thousands of timetables in your browser, and respects event lengths, rooms, walking time and anything you pin. ([plan.js](src/plan.js))
- **Shows the tangle.** Every person is a thread, and every red arch is someone needed in two places at once. Watch the arches fall. ([view.js](src/view.js))
- **Dares you to beat it.** Press or drag any event, and each free slot shows what the total would become. ([app.js](src/app.js))
- **Gives early and late turns.** In events where people go one by one, going first in one and last in the other saves both. ([giveTurns](src/plan.js))
- **Names who still loses out**, with a message ready to send them.
- **Plans around rain.** Lose a stage at 1 pm and, in the test fests, a quick fix leaves 41 people double-booked. This leaves 30 and moves only 3 events.
- **Tells you what would help.** Another room, a longer day or shorter events, each tried as a full timetable.
- **Hands it out.** A group message, a spreadsheet, a printout, and a calendar file for each person.

**Private by design.** No account and no server, and the page's own [security policy](index.html) blocks it from sending anything anywhere.

## Against the five judging points

| | What to look at |
|---|---|
| **Creativity** | A timetable you can see as cloth: the clash is a red arch, and a good plan lies flat. The live untangling uses the plans the search really passes through. [view.js](src/view.js) |
| **Functionality** | Works from a pasted sheet to a finished timetable, on a laptop and on a phone, where it shows one day at a time with time running down. Every feature above is in the live page. [app.js](src/app.js) |
| **Technical implementation** | Simulated annealing over plain number arrays in a web worker, about 830,000 timetables compared in seconds. 26 tests, including one that checks the search against **every possible timetable** on small fests. [plan.js](src/plan.js), [tests](test/plan.test.js) |
| **Impact and theme fit** | One real group, the student committee, and one job it does every term. Measured in people who no longer have to give up something they signed up for. [bench.js](bench/bench.js) |
| **Presentation** | This page, the [demo](docs/demo.mp4), and one command that repeats every number here: `npm run check` |

## Run it

```bash
git clone https://github.com/quick-contest-builds/two-places-at-once
cd two-places-at-once
npm start        # then open http://localhost:8080
npm run check    # the 26 tests, then the table above (about two minutes)
```

Nothing to install and no build step. It needs Node 20 or newer for the tests, and Python 3 for `npm start`.

## How it works

1. **Count.** Someone is double-booked when two of their events overlap on the same day, with the walk between places added.
2. **Search.** Start from the plan on the page. Move one event or trade two, and recount only the people it touches. Keep what helps. Early on, also keep some changes that hurt, less and less often, so it doesn't settle for the first dead end.
3. **Prefer fixable clashes.** Between two equal plans it takes the one where an early or late turn can still save someone's day.
4. **Hand out turns.** Each one-by-one event is cut into equal turns, and a matching step gives the scarce early and late ones to the people who need them. Every person counted as helped is [checked again by a test](test/plan.test.js).
5. **Replan on the day.** What already started is frozen, and every moved event has a price, so the timetable people already know mostly survives.
6. **Draw.** All threads share one three.js mesh that is rebuilt while the events glide.

An idea that didn't earn its place was dropped: replanning when an event runs late saved one person out of 36 over simply pushing the rest back, so it isn't here.

## What's next

- **A real fest.** So far it has been tested on made-up ones. The next step is a real committee's sheet, side by side with the timetable they published.
- **More ways in.** It reads pasted cells and CSV files today. Excel files and a direct link to the form come next.

## How AI was used

Built with Claude, an AI assistant. The student set the goal and the bar, rejected an earlier project because its job could be done by eye, tried this one and sent it back for more. Claude wrote the code, the tests and this text. The tool itself contains no AI: it is a search you can read in [one file](src/plan.js).

## Credits

[three.js](https://threejs.org) ([MIT](vendor/three.LICENSE.txt)), kept in `vendor/`. Anek Latin by Ek Type ([SIL Open Font License](fonts/OFL.txt)). The sample fest and every name in it are made up. Everything else was made during the Cosmo Hacks build window.
