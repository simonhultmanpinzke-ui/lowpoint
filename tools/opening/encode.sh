# encode.sh framesdir name fps_in : png frames -> app/name.mp4 with a key frame at every cut
cd "$(dirname "$0")"
ffmpeg -loglevel error -y -framerate ${3:-30} -pattern_type glob -i "$1/*.png" -r 30 -c:v libx264 -preset slow -crf ${4:-25} -pix_fmt yuv420p -profile:v high -color_primaries bt709 -color_trc bt709 -colorspace bt709 -vf "scale=out_color_matrix=bt709:out_range=tv" -force_key_frames "0,1.25,2.6666,4.7666,5.5666,6.8666" -movflags +faststart -an app/$2.mp4; ls -la app
