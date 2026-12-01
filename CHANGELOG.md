# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions
follow [Semantic Versioning](https://semver.org/). This file is generated at
each release from the Conventional Commits: do not edit it by hand.

## [0.1.0] - 2026-12-01

### Added

- One device per followed stop of HSL in the Helsinki region, or of the other Digitransit regions (Waltti cities, the whole of Finland, Southwest Finland), three in the form and up to 7 more with the "Add a stop" button, typed by name, by the code on the sign or by id, filtered by line and direction: the next departure as text, the wait of the next two departures, the delay of the next one and the number of disruption messages about the stop, in real time, from the official Digitransit API (free subscription key).
- One device per followed line (metro, trams, buses, trains, ferries): its traffic state (normal, information, disrupted, heavily disrupted) and its number of disruption messages, from the alerts of HSL and the other operators.
- Cancelled trips: skipped by the devices, marked in the widget, and a scene trigger when a departure of a followed stop is cancelled.
- Optional follow-up of the accessibility issues (elevators), counted among the messages of the stops.
- Scene triggers: departure soon (2 to 20 minutes before, with the delay), departure cancelled, line disrupted, back to normal, and a new disruption message about a followed line or stop (filter by kind; a disruption whose text changes fires again).
- Scene actions: read the next departures of a stop, and the traffic of a line, each with a ready-made sentence.
- Dashboard widgets: the next departures of one or several stops, like the displays of the stops (any stop can be typed in the widget); the traffic of the followed lines (or of the metro) with their messages under way and coming.
- Configuration actions: test the connection and the key, find a stop by name or code, add, list and remove stops, and a diagnostic written to the Logs tab (never the key).
- Data in English, Finnish or Swedish when the operators translate it.
- Polite with the API: one request for all the followed stops, answers kept 15 seconds, a pause of 5 minutes when the rate limit is reached, fewer readings at night, stops and lines resolved once and kept in /data.
- Cloud transport: the Digitransit routing API (data © Digitransit, CC BY 4.0).
- English, French, German and Spanish everywhere: settings, devices, widgets, scenes and documentation.

[0.1.0]: https://github.com/William-De71/gladys-hsl-helsinki/releases/tag/v0.1.0
