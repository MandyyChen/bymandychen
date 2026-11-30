---
date: 2026-11-30
title: final project pivot
category: hardware for people
---

## final project pivot: making digital presence tangible

my original idea was an interactive mvm lightstick controlled over wi-fi. while working through it, i got more interested in the wireless part itself: how invisible things people do online could turn into something you can see and touch.

building on what i've done so far with esp32s, the wearable displays from my symposium, and wi-fi communication, i want to explore how online activity can become physical through light, movement, and objects.

i'm exploring two directions that share the same technical setup but feel different: companionship and affection.

### concept 1: someone is home

a miniature apartment building connected to a website. when someone visits the site, a window lights up. as more visitors arrive, the building fills with light. windows slowly dim as people leave or go idle.

🏠 **intention**
make the internet feel like a place people live in, not an abstract digital space. anonymous people being "there" at the same time can feel like company.

- **data:** active visitors, visit length, arrival and departure times
- **output:** how many windows are lit, brightness, lighting patterns
- **circuit:** esp32 with individual leds on gpio pins through current-limiting resistors. or a lilygo display behind a miniature facade.
- **code:** give each visitor an anonymous session id. websockets + periodic presence pings track who's active. each session gets an open window, which fades after they disconnect or go idle.
- **form:** a small building out of cardboard, paper, or laser-cut material, with translucent windows and warm light.

### concept 2: paw ping

an internet-connected cat that turns digital gestures into physical affection. visitors send a high five, a pet, or a wave from a website, and the cat responds by moving.

🐾 **intention**
make digital communication feel more playful, expressive, and emotionally real.

- **data:** gesture type, how often people interact, time since the last interaction
- **output:** paw movements, tail gestures, or facial expressions
- **circuit:** esp32 with a servo, a lightweight cat paw on the servo horn. optional button so the cat can respond back, and a lilygo for facial expressions.
- **code:** receive gesture events over websockets. track interaction history and map different gestures and activity levels to different movements.
- **form:** a small desktop cat inspired by the japanese maneki-neko.

### references

**google little signals**
ambient computing objects that share digital information through subtle movement, sound, and shadow. [littlesignals.withgoogle.com](https://littlesignals.withgoogle.com/)

<iframe src="https://www.youtube-nocookie.com/embed/XdSwhyFegF8" title="Google Little Signals" style="width:100%;aspect-ratio:16/9;border:0;" loading="lazy" allow="encrypted-media; picture-in-picture" allowfullscreen></iframe>

**good night lamp, alexandra deschamps-sonsino**
connected house-shaped lamps that share presence across distance through light. [goodnightlamp.com](http://goodnightlamp.com/)

<iframe src="https://www.youtube-nocookie.com/embed/FxLsZUTXYEU" title="Good Night Lamp" style="width:100%;aspect-ratio:16/9;border:0;" loading="lazy" allow="encrypted-media; picture-in-picture" allowfullscreen></iframe>

**lovebox**
a connected messaging object that turns digital affection into a spinning heart. [en.lovebox.love](https://en.lovebox.love/)

<iframe src="https://www.youtube-nocookie.com/embed/lwgAxlCwpO0" title="Meet Lovebox" style="width:100%;aspect-ratio:16/9;border:0;" loading="lazy" allow="encrypted-media; picture-in-picture" allowfullscreen></iframe>

all three show how a simple physical output can carry information and feeling without a screen notification. videos are the creators' own, embedded from youtube.

### shared technical setup

```
website activity
      ↓
websocket server
      ↓
esp32 (process events, track activity)
      ↓
light / movement / display
```

- **frontend:** html, css, javascript
- **communication:** websockets for real-time updates. local wi-fi for testing first, then a hosted server for remote access.
- **firmware:** arduino / c++ for handling events, tracking activity, and driving the hardware
- **data:** anonymous session ids, timestamps, visit length, interaction frequency. no personal info needed.
- **hardware:** xiao esp32c6, lilygo t-display, leds, resistors, servo, a proper power supply, optional push button. the servo gets its own supply with a shared ground.

### non-computational prototypes

- **someone is home:** a paper building where i light the windows by hand to fake visitors arriving and leaving
- **paw ping:** a cardboard cat with a movable paw to fake receiving gestures

i'll test with at least one person, write down how they read the interaction, and use that to pick and refine a direction.

### visual direction

miniature architecture, warm lit windows, translucent materials, playful kinetic sculpture, expressive characters, minimal industrial design.

visual references below: lit-up miniature apartment models for someone is home, and paper maneki-neko with a raised paw for paw ping.

next step: figure out which object best makes invisible online activity feel real while staying technically simple and nice to look at.
