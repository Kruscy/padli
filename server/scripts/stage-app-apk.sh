#!/bin/bash
# Teszt-APK kitétele az admin → Padlizsan Studio fül gombjához (csak APP_TESTERS töltheti le).
# Régi mtime-ot kap, hogy az apk-info (a nyilvános „legújabb”) NE ezt ajánlja fel mindenkinek.
# Használat: stage-app-apk.sh <app-release.apk>
set -e
D=${APP_APK_DIR:-/srv/padlizsan-android-dist}
V=$($(ls -d /srv/android-sdk/build-tools/* | tail -1)/aapt2 dump badging "$1" | sed -n "s/.*versionName='\([0-9.]*\)'.*/\1/p")
[ -n "$V" ] || { echo "nincs versionName"; exit 1; }
F=Padlizsan-$V-teszt.apk
cp "$1" $D/.uj.tmp; touch -d 2026-11-01 $D/.uj.tmp; mv $D/.uj.tmp $D/$F
printf '{"file":"%s","version":"%s","size":%s,"date":"%s"}' "$F" "$V" "$(stat -c %s $D/$F)" "$(date -Iseconds)" > $D/app-teszt-info.txt
cat $D/app-teszt-info.txt; echo
