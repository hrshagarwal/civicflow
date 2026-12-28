# Saharanpur photo collection — 29 December 2026

Do this first, in daylight. Target 15–20 distinct garbage heaps and 10 clean streets. The clean streets are needed to check false alarms. These are collection targets, not completed results.

1. Enable camera location tagging and check that a test photo has location details.
2. Hold the phone sideways, approximately 3–8 metres from a heap, from a safe spot off the road.
3. Keep faces and number plates out of the frame. Do not enter traffic or approach hazardous waste for a photograph.
4. Assign heap IDs `SHP-01` through `SHP-20`; use `SCL-01` through `SCL-10` for clean streets. Keep the original files and match each filename to the field log.
5. For every heap, record the nearest landmark, whether standing water is present, and how long locals say it has been there. Use `unknown` if nobody knows; do not turn an estimate into an observed fact. No resident names are needed.
6. Send original images as files/documents, not normal WhatsApp photos. Check that location metadata survives transfer. Record coordinates separately if the camera did not embed them.
7. Complete [the field log](saharanpur-photo-log.csv), including clean-street rows. Leave unobserved fields empty until collection; use `not applicable` for heap age on clean streets.

## Abstract handoff — evening of 29 December 2026

Edit [abstract.md](abstract.md) using the collected evidence, then regenerate [abstract.pdf](abstract.pdf) with `python docs/render_abstract.py` (requires ReportLab). Keep the final abstract to 2–3 pages. Replace photo placeholders with selected photos and factual captions. Leave the architecture diagram, screenshots, and city figures pending until supplied. Include a source link for every external statistic.

Do not claim flood prediction, municipal adoption, or unmeasured results. Credit HopperEye as prior work and identify ranking, route planning, and UP city data as new work.

The contributor should commit the completed abstract and supporting documentation using their own GitHub account. Repository access is already in place according to the contributor.
