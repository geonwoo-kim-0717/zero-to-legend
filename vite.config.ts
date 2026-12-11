import { defineConfig, loadEnv, type Plugin } from 'vite';
import { execSync } from 'node:child_process';

/** 시작 화면에 보일 빌드 번호: v0.<커밋 수> - 월.일 (짧은 해시). git이 없으면 날짜만 */
function buildLabel(): string {
  const d = new Date();
  const date = `${d.getMonth() + 1}.${d.getDate()}`;
  try {
    const git = (c: string) => execSync(`git ${c}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    return `v0.${git('rev-list --count HEAD')} - ${date} (${git('rev-parse --short HEAD')})`;
  } catch {
    return `v0 - ${date}`;
  }
}

/**
 * 웹(AdSense) 빌드에서만 <head>에 AdSense 코드를 넣는다. AdSense 심사 봇은 HTML에 박힌 태그를 확인한다.
 * H5 게임 광고(Ad Placement API) 필수 속성: data-ad-client, data-ad-frequency-hint(전면 광고 최소 간격).
 * 테스트 빌드(VITE_AD_TEST=1)는 이 script 태그 자체에 data-adbreak-test="on"을 붙인다 (<html>이 아니라)
 */
function adsenseTag(client: string, test: boolean): Plugin {
  return {
    name: 'adsense-tag',
    transformIndexHtml(html) {
      const attrs = [`data-ad-client="${client}"`, 'data-ad-frequency-hint="120s"', ...(test ? ['data-adbreak-test="on"'] : [])].join(' ');
      const tag = `  <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}" ${attrs} crossorigin="anonymous"></script>\n`;
      return html.replace('</head>', `${tag}</head>`);
    },
  };
}

export default defineConfig(({ mode }) => {
  // loadEnv는 .env 파일과 같은 이름의 환경 변수(VITE_*)를 함께 읽는다: 배포 워크플로가 넘기는 VITE_AD_TEST가 파일 값보다 우선
  const env = loadEnv(mode, process.cwd());
  const client = env.VITE_ADS === 'h5' ? env.VITE_ADSENSE_CLIENT : '';
  const test = env.VITE_AD_TEST === '1';
  return { base: './', server: { port: 5173 }, plugins: client ? [adsenseTag(client, test)] : [], define: { __BUILD__: JSON.stringify(buildLabel()) } };
});
