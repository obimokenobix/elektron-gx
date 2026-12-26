#!/bin/sh
# Bildschirmfotos von Volt für Android im Emulator (Workflow „Android testen“)
set -x
APK=android/app/build/outputs/apk/debug/app-debug.apk
OUT=shots
mkdir -p $OUT
adb install -r $APK
adb shell settings put system screen_off_timeout 600000
adb shell input keyevent 82
SIZE=$(adb shell wm size | tail -1 | sed 's/.*: //')
W=${SIZE%x*}; H=${SIZE#*x}
X=$((W / 2)); Y1=$((H * 85 / 100)); Y2=$((H * 20 / 100))
up() { adb shell input swipe $X $Y1 $X $Y2 500; sleep 1; }
shot() { sleep 2; adb exec-out screencap -p > $OUT/$1.png; }

# 1) Browser mit Zahnrad oben – eine Seite mit viel Werbung (Werbeblocker zählt mit)
adb shell am start -S -n at.elektron.volt/.MainActivity -a android.intent.action.VIEW -d "https://www.chip.de/"
sleep 30
shot 1-browser
# 2) GX Control: Zahlen oben, Schutz, Design
adb shell am start -S -n at.elektron.volt/.MainActivity --es open gx
sleep 12
shot 2-gx-oben
up; up
shot 3-gx-schutz
up; up
shot 4-gx-akku
up; up
shot 5-gx-design
up; up; up
shot 6-gx-unten
# 3) HyperSearch X mit echter Suche, dann Web-Treffer
adb shell am start -S -n at.elektron.volt/.MainActivity -a android.intent.action.VIEW -d "https://appassets.androidplatform.net/hyper/search.html?q=Xiaomi"
sleep 25
shot 7-hypersearch
up; up
shot 8-hypersearch-web
adb logcat -d | grep -iE 'FATAL|AndroidRuntime|elektron.volt|render process|crash|lowmemory|Killing' | tail -60
ls -la $OUT
