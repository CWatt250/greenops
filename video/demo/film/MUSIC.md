# Music and sound

Same approach as the earlier Watt Systems films: the series beds and the designed UI sound kit from the
`brand-story-explainer` film kit (`~/.claude/skills/brand-story-explainer/assets`), copied in by `tools/setup.sh`.
They are not committed here.

| Where | Bed | Notes |
|---|---|---|
| Cold open, 0:00 to 0:07.6 | `tense-corporate-minimal.wav` | from 0.8 s into the track |
| Product, 0:07.5 to 2:55.4 | `confident-saas-tech.EXTENDED-64s.wav` | 128 BPM. Played three times; each pass restarts on a bar line (1:07.5 and 2:07.5) |
| Finish card, 2:55.3 to 3:03.75 | `bright-techlaunch-finale.wav` | fades out over the last 1.8 s |
| Vertical cut | the product bed, then the finale bed at 0:26.25 | `music-plan-vertical.json` |

Every cut sits on the product bed's beat grid (beat 0.46875 s, bar 1.875 s; `storyboard.mjs`).

Sound effects (`assets/sfx/*.mp3`: clicks, key presses, whooshes, pops, chimes, a riser, bass impacts) are placed on
picture events by `build.mjs` / `scenes2.mjs` / `vertical.mjs` and written to `build/sfx-cues.json`.

Mix (`tools/mix.py`): music and effects duck under George with a sidechain compressor, then a limiter; the final
pass normalizes to -15 LUFS with a -1.5 dB true-peak ceiling.

Licence: the three beds are HeyGen audio-library tracks, downloaded through the Watt Systems HeyGen account for
the earlier films and used under that account's licence (the film kit's `assets/music/README.md` lists each track
and its library description). The UI sounds are the kit's designed set. Nothing new was downloaded for this film.

Voice: George is Kokoro-82M, voice `bm_george`, speed 0.95, `en-gb`, run offline (`narration/narrate.py`), each
clip normalized with `loudnorm=I=-16:TP=-1.5`.
