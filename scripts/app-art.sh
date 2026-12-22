#!/bin/bash
# Makes every size of the apps' icon and splash screen. Needs ImageMagick.
# store/art has the pictures they come from: the mark fills the middle 62% of each.
set -euo pipefail
cd "$(dirname "$0")/.."
ios=ios/App/App/Assets.xcassets
res=android/app/src/main/res

# zoom <picture> <scale> <size>: the picture at that scale, its cloth going on to the edges.
zoom() {
  magick "$1" -virtual-pixel mirror -distort SRT "$2 0" -resize "$3x$3" -alpha off -strip "$4"
}
zoom store/art/icon.png 1.24 1024 "$ios/AppIcon.appiconset/AppIcon-512@2x.png"
zoom store/art/icon-dark.png 1.24 1024 "$ios/AppIcon.appiconset/AppIcon-dark.png"
zoom store/art/icon.png 1.24 512 store/icon-play-512.png

# Android cuts its own shape out of the middle two thirds of a larger picture.
for density in mdpi:1 hdpi:1.5 xhdpi:2 xxhdpi:3 xxxhdpi:4; do
  dir="$res/mipmap-${density%%:*}"
  layer=$(awk "BEGIN { print 108 * ${density##*:} }")
  size=$(awk "BEGIN { print 48 * ${density##*:} }")
  zoom store/art/icon.png 0.8 "$layer" "$dir/ic_launcher_art.png"
  # For launchers that ask for a finished icon.
  end=$(awk "BEGIN { print $size - 1 }")
  round=$(awk "BEGIN { print $size * 0.2 }")
  half=$(awk "BEGIN { print $end / 2 }")
  zoom store/art/icon.png 1.2 "$size" "$dir/ic_launcher.png"
  magick "$dir/ic_launcher.png" \( -size "${size}x$size" xc:black -fill white -draw "circle $half,$half $half,0" \) \
    -alpha off -compose CopyOpacity -composite "$dir/ic_launcher_round.png"
  magick "$dir/ic_launcher.png" \( -size "${size}x$size" xc:black -fill white -draw "roundrectangle 0,0 $end,$end $round,$round" \) \
    -alpha off -compose CopyOpacity -composite "$dir/ic_launcher.png"
done

# splash <cloth> <table> <cards> <yours> <file>: app/icon.svg, small, in the app's plain colours.
splash() {
  magick -size 2732x2732 "xc:$1" -draw "translate 1206,1206 scale 5,5
    fill $2 roundrectangle 21,21 43,43 4,4
    fill $3 roundrectangle 21,8 43,17 3,3 roundrectangle 8,21 17,43 3,3 roundrectangle 47,21 56,43 3,3
    fill $4 roundrectangle 21,47 43,56 3,3" -alpha off -strip "$5"
}
splash '#ddd0bc' '#b9a589' '#fffdf8' '#e5a53f' "$ios/Splash.imageset/splash-light.png"
splash '#302e2b' '#4f4a42' '#d8cfc0' '#dfad5d' "$ios/Splash.imageset/splash-dark.png"
