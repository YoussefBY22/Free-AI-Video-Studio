id=$1; out=$2
read F T < <(node -e "
const fs=require('fs'),sb=JSON.parse(fs.readFileSync('output/$id/storyboard.json','utf8'));
const f=sb.shots.map(s=>'eq(n\\,'+Math.round((s.start+(s.end-s.start)*0.66)*(sb.fps||30))+')').join('+');
const cols=Math.min(sb.shots.length,5),rows=Math.ceil(sb.shots.length/cols);
console.log(f+' '+cols+'x'+rows)")
ffmpeg -y -v error -i output/$id/*_final.mp4 -vf "select='$F',scale=300:-1,tile=$T" -frames:v 1 $out
