# Calendar Data Sources — Research & Recommendation

Status: **Revision 2 — owner decisions incorporated, awaiting final approval** (research date: 2 Dec 2026)

## Owner decisions (2 Dec 2026)

| Topic | Decision | Effect on design |
|---|---|---|
| Pakshas | Highlight Pacham, Atham, Chovdas in **both Sud and Vad** | `household_preferences.jain_pakshas = {sud,vad}`. About 6 highlighted days per month. No other tithi is highlighted |
| Ek-tithi / Be-tithi | **Not hardcoded.** A configurable household preference, pending family confirmation | `jain_conventions` reference table + strategy registry (§A6). Switching needs no DB redesign |
| Verification | Printed 2026/2027 calendar to be provided if possible | Until then **every computed date is labelled "Provisional"** and never presented as authoritative |
| Provider | Must remain replaceable | All consumers use the `JainCalendarProvider` interface only |

This document covers (A) the Shwetambar Deravasi Jain calendar (Pacham, Atham, Chovdas) and (B) Indian national / Gujarat holidays and festivals. Nothing here is implemented yet.

---

## A. Jain calendar (Shwetambar Deravasi / Tapagachh)

### A1. What we actually need

| Need | Detail |
|---|---|
| Highlighted parva tithis | **Pacham (5), Atham (8), Chovdas (14)** only, in both Sud and Vad paksha (owner decision) |
| Daily tithi in date detail | Tithi number + paksha (Sud/Vad) for any selected date, shown un-highlighted |
| Location | Configurable latitude/longitude/timezone per household (default proposal: Ahmedabad, `Asia/Kolkata`) |
| Convention | Sunrise-based (udaya) tithi, plus Jain kshaya/vriddhi adjustments for parva tithis |
| Trust | Computed data must never be shown as authoritative; verified data must be distinguishable |

### A2. Why fixed Gregorian rules are impossible

A tithi is the time the Moon takes to gain 12° of elongation on the Sun. It lasts roughly 19–26 hours, so it does not line up with civil days:

- **Udaya tithi:** the tithi in force **at local sunrise** governs the whole civil day.
- **Kshaya (lost) tithi:** a tithi that begins after one sunrise and ends before the next is never "at sunrise", so it has no day of its own.
- **Vriddhi (doubled) tithi:** a tithi that spans two sunrises is "at sunrise" on two consecutive days.
- Sunrise depends on location, so **the same date can carry a different tithi in Ahmedabad and in London**. Location therefore has to be configurable.

### A3. The Jain adjustment layer (critical)

Shwetambar observance applies Umaswati's rule to parva tithis: *kshaye pūrvā tithiḥ kāryā, vṛddhau kāryā tathottarā*:

- If a parva tithi is **kshaya**, observe it on the **preceding** day.
- If a parva tithi is in **vriddhi**, observe it on the **second** day.

Within Tapagachh there is a long-standing split, **Ek-tithi paksh vs Be-tithi paksh**. It mainly concerns how kshaya/vriddhi of Poonam/Amas (and Bhadarva Sud 4/5) shifts the adjacent parva tithi. **That directly affects which day is Chovdas** in those months. My understanding (to be confirmed with your sangh):

- **Be-tithi paksh:** if Poonam/Amas is kshaya or vriddhi, the shift is pushed onto Teras. Chovdas and Poonam/Amas then each keep their own separate day.
- **Ek-tithi paksh:** if Poonam/Amas is kshaya, Chovdas and Poonam/Amas are observed together on the same day.

Sources on this are secondary and partly OCR-garbled ([jainqq.org — *Tithidin ane Parvaradhan*](https://jainqq.org/pagetext/Tithidin_ane_Parvaradhan_tatha_Arhattithibhaskar/005673/300), [jainqq.org explore](https://jainqq.org/explore/005673/310)). **The exact case table must be confirmed against the printed calendar your household follows** before anything is shown as verified. The app will make the convention a household setting rather than hard-coding it.

### A4. Sources evaluated

| Source | Type | Jain rules? | Location-aware | Licensing / cost | Verdict |
|---|---|---|---|---|---|
| Printed Tapagachh panchang / sangh calendar (e.g. the one your upashray distributes) | Print/PDF | **Yes: this is the ground truth for the household** | Fixed reference city | Personal use | **Authoritative reference.** Used to verify and override |
| [Jain Waves panchang](https://jainwaves.com/panchang/) | Website | Yes | — | No API | States that *no open library, dataset or API computes Jain tithi*. Consistent with my findings |
| [Jain Panchaang (iOS)](https://apps.apple.com/us/app/id1599402105), [Jain Panchang (iOS)](https://apps.apple.com/app/id683784578) | Closed apps | Yes (one lists Tapagachh 1-tithi / 2-tithi options) | — | No API | Useful for **manual cross-checks** only |
| [ManishSAMA/Panchnag (GitHub)](https://github.com/ManishSAMA/Panchnag) | Open-source Flask app | Claims Shwetambar profiles | Yes | Built on Swiss Ephemeris (**AGPL** or paid licence) | Reference for rules only. Not a dependency (licence and unverified rules) |
| [DivineAPI Panchang](https://divineapi.com/indian-astrology/panchang-api) ([tithi endpoint](https://developers.divineapi.com/indian-api/daily-panchang-api/find-tithi)) | Paid REST API | **No** (Hindu panchang) | Yes | Paid | Gives raw tithi only. We would still need the Jain layer |
| Prokerala Astrology API ([comparison](https://roxyapi.com/blogs/roxyapi-vs-prokerala-comparison)) | Paid REST API, reported free tier of ~5,000 credits/month (unverified, figure from a competitor's blog) | **No** | Yes | Credits | Same as above. Possible secondary cross-check |
| Drik Panchang | Website | Has Jain pages | Yes | **No public API**; scraping is not appropriate | Manual cross-check only |
| [astronomy-engine](https://npmjs.com/package/astronomy-engine) ([README](https://raw.githubusercontent.com/cosinekitty/astronomy/master/README.md)) | MIT-licensed TS/JS library (VSOP87 / NOVAS-based, ~1 arcminute accuracy) | n/a (gives Sun/Moon positions and sunrise) | Yes | **MIT, free** | **Recommended computation basis** |

**Conclusion:** no suitable API exists for Shwetambar Tapagachh parva tithis. Paid Hindu-panchang APIs only give raw tithi. We would still have to write the Jain layer ourselves, and we would add a vendor dependency and per-call cost for no gain in accuracy.

### A5. Recommended approach: "Compute, then verify"

```
                ┌───────────────────────────────┐
 household  ──▶ │ TithiEngine (pure TypeScript) │  astronomy-engine (MIT)
 lat/lon/tz     │  1. local sunrise per day     │
                │  2. Sun–Moon elongation       │
                │  3. udaya tithi + transitions │
                │  4. kshaya/vriddhi detection  │
                │  5. Jain convention layer     │
                └──────────────┬────────────────┘
                               ▼
              jain_calendar_entries  (source = computed, status = provisional)
                               ▲
   Admin: import CSV / mark verified / manual override (source = imported|manual, status = verified)
                               ▼
         JainCalendarProvider interface  ──▶ UI, dashboard, suggestion rules
```

1. **Compute** a year at a time for the household's location. An admin presses "Generate 2027", or it is generated lazily. Output is stored as `computed / provisional` rows.
2. **Flag edge cases automatically.** Any day where a tithi boundary falls within ±15 minutes of sunrise, and every kshaya/vriddhi case touching 4/5, 7/8, 13/14/15, is marked `needs_review`.
3. **Verify.** An admin compares against the household's printed calendar. They can mark a month verified, edit an individual date, or import a CSV (`date, paksha, tithi, parva`). Verified, imported and manual rows are **never overwritten** by recomputation.
4. **Display honesty.** Every unverified parva badge carries a visible **"Provisional"** label. The date detail sheet explains: "Calculated for <location>; not yet verified against your Jain calendar." Only verified dates appear without the label. The dashboard and upcoming-dates list use the same labelling.
5. **Swappable provider.** The UI only talks to a `JainCalendarProvider` interface. A future API or official dataset can replace the engine without touching UI code.

### A6. Configurable convention (strategy registry)

```ts
interface JainConvention {
  code: 'provisional_basic' | 'tapagachh_be_tithi' | 'tapagachh_ek_tithi' | string;
  // days: udaya tithi for each civil day, with kshaya/vriddhi already detected
  resolveParvaDates(days: UdayaDay[], parvas: Parva[], pakshas: Paksha[]): ParvaEntry[];
}
```

- The engine produces the convention-neutral data: udaya tithi per day, with kshaya/vriddhi flags. Conventions only map that data to observance dates, so **adding or switching a convention never changes the engine or the schema.**
- **`provisional_basic`** (the only one implemented initially): applies the base Umaswati rule to Pacham/Atham/Chovdas (kshaya → preceding day; vriddhi → second day). **Every case where Poonam or Amas is kshaya or vriddhi** (the cases where Ek-tithi and Be-tithi differ) is marked `needs_review` rather than resolved.
- **`tapagachh_be_tithi` / `tapagachh_ek_tithi`** exist as rows in `jain_conventions` with `is_implemented = false`. Their logic is written only after your family confirms the convention and its case table. It is never inferred from secondary sources.
- Each stored entry records `convention_code` and `computation_version`. Changing the preference regenerates the computed rows. Verified rows are never overwritten; verified rows from a different convention are shown as `needs_review`.

#### Computation details

- Elongation `E = (λ_moon − λ_sun) mod 360°`; tithi index `= floor(E / 12°) + 1` (1–30). 1–15 = Sud (Shukla), 16–30 = Vad (Krishna), and 30 = Amas. Ayanamsha cancels out in the elongation, so tropical longitudes are fine for tithi.
- Sunrise is the apparent upper limb at −0.833° (standard refraction). This is a **configurable convention**, because some panchangs use the disc centre. The difference is about 1–2 minutes and only matters for near-boundary days, which get flagged anyway.
- Tithi start/end times are found by bisection on elongation. At ~1′ Moon accuracy, that means about ±2 minutes timing error.
- **Gujarati month and Vikram Samvat** (amanta, year starting Kartak Sud 1) need sidereal solar ingress (Lahiri ayanamsha) for adhik maas detection. This is planned as a secondary, clearly-labelled computed field. It is **not required** for Pacham/Atham/Chovdas highlighting.

#### Limitations (to accept explicitly)

- Printed Jain calendars are computed for a reference city and by a particular panchang author. Near-boundary days may legitimately differ from our computation. That is why verification exists.
- The Ek-tithi/Be-tithi case table must come from you or your sangh. I will not invent it.
- Jain festival dates (Paryushan, Samvatsari, Gyan Pancham, Mahavir Janma Kalyanak) follow additional sangh decisions. They will be loaded from the verified dataset, not computed.

#### Validation plan (acceptance gate for Milestone 4)

- Fixture: at least 12 months of your printed calendar, with all Pacham/Atham/Chovdas dates in both pakshas (~70 dates).
- Unit tests assert the engine matches 100% of the fixture, or that each mismatch is flagged `needs_review` with a documented reason.
- Daily-tithi spot checks against two independent apps/websites for ~30 random dates.

---

## B. Indian national, Gujarat and festival holidays

### B1. Holiday types to distinguish

| Type | Example | Authority |
|---|---|---|
| `national` | Republic Day, Independence Day, Gandhi Jayanti | Constitutional/national |
| `central_gazetted` | Diwali, Holi (central govt offices) | DoPT annual Office Memorandum |
| `state_public` (IN-GJ) | Gujarat public holidays | Gujarat GAD annual notification |
| `optional` / `restricted` | Discretionary holidays | DoPT / Gujarat GAD (Part II) |
| `festival` | Major festivals that are not holidays | Curated / Calendarific |
| `bank` (optional) | NI Act holidays | RBI / GAD Part III |

### B2. Sources evaluated

| Source | Coverage | Gujarat? | Cost / licence | Verdict |
|---|---|---|---|---|
| **Gujarat GAD notification** (gad.gujarat.gov.in / Gazette) | Public, optional, bank holidays | Yes | Public document | **Authoritative for IN-GJ.** The 2026 list (23 public holidays) was released 27 Nov 2025 ([DeshGujarat](https://deshgujarat.com/2025/11/27/gujarat-govt-releases-2026-public-holiday-list-3-major-festivals-fall-on-sunday/)). A 2027 notification is reported as *GS/34/2026/GAD/PBH* ([dcpsol](https://www.dcpsol.com/gujarat-government-holiday-list-2027)), **not yet confirmed from an official site** |
| **DoPT holiday OM** (central govt) | National + central gazetted + restricted | No | Public document | **Authoritative for national/central** |
| [Calendarific](https://calendarific.com/) ([pricing](https://calendarific.com/pricing)) | Worldwide, incl. India festivals and state filters | Yes (state/region filter) | Free plan ~500 calls/month with attribution. Verify commercial terms | **Optional supplement** for festivals. One call per year per region is well inside the limit |
| [HolidayAPI](https://holidayapi.com/holidays/in-gj/samvatsari) | Has IN-GJ (even lists Samvatsari) | Yes | Free tier historically limited to past years | Not preferred |
| Aggregators ([officeholidays](https://www.officeholidays.com/countries/india/gujarat/2027), [calendarlabs](https://www.calendarlabs.com/gujarat-state-holidays-2027/), [publicholidays.in](https://publicholidays.in/gujarat/)) | Lists | Yes | No API / unclear licence | Cross-check only. Some 2027 lists are self-declared estimates |

### B3. Recommended approach

1. **Versioned, source-cited dataset in the repo:** `supabase/seed/holidays/<year>.json`. Each entry has `date, name, type, region_code, description, source_url, verified`. It is transcribed from the GAD and DoPT notifications.
2. **Global table `public_holidays`** (not household-scoped), readable by all signed-in users and writable only by the service role or an import script.
3. **Admin import UI / CLI script** to load a new year. The app shows a gentle notice when the visible year has no holiday data ("2028 holiday list not loaded yet"). It never silently shows an outdated list.
4. **Optional `sync-holidays` Supabase Edge Function** pulls festivals from Calendarific into the same table with `source = calendarific`. The API key is kept as an Edge Function secret, never in the frontend. Rows from official notifications take precedence when names or dates conflict.
5. **Yearly maintenance:** late November/December, when Gujarat publishes. This is recorded in PROJECT_STATUS.md as a recurring task.
6. Mid-year government changes, like the 2026 Bakri Eid change ([DeshGujarat](https://deshgujarat.com/2026/05/22/gujarat-govt-announces-change-in-bakri-eid-public-holiday/)), are handled by editing the row. The change history is kept via `updated_at` and the activity log.
