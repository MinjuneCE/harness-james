const MODEL = {
  double(x) { return 2 * x; },
  checks() {
    return [
      { name: '2의 두 배', want: 4, got: MODEL.double(2) },
      { name: '0.1+0.2', want: 0.3, got: 0.1 + 0.2, tol: 1e-9 },
    ];
  },
};
