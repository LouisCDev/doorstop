// Which ingress rules leave an administration port open to the whole internet.
export const ADMIN_PORTS = [22, 3389];

export function isExposed(rule) {
  if (rule.IsEgress) return false;
  if (rule.CidrIpv4 !== '0.0.0.0/0' && rule.CidrIpv6 !== '::/0') return false;
  if (rule.IpProtocol === '-1') return true;
  return rule.IpProtocol === 'tcp' && ADMIN_PORTS.some((p) => p >= rule.FromPort && p <= rule.ToPort);
}

export async function sweep(api, { dryRun = false } = {}) {
  const results = [];
  const groups = new Map((await api.groups()).map((g) => [g.GroupId, g]));
  for (const rule of (await api.rules()).filter(isExposed)) {
    const group = groups.get(rule.GroupId);
    const allowed = (group?.Tags ?? []).some((t) => t.Key === 'doorstop' && t.Value === 'allow');
    const finding = { group: rule.GroupId, name: group?.GroupName, rule: rule.SecurityGroupRuleId, ports: rule.IpProtocol === '-1' ? 'all' : `${rule.FromPort}-${rule.ToPort}` };
    if (allowed) results.push({ ...finding, action: 'allowed by tag' });
    else if (dryRun) results.push({ ...finding, action: 'would remove' });
    else {
      try {
        await api.revoke(rule.GroupId, rule.SecurityGroupRuleId);
        results.push({ ...finding, action: 'removed' });
      } catch (error) {
        results.push({ ...finding, action: `failed: ${error.message}` });
      }
    }
  }
  return results;
}
