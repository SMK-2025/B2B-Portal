#!/bin/sh
set -eu
/usr/sbin/nginx -t
/usr/bin/systemctl reload nginx
if test -d /etc/unternehmer-video-turn; then
    /usr/bin/install -o root -g turnserver -m 0640 /etc/letsencrypt/live/video.unternehmer-netzwerke.de/fullchain.pem /etc/unternehmer-video-turn/fullchain.pem
    /usr/bin/install -o root -g turnserver -m 0640 /etc/letsencrypt/live/video.unternehmer-netzwerke.de/privkey.pem /etc/unternehmer-video-turn/privkey.pem
    if /usr/bin/systemctl is-active --quiet coturn; then
        /usr/bin/systemctl restart coturn
    fi
fi
