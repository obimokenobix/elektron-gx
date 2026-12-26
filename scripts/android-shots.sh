#!/bin/sh
# Bildschirmfotos von Volt für Android im Emulator (Workflow „Android testen“)
set -x
APK=android/app/build/outputs/apk/debug/app-debug.apk
OUT=shots
mkdir -p $OUT
adb install -r $APK
adb shell settings put system screen_off_timeout 600000
adb shell input keyevent 82
# 1) Start mit HyperSearch X als Suche (Einstellung vorher setzen geht nur über die Oberfläche – daher erst GX Control)
adb shell am start -S -n at.elektron.volt/.MainActivity --es open gx
sleep 15
adb exec-out screencap -p > $OUT/2-gx-oben.png
adb shell input swipe 540 1600 540 400 400
sleep 2
adb exec-out screencap -p > $OUT/3-gx-schutz.png
adb shell input swipe 540 1600 540 300 400
adb shell input swipe 540 1600 540 300 400
sleep 2
adb exec-out screencap -p > $OUT/4-gx-design.png
# 2) Browser mit Zahnrad oben
adb shell am start -S -n at.elektron.volt/.MainActivity -a android.intent.action.VIEW -d "https://www.wikipedia.org/"
sleep 20
adb exec-out screencap -p > $OUT/1-browser.png
# 3) HyperSearch X mit echter Suche
adb shell am start -S -n at.elektron.volt/.MainActivity -a android.intent.action.VIEW -d "https://appassets.androidplatform.net/hyper/search.html?q=Xiaomi"
sleep 25
adb exec-out screencap -p > $OUT/5-hypersearch.png
adb logcat -d AndroidRuntime:E chromium:E '*:S' | tail -40
ls -la $OUT
