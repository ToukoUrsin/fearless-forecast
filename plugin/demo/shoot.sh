#!/bin/sh
# Screenshots for docs/plugin.md: the sandbox IDE under Xvfb, linting demo/week.draft against a local lint server.
# Run from anywhere on a Linux box with JDK 21, Node 22, Xvfb, xdotool and ImageMagick; web/data/lint must exist.
# The sandbox IDE first shows the JetBrains User Agreement: run `./gradlew runIde` once and accept it yourself.
set -eu
root=$(cd "$(dirname "$0")/../.." && pwd)
shots="$root/plugin/demo/shots"
mkdir -p "$shots"
export DISPLAY=:99

PORT=8787 node "$root/deploy/server.mjs" > /tmp/draftlint-server.log 2>&1 &
server=$!
Xvfb :99 -screen 0 1600x1000x24 > /tmp/draftlint-xvfb.log 2>&1 &
xvfb=$!
trap 'kill "$server" "$xvfb" ${ide:-} 2>/dev/null || true' EXIT

cd "$root/plugin"
DRAFTLINT_BASE_URL=http://127.0.0.1:8787 ./gradlew --no-daemon runIde \
    --args="$root/plugin/demo $root/plugin/demo/week.draft" > /tmp/draftlint-ide.log 2>&1 &
ide=$!

shot() {
    import -window root "$shots/$1.png"
}

wait_for_window() {
    for _ in $(seq 1 120); do
        if xdotool search --name "week.draft" > /dev/null 2>&1; then return 0; fi
        sleep 5
    done
    shot "timeout"
    return 1
}

wait_for_window
sleep 60
window=$(xdotool search --name "week.draft" | head -1)
xdotool windowactivate --sync "$window"
xdotool windowsize "$window" 1600 1000
xdotool windowmove "$window" 0 0
sleep 5
shot "1-squiggles"

go_to() {
    xdotool key ctrl+g
    sleep 2
    xdotool type --delay 80 "$1"
    xdotool key Return
    sleep 2
}

go_to "6:10"
xdotool key alt+Return
sleep 4
shot "2-vi-repeat-ban-fixes"
xdotool key Escape
sleep 1

go_to "5:7"
xdotool key alt+Return
sleep 4
shot "3-gnar-fearless-fixes"
xdotool key Escape
