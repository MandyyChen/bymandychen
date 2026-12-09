---
date: 2026-12-02
title: week 12
category: hardware for people
---

## week 12: someone is home

### final project proposal: someone is home

#### concept + motivation

i make a lot of things for the internet. people visit my website, look around, and leave, and i never feel any of it. analytics can tell me a number, but a number doesn't feel like a person was there.

so out of the two directions from last week, i'm going with **someone is home**: a miniature apartment building that lights up when people are on my portfolio, mandyychen.com, or on this diary. each lit window is someone visiting right now. as people arrive and leave, the building changes through the day, like a real building at night where you can tell who's home by which lights are on.

my website is my digital home, and the building is its physical counterpart. it sits in my room, warm and quiet, and the only thing it tells me is that someone is there. i'm not trying to measure how popular my site is. i want the people who visit to have a small, temporary physical presence.

it's also meant to be room decor, not a dashboard. there's a button on it that plays a little melody on a buzzer, just for me, and it has nothing to do with the visitors. i don't want a notification sound every time someone shows up.

#### guiding questions

- how can invisible digital activity become something we physically experience?
- can physical computing create a sense of community on the internet?
- can technology communicate presence without explicitly showing information?
- how can the internet feel more intimate and human?
- how does an interactive sculpture become part of someone's everyday environment?
- what does it mean to occupy a digital space?

#### where this comes from

this is a continuation of the **coming home** house from weeks 4 and 5: a little cardboard house where the window lit up after you stepped on the mat, rang the bell, and knocked. that piece was about the everyday ritual of arriving somewhere, told through architecture and one warm light.

someone is home keeps the same language (a small building, a lit window, the feeling of arriving) but flips who's arriving. before, the light meant *i* came home. now it means *someone else* came into a space i made. the house goes from representing my day to representing other people entering and leaving my corner of the internet.

it also builds on the technical side of the semester: the xiao esp32c6 from the lemon gacha, and the wi-fi + web page setup from my symposium hair clips.

#### intended interaction

| what happens online | what the building does |
|---|---|
| someone opens my website | one window lights up |
| they stay on the page | the window stays lit |
| another person arrives | another window lights up |
| someone leaves | their window goes dark after about 30 seconds |
| nobody is there | the building is dark (later: a soft ambient glow) |
| i press the button | a short melody plays |
| i press it again | the melody stops |

for the first version the windows are just on or off. fading and an ambient "nobody's home" glow come later.

#### research: precedents

**dangling string / live wire, natalie jeremijenko (1995)**
an 8-foot plastic string hanging from a small motor in the ceiling at xerox parc. the motor was wired to the office's ethernet cable, so the string twitched with every bit of network traffic. a busy network made it whirl, and a quiet one made it twitch now and then. mark weiser and john seely brown used it as their main example of "calm technology": information you notice at the edge of your attention instead of staring at it. it was also shown at the siggraph 1995 digital gallery as *live wire*.
[weiser + brown, designing calm technology](https://calmtech.com/papers/designing-calm-technology) · [siggraph archive, with photos](https://history.siggraph.org/?p=26159)

*connection:* this is the closest thing to what i want. it takes something invisible happening on a network and gives it a body in a room, and you feel it more than read it.

**good night lamp, alexandra deschamps-sonsino**
a family of connected lamps: one big lamp at home and a few little lamps you give to people you love. when you turn on the big lamp, the little lamps turn on wherever they are, so your family knows you're home without anyone sending a message. she first prototyped it in 2005 at the interaction design institute ivrea and brought it back as a product in 2012–2013.
[make: making the good night lamp](https://makezine.com/2013/04/04/alexandra-deschamps-sonsino-making-the-good-night-lamp/) · [designboom, with photos](https://www.designboom.com/technology/physical-social-networking-with-good-night-lamps/)

*connection:* architecture plus light as a way to say "i'm here" without words. the difference is that her lamps connect people who already know each other, and mine connects me to people i'll never meet.

**we feel fine, jonathan harris + sep kamvar (2006)**
a system that searched new blog posts for sentences with "i feel" or "i am feeling", saved them, and turned them into an interactive field of moving particles you could explore by mood, weather, age, or place. it's now in moma's collection.
[jonathan harris: we feel fine](https://jonathanharris.org/we-feel-fine)

*connection:* it shows the people behind internet data instead of the data. it's also a reminder of what i *don't* want to do: we feel fine collected a lot about people, and i want to collect almost nothing. a visitor in my building is just a lit window. no name, no location.

#### mood board

the direction: miniature architecture at night, warm yellow light through soft paper, neutral materials, nothing that reads as a gadget.

references i'm pulling from:
- edward hopper, *night windows* (1928): looking into a lit window from outside
- photos of apartment blocks at night where only some windows are lit
- lit-up miniature apartment models (from last week's references)
- good night lamp's simple house shapes
- vellum and tracing paper lit from behind

#### initial sketches + architectural explorations

i'm not locking in the building yet. options i'm sketching:

1. **three-story walk-up:** one window per floor, stacked. simplest version, and it matches the three leds i have now.
2. **apartment block:** a 3×3 grid of windows. reads most clearly as "separate people sharing one building". needs more leds.
3. **corner building:** windows on two faces, so it looks different from different spots in my room.
4. **house with a stairwell:** a few windows plus one stairwell light that stays softly on as the "nobody's home" ambient mode.

the apartment block is the one i keep coming back to, because it's literally separate individuals occupying a shared space.

#### data collection + translation

**what i collect:** only whether a browser tab has my site open right now. each tab makes up a random id and sends a tiny "still here" message every 10 seconds. no names, no location, no cookies. the random id disappears when the tab closes. the only other thing the server touches is a scrambled (hashed) version of the visitor's network address, kept for one minute to stop spam, then deleted.

**what it becomes:** the server counts the ids that checked in during the last 30 seconds. the building asks for that count every couple of seconds and lights that many windows.

**what it can't tell:** this counts open browser tabs, not people. one person with my site open on their laptop and phone is two windows. a tab sitting in the background stops counting, which feels right: if you're not looking, you're not really "there".

```
someone opens mandyychen.com
      ↓  (every 10s: "still here")
/api/presence on my site ──▶ upstash redis (who checked in recently)
      ↑
xiao esp32c6 asks "how many?" every 2s over wi-fi
      ↓
that many windows light up
```

#### hardware + software

- seeed studio xiao esp32c6 (wi-fi)
- 3 leds + 3 220 Ω resistors for now, more windows later
- passive piezo buzzer + push button (optional, later)
- breadboard, jumper wires, usb-c cable
- website: a small next.js api route on my existing portfolio (vercel) plus a free upstash redis database to remember who checked in
- firmware: arduino c++

code + wiring: [github.com/MandyyChen/someone-is-home](https://github.com/MandyyChen/someone-is-home)

#### feasibility + technical risks

- **wi-fi at school:** the esp32 can't join yalesecure (it asks for a username). i'll use my phone hotspot for demos.
- **free tier limits:** the database is free up to 500k requests a month. asking every 2 seconds all day would go over, so for everyday use the building will ask every 10 seconds instead.
- **counting tabs, not people:** one person can light two windows. i'm okay with that.
- **light bleed:** windows next to each other will leak light into each other unless i build dividers inside.
- **hiding the electronics:** the board, wires, and usb cable need to disappear into the base.

#### milestones

- **dec 2:** three leds responding to real visitors on my website
- **dec 3:** demo in class: someone opens my site on their phone and a window lights up
- **dec 5–7:** finalize the building, laser cut it, add dividers + diffusion, add the button + melody
- **dec 7 / 9:** final presentation

### final project prototype

next i'm making a rough paper facade with three windows. i'll slide yellow or dark paper behind each window by hand to fake visitors arriving and leaving, and show it to someone while i ask:

1. what do you think the lit windows mean?
2. how does that change when another window lights up?
3. does knowing they're real visitors on my website change how you feel about it?
4. would you want something like this in your room?

what i want to find out: do lit windows read as "someone is here", does the building feel lived in, and does it feel inviting or just like information.

### electronic prototype (in progress)

three leds on the xiao esp32c6, each on its own pin with its own 220 Ω resistor:

```
D0 ── 220 Ω ── led 1 (long leg) ── short leg ── GND
D1 ── 220 Ω ── led 2 (long leg) ── short leg ── GND
D2 ── 220 Ω ── led 3 (long leg) ── short leg ── GND
```

i'm building it up in four steps:

1. **led test:** each led turns on one after another
2. **fake visitors:** one variable, `visitorCount`, decides how many windows are on. i type 0–3 in the serial monitor to change it
3. **wi-fi:** the board joins my hotspot and prints its ip
4. **live:** the board asks my website how many people are there and lights that many windows. if the internet drops, the windows stay where they were and the tiny orange led on the board turns on, so "can't reach the site" never looks like "nobody's here"

the led test works on the board. my first upload failed with "D0 was not declared" because the arduino ide was set to a generic esp32 instead of the xiao esp32c6. picking the right board fixed it.

*continued in week 13: sixteen windows, two boards, and a twin of the building.*
