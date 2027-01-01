import test from 'node:test';
import assert from 'node:assert/strict';
import { isExposed, sweep } from '../src/rules.mjs';

const rule = (extra) => ({ GroupId: 'sg-1', SecurityGroupRuleId: 'r1', IpProtocol: 'tcp', FromPort: 22, ToPort: 22, CidrIpv4: '0.0.0.0/0', ...extra });

test('only internet-wide admin access is flagged', () => {
  assert.ok(isExposed(rule()));
  assert.ok(isExposed(rule({ FromPort: 0, ToPort: 65535 })));
  assert.ok(isExposed(rule({ IpProtocol: '-1', FromPort: -1, ToPort: -1 })));
  assert.ok(isExposed(rule({ CidrIpv4: undefined, CidrIpv6: '::/0' })));
  assert.equal(isExposed(rule({ FromPort: 443, ToPort: 443 })), false);
  assert.equal(isExposed(rule({ CidrIpv4: '10.0.0.0/8' })), false);
  assert.equal(isExposed(rule({ IsEgress: true })), false);
});

const api = (tags, removed) => ({
  groups: async () => [{ GroupId: 'sg-1', GroupName: 'web', Tags: tags }],
  rules: async () => [rule()],
  revoke: async (g, r) => removed.push(r),
});

test('removes, respects the exemption tag and honours dry run', async () => {
  const removed = [];
  assert.equal((await sweep(api([], removed)))[0].action, 'removed');
  assert.equal((await sweep(api([{ Key: 'doorstop', Value: 'allow' }], removed)))[0].action, 'allowed by tag');
  assert.equal((await sweep(api([], removed), { dryRun: true }))[0].action, 'would remove');
  assert.deepEqual(removed, ['r1']);
});
