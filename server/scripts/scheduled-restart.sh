#!/bin/bash
# Egyszeri, kíméletes újraindítás: csak ha nem fut scan / háttérfeladat a szolgáltatásban (max. 60 percig vár).
# Ha utána nem áll fel, a hibaőr importját kiveszi és újra indítja. Eredmény: ntfy.
cd /opt/padli || exit 1
NTFY="$(grep -m1 '^NTFY_URL=' .env | cut -d= -f2-)"
say() { echo "$(date '+%F %T') $2"; python3 - "$NTFY" "$1" "$2" "$3" <<'PY'
import json, sys, urllib.request, urllib.parse
url, t, m, p = sys.argv[1:5]; u = urllib.parse.urlparse(url)
b = json.dumps({"topic": u.path.strip("/"), "title": t, "message": m, "priority": int(p)}).encode()
try: urllib.request.urlopen(urllib.request.Request(f"{u.scheme}://{u.netloc}/", b, {"Content-Type": "application/json"}), timeout=8)
except Exception as e: print("ntfy hiba:", e)
PY
}
busy() {
  L=/tmp/padlizsanfansub.scan.lock
  [ -f $L ] && kill -0 "$(cat $L)" 2>/dev/null && return 0
  # gyerekfolyamat a szolgáltatásban (feltöltés utáni scan, R2-feltöltés …)
  [ "$(wc -l < /sys/fs/cgroup/system.slice/padlizsanfansub.service/cgroup.procs)" -gt 1 ]
}
healthy() { for i in $(seq 1 30); do sleep 1; [ "$(curl -s -o /dev/null -m 5 -w '%{http_code}' http://localhost:3000/api/online-count)" = 200 ] && return 0; done; return 1; }
for i in $(seq 1 120); do busy || break; sleep 30; done
if busy; then say "Újraindítás elmaradt" "Egy órán át futott scan vagy háttérfeladat, ezért nem indítottam újra az oldalt." 4; exit 1; fi
node --check server/index.js || { say "Újraindítás elmaradt" "Hibás a kód, nem indítottam újra." 4; exit 1; }
systemctl restart padlizsanfansub
if healthy; then sleep 15; say "PadlizsanFanSub – kész" "✅ A Discord-kapcsolat javítása élesben, az oldal rendben újraindult. Bot: $(journalctl -u padlizsanfansub --since '-1min' -o cat --no-pager | grep -a -m1 'Discord bot ready' || echo 'még nem jelentkezett be')" 3; exit 0; fi
sed -i '/ws-error-guard/d' server/index.js
systemctl restart padlizsanfansub
healthy && say "PadlizsanFanSub – visszaállítva" "⚠️ A javítással nem indult el az oldal, visszavontam; most rendben megy." 4 || say "PadlizsanFanSub – HIBA" "🔴 Az oldal az újraindítás után nem áll fel!" 5
exit 1
