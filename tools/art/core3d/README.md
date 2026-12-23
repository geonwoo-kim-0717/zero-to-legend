# 아르코난 코어 3D 몸통 리깅

사용자가 준 원본 그림을 부품별로 잘라 3D 모델에 입히고, 뼈대를 움직여 도트 그림으로 뽑는다. 결과는 `src/assets/rig/core_rig.png`와 `src/data/core_rig.json`, 게임에서 그리는 코드는 `src/scenes/CoreBoss.ts`.
필요: `pip install numba opencv-python scipy pillow pixeloe`. 이 폴더에서 돌린다.

## 순서
1. `lm.py` : 원본 5방향(`ref/A~E.webp`, A 정면·B 비스듬·C 왼옆·D 오른옆·E 뒤)에 손으로 찍은 모서리 점.
2. `python3 solve.py` : 찍은 점을 입체 점으로 푼다 → `shape.json`.
3. `for i in 0 1 2 3; do python3 render.py <출력 폴더> $i 4 & done; wait` : 1456장 (상체 16방향, 저격 조준 `needle` 30방향 × 숙임 4단계, 드론 16방향, 다리 조각 904장). 4코어로 약 1시간. 네 번째 인자로 동작이나 장 이름을 주면 그것만 다시 뽑는다 (`up_cut` 또는 `up_cut_02_03`).
4. `python3 pack.py <출력 폴더> <저장소>/src` : 한 장으로 묶고 255색으로 줄인다. 장 수가 모자라거나 가장자리에 닿은 장이 있으면 멈춘다. 위쪽에 닿은 장은 `TOP=8 python3 render.py <다른 폴더> 0 1 up_lift_08_02`처럼 위로 넓혀 다시 뽑아 그림만 덮어쓴다.
5. `python3 fx.py <저장소>/src/assets [확인용 그림]` : 중력장 시트. 바닥 고리·찍힘·구덩이 `fx_core_grav`, 위에서 내리찍는 원기둥 `fx_core_wall`, 떠오르는 돌·먼지 `fx_core_debris`. 장 수를 바꾸면 `BootScene.ts` SHEETS와 `CoreBoss.ts`의 `WARN_F`·`PIT_F`·`WALL_F`·`ROCK_F`도 맞춘다. `sfx.py` : 효과음.

## 모양 고치기
- `panels.py` 몸통·얼굴·코일·드론, `parts.py` 팔·총·집게·골반, `mech.py` 치수와 뼈대. 면은 자기 테두리 안의 그림만 가져온다: 옆 부품 그림이 넘어오지 않게 하기 위해서다.
- 앞뒤 길이는 옆모습(C, D)에 맞춘다. 원본마다 뒤쪽 코일이 달라서 코일은 정면과 옆모습만 본다 (사용자 결정).
- `motions.py` : 동작. `UP` 상체, `AD`·`AP` 저격 조준 방향·숙임, `TH`·`SN`·`NA` 다리 조각(허벅지·정강이)의 기울기와 방향 수. 다리는 걷는 장이 없고 게임(`src/scenes/CoreLegs.ts`)이 발 자리를 정해 IK로 조각을 잇는다. 뼈 길이는 자리표의 `leg`로 들어간다.

## 검수
- `python3 check.py` : 모델 만들 때 쓴 점과 따로 그린 부품 테두리로 가로·세로·자리·밝기·색을 비교해 합격/다름을 적는다.
- `python3 face.py <그림>` 얼굴만 크게, `python3 cmpv.py <그림> A:x0,y0,x1,y1` 같은 자리 비교, `python3 coilfit.py` 코일 자리.
- 원본 그림끼리도 서로 맞지 않는 곳(골반, 뒤쪽)이 있어 모두 합격이 되지는 않는다. 뒤(E)의 카메라는 추정값이다.
