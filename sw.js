/* Qiansi Sourcing PWA service worker — qiansi-v16 (2026-11-28)
 * v12：表单端点回到已激活的 notify@（未经 FormSubmit 激活的地址会导致邮件提醒静默失败）；
 *     全站页脚对外联系仍是 zhoubiao@zhoubiaotrade.cn，两者分工不同。
 * v10：全部 18 个语言首页统一修复 lead-form submit handler（greet 旧 Worker → Supabase RPC + FormSubmit 双写）。
 * v9：Supabase 改用自定义域名 supabase.xn--yhq58j.com（Cloudflare Worker 反向代理，绕开 GFW 对 *.supabase.co 的 TLS 重置）。
 * v8：询盘邮件提醒改为「主题行承载全部关键信息 + 表单原生编码」，正文丢失也不影响跟进。
 * v7：询盘提交失败时以邮件通道兜底（不再把买家挡在 "Sorry" 前面）。
 * v6：询盘提交改走 Supabase RPC，并追加 FormSubmit 邮件提醒（sd-shared/landing-modules.js）。
 * 必须换缓存版本，否则老用户仍跑 v5 缓存的旧提交逻辑。
 * v5：auth.js 改为 Supabase 邮箱验证码登录，必须换缓存版本，否则老用户跑旧登录逻辑。
 * 语言修复：预缓存全部语言首页；网络优先 + 5s 超时竞速；离线兜底按路径语言回退，
 * 不再把 /ar/ 等非 pt/zh 路径统一回退到英文首页；不拦截外域表单 POST。 */
const CACHE = "qiansi-v16";
const ASSETS = [
  "/",
  "/index.html",
  "/zh/", "/zh/index.html",
  "/pt/", "/pt/index.html",
  "/ar/", "/ar/index.html",
  "/ru/", "/ru/index.html",
  "/vi/", "/vi/index.html",
  "/th/", "/th/index.html",
  "/id/", "/id/index.html",
  "/ms/", "/ms/index.html",
  "/fil/", "/fil/index.html",
  "/my/", "/my/index.html",
  "/tr/", "/tr/index.html",
  "/fa/", "/fa/index.html",
  "/hi/", "/hi/index.html",
  "/bn/", "/bn/index.html",
  "/ur/", "/ur/index.html",
  "/ne/", "/ne/index.html",
  "/si/", "/si/index.html",
  "/dv/", "/dv/index.html",
  "/products.html",
  "/manifest.json",
  "/manifest-pt.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png"
];

// 语言代码 -> 首页路径（离线兜底用）。未知/英文回退英文首页。
const LANG_HOME = {
  en: "/index.html",
  zh: "/zh/index.html",
  pt: "/pt/index.html",
  ar: "/ar/index.html",
  ru: "/ru/index.html",
  vi: "/vi/index.html",
  th: "/th/index.html",
  id: "/id/index.html",
  ms: "/ms/index.html",
  fil: "/fil/index.html",
  my: "/my/index.html",
  tr: "/tr/index.html",
  fa: "/fa/index.html",
  hi: "/hi/index.html",
  bn: "/bn/index.html",
  ur: "/ur/index.html",
  ne: "/ne/index.html",
  si: "/si/index.html",
  dv: "/dv/index.html"
};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      // 单个资源失败只跳过该项，不因某一语言页 404 拖垮整个 SW 安装。
      Promise.all(ASSETS.map((a) => cache.add(a).catch(() => null)))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return; // 表单 POST（formsubmit.co 外域）不拦截
  if (req.url.indexOf("formsubmit.co") >= 0) return;

  event.respondWith(
    // 网络优先 + 5 秒超时竞速：网络挂起时不再无限转圈，超时立即回退缓存；
    // 无缓存则按路径语言做感知兜底。
    Promise.race([
      fetch(req)
        .then((res) => {
          if (res && res.ok && req.url.indexOf(self.location.origin) === 0) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        }),
      new Promise((_, reject) => setTimeout(() => reject(new Error("fetch-timeout")), 5000))
    ])
      .catch(() =>
        caches.match(req).then((hit) => {
          if (hit) return hit;
          // 按路径首段识别语言，回退到对应语言首页；未知语言回退英文首页。
          let seg = "";
          try {
            const pn = new URL(req.url).pathname;
            const m = pn.match(/^\/([a-z]{2,3})\//i);
            if (m) seg = m[1].toLowerCase();
          } catch (e) { seg = ""; }
          const fallback = LANG_HOME[seg] || "/index.html";
          return caches.match(fallback);
        })
      )
  );
});
