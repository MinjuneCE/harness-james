// Backoff schedule for one request. The replay template compares MODEL.times(branch) with the drawn message times.
const MODEL = {
  policy: { base: 1, factor: 2, cap: 32, maxRetries: 6 },
  // the random draws and Retry-After values the scene script uses (one per failure)
  branches: {
    main: { jitter: true, picks: [0.44, 1.96, 1.44], retryAfter: [0, 0, 2] },
    nojitter: { jitter: false, picks: [null, null, null], retryAfter: [0, 0, 2] },
    fail: { jitter: true, picks: [0.44, 1.96, 1.44, 5.12, 9.87, 20.30], retryAfter: [0, 0, 2, 0, 0, 0] },
  },
  ceiling(n) {
    const p = MODEL.policy;
    return Math.min(p.cap, p.base * Math.pow(p.factor, n));
  },
  wait(n, pick, retryAfter, jitter) {
    return Math.max(retryAfter || 0, jitter ? pick : MODEL.ceiling(n));
  },
  times(branchId) {
    const b = MODEL.branches[branchId];
    if (!b) return [];
    const out = [0];
    let t = 0;
    b.picks.forEach((pick, n) => {
      t += MODEL.wait(n, pick, b.retryAfter[n], b.jitter);
      out.push(Math.round(t * 100) / 100);
    });
    return out;
  },
  checks() {
    const last = (id) => MODEL.times(id)[MODEL.times(id).length - 1];
    return [
      { name: '지터 없는 대기 1·2·4·8·16·32초', want: [1, 2, 4, 8, 16, 32], got: [0, 1, 2, 3, 4, 5].map((n) => MODEL.ceiling(n)) },
      { name: '기본: 요청 시각 0, 0.44, 2.40, 4.40초', want: [0, 0.44, 2.4, 4.4], got: MODEL.times('main') },
      { name: '기본: 장면 6 대기 max(2, 1.44) = 2초', want: 2, got: MODEL.wait(2, 1.44, 2, true) },
      { name: '지터 끄기: 요청 시각 0, 1, 3, 7초', want: [0, 1, 3, 7], got: MODEL.times('nojitter') },
      { name: '끝까지 실패: 요청 5·6·7 시각 9.52, 19.39, 39.69초', want: [9.52, 19.39, 39.69], got: MODEL.times('fail').slice(4) },
      { name: '끝까지 실패: 요청 7번 = 첫 요청 + 재시도 6번', want: MODEL.policy.maxRetries + 1, got: MODEL.times('fail').length },
      { name: '기본 성공 4.4초, 지터 끄기 성공 7.0초', want: [4.4, 7], got: [last('main'), last('nojitter')] },
    ];
  },
};
