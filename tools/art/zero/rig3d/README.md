# 제로 3D 몸통 리깅

원본 8방향 그림을 3D 몸통에 투영해 입히고, 뼈대를 움직여 모든 동작을 뽑는다. 머리는 게임 도트 그대로 얹는다.
필요: `pip install bpy pixeloe opencv-python scipy pillow`. 이 폴더를 스크래치에 복사해 그 안에서 돌린다 (`runall.sh`는 결과를 같은 폴더의 `f_*`, `fin/`에 쓴다).

1. `python3 mkrig.py` : `rig_base.py`로 `rig2.py`를 만든다.
2. `python3 tex_hi.py zero src/sheet_zero.png`, `python3 tex_hi.py girl src/sheet_girl.jpg` : 투영용 그림(`tex/`, 4배 해상도).
3. `bash runall.sh` (또는 `bash runall.sh zero`) : 8방향 렌더와 머리 합성·외곽선. 다시 뽑을 때는 해당 `f_<캐릭터>_*`를 먼저 지운다.
4. `python3 pack.py fin <저장소>/src` : `src/assets/rig/*.png`와 `src/data/*_rig.json`. 가장자리에 닿은 장이 있으면 `edge`에 나온다.

- 자세: `motions.py` (UP 상체·무기별, LO 다리), 무기 모양: `weapons.py`.
- 상체(`up_*`)와 다리(`lo_*`)는 따로 뽑고, 다리 장마다 적힌 골반 위치에 상체를 맞춘다 (`Player.drawRig`).
- 원본 출처: 사용자의 Google Flow 시트. 여자 시트의 오른쪽 아래 칸은 손상돼 왼쪽 아래를 뒤집어 쓴다.

## 체형 맞추기
- `shape_<캐릭터>.json`: 어깨·소매·몸통·바지 치수와 방향별 발 자리. `python3 fit.py <캐릭터> 2 240`이 원본 8방향 윤곽과의 차이(어깨는 3배)를 줄이며 찾는다. `FIT=1 FITPNG=out.png python3 rig2.py <캐릭터> /tmp/x s x`로 겹친 그림을 본다 (파랑=모자람, 주황=넘침).
- `prof2.py fin out.png`는 서 있는 자세, `runw.py fin f`는 달리기의 폭을 원본과 비교한다.
- 걸음만 고쳤으면 `bash runlo.sh`로 달리기·걷기만 다시 뽑는다.

## 걸음과 발 고정
- 걸음은 `walk`, `jog`(중간 속도), `run`(전력 질주) 세 가지다. `motions.py`의 `GAIT`에서 딛는 비율 `st`, 딛는 동안 바닥이 움직이는 거리 `T`를 정한다. 디딘 앞꿈치는 바닥과 같은 속도로 뒤로 가고 다리는 IK로 풀린다.
- 한 바퀴에 가는 거리 `T/st`가 `*_rig.json`의 `stride`로 들어가고, `Player.drawRig`은 실제로 움직인 거리만큼만 다리를 돌린다. 둘 중 하나만 바꾸면 발이 미끄러진다.
- `python3 slip.py f_`는 그림에서 디딘 발이 미끄러진 거리를 잰다. `python3 gaitgif.py <zero|girl>`은 바닥이 흐르는 GIF를 만든다 (안의 저장소 경로를 맞춘다).
- `<무기>R`은 앞으로 질주하며 공격할 때 쓰는 기울인 상체다.
- 걷기는 원본 2D 걷기(`src/assets/<캐릭터>/*_walk_*`)를 보고 맞췄다: 뒤꿈치로 딛고(`heel`), 발을 낮게 들고, 디딘 무릎은 거의 편다(`flex`). 걷기의 `shear`는 위아래 발 미끄럼을 절반만 막는다. 1로 하면 대각선에서 뒷발이 높이 들려 터벅거린다.
- 앞꿈치 관절(`tb`)이 있어 뒤꿈치가 들려도 발가락은 바닥에 남는다.

## 부츠와 바지
- 부츠는 시트를 입히지 않고 `bootcol.json` 색(어두움·바탕·밝음·밑창)으로 칠한다. 모양은 `rig_base.py`의 `bootsh`(목)·`boot`(발). `python3 shoe.py fin`으로 원본과 확대 비교한다.
- 바지에는 원본의 늘어뜨린 손·소매가 찍히지 않게 그 자리를 빼고 메운다 (`render.py`의 `legtex`).
