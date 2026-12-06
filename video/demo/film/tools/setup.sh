#!/usr/bin/env bash
# Copies the series kit this film borrows (fonts, UI sounds, music beds, LawnWatt mark) from the
# brand-story-explainer skill on the build machine into assets/ (not committed: see ../.gitignore).
set -euo pipefail
K="${FILM_KIT:-$HOME/.claude/skills/brand-story-explainer/assets}"
cd "$(dirname "$0")/.."
mkdir -p assets/fonts assets/sfx assets/music assets/shots
cp "$K"/fonts/{PlusJakartaSans-Variable-latin,barlow-condensed-700,barlow-condensed-800,ibm-plex-mono-500,ibm-plex-mono-700}.woff2 assets/fonts/
cp "$K"/sfx/*.mp3 assets/sfx/
cp "$K"/music/{tense-corporate-minimal,confident-saas-tech.EXTENDED-64s,bright-techlaunch-finale}.wav assets/music/
cp "$K"/brand/mark-lawnwatt.svg assets/ 2>/dev/null || cp "$HOME/Dev/videos/lawnwatt-film/assets/mark-lawnwatt.svg" assets/
ls assets/fonts assets/music | sed 's/^/  /'
