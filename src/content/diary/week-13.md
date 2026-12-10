---
date: 2026-12-09
title: week 13
category: hardware for people
---

## week 13: someone is home, final

a little white apartment building with sixteen windows. each lit window is someone on my websites right now. when they leave, it goes dark again.

i wanted the internet to feel inhabited. visiting a website is a bit like walking into someone's home, but nobody on either side ever feels it. this building is the part of my digital home that lives in my real one: it fills up and empties out as people come and go, a small record of a community that's otherwise invisible.

[open the twin of the building →](/someone-is-home)

### how it turns behavior into something physical

| | |
|---|---|
| **input** | presence: a browser tab with mandyychen.com or bymandychen.com open and visible right now |
| **collection** | every open tab sends an anonymous "still here" every 10 seconds to a small api on my site. no names, no cookies, no location |
| **processing** | a xiao esp32c6 behind the building asks the api every 2 seconds what the building should look like |
| **communication** | it passes the state of the upper windows to a second microcontroller, a xiao nrf52840, over uart |
| **output** | sixteen apartment windows, each with its own independently controlled light |
| **intention** | making digital presence something you can see from across the room, and making a website feel like a place people are in together |

### how the design changed

in the proposal i was choosing between a three-story walk-up, an apartment block, a corner building, and a house with a stairwell. i kept coming back to the apartment block, because it's literally separate people sharing one space. it grew from a 3 × 3 grid to **4 × 4**, so there's room for more people at once.

the building:
- a portrait **white foam board facade**, about 20 cm wide
- a **4 × 4 grid** of apartments over a plain ground-floor lobby, on a white base
- **3D-printed white window frames**, 44 × 44 mm, around 36 mm openings
- **black foam board compartments**, about 5 cm deep, behind every window, so one apartment's light doesn't spill into the next
- **3D-printed residents:** black cats and little green plants in clay pots (one white). a few apartments already have someone living in them, and one cat sits outside on a windowsill

the residents were what made it feel like a home instead of a grid of lights. even with every window dark, it looks like people live there.

### electronic prototype

it started as three leds on one xiao esp32c6. three windows felt too small for the idea, so i expanded to **sixteen**, one per apartment, so the building can hold more visitors at once.

sixteen independent windows need sixteen pins, and one xiao doesn't have that many. so the circuit is split across **two microcontrollers**:

- **xiao esp32c6:** joins wi-fi, reads the website, lights windows 1–8, and sends the rest over uart
- **xiao nrf52840:** no wi-fi of its own. it listens to the esp32c6 and lights windows 9–16

every window has its own led and its own 330 Ω current-limiting resistor. both boards share a common ground and are powered separately. the circuit sits behind the building, and each led reaches its apartment on an extension lead.

**what went wrong along the way**

- **not enough pins.** the esp32c6 alone couldn't drive sixteen windows, which is why there are two boards.
- **the second board wasn't what i thought.** i assumed my second xiao was another esp32. it turned out to be an **nrf52840**, which has no wi-fi. so instead of both boards reading the website, the esp32 reads it and tells the other one over uart.
- **board package.** the nrf52840 needed its own board package in the arduino ide before anything would upload.
- **a missing ground.** the uart link didn't work until both boards shared a ground.
- **a pin conflict.** an led on the nrf52840's d6 stayed lit no matter what. serial1 reserves that pin for transmitting, so i moved that window to another pin.

**tested:** a test sketch counts from 0 to 16 and sends each number across. all sixteen leds light up one after another, across both boards.

### the digital twin

the building also has a twin on this site, [bymandychen.com/someone-is-home](/someone-is-home): a drawing of the same building, with the same cats and plants in the same apartments. the twin and the real building read the same data, so they always show the same thing.

it has two modes:
- **presence:** each lit window is someone on my websites, including you.
- **play:** you can click a window to switch a light on in the real building in my room. everyone else with the twin open sees it change. after a minute and a half of quiet, the building goes back to counting visitors.

presence is about being noticed without doing anything. play lets you knock.

### final presentation

| | status |
|---|---|
| sixteen leds across two boards, talking over uart | tested |
| website presence tracking (both of my sites) | live |
| the digital twin, presence and play | live on this site |
| live visitor data lighting the sixteen windows | worked in class |
| clicks on the twin lighting the real windows | worked in class |
| leds installed in their compartments, electronics hidden behind the building | finished |

i presented on december 9 and everything worked. the [final write-up](#final) has the demo, the critique and what's next.

code, circuit notes and the twin: [github.com/MandyyChen/someone-is-home](https://github.com/MandyyChen/someone-is-home)
