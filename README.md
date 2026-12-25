# Two Places at Once

**Paste your fest's sign-up sheet and get the timetable where the fewest people have to be in two places at once.**

Made for Cosmo Hacks 2026, "Tech for Student and Community Life", College/University division.

## The problem

At a college fest or a school sports day, most people sign up for more than one event. The committee gets a sheet with hundreds of names and has to turn it into a timetable. Nobody can see from that sheet that eleven people signed up for both the debate and the solo dance. They find out on the day, when the debate starts without its third speaker.

It is for one group: **the student committee that has to publish the timetable.**

## What it does

1. **Reads the sheet you already have.** Paste a Google Form export, a list with one row per sign-up, or a grid of ticks. It finds the columns, joins repeat entries and says what it left out.
2. **Untangles it.** In about three seconds it tries hundreds of thousands of timetables or more. It respects how long each event takes, which places it can use, the walk between places, and anything you lock.
3. **Shows it as cloth.** Time runs left to right, each place is a strip, each person is a thread. A red arch joins two events that one person needs to be at together. The flatter the cloth, the better the plan.
4. **Lets you try to beat it.** Press or drag an event and every free slot shows what the total would become.
5. **Says who still loses out**, by name, with a message ready to copy to them.
6. **Says what would help.** Another room, a longer day or shorter events: each is tried as a timetable of its own.
7. **Plans again when a place is lost.** Rain at 1 pm? What already happened stays, and as few later events as possible move.
8. **Goes out** as a message for the group, a spreadsheet, a print or a file.

Names never leave the device. There is no server, and the page's own security policy forbids it from contacting one.

## Does it really beat doing it by hand?

`npm run bench` builds 30 made-up fests (34 events, 420 people, 5 places, 2 days) and plans each one four ways:

| Way of planning | People double-booked, median | Lowest to highest |
|---|---|---|
| Down the list, next free place | 203 | 188 to 223 |
| Spread out by eye, similar events kept apart | 137 | 114 to 161 |
| A careful spreadsheet of how many people each pair of events shares | 49 | 37 to 58 |
| **Two Places at Once** | **29** | **21 to 40** |

It had the lowest count in all 30. The two by-hand rows are rules written to act like a sensible person, not tests with real committees.

When the open-air stage is lost at 1 pm on day one, moving the homeless events to the next free place leaves 47 people double-booked (median). Planning again leaves 32 and moves 3 events.

On tiny fests, where every possible timetable can be checked, the tests confirm that the search finds the best one.

## How it works

- **The count.** A person is double-booked when two of their events meet on the same day, with the walk between places added.
- **The search** (`src/plan.js`) is simulated annealing. It starts from the plan on the page and moves one event or trades two. It keeps a change that lowers the count, and early on it also keeps some that raise it, so it doesn't get stuck. Only the people in the events that moved are counted again, which is what makes it fast.
- **Lost places** add a cost for each event that moves, so the plan people already have mostly survives.
- **The cloth** (`src/view.js`) is three.js. All threads share one mesh that is rebuilt while events glide, so it is a handful of draw calls for hundreds of people.
- **The search runs in a web worker**, or in small slices on the page where a browser has none.

No build step and no account. The only library is three.js, kept in `vendor/`.

```
npm start      # then open http://localhost:8080
npm test       # 20 tests
npm run bench  # the table above
```

## What it can't do

- It finds a very good timetable, not a proven best one, on fests of real size.
- If more people want two things than there is time for, someone still loses out. It tells you who.
- It doesn't know about judges, equipment or set-up time unless you add that to an event's length.

## How AI was used

This project was built with Claude, an AI assistant. The student set the brief and turned down earlier versions, including one whose job could be done by eye, which is why this one had to prove its gap over planning by hand first. Claude wrote the code, the tests and this text under that direction.

## Credits

three.js (MIT, `vendor/three.LICENSE.txt`). Anek Latin typeface by Ek Type (SIL Open Font License, `fonts/OFL.txt`). The sample fest and every name in it are made up.
