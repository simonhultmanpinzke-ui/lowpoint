# encode.sh framesdir name crf : png frames -> app/name.mp4 with a key frame at every cut
cd "$(dirname "$0")"; mkdir -p app
ffmpeg -loglevel error -y -framerate 30 -pattern_type glob -i "$1/f*.png" -c:v libx264 -preset slow -crf ${3:-25} -pix_fmt yuv420p -profile:v high -color_primaries bt709 -color_trc bt709 -colorspace bt709 -vf "scale=out_color_matrix=bt709:out_range=tv" -force_key_frames "0,1.0,2.1,4.3,5.1,6.5" -movflags +faststart -an app/$2.mp4; ls -la app
