#!/bin/bash
# Synthetic "not a swing" clips over a still of the range: things Auto must not keep.
set -e
B="-loop 1 -framerate 30 -t 7 -i still.png"
O="-c:v libx264 -pix_fmt yuv420p -r 30 -t 7"
# someone walks across in front of the camera
ffmpeg -v error -y $B -filter_complex "[0]split[bg][s];[s]crop=210:530:150:200[o];[bg][o]overlay=x='-210+(t-1.5)*300':y=200:enable='between(t,1.5,4.3)'" $O walk.mp4
# the golfer walks into the box and stops
ffmpeg -v error -y $B -filter_complex "[0]split[bg][s];[s]crop=210:530:150:200[o];[bg][o]overlay=x='if(lt(t,3.5),-210+(t-1.5)*180,150)':y=200:enable='gte(t,1.5)'" $O walkin.mp4
# bends down to tee a ball and stands up again
ffmpeg -v error -y $B -filter_complex "[0]split[bg][s];[s]crop=210:260:150:200[o];[bg][o]overlay=x=150:y='200+180*sin(PI*(t-2)/2)':enable='between(t,2,4)'" $O bend.mp4
# a waggle: hands and club, small and quick
ffmpeg -v error -y $B -filter_complex "[0]split[bg][s];[s]crop=270:240:240:440[o];[bg][o]overlay=x='240+14*sin(2*PI*3*(t-2))':y=440:enable='between(t,2,3)'" $O waggle.mp4
# someone small walks past in the background
ffmpeg -v error -y $B -filter_complex "[0]split[bg][s];[s]crop=210:530:150:200,scale=63:159[o];[bg][o]overlay=x='-63+(t-1.5)*150':y=170:enable='between(t,1.5,5.5)'" $O behind.mp4
ls -la *.mp4
