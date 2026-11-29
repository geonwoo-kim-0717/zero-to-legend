# 사운드 FX 세션 앞: 블랙실드 수송기 등장 효과음

사용자가 보낸 효과음 2개(각 10.3초, mp3)를 **블랙실드 수송기(dropship)가 등장할 때** 써 달라는 요청입니다.

- `blackshield_transport_1.mp3`
- `blackshield_transport_2.mp3`

참고 위치: 수송기 등장은 `src/scenes/GameScene.ts`의 블랙실드 습격(`Sound.play('raidsiren')` 근처, dropship 이미지 생성부)입니다.
두 소리를 어떻게 나눠 쓸지(동시 재생, 접근·호버 단계별, 무작위 등)는 들어 보고 정해서 사용자에게 확인받아 주세요.
적용하면 이 폴더는 지워도 됩니다.
