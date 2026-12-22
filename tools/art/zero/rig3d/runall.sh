MO=up.idle,lo.idle,lo.stand,up.run,lo.run,up.walk,lo.walk,up.jog,lo.jog,up.smartPistol,up.shotgun,up.railgun,up.mantisBlade,up.monowire,up.arcCoil,up.throw,up.device,up.smartPistolR,up.shotgunR,up.railgunR,up.mantisBladeR,up.monowireR,up.arcCoilR,up.throwR,up.deviceR

J=(); for w in ${1:-zero girl}; do for d in s se e ne n nw w sw; do J+=("$w $d"); done; done
printf '%s\n' "${J[@]}" | xargs -P 4 -L 1 bash -c 'python3 rig2.py $0 $PWD/f_$0_$1 $1 '$MO' > f_$0_$1.log 2>&1 && python3 comp2.py f_$0_$1 fin > fc_$0_$1.log 2>&1; echo $0 $1 done'
echo ALLDONE
