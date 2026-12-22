# 달리기·걷기만 다시 뽑아 기존 결과에 덮어쓴다
rm -rf l_*; J=(); for w in zero girl; do for d in s se e ne n nw w sw; do J+=("$w $d"); done; done
printf '%s\n' "${J[@]}" | xargs -P 4 -L 1 bash -c 'python3 rig2.py $0 $PWD/l_$0_$1 $1 '${MO:-lo.run,lo.jog,lo.walk,up.run,up.jog,up.walk}' > l_$0_$1.log 2>&1 && python3 comp2.py l_$0_$1 fin >> l_$0_$1.log 2>&1; python3 - $0 $1 <<P
import json,glob,sys
w,d=sys.argv[1:]; a=glob.glob(f"f_{w}_{d}/meta_*.json")[0]; b=glob.glob(f"l_{w}_{d}/meta_*.json")[0]; m=json.load(open(a)); m.update(json.load(open(b))); json.dump(m,open(a,"w"))
P
echo $0 $1 done'
echo ALLDONE
