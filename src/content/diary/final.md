---
date: 2026-12-10
title: "final: someone is home"
category: hardware for people
---

## final: someone is home

a miniature apartment building with sixteen windows. each lit window is someone on my websites right now. on its twin, [bymandychen.com/someone-is-home](/someone-is-home), you can switch the lights in the real building yourself.

i presented it in class on wednesday, december 9, and everything worked 😃

[open the twin →](/someone-is-home) · [code on github →](https://github.com/MandyyChen/someone-is-home) · [the build, week by week →](#week-13)

### what it is

- **the building:** a white foam board apartment block, about 20 cm wide. sixteen apartments in a 4 × 4 grid over a lobby, 3D-printed window frames, and a black compartment behind every window so each apartment glows on its own. little 3D-printed cats and potted plants live in some of the rooms.
- **what it shows:** every open tab of mandyychen.com or bymandychen.com lights one window. when people leave, their windows go dark.
- **what you do:** nothing, at first. just being on my site turns a light on in my room. on the twin you can switch to **play** and click any window: the real light switches, and everyone else with the twin open sees it change too. after a minute and a half with no clicks, the building goes back to counting visitors.

### the demo

for the presentation i asked everyone to open my site on their phones and explore both tabs of the twin, **presence** and **play**.

in presence, the building filled up with the people in the room. in play, people didn't stop clicking. they went window to window, switching lights on and off and looking up at the building on the table to see it change. that was my favorite part: the twin turned watching into playing.

the video below is me testing click-to-light in play mode before class.

### what worked

| | status |
|---|---|
| sixteen windows across two boards, talking over uart | worked |
| live visitors lighting the windows (presence) | worked in class |
| clicks on the twin lighting the real windows (play) | worked in class |
| the twin, in sync with the building | worked in class |
| fabrication: leds in their compartments, every wire and board hidden | finished |

nothing broke, and the demo went smoothly.

### how it works

**system diagram**

```
someone opens one of my sites
   ↓  every 10s: "still here"
   ↓  (a random id. no names, no cookies)
/api/presence ──▶ upstash redis
   ▲                    ▲
   │                    │  play: a click
   │               the twin, on this site
   │               (reads it every 2s)
   │
xiao esp32c6, asks every 2s over wi-fi
   ↓
windows 1–8
   ↓  uart, D6 → D7, 9600 baud
xiao nrf52840
   ↓
windows 9–16
```

the api answers with the whole building at once, like `{"mode": "presence", "windows": "1110000000000000"}`. in presence it lights one window per visitor. in play it holds whatever people clicked.

**circuit**

every window is the same tiny circuit, sixteen times:

```
pin ── 330 Ω ── led (long leg) ── short leg ── GND
```

| | xiao esp32c6 | xiao nrf52840 |
|---|---|---|
| job | joins wi-fi, reads the website, lights windows 1–8, tells the other board about 9–16 | listens, lights windows 9–16 |
| window pins | D1, D2, D3, D4, D5, D0, D7, D10 | D1, D2, D3, D4, D5, D0, D8, D10 |
| uart | D6 (TX) | D7 (RX) |

- both boards share a ground. the uart link doesn't work without it.
- each board has its own usb-c power.
- the boards sit behind the building, and each led reaches its apartment on an extension lead.

### what was hard

the hard parts were all in the electronics, and [week 13](#week-13) has the details:
- one xiao doesn't have sixteen pins, so the building needed two boards.
- my second board turned out to be an nrf52840, which has no wi-fi. so the esp32c6 reads the website for both of them and passes the top half along over uart.
- the uart link needed a shared ground, and one pin was secretly reserved for transmitting, so that window stayed lit until i moved it.

### feedback from the critique

- everyone liked the concept, a building that fills up as people visit.
- **classmates:** take it a step further and track clicks per person, then map who's visiting. (could be good for spotting recruiters, haha.)
- **tiri:** if everyone has the power to switch the lights, it could get chaotic. a location check could make sure only friends are the ones doing it.
- **others:** actually populate each room with people, or try shadow interactions.

### reflection

i learned a lot about fabrication: building the structure, the compartments, and hiding every wire was as much work as the code. next, i want the building to represent me more, by decorating each room, and to make it portable so it can live wherever i am.

### next version

- **a pcb for the leds.** this build needed two boards and a lot of wiring. a custom pcb would make the whole thing much more compact.
- **wireless,** on a battery pack, so it runs all the time instead of only when it's plugged into my laptop.
- **more residents,** smaller ones, so every apartment feels lived in.
- **friends-only play,** using tiri's location-check idea, so the lights stay personal.

### credits

- hardware: seeed studio xiao esp32c6 and xiao nrf52840, programmed in the arduino ide.
- website: a next.js api on vercel, upstash redis, and astro for this site and the twin.
- references: lit-up miniature apartment models (in my [week 11](#week-11) references).
- this write-up was drafted with claude from my notes and my answers about the presentation.
