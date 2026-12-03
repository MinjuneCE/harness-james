import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedRequest, isLocalUrl } from '../lib/browser.mjs';

test('only localhost, loopback and file addresses count as local', () => {
  for (const u of ['http://localhost:5198/app/', 'http://127.0.0.1:8080/', 'http://[::1]:3000/', 'file:///tmp/a.html']) assert.ok(isLocalUrl(u), u);
  for (const u of ['https://admin.example.com/store/x', 'https://shop.example.net/', 'http://localhost.example.com/', 'not a url']) assert.ok(!isLocalUrl(u), u);
});

test('requests are allowed only as local reads outside store write paths', () => {
  assert.ok(isAllowedRequest('http://localhost:5198/app/api/overview', 'GET'));
  assert.ok(!isAllowedRequest('http://localhost:5198/app/api/export', 'POST'), 'writes are blocked even to localhost');
  for (const path of ['/cart/123:1', '/cart', '/checkout', '/checkouts/abc', '/account/login', '/orders/1']) {
    assert.ok(!isAllowedRequest(`http://127.0.0.1:8080${path}`, 'GET'), `${path} reaches the store through a local proxy`);
  }
  assert.ok(isAllowedRequest('http://127.0.0.1:8080/products/cart-holder', 'GET'), 'only the leading path segment is matched');
  assert.ok(!isAllowedRequest('https://example.com/a.css', 'GET'));
});
